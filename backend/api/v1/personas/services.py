from django.core.exceptions import PermissionDenied, ValidationError
from django.conf import settings
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password
from django.utils.crypto import get_random_string
import hashlib
import logging
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from common.validators import normalizar_rut, validar_rut
from common.locking import lock_beneficiary_lifecycle, lock_beneficiary_lifecycle_graph
from personas.models import (
    Adulto,
    Apoderado,
    ApoderadoBeneficiario,
    Beneficiario,
    EstadoPersona,
    InvitacionCuenta,
    Persona,
    RolAdulto,
    SexoPersona,
    RegistroProgresionScout,
)
from unidades.models import AdultoUnidadRol, CicloTrabajo, EstadoUnidad, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad

logger = logging.getLogger(__name__)


@transaction.atomic
def create_registro_progresion(*, user, data: dict):
    # ``unidad`` is nullable for legacy beneficiaries.  PostgreSQL rejects a
    # FOR UPDATE over the nullable side of the OUTER JOIN that select_related()
    # would generate, so lock the beneficiary row on its own and lock its unit
    # separately below.
    beneficiario = Beneficiario.objects.select_for_update().get(pk=data["beneficiario"].pk)
    if not beneficiario.unidad_id:
        raise ValidationError({"beneficiario": "El beneficiario debe pertenecer a una unidad para registrar progresiones."})
    unidad = Unidad.objects.select_for_update().get(pk=beneficiario.unidad_id)
    active_cycle = CicloTrabajo.objects.select_for_update().filter(unidad=unidad, activo=True).first()
    confirmed = data.pop("confirmar_sin_ciclo", False)
    if active_cycle is None and not confirmed:
        raise ValidationError({"confirmar_sin_ciclo": "No existe un ciclo activo para la unidad; confirme explícitamente registrar sin ciclo."})
    areas = data.pop("areas")
    instance = RegistroProgresionScout(**data, ciclo=active_cycle)
    instance.full_clean()
    instance._history_user = user
    instance.save()
    instance.areas.set(areas)
    return instance


class DuplicatePersonaRutError(Exception):
    """A concurrent unique-rut violation while saving a Persona."""


class DuplicatePersonaIdentityError(Exception):
    """A generic identity conflict (RUT or linked login email)."""


@transaction.atomic
def create_adulto_con_asignacion(*, user, data: dict) -> tuple[Adulto, AdultoUnidadRol]:
    from api.v1.access import allowed_alta_adulto_roles, is_full_access
    from organizacion.models import ConsejoGrupo, GrupoScout

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    unidad = Unidad.objects.select_for_update().select_related("grupo", "rama").get(pk=data["unidad"].pk)
    if unidad.estado != EstadoUnidad.ACTIVA:
        raise PermissionDenied("No tiene permisos para crear adultos en esta unidad")
    grupo = GrupoScout.objects.select_for_update().get(pk=unidad.grupo_id)
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    consejos = list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=getattr(actor_adulto, "pk", None)))
    actor_assignments = list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=getattr(actor_adulto, "pk", None)))
    full_access = is_full_access(locked_user)
    if not locked_user.is_active:
        raise PermissionDenied("No tiene permisos para crear adultos")
    if not full_access:
        if (not actor_persona or actor_persona.estado != EstadoPersona.ACTIVO or not actor_adulto
                or not actor_adulto.certificado_vigente):
            raise PermissionDenied("No tiene permisos para crear adultos")
        eligible = {c.grupo_id for c in consejos}
        eligible_units = {a.unidad_id for a in actor_assignments if a.rol in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)}
        if unidad.grupo_id not in eligible and unidad.pk not in eligible_units:
            raise PermissionDenied("No tiene permisos para crear adultos en esta unidad")
    responsible_group = any(c.grupo_id == unidad.grupo_id for c in consejos)
    unit_role = next((a.rol for a in actor_assignments if a.unidad_id == unidad.pk and a.rol in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)), None)
    allowed = allowed_alta_adulto_roles(full_access=full_access, responsible_group=responsible_group, unit_role=unit_role)
    if data["rol_unidad"] not in allowed:
        raise PermissionDenied("No tiene permisos para asignar este rol")
    assignments = list(AdultoUnidadRol.objects.select_for_update().filter(unidad=unidad))
    if data["rol_unidad"] == RolAdultoUnidad.RESPONSABLE and any(a.rol == RolAdultoUnidad.RESPONSABLE for a in assignments):
        raise ValidationError({"rol_unidad": "La unidad ya tiene una persona responsable."})

    rut = normalizar_rut(data["rut"])
    validar_rut(rut)
    if Persona.objects.filter(rut=rut).exists():
        raise DuplicatePersonaRutError
    email = data["email"]
    from common.identity import users_matching_identity_email
    if users_matching_identity_email(email).exists():
        raise DuplicatePersonaIdentityError
    account = get_user_model()(username=f"pending-{get_random_string(32)}", email=email)
    account.set_unusable_password()
    account.is_active = False
    account.full_clean()
    account.save()
    persona = Persona(
        usuario=account,
        rut=rut, nombres=data["nombres"], apellidos=data["apellidos"],
        nombre_social=data.get("nombre_social"),
        fecha_nacimiento=data["fecha_nacimiento"], sexo=data["sexo"],
        direccion=data["direccion"], telefono=data["telefono"], email=data.get("email", ""),
        foto=data.get("foto"),
        portada=data.get("portada"),
        estado=EstadoPersona.PENDIENTE_CONFIRMACION,
    )
    try:
        persona.full_clean()
    except ValidationError as exc:
        if "rut" in getattr(exc, "message_dict", {}):
            raise DuplicatePersonaRutError from exc
        raise
    try:
        persona._history_user = locked_user
        persona.save()
    except IntegrityError as exc:
        if _is_persona_rut_integrity_error(exc):
            raise DuplicatePersonaRutError from exc
        raise

    adulto = None
    try:
        adulto = Adulto(
            persona=persona,
            rol_principal=(
                RolAdulto.DIRIGENTE if data["sexo"] == SexoPersona.MASCULINO
                else RolAdulto.GUIA
            ),
            certificado_inhabilidades=data.get("certificado_inhabilidades"),
            certificado_vigencia_hasta=data.get("certificado_vigencia_hasta"),
        )
        adulto.full_clean()
        adulto._history_user = locked_user
        adulto.save()
        try:
            asignacion = AdultoUnidadRol(unidad=unidad, adulto=adulto, rol=data["rol_unidad"])
            asignacion.full_clean()
            asignacion._history_user = locked_user
            asignacion.save()
        except IntegrityError as exc:
            raise ValidationError({"rol_unidad": "La unidad ya tiene una persona responsable."}) from exc
        grupo._history_user = locked_user
        grupo.recalcular_minimo_miembros()
    except Exception:
        if persona.foto and persona.foto.name:
            persona.foto.storage.delete(persona.foto.name)
        if persona.portada and persona.portada.name:
            persona.portada.storage.delete(persona.portada.name)
        if adulto and adulto.certificado_inhabilidades and adulto.certificado_inhabilidades.name:
            adulto.certificado_inhabilidades.storage.delete(adulto.certificado_inhabilidades.name)
        raise
    if data.get("enviar_invitacion"):
        issue_account_invitation(persona=persona, created_by=locked_user)
    return adulto, asignacion


def _token_digest(raw_token):
    if not isinstance(raw_token, str) or not 32 <= len(raw_token) <= 128:
        return None
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


@transaction.atomic
def issue_account_invitation(*, persona: Persona, created_by=None) -> str:
    """Revoke previous invitations and issue/send a new one after commit."""
    from datetime import timedelta
    from django.utils import timezone
    from common.emailing import send_account_invitation

    # ``Persona.usuario`` is nullable.  PostgreSQL rejects ``FOR UPDATE`` over
    # the nullable side of the LEFT OUTER JOIN produced by select_related(), so
    # lock each row independently.
    persona = Persona.objects.select_for_update().get(pk=persona.pk)
    if persona.usuario_id:
        persona.usuario = get_user_model().objects.select_for_update().get(
            pk=persona.usuario_id
        )
    target_adulto = Adulto.objects.select_for_update().filter(persona_id=persona.pk).first()
    if target_adulto:
        assignments = list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=target_adulto.pk))
        list(Unidad.objects.select_for_update().filter(pk__in=[item.unidad_id for item in assignments]))
    if created_by is not None:
        locked_actor = get_user_model().objects.select_for_update().get(pk=created_by.pk)
        actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_actor.pk).first()
        actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
        if actor_adulto:
            from organizacion.models import ConsejoGrupo
            list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
            actor_assignments = list(
                AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk)
            )
            list(Unidad.objects.select_for_update().filter(pk__in=[row.unidad_id for row in actor_assignments]))
        from api.v1.access import can_send_invitation
        if not target_adulto or not can_send_invitation(locked_actor, target_adulto):
            raise PermissionDenied("No tiene permisos para enviar esta invitación")
    if not persona.usuario_id or not persona.email:
        raise ValidationError({"email": "La Persona debe tener una cuenta y correo"})
    if persona.usuario.is_active:
        raise ValidationError({"non_field_errors": "La cuenta ya está activa"})
    now = timezone.now()
    InvitacionCuenta.objects.select_for_update().filter(
        persona=persona, used_at__isnull=True, revoked_at__isnull=True
    ).update(revoked_at=now)
    raw = get_random_string(64)
    invitation = InvitacionCuenta(
        persona=persona, usuario=persona.usuario, token_hash=_token_digest(raw),
        expires_at=now + timedelta(hours=getattr(settings, "INVITATION_EXPIRY_HOURS", 24)),
        created_by=created_by,
    )
    invitation.full_clean()
    invitation.save()
    base = getattr(settings, "INVITATION_CONFIRMATION_URL", "http://localhost:4000/confirm/")
    url = f"{base.rstrip('/')}/{raw}/"

    def deliver():
        try:
            send_account_invitation(
                recipient=persona.email,
                name=persona.nombre_social or f"{persona.nombres} {persona.apellidos}",
                confirmation_url=url,
                expires_at=invitation.expires_at,
            )
            InvitacionCuenta.objects.filter(pk=invitation.pk).update(
                sent_at=timezone.now(), estado_entrega=InvitacionCuenta.EstadoEntrega.ENVIADA,
                delivery_error="",
            )
        except Exception:
            # Delivery is deliberately outside the database transaction: a SMTP
            # outage must not undo a successful alta or resend operation.
            logger.exception("No se pudo enviar invitación de cuenta")
            InvitacionCuenta.objects.filter(pk=invitation.pk).update(
                estado_entrega=InvitacionCuenta.EstadoEntrega.ERROR,
                delivery_error="No se pudo entregar la invitación.",
            )

    transaction.on_commit(deliver)
    return raw


def invitation_status(raw_token):
    if _token_digest(raw_token) is None:
        return None
    from django.utils import timezone
    invitation = InvitacionCuenta.objects.filter(token_hash=_token_digest(raw_token)).select_related("persona").first()
    if not invitation or not invitation.usable:
        return None
    return invitation


