from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils import timezone

from personas.models import Adulto, Apoderado, ApoderadoBeneficiario, Beneficiario, EstadoPersona, Persona
from unidades.models import SubgrupoMiembro, Unidad
from unidades.models import EstadoUnidad


class DuplicatePersonaRutError(Exception):
    """A concurrent unique-rut violation while saving a Persona."""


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
    unidad = Unidad.objects.select_for_update().select_related("rama").get(pk=data["unidad"].pk)
    if unidad.estado != EstadoUnidad.ACTIVA:
        raise ValidationError({"unidad": "La unidad debe estar activa"})
    from api.v1.access import can_create_beneficiario_alta

    if not can_create_beneficiario_alta(user, unidad):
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

    unidad = Unidad.objects.select_for_update().select_related("rama").get(pk=data["unidad"].pk)
    grupo = GrupoScout.objects.select_for_update().get(pk=unidad.grupo_id)
    guardian = Apoderado.objects.select_for_update().get(pk=data["apoderado"].pk)
    guardian_person = Persona.objects.select_for_update().get(pk=guardian.persona_id)

    # Lock the actor and every row that contributes to operational authority
    # before deriving the scope used below.  This is intentionally not the
    # broad read-scope helper: guardian ownership is never an alta authority.
    actor_persona = getattr(user, "persona", None)
    actor_persona = Persona.objects.select_for_update().get(pk=actor_persona.pk) if actor_persona else None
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

    if is_full_access(user):
        scope_group_ids = {unidad.grupo_id}
        scope_unit_ids = set(
            Unidad.objects.select_for_update().filter(grupo_id=unidad.grupo_id).values_list("id", flat=True)
        )
    else:
        if (
            actor_persona is None
            or actor_adulto is None
            or actor_persona.estado != EstadoPersona.ACTIVO
            or not actor_adulto.certificado_inhabilidades
            or actor_adulto.certificado_vigencia_hasta < timezone.localdate()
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
    if guardian_person.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"apoderado": "El apoderado no está disponible"})
    try:
        guardian.full_clean()
    except ValidationError as exc:
        raise ValidationError({"apoderado": "El apoderado no está disponible"}) from exc
    # Build candidate IDs without FOR UPDATE joins.  Beneficiario.unidad is
    # nullable, so PostgreSQL cannot lock an outer-joined relation here.
    candidate_beneficiary_ids = Beneficiario.objects.filter(
        persona__estado=EstadoPersona.ACTIVO,
        unidad__estado=EstadoUnidad.ACTIVA,
        unidad_id__in=scope_unit_ids,
        unidad__grupo_id=unidad.grupo_id,
    ).values_list("id", flat=True)
    qualifying_relations = list(
        ApoderadoBeneficiario.objects.select_for_update(of=("self",)).filter(
            apoderado_id=guardian.pk,
            beneficiario_id__in=candidate_beneficiary_ids,
        )
    )
    qualifying_beneficiary_ids = {relation.beneficiario_id for relation in qualifying_relations}
    locked_eligible_beneficiaries = {
        beneficiary.id: beneficiary
        for beneficiary in Beneficiario.objects.select_for_update(of=("self",)).filter(
            pk__in=qualifying_beneficiary_ids
        )
    }
    eligible_persona_ids = {
        beneficiary.persona_id for beneficiary in locked_eligible_beneficiaries.values()
    }
    locked_eligible_personas = {
        persona.id: persona
        for persona in Persona.objects.select_for_update().filter(pk__in=eligible_persona_ids)
    }
    locked_eligible_units = {
        unit.id: unit
        for unit in Unidad.objects.select_for_update().filter(
            pk__in={beneficiary.unidad_id for beneficiary in locked_eligible_beneficiaries.values()}
        )
    }
    # Re-check the locked rows, not a fresh unscoped visibility query.
    if not any(
        locked_eligible_beneficiaries.get(relation.beneficiario_id)
        and locked_eligible_personas.get(locked_eligible_beneficiaries[relation.beneficiario_id].persona_id)
        and locked_eligible_personas[locked_eligible_beneficiaries[relation.beneficiario_id].persona_id].estado == EstadoPersona.ACTIVO
        and locked_eligible_beneficiaries[relation.beneficiario_id].unidad_id in scope_unit_ids
        and locked_eligible_units[locked_eligible_beneficiaries[relation.beneficiario_id].unidad_id].estado == EstadoUnidad.ACTIVA
        for relation in qualifying_relations
    ):
        raise ValidationError({"apoderado": "El apoderado no está disponible"})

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
    user.__class__.objects.select_for_update().get(pk=user.pk)
    actor_persona = Persona.objects.select_for_update().filter(usuario_id=user.pk).first()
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

    if is_full_access(user):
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
            or not actor_adulto or not actor_adulto.certificado_inhabilidades
            or actor_adulto.certificado_vigencia_hasta < timezone.localdate()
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
def reassign_beneficiario(*, user, beneficiario: Beneficiario, data: dict) -> Beneficiario:
    """Update a beneficiary branch/unit without leaving an invalid subgroup membership."""
    beneficiario = Beneficiario.objects.select_for_update(of=("self",)).select_related(
        "persona", "unidad__grupo"
    ).get(pk=beneficiario.pk)
    destination = Unidad.objects.select_for_update().select_related("rama").get(pk=data["unidad"].pk)
    if beneficiario.unidad_id != destination.id and SubgrupoMiembro.objects.filter(beneficiario=beneficiario).exists():
        raise ValidationError({"unidad": "No se puede cambiar la unidad mientras el beneficiario pertenezca a un subgrupo"})
    if beneficiario.unidad_id != destination.id and beneficiario.subgrupos_liderados.exists():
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
    return beneficiario
