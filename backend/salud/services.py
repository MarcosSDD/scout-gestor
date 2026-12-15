from hashlib import sha256
from uuid import uuid4

from django.core.exceptions import PermissionDenied, ValidationError
from django.core.files.base import ContentFile
from django.db import transaction
from django.db import connection
from django.http import Http404
from django.utils import timezone
from rest_framework.exceptions import APIException

from api.v1.access import can_access_medical_beneficiario
from personas.models import Beneficiario
from salud.adjuntos import validate_adjunto
from salud.models import EventoAuditoriaFichaMedica, FichaMedica, FichaMedicaAdjunto
from salud.validators import validate_ficha_medica_data


def _snapshot(beneficiario, *, fecha_llenado):
    persona = beneficiario.persona
    unidad = beneficiario.unidad
    grupo = unidad.grupo
    age = fecha_llenado.year - persona.fecha_nacimiento.year - (
        (fecha_llenado.month, fecha_llenado.day)
        < (persona.fecha_nacimiento.month, persona.fecha_nacimiento.day)
    )
    return {
        "persona": {
            "id": persona.pk,
            "rut": persona.rut,
            "nombres": persona.nombres,
            "nombre_social": persona.nombre_social,
            "apellidos": persona.apellidos,
            "fecha_nacimiento": persona.fecha_nacimiento.isoformat(),
            "sexo": persona.sexo,
            "edad": age,
        },
        "beneficiario_id": beneficiario.pk,
        "organizacion": {
            "unidad_id": unidad.pk,
            "unidad_nombre": unidad.nombre,
            "rama_id": unidad.rama_id,
            "rama_nombre": unidad.rama.nombre,
            "grupo_id": grupo.pk,
            "grupo_nombre": grupo.nombre_oficial,
            "zona": grupo.zona.nombre,
            "distrito": grupo.distrito.nombre,
        },
    }


@transaction.atomic
def create_ficha_medica(*, user, beneficiario_id, data):
    # The scoped queryset uses DISTINCT for multi-role actors. PostgreSQL
    # forbids FOR UPDATE with DISTINCT, so lock the concrete beneficiary row,
    # then re-evaluate the authoritative scope while holding that lock.
    beneficiario = Beneficiario.objects.select_for_update(of=("self",)).select_related(
        "persona", "unidad__rama", "unidad__grupo__zona", "unidad__grupo__distrito"
    ).filter(pk=beneficiario_id).first()
    if not beneficiario or not can_access_medical_beneficiario(user, beneficiario):
        raise PermissionDenied("No tiene acceso a este beneficiario.")

    validate_ficha_medica_data(schema_version=data["schema_version"], datos=data["datos"])
    ficha = FichaMedica(
        persona=beneficiario.persona,
        snapshot=_snapshot(beneficiario, fecha_llenado=data["fecha_llenado"]),
        creada_por=user,
        actualizada_por=user,
        **data,
    )
    ficha._history_user = user
    ficha.full_clean()
    ficha.save()
    EventoAuditoriaFichaMedica.objects.create(
        ficha=ficha, actor=user, tipo=EventoAuditoriaFichaMedica.Tipo.CREACION
    )
    return ficha


class FichaMedicaConflict(APIException):
    status_code = 409
    default_detail = "La ficha cambió desde que fue abierta. Recárguela antes de volver a editar."
    default_code = "conflict"


@transaction.atomic
def update_ficha_medica(*, user, ficha_id, version, data):
    """Re-authorize and compare the revision while holding row locks.

    Lock beneficiary before the ficha to serialize with reassignment/deactivation;
    the historical snapshot and its original date are never recomputed.
    """
    ficha_reference = FichaMedica.objects.filter(pk=ficha_id).values("persona_id").first()
    if ficha_reference is None:
        raise Http404
    beneficiary = Beneficiario.objects.select_for_update(of=("self",)).filter(
        persona_id=ficha_reference["persona_id"]
    ).first()
    if beneficiary is None or not can_access_medical_beneficiario(user, beneficiary):
        raise Http404
    ficha = FichaMedica.objects.select_for_update().get(pk=ficha_id, persona_id=beneficiary.persona_id)
    if ficha.archivada_at:
        raise FichaMedicaConflict("No se puede editar una ficha archivada.")
    if ficha.updated_at != version:
        raise FichaMedicaConflict()
    validate_ficha_medica_data(schema_version=data.get("schema_version", ficha.schema_version), datos=data["datos"])
    for field in (
        "datos", "declaracion_version", "declaracion_aceptada", "declarante_nombre",
        "declarante_relacion", "declarante_telefono", "responsable_unidad_nombre",
    ):
        setattr(ficha, field, data[field])
    ficha.actualizada_por = user
    ficha._history_user = user
    ficha.full_clean()
    ficha.save()
    EventoAuditoriaFichaMedica.objects.create(
        ficha=ficha, actor=user, tipo=EventoAuditoriaFichaMedica.Tipo.EDICION
    )
    return ficha


class AdjuntoStorageFailure(APIException):
    status_code = 503
    default_detail = "No fue posible guardar el adjunto. Intente de nuevo."
    default_code = "attachment_storage_unavailable"