@transaction.atomic
def confirm_account_invitation(*, raw_token, password) -> Persona:
    from django.utils import timezone
    digest = _token_digest(raw_token)
    invitation = InvitacionCuenta.objects.select_for_update().select_related("persona", "usuario").filter(
        token_hash=digest
    ).first()
    if not invitation or not invitation.usable:
        raise ValidationError("Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado.")
    user = get_user_model().objects.select_for_update().get(pk=invitation.usuario_id)
    persona = Persona.objects.select_for_update().get(pk=invitation.persona_id)
    validate_password(password, user=user)
    user.set_password(password)
    user.is_active = True
    user.full_clean(exclude=["password"])
    user.save(update_fields=["password", "is_active", "updated_at"] if hasattr(user, "updated_at") else ["password", "is_active"])
    persona.estado = EstadoPersona.ACTIVO
    persona.full_clean()
    persona.save()
    invitation.used_at = timezone.now()
    invitation.save(update_fields=["used_at", "updated_at"] if hasattr(invitation, "updated_at") else ["used_at"])
    InvitacionCuenta.objects.filter(usuario_id=user.pk, used_at__isnull=True, revoked_at__isnull=True).exclude(
        pk=invitation.pk
    ).update(revoked_at=timezone.now())
    return persona


@transaction.atomic
def assert_generic_persona_patch_allowed(*, user, persona: Persona) -> Persona:
    """Reject ambiguous profile writes through the legacy Persona endpoint.

    Adult-only personas retain the existing endpoint.  Guardian and beneficiary
    writes must use their composed policy, including for hybrid identities.
    """
    locked = Persona.objects.select_for_update().get(pk=persona.pk)
    has_guardian = Apoderado.objects.filter(persona_id=locked.pk).exists()
    has_beneficiary = Beneficiario.objects.filter(persona_id=locked.pk).exists()
    has_adult = Adulto.objects.filter(persona_id=locked.pk).exists()

    # A shared Persona must not select the guardian's generic write policy by
    # accident.  In particular, the own-Persona exception below cannot be
    # evaluated before this check: a guardian who is also a beneficiary or an
    # adult must use the composed profile endpoint, where every affected scope
    # is authorized together.
    if has_guardian and (has_beneficiary or has_adult):
        raise PermissionDenied(
            "No tiene permisos para editar esta Persona por este endpoint; use el endpoint de edicion del perfil"
        )

    actor_persona = Persona.objects.filter(usuario_id=getattr(user, "pk", None)).only("pk").first()
    if actor_persona and actor_persona.pk == locked.pk and locked.estado == EstadoPersona.ACTIVO:
        return locked
    if has_guardian and not has_beneficiary and not has_adult:
        raise PermissionDenied(
            "No tiene permisos para editar esta Persona por este endpoint; use el endpoint de edicion del perfil"
        )
    return locked


def get_apoderado_edicion(*, user, apoderado_id):
    """Return the guardian and only relationship rows writable by ``user``.

    A guardian may always see/edit their own contact, but ownership never grants
    visibility or write authority over relationship attributes.
    """
    from api.v1.access import (
        can_edit_apoderado_persona_contact,
        can_edit_apoderado_persona_identity,
        get_shared_editable_apoderado_relations,
        is_full_access,
    )

    guardian = Apoderado.objects.select_related("persona").filter(pk=apoderado_id).first()
    if guardian is None:
        return None
    visible = get_shared_editable_apoderado_relations(user, guardian)
    actor_persona = getattr(user, "persona", None) if user and user.is_authenticated else None
    own = bool(actor_persona and actor_persona.pk == guardian.persona_id)
    if not (is_full_access(user) or own or visible):
        return None
    can_identity = can_edit_apoderado_persona_identity(user, guardian)
    can_contact = can_edit_apoderado_persona_contact(user, guardian)
    can_relationships = bool(visible)
    return guardian, visible, {
        "can_edit": bool(can_identity or can_contact or can_relationships),
        "can_edit_identity": can_identity,
        "can_edit_contact": can_contact,
        "can_edit_relationships": can_relationships,
        "can_edit_photo": can_contact,
    }


@transaction.atomic
def edit_apoderado_compuesto(*, user, apoderado_id, data: dict):
    """Atomically edit a guardian identity/contact and existing relationships."""
    from api.v1.access import (
        can_edit_apoderado_persona_contact,
        can_edit_apoderado_persona_identity,
        get_shared_editable_apoderado_relations,
        is_full_access,
    )
    from organizacion.models import ConsejoGrupo
    from unidades.models import AdultoUnidadRol

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    if actor_adulto:
        # Lock the source of the actor's group/unit authority before the
        # permission helper recalculates it below.
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))

    guardian = Apoderado.objects.select_for_update().filter(pk=apoderado_id).first()
    if guardian is None:
        raise PermissionDenied("No tiene permisos para editar este apoderado")
    guardian_person = Persona.objects.select_for_update().get(pk=guardian.persona_id)
    if guardian_person.usuario_id and guardian_person.usuario_id != locked_user.pk:
        locked_user.__class__.objects.select_for_update().get(pk=guardian_person.usuario_id)

    # A Persona may carry several profiles.  Lock every scope-bearing profile
    # separately: nullable FKs must not be joined in a PostgreSQL FOR UPDATE.
    shared_beneficiaries = list(
        Beneficiario.objects.select_for_update().filter(persona_id=guardian_person.pk)
    )
    shared_adultos = list(Adulto.objects.select_for_update().filter(persona_id=guardian_person.pk))
    if shared_adultos:
        adulto_ids = [adulto.pk for adulto in shared_adultos]
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id__in=adulto_ids))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id__in=adulto_ids))
    shared_unit_ids = {beneficiario.unidad_id for beneficiario in shared_beneficiaries if beneficiario.unidad_id}
    if shared_unit_ids:
        list(Unidad.objects.select_for_update().filter(pk__in=shared_unit_ids))
    from catalogos.models import Rama
    shared_rama_ids = set(
        Beneficiario.objects.filter(pk__in=[item.pk for item in shared_beneficiaries])
        .values_list("rama_actual_id", flat=True)
    ) - {None}
    if shared_rama_ids:
        list(Rama.objects.select_for_update().filter(pk__in=shared_rama_ids))
    all_relations = list(
        ApoderadoBeneficiario.objects.select_for_update().filter(apoderado_id=guardian.pk, activo=True)
    )
    beneficiary_ids = {row.beneficiario_id for row in all_relations}
    locked_beneficiaries = {
        row.pk: row for row in Beneficiario.objects.select_for_update().filter(pk__in=beneficiary_ids)
    }
    locked_personas = {
        row.pk: row for row in Persona.objects.select_for_update().filter(
            pk__in=[row.persona_id for row in locked_beneficiaries.values()]
        )
    }
    locked_units = {
        row.pk: row for row in Unidad.objects.select_for_update().filter(
            pk__in=[row.unidad_id for row in locked_beneficiaries.values() if row.unidad_id]
        )
    }
    from catalogos.models import Rama
    linked_rama_ids = {
        row.rama_actual_id for row in locked_beneficiaries.values() if row.rama_actual_id
    }
    if linked_rama_ids:
        list(Rama.objects.select_for_update().filter(pk__in=linked_rama_ids))
    for row in all_relations:
        row.beneficiario = locked_beneficiaries.get(row.beneficiario_id)
        if row.beneficiario:
            row.beneficiario.persona = locked_personas.get(row.beneficiario.persona_id)
            row.beneficiario.unidad = locked_units.get(row.beneficiario.unidad_id)

    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_currently_authorized = bool(
        is_full_access(locked_user)
        or (
            actor_persona
            and actor_persona.estado == EstadoPersona.ACTIVO
            and (
                actor_persona.pk == guardian_person.pk
                or (
                    actor_adulto
                    and actor_adulto.certificado_inhabilidades
                    and actor_adulto.certificado_vigente
                )
            )
        )
    )
    if not actor_currently_authorized and not is_full_access(locked_user):
        raise PermissionDenied("No tiene permisos para editar este apoderado")
    # Avoid using the request user's cached reverse relation after the locks.
    visible = get_shared_editable_apoderado_relations(locked_user, guardian)
    relation_data = data.get("relaciones", [])
    relation_by_id = {row.pk: row for row in all_relations}
    requested_ids = {item["id"] for item in relation_data}
    visible_ids = {row.pk for row in visible}
    if not requested_ids.issubset(visible_ids):
        raise PermissionDenied("No tiene permisos para editar una o mas relaciones")

    persona_data = data.get("persona", {})
    if "portada" in persona_data:
        raise ValidationError({"portada": "Los apoderados no pueden personalizar su portada"})
    identity_fields = {"rut", "nombres", "apellidos", "fecha_nacimiento", "sexo"}
    contact_fields = {"direccion", "telefono", "email", "foto"}
    if "rut" in persona_data and not can_edit_apoderado_persona_identity(locked_user, guardian):
        raise PermissionDenied("No tiene permisos para editar el RUT de este apoderado")
    if persona_data.keys() & identity_fields and not can_edit_apoderado_persona_identity(locked_user, guardian):
        raise PermissionDenied("No tiene permisos para editar la identidad de este apoderado")
    if persona_data.keys() & contact_fields and not can_edit_apoderado_persona_contact(locked_user, guardian):
        raise PermissionDenied("No tiene permisos para editar el contacto de este apoderado")
    if not persona_data and not relation_data:
        raise ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})

    if persona_data:
        if "rut" in persona_data and Persona.objects.filter(rut=persona_data["rut"]).exclude(pk=guardian_person.pk).exists():
            raise DuplicatePersonaIdentityError
        for field, value in persona_data.items():
            setattr(guardian_person, field, value)
        try:
            guardian_person.full_clean()
            guardian_person._history_user = locked_user
            guardian_person.save()
        except IntegrityError as exc:
            if _is_persona_rut_integrity_error(exc):
                raise DuplicatePersonaIdentityError from exc
            raise
        except ValidationError as exc:
            if "email" in getattr(exc, "message_dict", {}):
                raise DuplicatePersonaIdentityError from exc
            raise

    for item in relation_data:
        relation = relation_by_id[item["id"]]
        for field in ("parentesco", "autoriza_salidas_terreno", "fecha_autorizacion"):
            if field in item:
                setattr(relation, field, item[field])
        if relation.autoriza_salidas_terreno and not relation.fecha_autorizacion:
            raise ValidationError({"fecha_autorizacion": "La fecha es obligatoria cuando autoriza salidas"})
        relation.full_clean()
        relation._history_user = locked_user
        relation.save()
    guardian.refresh_from_db()
    return guardian


