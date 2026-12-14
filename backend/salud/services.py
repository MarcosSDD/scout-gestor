from django.core.exceptions import PermissionDenied, ValidationError
from django.db import transaction
from django.utils import timezone

from api.v1.access import can_access_medical_beneficiario, get_medical_scope_beneficiarios_qs
from salud.models import EventoAuditoriaFichaMedica, FichaMedica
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
    beneficiario = get_medical_scope_beneficiarios_qs(user).select_for_update().select_related(
        "persona", "unidad__rama", "unidad__grupo__zona", "unidad__grupo__distrito"
    ).filter(pk=beneficiario_id).first()
    if not beneficiario:
        raise PermissionDenied("No tiene acceso a este beneficiario.")
    if not can_access_medical_beneficiario(user, beneficiario):
        raise PermissionDenied("No tiene permisos para crear fichas médicas.")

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