def _publish_ficha_medica_adjunto(adjunto_id):
    """Finish publication after a commit, safely repeatable after a crash.

    The database payload is deliberately durable. A worker or the reconciliation
    command can call this function again if the process dies after the DB commit.
    It never changes authorization or exposes a pending object through the API.
    """
    with transaction.atomic():
        adjunto = FichaMedicaAdjunto.objects.select_for_update().get(pk=adjunto_id)
        storage = adjunto.archivo.storage
        final_name = adjunto.archivo.name
        payload = adjunto.contenido_pendiente

        if adjunto.estado_publicacion == FichaMedicaAdjunto.EstadoPublicacion.PUBLICADO:
            return True

        if payload is None:
            return False

        if storage.exists(final_name):
            try:
                if _storage_matches(storage, final_name, adjunto.tamano, adjunto.sha256):
                    adjunto.estado_publicacion = FichaMedicaAdjunto.EstadoPublicacion.PUBLICADO
                    adjunto.contenido_pendiente = None
                    adjunto.save(update_fields=["estado_publicacion", "contenido_pendiente"])
                    EventoAuditoriaFichaMedica.objects.get_or_create(
                        adjunto=adjunto, tipo=EventoAuditoriaFichaMedica.Tipo.CARGA_ADJUNTO,
                        defaults={"ficha_id": adjunto.ficha_id, "actor_id": adjunto.cargado_por_id},
                    )
                    return True
            except (OSError, ValueError):
                pass

        if len(payload) != adjunto.tamano or sha256(payload).hexdigest() != adjunto.sha256:
            return False
        replacement_name = f"{final_name}.replacement-{uuid4().hex}"
        try:
            saved_name = storage.save(replacement_name, ContentFile(payload))
        except Exception:
            try:
                storage.delete(replacement_name)
            except Exception:
                pass
            raise
        try:
            replacement_valid = (
                saved_name == replacement_name
                and _storage_matches(storage, replacement_name, adjunto.tamano, adjunto.sha256)
            )
        except (OSError, ValueError, NotImplementedError):
            replacement_valid = False
        if not replacement_valid:
            try:
                storage.delete(saved_name)
            except Exception:
                pass
            raise OSError("No fue posible verificar el reemplazo del adjunto")
        if storage.exists(final_name):
            storage.delete(final_name)
        try:
            saved_name = storage.save(final_name, ContentFile(payload))
        except Exception:
            try:
                storage.delete(final_name)
            except Exception:
                pass
            try:
                storage.delete(replacement_name)
            except Exception:
                pass
            raise
        if saved_name != final_name:
            storage.delete(saved_name)
            raise OSError("El storage alteró la ruta interna del adjunto")
        try:
            final_valid = _storage_matches(storage, final_name, adjunto.tamano, adjunto.sha256)
        except (OSError, ValueError, NotImplementedError):
            final_valid = False
        if not final_valid:
            # Only remove the output from this attempt. The DB payload remains
            # pending and is the source of truth for the next retry.
            try:
                storage.delete(final_name)
            except Exception:
                pass
            try:
                storage.delete(replacement_name)
            except Exception:
                pass
            raise OSError("El storage no conservó íntegro el adjunto publicado")
        storage.delete(replacement_name)

        adjunto.estado_publicacion = FichaMedicaAdjunto.EstadoPublicacion.PUBLICADO
        adjunto.contenido_pendiente = None
        adjunto.save(update_fields=["estado_publicacion", "contenido_pendiente"])
        EventoAuditoriaFichaMedica.objects.get_or_create(
            adjunto=adjunto, tipo=EventoAuditoriaFichaMedica.Tipo.CARGA_ADJUNTO,
            defaults={"ficha_id": adjunto.ficha_id, "actor_id": adjunto.cargado_por_id},
        )
    # Do this after the durable state transition.  If it fails, the object is
    # harmless and the read-only reconciler reports the orphan for operators.
    return True


def _storage_matches(storage, name, size, expected_hash):
    digest = sha256()
    total = 0
    with storage.open(name, "rb") as source:
        while chunk := source.read(1024 * 1024):
            total += len(chunk)
            digest.update(chunk)
    return total == size and digest.hexdigest() == expected_hash


def add_ficha_medica_adjunto(*, user, ficha_id, tipo, upload):
    """Commit metadata/payload first, then publish without losing a retry record."""
    name, mime, content = validate_adjunto(upload)
    extension = ".jpg" if name.lower().endswith(".jpeg") else name[name.rfind("."):].lower()
    path = f"salud/fichas-medicas/{uuid4().hex}{extension}"
    outer_atomic = connection.in_atomic_block
    with transaction.atomic():
        reference = FichaMedica.objects.filter(pk=ficha_id).values("persona_id").first()
        if not reference:
            raise Http404
        beneficiary = Beneficiario.objects.select_for_update(of=("self",)).filter(
            persona_id=reference["persona_id"]
        ).first()
        if not beneficiary or not can_access_medical_beneficiario(user, beneficiary):
            raise Http404
        ficha = FichaMedica.objects.select_for_update().filter(
            pk=ficha_id, persona_id=beneficiary.persona_id
        ).first()
        if not ficha:
            raise Http404
        if ficha.archivada_at:
            raise FichaMedicaConflict("No se pueden agregar documentos a una ficha archivada.")
        adjunto = FichaMedicaAdjunto(
            ficha=ficha, tipo=tipo, nombre_original=name, archivo=path, tamano=len(content),
            contenido_pendiente=content,
            estado_publicacion=FichaMedicaAdjunto.EstadoPublicacion.PENDIENTE,
            mime_type=mime, sha256=sha256(content).hexdigest(), cargado_por=user,
        )
        adjunto.full_clean()
        adjunto.save()

    def publish():
        try:
            return _publish_ficha_medica_adjunto(adjunto.pk)
        except Exception as exc:
            raise AdjuntoStorageFailure() from exc

    if outer_atomic:
        transaction.on_commit(publish)
    else:
        publish()
    return adjunto