@transaction.atomic
def edit_beneficiario_compuesto(*, user, beneficiario: Beneficiario, data: dict) -> Beneficiario:
    """Atomically edit the allowed identity/contact/profile fields of a beneficiary.

    Authority is deliberately recomputed after locking the account, actor scope
    rows, target profiles and target unit.  The caller cannot use this service to
    alter status, assignments, relationships, photos or account links.
    """
    from api.v1.access import (
        can_edit_beneficiario,
        can_edit_beneficiario_persona_contact,
        can_edit_beneficiario_persona_identity,
        can_reassign_beneficiario,
    )
    from organizacion.models import ConsejoGrupo, GrupoScout
    from unidades.models import AdultoUnidadRol

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = None
    if actor_persona:
        actor_adulto = Adulto.objects.select_for_update().filter(persona_id=actor_persona.pk).first()
    if actor_adulto:
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))

    # Nullable foreign keys must not be joined in a PostgreSQL FOR UPDATE query.
    target = Beneficiario.objects.select_for_update().get(pk=beneficiario.pk)
    target = Beneficiario.objects.select_related("unidad", "rama_actual").get(pk=target.pk)
    target_persona = Persona.objects.select_for_update().get(pk=target.persona_id)
    if target_persona.usuario_id and target_persona.usuario_id != locked_user.pk:
        locked_user.__class__.objects.select_for_update().get(pk=target_persona.usuario_id)
    # Lock every scope-bearing profile/relation on a shared Persona before the
    # checks.  This includes scopes not represented by the beneficiary itself.
    target_adulto = Adulto.objects.select_for_update().filter(persona_id=target_persona.pk).first()
    if target_adulto:
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=target_adulto.pk))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=target_adulto.pk))
    target_apoderado = Apoderado.objects.select_for_update().filter(persona_id=target_persona.pk).first()
    if target_apoderado:
        relations = list(ApoderadoBeneficiario.objects.select_for_update().filter(apoderado_id=target_apoderado.pk, activo=True))
        related_beneficiaries = list(
            Beneficiario.objects.select_for_update().filter(pk__in={relation.beneficiario_id for relation in relations})
        )
        related_unit_ids = {item.unidad_id for item in related_beneficiaries if item.unidad_id}
    else:
        related_unit_ids = set()

    persona_data = data.get("persona", {})
    beneficiary_data = data.get("beneficiario", {})
    destination = beneficiary_data.get("unidad")
    # Lock every unit participating in this operation exactly once.  In
    # particular, source and destination must be acquired in the same order
    # for both directions of a concurrent reassignment.
    destination_pk = getattr(destination, "pk", None)
    unit_ids = related_unit_ids | {target.unidad_id, destination_pk}
    unit_ids.discard(None)
    locked_units = {
        row.pk: row
        for row in Unidad.objects.select_for_update().select_related("grupo", "rama").filter(
            pk__in=unit_ids
        ).order_by("pk")
    }
    target_unit = locked_units.get(target.unidad_id) if target.unidad_id else None
    if target_unit and target_unit.grupo_id:
        GrupoScout.objects.select_for_update().filter(pk=target_unit.grupo_id).first()
    if destination is not None:
        destination = locked_units.get(destination.pk)
        if destination is None:
            raise ValidationError({"beneficiario": {"unidad": "La unidad no existe."}})
        target.unidad = target_unit
        if not can_reassign_beneficiario(locked_user, target, destination):
            raise PermissionDenied("No tiene permisos para reasignar este beneficiario")
        if destination.estado != EstadoUnidad.ACTIVA:
            raise ValidationError({"beneficiario": {"unidad": "La unidad de destino debe estar activa."}})
        if target.persona.estado != EstadoPersona.ACTIVO and destination.pk != target.unidad_id:
            raise ValidationError({"beneficiario": {"unidad": "El beneficiario debe estar activo."}})
        if destination.pk != target.unidad_id:
            if SubgrupoMiembro.objects.filter(beneficiario_id=target.pk).exists():
                raise ValidationError({"beneficiario": {"unidad": "No se puede cambiar la unidad mientras pertenezca a un subgrupo"}})
            if target.subgrupos_liderados.exists():
                raise ValidationError({"beneficiario": {"unidad": "No se puede cambiar la unidad mientras lidere un subgrupo"}})
        beneficiary_data = beneficiary_data.copy()
        beneficiary_data["unidad"] = destination
        beneficiary_data["rama_actual"] = destination.rama
    persona_data = persona_data.copy()
    if persona_data.pop("restaurar_foto", False):
        persona_data["foto"] = None
    if persona_data.pop("restaurar_portada", False):
        persona_data["portada"] = None
    identity_fields = {"nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo"}
    contact_fields = {"direccion", "telefono", "email", "foto", "portada"}
    # The composed beneficiary surface has a narrower, explicit exception for
    # unit operators.  Do not change the generic Persona endpoint: its RUT
    # policy remains group-wide identity authority only.
    if "rut" in persona_data and not can_edit_beneficiario_persona_identity(locked_user, target):
        raise PermissionDenied("No tiene permisos para editar el RUT de esta persona")
    if persona_data.keys() & identity_fields and not can_edit_beneficiario_persona_identity(locked_user, target):
        raise PermissionDenied("No tiene permisos para editar la identidad de esta persona")
    if persona_data.keys() & contact_fields and not can_edit_beneficiario_persona_contact(locked_user, target):
        raise PermissionDenied("No tiene permisos para editar el contacto de esta persona")
    if beneficiary_data and not can_edit_beneficiario(locked_user, target):
        raise PermissionDenied("No tiene permisos para editar este beneficiario")

    old_foto = target_persona.foto
    old_foto_name = old_foto.name if old_foto else None
    old_portada = target_persona.portada
    old_portada_name = old_portada.name if old_portada else None

    def cleanup_replacements() -> None:
        """Remove only files actually committed by this transaction.

        Django writes uploaded files before the database transaction commits.
        A later model validation can therefore leave an orphan.  Checking
        ``_committed`` avoids deleting a storage object merely because a
        validation failed while the field still held an UploadedFile; the
        name comparison protects the previously persisted object.
        """
        for current, previous_name in (
            (target_persona.foto, old_foto_name),
            (target_persona.portada, old_portada_name),
        ):
            current_name = current.name if current else None
            if (
                current_name
                and current_name != previous_name
                and getattr(current, "_committed", False)
            ):
                try:
                    current.storage.delete(current_name)
                except Exception:  # pragma: no cover - storage failure is non-fatal cleanup
                    logger.warning("No se pudo limpiar el archivo subido %s", current_name, exc_info=True)

    if persona_data:
        new_rut = persona_data.get("rut")
        if new_rut and Persona.objects.filter(rut=new_rut).exclude(pk=target_persona.pk).exists():
            raise DuplicatePersonaRutError
        for field, value in persona_data.items():
            setattr(target_persona, field, value)
        try:
            target_persona.full_clean()
        except ValidationError as exc:
            if "email" in getattr(exc, "message_dict", {}):
                raise DuplicatePersonaIdentityError from exc
            raise
        target_persona._history_user = locked_user
        try:
            target_persona.save()
        except ValidationError as exc:
            if "email" in getattr(exc, "message_dict", {}):
                raise DuplicatePersonaIdentityError from exc
            raise
        except IntegrityError as exc:
            cleanup_replacements()
            if _is_persona_rut_integrity_error(exc):
                raise DuplicatePersonaRutError from exc
            raise
        except Exception:
            cleanup_replacements()
            raise
        new_foto = target_persona.foto
        new_portada = target_persona.portada

    try:
        if "unidad" in beneficiary_data:
            target.unidad = beneficiary_data["unidad"]
            target.rama_actual = beneficiary_data["unidad"].rama
        for field, value in beneficiary_data.items():
            if field not in {"unidad", "rama_actual"}:
                setattr(target, field, value)
        # Revalidate the resulting composition and all profiles sharing identity.
        target.persona = target_persona
        target.full_clean()
        if beneficiary_data:
            target._history_user = locked_user
            target.save()
        if target_adulto:
            target_adulto.persona = target_persona
            target_adulto.full_clean()
        if target_apoderado:
            target_apoderado.persona = target_persona
            target_apoderado.full_clean()
        if persona_data:
            new_foto_name = new_foto.name if new_foto else None
            new_portada_name = new_portada.name if new_portada else None
            if old_foto_name and old_foto_name != new_foto_name:
                transaction.on_commit(lambda: old_foto.storage.delete(old_foto_name))
            if old_portada_name and old_portada_name != new_portada_name:
                transaction.on_commit(lambda: old_portada.storage.delete(old_portada_name))
        return target
    except Exception:
        cleanup_replacements()
        raise


def _is_persona_rut_integrity_error(exc: IntegrityError) -> bool:
    cause = exc.__cause__ or exc
    constraint_name = getattr(getattr(cause, "diag", None), "constraint_name", None)
    if constraint_name is not None:
        return constraint_name == "personas_persona_rut_key"
    return getattr(cause, "sqlite_errorname", None) == "SQLITE_CONSTRAINT_UNIQUE"


@transaction.atomic
def create_beneficiario(*, user, data: dict) -> Beneficiario:
    """Create a beneficiary while serializing capacity checks for its unit."""
    data = data.copy()
    if data.get("unidad"):
        data["unidad"] = Unidad.objects.select_for_update().select_related("rama").get(pk=data["unidad"].pk)
    beneficiario = Beneficiario(**data)
    beneficiario.full_clean()
    beneficiario._history_user = user
    beneficiario.save()
    return beneficiario


@transaction.atomic
def create_beneficiario_con_apoderado(*, user, data: dict) -> tuple[Beneficiario, Apoderado, ApoderadoBeneficiario, list[dict]]:
    """Atomically create the two profiles and their mandatory legal link."""
    # Re-read and lock the authentication row before evaluating privilege
    # flags.  The request's User instance may be stale while another
    # transaction revokes staff/superuser access.
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    unidad = Unidad.objects.select_for_update().select_related("rama").get(pk=data["unidad"].pk)
    if unidad.estado != EstadoUnidad.ACTIVA:
        raise ValidationError({"unidad": "La unidad debe estar activa"})
    from api.v1.access import can_create_beneficiario_alta, is_full_access
    from organizacion.models import ConsejoGrupo
    from unidades.models import AdultoUnidadRol, RolAdultoUnidad

    # Lock every row contributing to the alta scope before deriving it.  Do
    # not use the request user's cached reverse relation: the account/persona
    # association may have changed since authentication.
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = (
        Adulto.objects.select_for_update().filter(persona=actor_persona).first()
        if actor_persona else None
    )
    if actor_adulto is not None:
        consejos = list(
            ConsejoGrupo.objects.select_for_update().filter(responsable_grupo=actor_adulto)
        )
        assignments = list(
            AdultoUnidadRol.objects.select_for_update().filter(adulto=actor_adulto)
        )
    else:
        consejos = []
        assignments = []

    if is_full_access(locked_user):
        eligible_unit_ids = set(
            Unidad.objects.select_for_update().filter(
                estado=EstadoUnidad.ACTIVA,
            ).values_list("id", flat=True)
        )
    elif (
        actor_persona is None
        or actor_persona.estado != EstadoPersona.ACTIVO
        or actor_adulto is None
        or not actor_adulto.certificado_vigente
    ):
        eligible_unit_ids = set()
    else:
        responsible_group_ids = {consejo.grupo_id for consejo in consejos}
        assigned_unit_ids = {
            assignment.unidad_id
            for assignment in assignments
            if assignment.rol in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)
        }
        eligible_unit_ids = set(
            Unidad.objects.select_for_update().filter(
                estado=EstadoUnidad.ACTIVA,
            ).filter(
                Q(grupo_id__in=responsible_group_ids) | Q(pk__in=assigned_unit_ids)
            ).values_list("id", flat=True)
        )

    if not can_create_beneficiario_alta(
        locked_user,
        unidad,
        eligible_unit_ids=eligible_unit_ids,
    ):
        raise ValidationError({"unidad": "No tiene permisos para crear beneficiarios en esta unidad"})
    from organizacion.models import GrupoScout

    grupo = GrupoScout.objects.select_for_update().get(pk=unidad.grupo_id)

    beneficiary_data = data["beneficiario"].copy()
    guardian_data = data["apoderado"].copy()
    if beneficiary_data["rut"] == guardian_data["rut"]:
        raise ValidationError({"rut": "No se pudo completar el alta"})
    if Persona.objects.filter(rut__in=[beneficiary_data["rut"], guardian_data["rut"]]).exists():
        raise ValidationError({"rut": "No se pudo completar el alta"})

    beneficiary_person = Persona(**{key: value for key, value in beneficiary_data.items() if key != "fecha_ingreso"})
    beneficiary_person.estado = EstadoPersona.ACTIVO
    beneficiary_person.full_clean()
    today = timezone.localdate()
    age = today.year - beneficiary_person.fecha_nacimiento.year
    if (today.month, today.day) < (beneficiary_person.fecha_nacimiento.month, beneficiary_person.fecha_nacimiento.day):
        age -= 1
    beneficiary_person._history_user = user
    try:
        beneficiary_person.save()
    except IntegrityError as exc:
        if _is_persona_rut_integrity_error(exc):
            raise DuplicatePersonaRutError from exc
        raise

    guardian_person = Persona(**guardian_data)
    guardian_person.estado = EstadoPersona.ACTIVO
    guardian_person.full_clean()
    guardian_person._history_user = user
    try:
        guardian_person.save()
    except IntegrityError as exc:
        if _is_persona_rut_integrity_error(exc):
            raise DuplicatePersonaRutError from exc
        raise

    beneficiary = Beneficiario(
        persona=beneficiary_person,
        unidad=unidad,
        rama_actual=unidad.rama,
        fecha_ingreso=beneficiary_data["fecha_ingreso"],
    )
    beneficiary.full_clean()
    beneficiary._history_user = user
    beneficiary.save()

    guardian = Apoderado(persona=guardian_person)
    guardian.full_clean()
    guardian._history_user = user
    guardian.save()

    relation = ApoderadoBeneficiario(
        apoderado=guardian,
        beneficiario=beneficiary,
        parentesco=data["parentesco"],
        autoriza_salidas_terreno=data.get("autoriza_salidas_terreno", False),
        fecha_autorizacion=data.get("fecha_autorizacion"),
    )
    relation.full_clean()
    relation._history_user = user
    relation.save()

    grupo._history_user = user
    grupo.recalcular_minimo_miembros()
    warnings = []
    if not unidad.rama.edad_minima <= age <= unidad.rama.edad_maxima:
        warnings.append({"code": "EDAD_FUERA_RAMA", "message": "La edad no corresponde a la rama de la unidad"})
    return beneficiary, guardian, relation, warnings


@transaction.atomic
def create_beneficiario_con_apoderado_existente(*, user, data: dict):
    """Create a beneficiary and link an already existing eligible guardian.

    The guardian and its Persona are locked and never modified.  Authorization
    is deliberately repeated after locking all records that can affect scope.
    """
    from api.v1.access import is_full_access
    from organizacion.models import ConsejoGrupo, GrupoScout
    from unidades.models import AdultoUnidadRol, RolAdultoUnidad

    # Privilege flags must come from the locked, current database row rather
    # than the possibly stale request user.
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()
    guardian = Apoderado.objects.select_for_update().get(pk=data["apoderado"].pk)
    guardian_person = Persona.objects.select_for_update().get(pk=guardian.persona_id)
    unidad = Unidad.objects.select_for_update().select_related("rama").get(pk=data["unidad"].pk)
    grupo = GrupoScout.objects.select_for_update().get(pk=unidad.grupo_id)

    # Lock the actor and every row that contributes to operational authority
    # before deriving the scope used below.  This is intentionally not the
    # broad read-scope helper: guardian ownership is never an alta authority.
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = None
    consejos = ConsejoGrupo.objects.none()
    assignments = AdultoUnidadRol.objects.none()
    if actor_persona is not None:
        actor_adulto = Adulto.objects.select_for_update().select_related("persona").filter(persona=actor_persona).first()
    if actor_adulto is not None:
        consejos = ConsejoGrupo.objects.select_for_update().filter(responsable_grupo=actor_adulto)
        # Lock every assignment row first; only then derive the two roles that
        # grant alta authority.  A concurrent COLABORADOR -> ASISTENTE change
        # must not race this authorization decision.
        all_assignments = list(AdultoUnidadRol.objects.select_for_update().filter(adulto=actor_adulto))
        assignments = [
            assignment for assignment in all_assignments
            if assignment.rol in [RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE]
        ]

    if is_full_access(locked_user):
        scope_unit_ids = set(
            Unidad.objects.select_for_update().filter(grupo_id=unidad.grupo_id).values_list("id", flat=True)
        )
    else:
        if (
            actor_persona is None
            or actor_adulto is None
            or actor_persona.estado != EstadoPersona.ACTIVO
            or not actor_adulto.certificado_vigente
        ):
            raise ValidationError({"unidad": "No tiene permisos para crear beneficiarios en esta unidad"})
        scope_group_ids = set(consejos.values_list("grupo_id", flat=True))
        assigned_ids = {assignment.unidad_id for assignment in assignments}
        scope_unit_ids = set(
            Unidad.objects.select_for_update().filter(
                estado=EstadoUnidad.ACTIVA,
            ).filter(Q(grupo_id__in=scope_group_ids) | Q(pk__in=assigned_ids)).values_list("id", flat=True)
        )

    if unidad.estado != EstadoUnidad.ACTIVA or unidad.id not in scope_unit_ids:
        raise ValidationError({"unidad": "No tiene permisos para crear beneficiarios en esta unidad"})
    # Guardian eligibility is global: an active adult guardian may be selected
    # even when its current beneficiaries belong to another unit or group.
    if not guardian.activo or guardian_person.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"apoderado": "El apoderado no está disponible"})
    try:
        guardian.full_clean()
    except ValidationError as exc:
        raise ValidationError({"apoderado": "El apoderado no está disponible"}) from exc

    beneficiary_data = data["beneficiario"].copy()
    if Persona.objects.filter(rut=beneficiary_data["rut"]).exists():
        raise DuplicatePersonaRutError

    beneficiary_person = Persona(**{key: value for key, value in beneficiary_data.items() if key != "fecha_ingreso"})
    beneficiary_person.estado = EstadoPersona.ACTIVO
    beneficiary_person.full_clean()
    beneficiary_person._history_user = user
    try:
        beneficiary_person.save()
    except IntegrityError as exc:
        if _is_persona_rut_integrity_error(exc):
            raise DuplicatePersonaRutError from exc
        raise

    beneficiary = Beneficiario(
        persona=beneficiary_person,
        unidad=unidad,
        rama_actual=unidad.rama,
        fecha_ingreso=beneficiary_data["fecha_ingreso"],
    )
    beneficiary.full_clean()
    beneficiary._history_user = user
    beneficiary.save()

    relation = ApoderadoBeneficiario(
        apoderado=guardian,
        beneficiario=beneficiary,
        parentesco=data["parentesco"],
        autoriza_salidas_terreno=data.get("autoriza_salidas_terreno", False),
        fecha_autorizacion=data.get("fecha_autorizacion"),
    )
    relation.full_clean()
    relation._history_user = user
    relation.save()

    grupo._history_user = user
    grupo.recalcular_minimo_miembros()
    today = timezone.localdate()
    age = today.year - beneficiary_person.fecha_nacimiento.year
    if (today.month, today.day) < (beneficiary_person.fecha_nacimiento.month, beneficiary_person.fecha_nacimiento.day):
        age -= 1
    warnings = []
    if not unidad.rama.edad_minima <= age <= unidad.rama.edad_maxima:
        warnings.append({"code": "EDAD_FUERA_RAMA", "message": "La edad no corresponde a la rama de la unidad"})
    return beneficiary, guardian, relation, warnings


@transaction.atomic
def create_apoderado_con_beneficiarios(*, user, data: dict):
    """Create one guardian and all of its authorized links atomically.

    Unlike beneficiary altas this operation does not touch capacity or group
    counters.  All scope-bearing rows are locked separately because
    ``Beneficiario.unidad`` is nullable and PostgreSQL cannot safely lock an
    outer-joined relation with ``FOR UPDATE``.
    """
    from api.v1.access import is_full_access
    from organizacion.models import ConsejoGrupo
    from unidades.models import AdultoUnidadRol, RolAdultoUnidad

    # Lock the authentication row too: account/persona relation changes must
    # not race the authority decision made below.
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = (
        Adulto.objects.select_for_update().filter(persona=actor_persona).first()
        if actor_persona else None
    )
    if actor_adulto:
        locked_consejos = list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo=actor_adulto))
        assignments = list(AdultoUnidadRol.objects.select_for_update().filter(adulto=actor_adulto))
    else:
        assignments = []

    target_ids = [item["beneficiario"] for item in data["relaciones"]]
    # Relation creation participates in the same lifecycle serialization as
    # beneficiary deactivation. Acquire all beneficiary advisory locks before
    # locking any target rows, in deterministic order.
    for target_id in sorted(set(target_ids)):
        lock_beneficiary_lifecycle(target_id)
    locked_targets = {
        target.pk: target
        for target in Beneficiario.objects.select_for_update(of=("self",)).filter(pk__in=target_ids)
    }
    locked_personas = {
        persona.pk: persona
        for persona in Persona.objects.select_for_update().filter(
            pk__in=[target.persona_id for target in locked_targets.values()]
        )
    }
    locked_units = {
        unit.pk: unit
        for unit in Unidad.objects.select_for_update().filter(
            pk__in=[target.unidad_id for target in locked_targets.values() if target.unidad_id]
        )
    }

    if is_full_access(locked_user):
        authorized_ids = set(
            Beneficiario.objects.filter(
                pk__in=locked_targets,
                persona__estado=EstadoPersona.ACTIVO,
                unidad__estado=EstadoUnidad.ACTIVA,
            ).values_list("pk", flat=True)
        )
    else:
        if (
            not actor_persona or actor_persona.estado != EstadoPersona.ACTIVO
            or not actor_adulto or not actor_adulto.certificado_vigente
        ):
            raise ValidationError({"relaciones": "No tiene permisos para crear este apoderado"})
        group_ids = {consejo.grupo_id for consejo in locked_consejos}
        assigned_ids = {
            assignment.unidad_id for assignment in assignments
            if assignment.rol in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)
        }
        authorized_ids = {
            target_id for target_id, target in locked_targets.items()
            if target.persona_id in locked_personas
            and locked_personas[target.persona_id].estado == EstadoPersona.ACTIVO
            and target.unidad_id in locked_units
            and locked_units[target.unidad_id].estado == EstadoUnidad.ACTIVA
            and (locked_units[target.unidad_id].grupo_id in group_ids or target.unidad_id in assigned_ids)
        }
    if set(target_ids) != authorized_ids:
        raise ValidationError({"relaciones": "Uno o más beneficiarios no están disponibles"})

    guardian_data = data["apoderado"]
    guardian_person = Persona(**guardian_data)
    guardian_person.estado = EstadoPersona.ACTIVO
    if Persona.objects.filter(rut=guardian_person.rut).exists():
        raise DuplicatePersonaRutError
    guardian_person.full_clean()
    guardian_person._history_user = user
    try:
        guardian_person.save()
    except IntegrityError as exc:
        if _is_persona_rut_integrity_error(exc):
            raise DuplicatePersonaRutError from exc
        raise

    guardian = Apoderado(persona=guardian_person)
    guardian.full_clean()
    guardian._history_user = user
    guardian.save()
    relations = []
    for item in data["relaciones"]:
        relation = ApoderadoBeneficiario(
            apoderado=guardian,
            beneficiario=locked_targets[item["beneficiario"]],
            parentesco=item["parentesco"],
            autoriza_salidas_terreno=item.get("autoriza_salidas_terreno", False),
            fecha_autorizacion=item.get("fecha_autorizacion"),
        )
        relation.full_clean()
        relation._history_user = user
        relation.save()
        relations.append(relation)
    return guardian, relations


@transaction.atomic
def renew_adulto_certificate(*, user, adulto: Adulto, data: dict) -> Adulto:
    """Replace an adult certificate and delete the superseded file after commit."""
    adulto = Adulto.objects.select_for_update().select_related("persona").get(pk=adulto.pk)
    previous_file = adulto.certificado_inhabilidades
    previous_name = previous_file.name if previous_file else None

    adulto.certificado_inhabilidades = data["certificado_inhabilidades"]
    adulto.certificado_vigencia_hasta = data["certificado_vigencia_hasta"]
    adulto.full_clean()
    adulto._history_user = user
    adulto.save()

    if previous_name and previous_name != adulto.certificado_inhabilidades.name:
        storage = previous_file.storage
        transaction.on_commit(lambda: storage.delete(previous_name))
    return adulto


@transaction.atomic
def update_adulto_profile(*, user, adulto: Adulto, data: dict) -> Adulto:
    """Edit adult operational profile fields with a row lock and history."""
    from api.v1.access import can_manage_adulto_team, get_editable_principal_roles

    adulto = Adulto.objects.select_for_update().select_related("persona").get(pk=adulto.pk)
    # Authorization is revalidated under the lock so a concurrent assignment
    # change cannot leave a stale capability authorized by the request view.
    if not can_manage_adulto_team(user, adulto):
        raise PermissionDenied("No tiene permisos para editar adultos")
    requested_role = data.get("rol_principal")
    if requested_role and requested_role not in get_editable_principal_roles(user, adulto):
        raise PermissionDenied("No tiene permisos para asignar este perfil")
    for field, value in data.items():
        setattr(adulto, field, value)
    adulto.full_clean()
    adulto._history_user = user
    adulto.save()
    return adulto


@transaction.atomic
def edit_adulto_compuesto(*, user, adulto: Adulto, data: dict) -> Adulto:
    """Apply profile data, a new unit role and existing assignment cargos atomically."""
    from api.v1.access import (
        can_edit_persona_contact,
        can_edit_persona_identity,
        can_manage_adult_assignments,
        can_manage_adulto_team,
        can_manage_group_data,
        get_editable_principal_roles,
        get_editable_unidad_ids,
        is_full_access,
    )
    from organizacion.models import ConsejoGrupo, GrupoScout

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    target = Adulto.objects.select_for_update().get(pk=adulto.pk)
    target_persona = Persona.objects.select_for_update().get(pk=target.persona_id)
    target_assignments = list(
        AdultoUnidadRol.objects.select_for_update().filter(adulto_id=target.pk).order_by("pk")
    )
    list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=target.pk))
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    if actor_adulto:
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))

    persona_data = data.get("persona", {})
    adult_data = data.get("adulto", {})
    persona_data = persona_data.copy()
    if persona_data.pop("restaurar_foto", False):
        persona_data["foto"] = None
    if persona_data.pop("restaurar_portada", False):
        persona_data["portada"] = None
    assignment_data = data.get("asignacion")
    existing_assignment_data = data.get("asignaciones", [])
    handoff_data = data.get("relevo")
    if "nombre_social" in persona_data and target.rol_principal not in {"DIRIGENTE", "GUIADORA"}:
        raise PermissionDenied("El nombre social no puede modificarse para este perfil")
    identity_fields = {"rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo"}
    contact_fields = {"direccion", "telefono", "email", "foto", "portada"}
    if persona_data.keys() & identity_fields and not can_edit_persona_identity(locked_user, target_persona):
        raise PermissionDenied("No tiene permisos para editar la identidad de esta persona")
    if persona_data.keys() & contact_fields and not can_edit_persona_contact(locked_user, target_persona):
        raise PermissionDenied("No tiene permisos para editar el contacto de esta persona")
    if adult_data and not can_manage_adulto_team(locked_user, target):
        raise PermissionDenied("No tiene permisos para editar adultos")
    if adult_data.get("rol_principal") not in (None, *get_editable_principal_roles(locked_user, target)):
        raise PermissionDenied("No tiene permisos para asignar este perfil")
    if assignment_data and existing_assignment_data:
        raise ValidationError({"asignacion": "No combine asignacion con asignaciones."})
    if existing_assignment_data:
        assignments_by_id = {assignment.pk: assignment for assignment in target_assignments}
        editable_unit_ids = set(get_editable_unidad_ids(locked_user))
        for requested in existing_assignment_data:
            if not can_manage_adult_assignments(locked_user, target):
                raise PermissionDenied("No tiene permisos para editar cargos de adultos")
            assignment = assignments_by_id.get(requested["id"])
            if assignment is None:
                raise ValidationError({"asignaciones": "La asignación no pertenece al adulto."})
        requested_unit_ids = {assignments_by_id[item["id"]].unidad_id for item in existing_assignment_data}
        if assignment_data:
            requested_unit_ids.add(assignment_data["unidad"].pk)
        locked_units = {
            unit.pk: unit
            for unit in Unidad.objects.select_for_update().select_related("grupo", "rama").filter(
                pk__in=requested_unit_ids
            ).order_by("pk")
        }
        for requested in existing_assignment_data:
            assignment = assignments_by_id[requested["id"]]
            assignment_unit = locked_units[assignment.unidad_id]
            if assignment_unit.estado != EstadoUnidad.ACTIVA:
                raise PermissionDenied("No tiene permisos para editar una asignación inactiva")
            if (
                not is_full_access(locked_user)
                and assignment_unit.pk not in editable_unit_ids
                and not can_manage_group_data(locked_user, assignment_unit.grupo_id)
            ):
                raise PermissionDenied("No tiene permisos para editar esta asignación")
            if not can_manage_group_data(locked_user, assignment_unit.grupo_id):
                raise PermissionDenied("No tiene permisos para editar esta asignación")
    elif assignment_data:
        requested_unit_ids = {row.unidad_id for row in target_assignments}
        requested_unit_ids.add(assignment_data["unidad"].pk)
        locked_units = {
            unit.pk: unit
            for unit in Unidad.objects.select_for_update().select_related("grupo", "rama").filter(
                pk__in=requested_unit_ids
            ).order_by("pk")
        }
        for source_assignment in target_assignments:
            source_unit = locked_units[source_assignment.unidad_id]
            if not can_manage_group_data(locked_user, source_unit.grupo_id):
                raise PermissionDenied("No tiene permisos sobre la unidad de origen")
    else:
        locked_units = {}

    new_file = None
    old_file = target_persona.foto
    old_name = old_file.name if old_file else None
    new_portada = None
    old_portada = target_persona.portada
    old_portada_name = old_portada.name if old_portada else None
    try:
        for field, value in persona_data.items():
            setattr(target_persona, field, value)
        if persona_data:
            target_persona.full_clean()
            target_persona._history_user = locked_user
            target_persona.save()
            new_file = target_persona.foto
            new_portada = target_persona.portada
        target.persona = target_persona

        for field, value in adult_data.items():
            setattr(target, field, value)
        if adult_data:
            target.full_clean()
            target._history_user = locked_user
            target.save()

        if assignment_data:
            unidad = locked_units[assignment_data["unidad"].pk]
            grupo = GrupoScout.objects.select_for_update().get(pk=unidad.grupo_id)
            existing = list(AdultoUnidadRol.objects.select_for_update().filter(unidad_id=unidad.pk))
            existing_assignment = target_assignments[0] if target_assignments else None
            source_group_ids = {
                locked_units[row.unidad_id].grupo_id
                for row in target_assignments
            }
            if unidad.estado != EstadoUnidad.ACTIVA:
                raise PermissionDenied("No tiene permisos para asignar adultos en una unidad inactiva")
            if not can_manage_group_data(locked_user, unidad.grupo_id):
                raise PermissionDenied("No tiene permisos para asignar adultos en esta unidad")
            if not is_full_access(locked_user) and not AdultoUnidadRol.objects.filter(
                adulto_id=target.pk, unidad__grupo_id=unidad.grupo_id
            ).exists() and existing_assignment is None:
                raise PermissionDenied("El adulto debe estar vinculado de forma segura al grupo.")
            if existing_assignment is None:
                if any(row.adulto_id == target.pk for row in existing):
                    raise ValidationError({"asignacion": "El adulto ya tiene una asignacion en esta unidad."})
                asignacion = AdultoUnidadRol(unidad=unidad, adulto=target, rol=assignment_data["rol"])
            else:
                if any(row.pk != existing_assignment.pk and row.adulto_id == target.pk for row in existing):
                    raise ValidationError({"asignacion": "El adulto tiene asignaciones duplicadas; corrija los datos."})
                if assignment_data["rol"] == RolAdultoUnidad.RESPONSABLE and any(
                    row.pk != existing_assignment.pk and row.rol == RolAdultoUnidad.RESPONSABLE
                    for row in existing
                ):
                    raise ValidationError({"asignacion": "La unidad ya tiene una persona responsable."})
                asignacion = existing_assignment
                asignacion.unidad = unidad
                asignacion.rol = assignment_data["rol"]
            asignacion.full_clean()
            asignacion._history_user = locked_user
            try:
                asignacion.save()
            except IntegrityError as exc:
                raise ValidationError({"asignacion": "No fue posible crear la asignacion."}) from exc
            for group_id in {grupo.pk, *source_group_ids}:
                GrupoScout.objects.get(pk=group_id).recalcular_minimo_miembros()

        if existing_assignment_data:
            assignments_by_id = {assignment.pk: assignment for assignment in target_assignments}
            touched_groups = set()
            for requested in existing_assignment_data:
                assignment = assignments_by_id[requested["id"]]
                assignment.rol = requested["rol"]
                assignment.adulto = target
                assignment.unidad = locked_units[assignment.unidad_id]
                assignment.full_clean()
                assignment._history_user = locked_user
                assignment.save()
                touched_groups.add(assignment.unidad.grupo_id)
            for group_id in touched_groups:
                GrupoScout.objects.get(pk=group_id).recalcular_minimo_miembros()

        if handoff_data:
            # Keep the canonical command in unidades: structural forms and
            # this composed editor therefore share locks, authorization and
            # the optimistic confirmation contract.
            from unidades.services import relevar_responsable_unidad

            relevar_responsable_unidad(
                user=locked_user,
                unidad=handoff_data["unidad"],
                nuevo_adulto=target,
                responsable_actual_id=handoff_data.get("responsable_actual_adulto_id"),
                confirmar=handoff_data["confirmar"],
            )

        new_name = new_file.name if new_file else None
        new_portada_name = new_portada.name if new_portada else None
        if old_name and old_name != new_name:
            transaction.on_commit(lambda: old_file.storage.delete(old_name))
        if old_portada_name and old_portada_name != new_portada_name:
            transaction.on_commit(lambda: old_portada.storage.delete(old_portada_name))
    except Exception:
        rollback_file = target_persona.foto
        if rollback_file and rollback_file.name != old_name and rollback_file.name:
            rollback_file.storage.delete(rollback_file.name)
        if new_portada and new_portada.name != old_portada_name and new_portada.name:
            new_portada.storage.delete(new_portada.name)
        raise
    return Adulto.objects.select_related("persona").get(pk=target.pk)


@transaction.atomic
def reassign_beneficiario(*, user, beneficiario: Beneficiario, data: dict) -> Beneficiario:
    """Update a beneficiary assignment under the lifecycle lock protocol."""
    from api.v1.access import can_reassign_beneficiario
    from organizacion.models import GrupoScout

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()
    lock_beneficiary_lifecycle(beneficiario.pk)

    source_unit_id = Beneficiario.objects.filter(pk=beneficiario.pk).values_list(
        "unidad_id", flat=True
    ).get()
    destination_id = data["unidad"].pk
    subgroup_ids = set(
        SubgrupoMiembro.objects.filter(beneficiario_id=beneficiario.pk)
        .values_list("subgrupo_id", flat=True)
    ) | set(
        Subgrupo.objects.filter(lider_juvenil_id=beneficiario.pk)
        .values_list("pk", flat=True)
    )
    # Same order as deactivation and subgroup membership commands:
    # advisory beneficiary -> subgroups -> units -> memberships -> beneficiary.
    list(
        Subgrupo.objects.select_for_update().filter(pk__in=sorted(subgroup_ids)).order_by("pk")
    )
    unit_ids = {source_unit_id, destination_id} - {None}
    locked_units = {
        item.pk: item
        for item in Unidad.objects.select_for_update().select_related("grupo", "rama")
        .filter(pk__in=sorted(unit_ids)).order_by("pk")
    }
    memberships = list(
        SubgrupoMiembro.objects.select_for_update()
        .filter(beneficiario_id=beneficiario.pk).order_by("pk")
    )
    beneficiario = Beneficiario.objects.select_for_update(of=("self",)).get(pk=beneficiario.pk)
    beneficiario.persona = Persona.objects.select_for_update().get(pk=beneficiario.persona_id)
    if source_unit_id not in locked_units or destination_id not in locked_units:
        raise ValidationError({"unidad": "La unidad de origen o destino ya no existe."})
    source_unit = locked_units[source_unit_id]
    destination = locked_units[destination_id]
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    if actor_persona:
        actor_adulto = Adulto.objects.select_for_update().filter(persona_id=actor_persona.pk).first()
        if actor_adulto:
            list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))
            from organizacion.models import ConsejoGrupo
            list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
    if not beneficiario.activo or beneficiario.persona.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"beneficiario": "El beneficiario debe estar activo."})
    if not can_reassign_beneficiario(locked_user, beneficiario, destination):
        raise PermissionDenied("No tiene permisos para reasignar este beneficiario")
    if beneficiario.unidad_id != destination.id and memberships:
        raise ValidationError({"unidad": "No se puede cambiar la unidad mientras el beneficiario pertenezca a un subgrupo"})
    if beneficiario.unidad_id != destination.id and Subgrupo.objects.filter(
        lider_juvenil_id=beneficiario.pk
    ).exists():
        raise ValidationError({"unidad": "No se puede cambiar la unidad mientras el beneficiario lidere un subgrupo"})

    if (
        beneficiario.unidad_id != destination.id
        and beneficiario.persona.estado == "ACTIVO"
        and destination.cupo_maximo is not None
        and Beneficiario.objects.select_for_update().filter(unidad=destination, persona__estado="ACTIVO").count()
        >= destination.cupo_maximo
    ):
        raise ValidationError({"unidad": "La unidad de destino no tiene cupos disponibles."})

    beneficiario.rama_actual = data["rama_actual"]
    beneficiario.unidad = destination
    beneficiario.full_clean()
    beneficiario._history_user = user
    beneficiario.save()
    for group_id in {source_unit.grupo_id, destination.grupo_id}:
        GrupoScout.objects.get(pk=group_id).recalcular_minimo_miembros()
    return beneficiario


@transaction.atomic
def create_apoderado_beneficiario(*, user, data: dict) -> ApoderadoBeneficiario:
    """Associate an existing guardian and beneficiary in an authorized scope."""
    from api.v1.access import can_manage_apoderado_beneficiario
    # ``Beneficiario.unidad`` is nullable. PostgreSQL rejects FOR UPDATE over
    # the nullable side of that outer join, so lock each scope-bearing row
    # separately and attach the locked objects to the instances used below.
    lock_beneficiary_lifecycle_graph()
    lock_beneficiary_lifecycle(data["beneficiario"].pk)
    guardian = Apoderado.objects.select_for_update(of=("self",)).get(pk=data["apoderado"].pk)
    guardian.persona = Persona.objects.select_for_update().get(pk=guardian.persona_id)
    beneficiary = Beneficiario.objects.select_for_update(of=("self",)).get(pk=data["beneficiario"].pk)
    beneficiary.persona = Persona.objects.select_for_update().get(pk=beneficiary.persona_id)
    if beneficiary.unidad_id:
        beneficiary.unidad = Unidad.objects.select_for_update().get(pk=beneficiary.unidad_id)
    # Both scope-bearing records are locked before looking up the relation.
    # This serializes concurrent attempts for the same guardian/beneficiary
    # pair and lets an inactive relation be reactivated rather than rejected
    # by pre-service uniqueness validation.
    relation = ApoderadoBeneficiario.objects.select_for_update().filter(
        apoderado_id=guardian.pk,
        beneficiario_id=beneficiary.pk,
    ).first()
    if not can_manage_apoderado_beneficiario(user, beneficiary):
        raise PermissionDenied("No tiene permisos para gestionar esta relacion")
    if (not guardian.activo or guardian.persona.estado != EstadoPersona.ACTIVO
            or not beneficiary.activo or beneficiary.persona.estado != EstadoPersona.ACTIVO):
        raise ValidationError("El apoderado y el beneficiario deben estar activos")
    if relation and relation.activo:
        raise ValidationError({"apoderado": "La relacion ya existe"})
    if relation:
        relation.activo = True
        relation.fecha_baja = None
        relation.motivo_baja = ""
        relation.baja_por = None
        for field in ("parentesco", "autoriza_salidas_terreno", "fecha_autorizacion"):
            if field in data:
                setattr(relation, field, data[field])
    else:
        relation = ApoderadoBeneficiario(
            apoderado=guardian,
            beneficiario=beneficiary,
            parentesco=data["parentesco"],
            autoriza_salidas_terreno=data.get("autoriza_salidas_terreno", False),
            fecha_autorizacion=data.get("fecha_autorizacion"),
        )
    relation.full_clean()
    relation._history_user = user
    relation.save()
    return relation


@transaction.atomic
def deactivate_apoderado_beneficiario(*, user, relation_id: int, motivo_baja: str) -> ApoderadoBeneficiario:
    """Logically remove a link while preserving both sides of the relationship.

    The participant rows and every relationship row touching either participant
    are locked before the active counts are evaluated.  This makes the
    validation a re-check under the transaction lock rather than a decision
    based on a stale queryset.
    """
    from api.v1.access import is_full_access
    from organizacion.models import ConsejoGrupo

    # The request user and its reverse relations may be stale by the time this
    # service runs.  Lock and reload the complete authorization inputs before
    # making any decision.
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()

    # Read the immutable endpoint first, then enter the shared lifecycle lock
    # protocol: beneficiary advisory lock -> guardian -> beneficiary. This is
    # compatible with both relation creation and beneficiary deactivation.
    relation = ApoderadoBeneficiario.objects.get(pk=relation_id)
    lock_beneficiary_lifecycle(relation.beneficiario_id)
    guardian = Apoderado.objects.select_for_update(of=("self",)).get(pk=relation.apoderado_id)
    guardian.persona = Persona.objects.select_for_update().get(pk=guardian.persona_id)
    beneficiary = Beneficiario.objects.select_for_update(of=("self",)).get(pk=relation.beneficiario_id)
    beneficiary.persona = Persona.objects.select_for_update().get(pk=beneficiary.persona_id)
    if beneficiary.unidad_id:
        beneficiary.unidad = Unidad.objects.select_for_update().get(pk=beneficiary.unidad_id)

    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = (
        Adulto.objects.select_for_update().filter(persona_id=actor_persona.pk).first()
        if actor_persona else None
    )
    if actor_adulto:
        responsible_groups = list(
            ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk)
        )
        actor_assignments = list(
            AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk)
        )
    else:
        responsible_groups = []
        actor_assignments = []

    # Re-lock the target relation and all links on either side.  The latter is
    # essential: another transaction may otherwise add/remove a sibling link
    # between the initial read and the count below.
    relation = ApoderadoBeneficiario.objects.select_for_update().get(pk=relation_id)
    related_relations = list(
        ApoderadoBeneficiario.objects.select_for_update().filter(
            Q(beneficiario_id=beneficiary.pk) | Q(apoderado_id=guardian.pk)
        )
    )
    relation.beneficiario = beneficiary
    relation.apoderado = guardian
    if not relation.activo:
        raise ValidationError("La relacion ya está dada de baja")
    if is_full_access(locked_user):
        authorized = True
    else:
        responsible_group_ids = {item.grupo_id for item in responsible_groups}
        editable_unit_ids = {
            item.unidad_id for item in actor_assignments
            if item.rol in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)
        }
        authorized = bool(
            actor_persona
            and actor_persona.estado == EstadoPersona.ACTIVO
            and actor_adulto
            and actor_adulto.certificado_vigente
            and beneficiary.unidad
            and beneficiary.unidad.estado == EstadoUnidad.ACTIVA
            and beneficiary.persona.estado == EstadoPersona.ACTIVO
            and (
                beneficiary.unidad.grupo_id in responsible_group_ids
                or beneficiary.unidad_id in editable_unit_ids
            )
        )
    if not authorized:
        raise PermissionDenied("No tiene permisos para dar de baja esta relacion")
    if not motivo_baja or not motivo_baja.strip():
        raise ValidationError({"motivo_baja": "El motivo de baja no puede estar vacío"})
    active_beneficiary_links = sum(
        item.activo and item.beneficiario_id == beneficiary.pk for item in related_relations
    )
    active_guardian_links = sum(
        item.activo and item.apoderado_id == guardian.pk for item in related_relations
    )
    if active_beneficiary_links <= 1:
        raise ValidationError({"relacion": "No se puede dar de baja al ultimo apoderado activo"})
    if active_guardian_links <= 1:
        raise ValidationError({"relacion": "No se puede dar de baja al ultimo beneficiario activo del apoderado"})
    relation.activo = False
    relation.fecha_baja = timezone.now()
    relation.motivo_baja = motivo_baja.strip()
    relation.baja_por = user
    relation.full_clean()
    relation._history_user = user
    relation.save()
    return relation


@transaction.atomic
def deactivate_adulto(*, user, adulto_id: int, motivo_baja: str) -> Adulto:
    """Retire only the adult operational profile, retaining its assignment.

    The unit role is historical/structural data and is intentionally left in
    place.  It no longer grants authority because access helpers require an
    active Adulto.  Responsibility hand-offs are explicit commands, never an
    implicit side effect of retirement.
    """
    from api.v1.access import can_deactivate_adulto
    from organizacion.models import ConsejoGrupo, GrupoScout

    reason = (motivo_baja or "").strip()
    if not reason:
        raise ValidationError({"motivo_baja": "El motivo de baja no puede estar vacío"})

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    target = Adulto.objects.select_for_update().get(pk=adulto_id)
    Persona.objects.select_for_update().get(pk=target.persona_id)
    assignments = list(
        AdultoUnidadRol.objects.select_for_update().filter(adulto_id=target.pk)
        .select_related("unidad").order_by("pk")
    )
    unit_ids = sorted({assignment.unidad_id for assignment in assignments})
    units = {
        unit.pk: unit for unit in Unidad.objects.select_for_update().filter(pk__in=unit_ids).order_by("pk")
    }
    group_ids = sorted({unit.grupo_id for unit in units.values()})
    groups = {
        group.pk: group for group in GrupoScout.objects.select_for_update().filter(pk__in=group_ids).order_by("pk")
    }
    councils = list(
        ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=target.pk).order_by("pk")
    )

    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    if actor_adulto:
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk).order_by("pk"))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk).order_by("pk"))

    if not target.activo:
        raise ValidationError({"adulto": "El adulto ya se encuentra inactivo"})
    if not can_deactivate_adulto(locked_user, target):
        raise PermissionDenied("No tiene permisos para dar de baja este adulto")
    responsible_units = [assignment.unidad.nombre for assignment in assignments if assignment.rol == RolAdultoUnidad.RESPONSABLE]
    if responsible_units:
        raise ValidationError({
            "adulto": "Debe realizar el relevo de responsable antes de dar de baja al adulto",
        })
    if councils:
        raise ValidationError({
            "adulto": "Debe resolver el cargo de responsable de grupo antes de dar de baja al adulto",
        })

    target.activo = False
    target.fecha_baja = timezone.now()
    target.motivo_baja = reason
    target.baja_por = locked_user
    target.full_clean()
    target._history_user = locked_user
    target.save()
    for group in groups.values():
        group._history_user = locked_user
        group.recalcular_minimo_miembros()
    return target


@transaction.atomic
def reactivate_adulto(*, user, adulto_id: int, motivo_reactivacion: str) -> Adulto:
    """Reactivate only an adult lifecycle, retaining its unit assignment and role."""
    from api.v1.access import can_reactivate_adulto
    from organizacion.models import ConsejoGrupo, GrupoScout

    reason = (motivo_reactivacion or "").strip()
    if not reason:
        raise ValidationError({"motivo_reactivacion": "El motivo de reactivación no puede estar vacío"})

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    target = Adulto.objects.select_for_update().get(pk=adulto_id)
    target.persona = Persona.objects.select_for_update().get(pk=target.persona_id)
    assignments = list(
        AdultoUnidadRol.objects.select_for_update().filter(adulto_id=target.pk)
        .select_related("unidad").order_by("pk")
    )
    unit_ids = sorted({assignment.unidad_id for assignment in assignments})
    units = {
        unit.pk: unit for unit in Unidad.objects.select_for_update().filter(pk__in=unit_ids).order_by("pk")
    }
    group_ids = sorted({unit.grupo_id for unit in units.values()})
    groups = {
        group.pk: group for group in GrupoScout.objects.select_for_update().filter(pk__in=group_ids).order_by("pk")
    }
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    if actor_adulto:
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk).order_by("pk"))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk).order_by("pk"))

    if target.activo:
        raise ValidationError({"adulto": "El adulto ya se encuentra activo"})
    if not assignments:
        raise ValidationError({"adulto": "El adulto no tiene una asignación recuperable"})
    if any(unit.estado != EstadoUnidad.ACTIVA for unit in units.values()):
        raise ValidationError({"unidad": "La unidad asignada debe estar activa para reactivar al adulto"})
    if not target.certificado_vigente:
        raise ValidationError({"certificado_inhabilidades": "El adulto requiere un certificado vigente para reactivarse"})
    if not can_reactivate_adulto(locked_user, target):
        raise PermissionDenied("No tiene permisos para reactivar este adulto")

    # ``full_clean`` restores the standard adult invariants, including a valid
    # certificate when present, before operational authority is recovered.
    target.activo = True
    target.fecha_baja = None
    target.motivo_baja = ""
    target.baja_por = None
    target.fecha_reactivacion = timezone.now()
    target.motivo_reactivacion = reason
    target.reactivado_por = locked_user
    target.full_clean()
    target._history_user = locked_user
    target.save()
    for group in groups.values():
        group._history_user = locked_user
        group.recalcular_minimo_miembros()
    return target


@transaction.atomic
def deactivate_beneficiario(*, user, beneficiario_id: int, motivo_baja: str) -> Beneficiario:
    """Deactivate a beneficiary and its guardian consequences as one command."""
    from api.v1.access import can_deactivate_beneficiario
    from organizacion.models import GrupoScout

    if not motivo_baja or not motivo_baja.strip():
        raise ValidationError({"motivo_baja": "El motivo de baja no puede estar vacío"})
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()
    # Lock protocol for beneficiary lifecycle writes:
    #   beneficiary advisory IDs -> guardian -> guardian persona -> subgroups
    #   -> relation rows -> units -> memberships -> beneficiaries -> personas.
    # Relation creation and subgroup membership services use the same advisory
    # prefix and acquire their structural rows before beneficiary rows. We
    # discover IDs without locks, then lock each set in ascending PK order and
    # re-read the graph after the guardian locks. A
    # concurrent relation creator either commits before that re-read or waits
    # on the beneficiary and is rejected after this transaction commits.
    target = Beneficiario.objects.get(pk=beneficiario_id)
    lock_beneficiary_lifecycle(target.pk)
    target_relation_rows = list(
        ApoderadoBeneficiario.objects.filter(beneficiario_id=target.pk).values(
            "apoderado_id"
        )
    )
    guardian_ids = sorted({row["apoderado_id"] for row in target_relation_rows})
    graph_beneficiary_ids = set(
        ApoderadoBeneficiario.objects.filter(apoderado_id__in=guardian_ids)
        .values_list("beneficiario_id", flat=True)
    ) | {target.pk}
    # Acquire the complete advisory lock set before any guardian row. This is
    # what prevents A/B deactivations sharing a guardian from holding guardian
    # while waiting on the other transaction's beneficiary lock.
    for graph_id in sorted(graph_beneficiary_ids):
        lock_beneficiary_lifecycle(graph_id)
    guardians = {
        item.pk: item
        for item in Apoderado.objects.select_for_update(of=("self",))
        .filter(pk__in=guardian_ids).order_by("pk")
    }
    guardian_person_ids = sorted(item.persona_id for item in guardians.values())
    locked_guardian_personas = {
        item.pk: item
        for item in Persona.objects.select_for_update().filter(pk__in=guardian_person_ids).order_by("pk")
    }
    # Subgroup rows are locked before memberships and beneficiaries. This is
    # the same order used by create/reassign membership services.
    target_subgroup_ids = set(
        SubgrupoMiembro.objects.filter(beneficiario_id=target.pk)
        .values_list("subgrupo_id", flat=True)
    ) | set(
        Subgrupo.objects.filter(lider_juvenil_id=target.pk).values_list("pk", flat=True)
    )
    locked_subgroups = {
        item.pk: item
        for item in Subgrupo.objects.select_for_update()
        .filter(pk__in=sorted(target_subgroup_ids)).order_by("pk")
    }
    all_guardian_relations = list(
        ApoderadoBeneficiario.objects.select_for_update()
        .filter(apoderado_id__in=guardian_ids).order_by("pk")
    )
    graph_beneficiary_ids = set(row.beneficiario_id for row in all_guardian_relations) | {target.pk}
    # Do not combine DISTINCT with FOR UPDATE on PostgreSQL. The beneficiary
    # IDs are lifecycle-serialized above; derive unique unit IDs first, then
    # lock the plain Unidad table by primary key.
    graph_unit_ids = set(
        Beneficiario.objects.filter(pk__in=sorted(graph_beneficiary_ids))
        .values_list("unidad_id", flat=True)
    ) - {None}
    locked_units = {
        item.pk: item
        for item in Unidad.objects.select_for_update()
        .filter(pk__in=sorted(graph_unit_ids)).order_by("pk")
    }
    memberships = list(
        SubgrupoMiembro.objects.select_for_update().filter(
            beneficiario_id=target.pk
        ).order_by("pk")
    )
    locked_beneficiaries = {
        item.pk: item
        for item in Beneficiario.objects.select_for_update(of=("self",))
        .filter(pk__in=sorted(graph_beneficiary_ids)).order_by("pk")
    }
    locked_persona_ids = sorted(item.persona_id for item in locked_beneficiaries.values())
    locked_personas = {
        item.pk: item
        for item in Persona.objects.select_for_update().filter(
            pk__in=locked_persona_ids
        ).order_by("pk")
    }
    beneficiary = locked_beneficiaries[beneficiario_id]
    beneficiary.persona = locked_personas[beneficiary.persona_id]
    if beneficiary.unidad_id:
        beneficiary.unidad = locked_units[beneficiary.unidad_id]
    if not beneficiary.activo:
        raise ValidationError("El beneficiario ya está dado de baja")
    # Re-read all authorization inputs after locks.  In particular, assistants
    # must never inherit this command from the generic edit scope.
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    if actor_persona:
        actor_adulto = Adulto.objects.select_for_update().filter(persona_id=actor_persona.pk).first()
        if actor_adulto:
            list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))
            from organizacion.models import ConsejoGrupo
            list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
    actor = locked_user
    if not can_deactivate_beneficiario(actor, beneficiary):
        raise PermissionDenied("No tiene permisos para dar de baja este beneficiario")

    relations = [row for row in all_guardian_relations if row.beneficiario_id == beneficiary.pk]
    guardian_ids = {r.apoderado_id for r in relations if r.activo}
    active_beneficiary_ids = set(
        Beneficiario.objects.filter(
            pk__in={rel.beneficiario_id for rel in all_guardian_relations},
            activo=True, persona__estado=EstadoPersona.ACTIVO,
        ).values_list("pk", flat=True)
    )
    for guardian in guardians.values():
        guardian.persona = locked_guardian_personas[guardian.persona_id]
    now = timezone.now()
    reason = motivo_baja.strip()
    beneficiary.activo = False
    beneficiary.fecha_baja = now
    beneficiary.motivo_baja = reason
    beneficiary.baja_por = locked_user
    beneficiary.full_clean()
    beneficiary._history_user = locked_user
    beneficiary.save()

    for relation in relations:
        if relation.activo:
            relation.activo = False
            relation.fecha_baja = now
            relation.motivo_baja = reason
            relation.baja_por = locked_user
            relation.baja_beneficiario = beneficiary
            relation.full_clean()
            relation._history_user = locked_user
            relation.save()

    for guardian_id, guardian in guardians.items():
        still_has_active_profile = any(
            rel.activo and rel.apoderado_id == guardian_id
            and rel.beneficiario_id != beneficiary.pk
            and rel.beneficiario_id in active_beneficiary_ids
            for rel in all_guardian_relations
        )
        if not still_has_active_profile and guardian.activo:
            guardian.activo = False
            guardian.fecha_baja = now
            guardian.motivo_baja = reason
            guardian.baja_por = locked_user
            guardian.baja_beneficiario = beneficiary
            guardian.full_clean()
            guardian._history_user = locked_user
            guardian.save()

    # Membership is historical, not an active profile attribute. Deletion is
    # recorded by simple-history; leadership is cleared with its own history.
    for membership in memberships:
        membership._history_user = locked_user
        membership.delete()
    for subgroup in Subgrupo.objects.select_for_update().filter(lider_juvenil_id=beneficiary.pk):
        subgroup.lider_juvenil = None
        subgroup._history_user = locked_user
        subgroup.full_clean()
        subgroup.save()

    if beneficiary.unidad_id:
        GrupoScout.objects.get(pk=beneficiary.unidad.grupo_id).recalcular_minimo_miembros()
    return Beneficiario.objects.select_related("persona", "rama_actual", "unidad").get(pk=beneficiary.pk)


@transaction.atomic
def deactivate_apoderado_in_unit(*, user, apoderado_id: int, unidad_id: int, motivo_baja: str):
    """Retire a guardian from every active beneficiary relationship in one unit.

    This is intentionally not the generic relation-unlink command: a target
    beneficiary without another guardian is retired with the same audited
    lifecycle operation used by the beneficiary command.  Relations in other
    units are never changed.
    """
    from api.v1.access import can_deactivate_apoderado_in_unit
    from organizacion.models import ConsejoGrupo

    reason = (motivo_baja or "").strip()
    if not reason:
        raise ValidationError({"motivo_baja": "El motivo de baja no puede estar vacío"})
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()
    guardian = Apoderado.objects.select_for_update(of=("self",)).get(pk=apoderado_id)
    guardian.persona = Persona.objects.select_for_update().get(pk=guardian.persona_id)
    unit = Unidad.objects.select_for_update().get(pk=unidad_id)
    target_ids = sorted(set(
        ApoderadoBeneficiario.objects.filter(
            apoderado_id=guardian.pk,
            activo=True,
            beneficiario__unidad_id=unit.pk,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
        ).values_list("beneficiario_id", flat=True)
    ))
    for beneficiary_id in target_ids:
        lock_beneficiary_lifecycle(beneficiary_id)
    targets = {
        item.pk: item
        for item in Beneficiario.objects.select_for_update(of=("self",)).filter(pk__in=target_ids)
    }
    target_personas = {
        item.pk: item
        for item in Persona.objects.select_for_update().filter(
            pk__in=[target.persona_id for target in targets.values()]
        )
    }
    relations = list(
        ApoderadoBeneficiario.objects.select_for_update().filter(
            Q(apoderado_id=guardian.pk) | Q(beneficiario_id__in=target_ids)
        ).order_by("pk")
    )
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    if actor_adulto:
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
    if not can_deactivate_apoderado_in_unit(locked_user, guardian, unit):
        raise PermissionDenied("No tiene permisos para dar de baja este apoderado en la unidad")
    if not target_ids:
        raise ValidationError({"unidad_id": "El apoderado no tiene vínculos activos en esta unidad"})

    deactivated_beneficiary_ids = []
    for beneficiary_id in target_ids:
        beneficiary = targets[beneficiary_id]
        beneficiary.persona = target_personas[beneficiary.persona_id]
        active_other_relations = [
            relation for relation in relations
            if relation.beneficiario_id == beneficiary_id
            and relation.apoderado_id != guardian.pk
            and relation.activo
        ]
        if not active_other_relations:
            # This command holds the same advisory lifecycle locks as the
            # beneficiary service; nested atomic execution retains all locks.
            deactivate_beneficiario(
                user=locked_user,
                beneficiario_id=beneficiary_id,
                motivo_baja=reason,
            )
            deactivated_beneficiary_ids.append(beneficiary_id)
            continue
        relation = next(
            relation for relation in relations
            if relation.beneficiario_id == beneficiary_id
            and relation.apoderado_id == guardian.pk
            and relation.activo
        )
        relation.activo = False
        relation.fecha_baja = timezone.now()
        relation.motivo_baja = reason
        relation.baja_por = locked_user
        relation.baja_beneficiario = None
        relation.full_clean()
        relation._history_user = locked_user
        relation.save()

    # A profile becomes globally inactive only after its last active guardian
    # relation disappeared.  Clear provenance so a later beneficiary
    # reactivation cannot undo this explicit guardian action.
    if not ApoderadoBeneficiario.objects.filter(
        apoderado_id=guardian.pk,
        activo=True,
        beneficiario__activo=True,
        beneficiario__persona__estado=EstadoPersona.ACTIVO,
    ).exists():
        guardian.activo = False
        guardian.fecha_baja = timezone.now()
        guardian.motivo_baja = reason
        guardian.baja_por = locked_user
        guardian.baja_beneficiario = None
        guardian.full_clean()
        guardian._history_user = locked_user
        guardian.save()
    return guardian, target_ids, deactivated_beneficiary_ids


@transaction.atomic
def reactivate_beneficiario(*, user, beneficiario_id: int) -> Beneficiario:
    """Restore one beneficiary and only guardian links suspended by its baja.

    Membership and youth leadership are deliberately historical and are never
    recreated here.  The provenance FK is the authority for restoring links;
    matching a reason, actor, or timestamp would risk reviving an unrelated
    unlink operation.
    """
    from api.v1.access import can_reactivate_beneficiario
    from organizacion.models import GrupoScout

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    lock_beneficiary_lifecycle_graph()
    target = Beneficiario.objects.get(pk=beneficiario_id)
    lock_beneficiary_lifecycle(target.pk)
    relation_rows = list(
        ApoderadoBeneficiario.objects.filter(beneficiario_id=target.pk).values("apoderado_id")
    )
    guardian_ids = sorted({row["apoderado_id"] for row in relation_rows})
    graph_beneficiary_ids = set(
        ApoderadoBeneficiario.objects.filter(apoderado_id__in=guardian_ids)
        .values_list("beneficiario_id", flat=True)
    ) | {target.pk}
    for graph_id in sorted(graph_beneficiary_ids):
        lock_beneficiary_lifecycle(graph_id)

    guardians = {
        item.pk: item
        for item in Apoderado.objects.select_for_update(of=("self",)).filter(pk__in=guardian_ids).order_by("pk")
    }
    guardian_personas = {
        item.pk: item
        for item in Persona.objects.select_for_update().filter(
            pk__in=[guardian.persona_id for guardian in guardians.values()]
        ).order_by("pk")
    }
    relations = list(
        ApoderadoBeneficiario.objects.select_for_update().filter(
            beneficiario_id=target.pk
        ).order_by("pk")
    )
    # ``unidad`` and ``rama_actual`` are nullable FKs.  PostgreSQL rejects a
    # ``FOR UPDATE`` over the nullable side of the OUTER JOIN generated by
    # select_related(), so lock the beneficiary row only and lock/load each
    # related row explicitly below.
    beneficiary = Beneficiario.objects.select_for_update(of=("self",)).get(pk=beneficiario_id)
    beneficiary.persona = Persona.objects.select_for_update().get(pk=beneficiary.persona_id)
    if beneficiary.unidad_id:
        beneficiary.unidad = Unidad.objects.select_for_update().get(pk=beneficiary.unidad_id)

    actor_persona = Persona.objects.select_for_update().filter(usuario_id=locked_user.pk).first()
    actor_adulto = Adulto.objects.select_for_update().filter(persona_id=getattr(actor_persona, "pk", None)).first()
    if actor_adulto:
        from organizacion.models import ConsejoGrupo
        list(AdultoUnidadRol.objects.select_for_update().filter(adulto_id=actor_adulto.pk))
        list(ConsejoGrupo.objects.select_for_update().filter(responsable_grupo_id=actor_adulto.pk))
    if not can_reactivate_beneficiario(locked_user, beneficiary):
        raise PermissionDenied("No tiene permisos para reactivar este beneficiario")
    if beneficiary.activo:
        raise ValidationError("El beneficiario ya está activo")

    # Model validation rechecks capacity and composition while the unit is
    # locked.  A reactivated beneficiary must recover an explicitly suspended
    # valid guardian link in the same transaction.
    restorable_relations = [
        relation for relation in relations
        if not relation.activo and relation.baja_beneficiario_id == beneficiary.pk
    ]
    if not restorable_relations:
        raise ValidationError({"apoderado": "El beneficiario no tiene apoderados recuperables"})
    beneficiary.activo = True
    beneficiary.fecha_baja = None
    beneficiary.motivo_baja = ""
    beneficiary.baja_por = None
    beneficiary.full_clean()
    beneficiary._history_user = locked_user
    beneficiary.save()

    for relation in restorable_relations:
        guardian = guardians[relation.apoderado_id]
        guardian.persona = guardian_personas[guardian.persona_id]
        if guardian.persona.estado != EstadoPersona.ACTIVO:
            raise ValidationError({"apoderado": "Uno o más apoderados no están disponibles"})
        relation.activo = True
        relation.fecha_baja = None
        relation.motivo_baja = ""
        relation.baja_por = None
        relation.baja_beneficiario = None
        relation.full_clean()
        relation._history_user = locked_user
        relation.save()

    for guardian in guardians.values():
        # Only a profile disabled by a beneficiary-lifecycle cascade may be
        # restored here.  An independent/global guardian baja remains intact.
        if not guardian.activo and guardian.baja_beneficiario_id:
            has_active_relation = ApoderadoBeneficiario.objects.filter(
                apoderado_id=guardian.pk,
                activo=True,
                beneficiario__activo=True,
                beneficiario__persona__estado=EstadoPersona.ACTIVO,
            ).exists()
            if has_active_relation:
                guardian.activo = True
                guardian.fecha_baja = None
                guardian.motivo_baja = ""
                guardian.baja_por = None
                guardian.baja_beneficiario = None
                guardian.full_clean()
                guardian._history_user = locked_user
                guardian.save()

    GrupoScout.objects.select_for_update().get(pk=beneficiary.unidad.grupo_id).recalcular_minimo_miembros()
    return Beneficiario.objects.select_related("persona", "rama_actual", "unidad").get(pk=beneficiary.pk)
