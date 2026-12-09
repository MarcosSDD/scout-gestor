"""Transactional commands for structural unit management."""

from django.core.exceptions import PermissionDenied, ValidationError
from django.db import IntegrityError, transaction
from django.utils import timezone

from catalogos.models import ComposicionPermitida
from common.locking import lock_beneficiary_lifecycle, lock_beneficiary_lifecycle_graph
from personas.models import Adulto, Beneficiario, EstadoPersona, SexoPersona
from unidades.models import AdultoUnidadRol, CicloTrabajo, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad


class ResponsableRelevoConflict(ValidationError):
    """The confirmation was based on a no-longer-current unit context."""


def _save(instance, user):
    instance.full_clean()
    instance._history_user = user
    instance.save()
    return instance


def _validate_unit_population(unidad):
    composicion = unidad.composicion_actual()
    activos = Beneficiario.objects.select_for_update().select_related("persona").filter(
        unidad=unidad, persona__estado=EstadoPersona.ACTIVO
    )
    if unidad.cupo_maximo is not None and activos.count() > unidad.cupo_maximo:
        raise ValidationError({"cupo_maximo": "El cupo no puede ser menor que los beneficiarios activos."})
    if composicion == ComposicionPermitida.MIXTA:
        return
    sexo_esperado = SexoPersona.MASCULINO if composicion == ComposicionPermitida.SOLO_HOMBRES else SexoPersona.FEMENINO
    if activos.exclude(persona__sexo=sexo_esperado).exists():
        raise ValidationError({"tipo_composicion": "La composicion no admite a los beneficiarios activos actuales."})
    if Subgrupo.objects.filter(unidad=unidad, lider_juvenil__persona__sexo__isnull=False).exclude(
        lider_juvenil__persona__sexo=sexo_esperado
    ).exists():
        raise ValidationError({"tipo_composicion": "La composicion no admite a los lideres juveniles actuales."})


@transaction.atomic
def create_unidad(*, user, data):
    unidad = Unidad(**data)
    return _save(unidad, user)


@transaction.atomic
def create_ciclo_trabajo(*, user, data):
    from api.v1.access import can_manage_ciclo
    unidad = Unidad.objects.select_for_update().get(pk=data["unidad"].pk)
    if not can_manage_ciclo(user, unidad):
        raise PermissionDenied("No tiene permisos para gestionar ciclos en esta unidad")
    ciclo = CicloTrabajo(unidad=unidad, creado_por=user, **{k: v for k, v in data.items() if k != "unidad"})
    ciclo.full_clean()
    ciclo._history_user = user
    ciclo.save()
    return ciclo


@transaction.atomic
def update_ciclo_trabajo(*, user, ciclo, data):
    from api.v1.access import can_manage_ciclo
    ciclo = CicloTrabajo.objects.select_for_update().select_related("unidad").get(pk=ciclo.pk)
    if not can_manage_ciclo(user, ciclo):
        raise PermissionDenied("No tiene permisos para gestionar este ciclo")
    for key, value in data.items():
        setattr(ciclo, key, value)
    ciclo.full_clean()
    ciclo._history_user = user
    ciclo.save()
    return ciclo


@transaction.atomic
def close_ciclo_trabajo(*, user, ciclo_id, observaciones_salida=""):
    from api.v1.access import can_manage_ciclo
    ciclo = CicloTrabajo.objects.select_for_update().select_related("unidad").get(pk=ciclo_id)
    if not can_manage_ciclo(user, ciclo):
        raise PermissionDenied("No tiene permisos para cerrar este ciclo")
    if not ciclo.activo:
        raise ValidationError({"activo": "El ciclo ya está cerrado."})
    ciclo.activo = False
    ciclo.observaciones_salida = observaciones_salida
    ciclo.cerrado_por = user
    ciclo.cerrado_at = timezone.now()
    ciclo.full_clean()
    ciclo._history_user = user
    ciclo.save()
    return ciclo


@transaction.atomic
def deactivate_unidad(*, user, unidad_id, motivo_baja):
    """Da de baja una unidad conservando su estructura y trazabilidad."""
    from api.v1.access import can_edit_unidad

    unidad = Unidad.objects.select_for_update().select_related("grupo", "rama").get(pk=unidad_id)
    if not can_edit_unidad(user, unidad):
        raise PermissionDenied("No tiene permisos para dar de baja esta unidad")
    if unidad.estado == "INACTIVA":
        raise ValidationError({"estado": "La unidad ya está dada de baja."})
    list(Beneficiario.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))
    list(AdultoUnidadRol.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))
    if Beneficiario.objects.filter(unidad_id=unidad.pk).exists() or AdultoUnidadRol.objects.filter(unidad_id=unidad.pk).exists():
        raise ValidationError({"estado": "No se puede dar de baja la unidad: existen dirigentes y/o beneficiarios vinculados. Retire explícitamente todas las vinculaciones antes de continuar."})
    unidad.estado = "INACTIVA"
    unidad.fecha_baja = timezone.now()
    unidad.motivo_baja = motivo_baja
    unidad.baja_por = user
    return _save(unidad, user)


@transaction.atomic
def reactivate_unidad(*, user, unidad_id, motivo):
    """Reactivate only the unit, retaining the prior baja in simple-history.

    The unit row is the serialization point.  No old assignment, membership,
    account, or other relation is restored by this command.
    """
    from api.v1.access import can_reactivate_unidad

    unidad = Unidad.objects.select_for_update().select_related("grupo", "rama").get(pk=unidad_id)
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    if unidad.estado != "INACTIVA":
        raise ValidationError({"estado": "La unidad no está dada de baja."})
    if not can_reactivate_unidad(locked_user, unidad):
        raise PermissionDenied("Solo el responsable actual del grupo o el personal autorizado puede reactivar esta unidad")

    # These locks make the command safe with concurrent structural writes and
    # document that this operation does not resurrect any of these relations.
    list(Beneficiario.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))
    list(AdultoUnidadRol.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))
    list(Subgrupo.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))

    unidad.estado = "ACTIVA"
    # Baja metadata is historical, not current state.  The previous history
    # row still contains all three values after this save.
    unidad.fecha_baja = None
    unidad.motivo_baja = ""
    unidad.baja_por = None
    unidad._history_user = locked_user
    unidad._change_reason = motivo[:100]
    unidad.full_clean()
    unidad.save()
    return unidad


@transaction.atomic
def update_unidad(*, user, unidad, data):
    return update_unidad_composed(user=user, unidad=unidad, data=data, branding_data={})


def _validate_locked_unit_update(*, unidad, data, locked_user):
    from api.v1.access import can_edit_unidad, can_manage_group_data

    if not can_edit_unidad(locked_user, unidad):
        raise PermissionDenied("No tiene permisos para editar esta unidad")

    if "estado" in data and data["estado"] != unidad.estado:
        raise ValidationError({"estado": "Use la operación específica de baja o reactivación de unidad."})
    was_active = unidad.estado == "ACTIVA"
    for field, value in data.items():
        setattr(unidad, field, value)

    # Deactivation is a governance-safe operation: no historical or inactive
    # relation may be silently orphaned.  Lock both relation sets before the
    # check so PostgreSQL concurrent assignment/deactivation transactions are
    # serialized on the unit and its complete membership/assignment set.
    if was_active and unidad.estado == "INACTIVA":
        list(Beneficiario.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))
        list(AdultoUnidadRol.objects.select_for_update().filter(unidad_id=unidad.pk).values_list("pk", flat=True))
        if (
            Beneficiario.objects.filter(unidad_id=unidad.pk).exists()
            or AdultoUnidadRol.objects.filter(unidad_id=unidad.pk).exists()
        ):
            raise ValidationError({
                "estado": "No se puede desactivar la unidad: existen dirigentes y/o beneficiarios vinculados. "
                "Retire explícitamente todas las vinculaciones antes de continuar."
            })

    # Reactivation is intentionally limited to current group authority/staff;
    # a former unit responsible cannot regain authority through this endpoint.
    if not was_active and unidad.estado == "ACTIVA" and not can_manage_group_data(locked_user, unidad.grupo_id):
        raise PermissionDenied("Solo el responsable del grupo o el personal autorizado puede reactivar esta unidad")
    _validate_unit_population(unidad)
    return was_active


@transaction.atomic
def update_unidad_branding(*, user, unidad, data):
    return update_unidad_composed(user=user, unidad=unidad, data={}, branding_data=data)


@transaction.atomic
def update_unidad_composed(*, user, unidad, data, branding_data):
    """Atomically update structure and branding with storage compensation."""
    from api.v1.access import can_manage_unidad_branding

    unidad = Unidad.objects.select_for_update().select_related("grupo", "rama").get(pk=unidad.pk)
    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    structural_data = {key: value for key, value in data.items() if key in {
        "nombre", "tipo_composicion", "estado", "cupo_maximo"
    }}
    # Authorize both portions against the locked, pre-write unit.  This keeps
    # an active responsible's one request allowed when it also deactivates the
    # unit; the state transition itself is still checked below.
    if branding_data and not can_manage_unidad_branding(locked_user, unidad):
        raise PermissionDenied("No tiene permisos para editar las imágenes de esta unidad")
    if structural_data:
        _validate_locked_unit_update(unidad=unidad, data=structural_data, locked_user=locked_user)

    originals = {field: getattr(unidad, field) for field in ("logo", "portada")}
    original_names = {field: value.name if value else None for field, value in originals.items()}
    new_names = set()
    try:
        for field, value in structural_data.items():
            setattr(unidad, field, value)
        for field in ("logo", "portada"):
            if branding_data.get(f"restaurar_{field}"):
                setattr(unidad, field, None)
            elif field in branding_data:
                setattr(unidad, field, branding_data[field])
        unidad.full_clean()
        unidad._history_user = locked_user
        unidad.save()
        new_names = {
            current.name
            for field, current in ((field, getattr(unidad, field)) for field in ("logo", "portada"))
            if current and current.name and current.name not in original_names.values()
        }
        for field, previous in originals.items():
            old_name = original_names[field]
            current = getattr(unidad, field)
            current_name = current.name if current else None
            if old_name and old_name != current_name:
                transaction.on_commit(lambda storage=previous.storage, name=old_name: storage.delete(name))
    except Exception:
        if not new_names:
            new_names = {
                current.name
                for field, current in ((field, getattr(unidad, field)) for field in ("logo", "portada"))
                if current and current.name and current.name not in original_names.values()
            }
        storage = next((current.storage for current in originals.values()), None)
        if storage:
            for name in new_names:
                storage.delete(name)
        raise
    return unidad


@transaction.atomic
def create_subgrupo(*, user, data):
    if data.get("lider_juvenil"):
        raise ValidationError({"lider_juvenil": "Cree el subgrupo sin lider y asigne primero su membresia."})
    unidad = Unidad.objects.select_for_update().select_related("grupo").get(pk=data["unidad"].pk)
    from api.v1.access import can_create_subgrupo

    if not can_create_subgrupo(user, unidad):
        raise PermissionDenied("No tiene permisos para crear subgrupos en esta unidad")
    subgrupo = Subgrupo(**{**data, "unidad": unidad})
    return _save(subgrupo, user)


@transaction.atomic
def update_subgrupo(*, user, subgrupo, data):
    subgrupo = Subgrupo.objects.select_for_update().select_related("unidad").get(pk=subgrupo.pk)
    from api.v1.access import can_edit_subgrupo

    if not can_edit_subgrupo(user, subgrupo):
        raise PermissionDenied("No tiene permisos para editar este subgrupo")
    for field, value in data.items():
        setattr(subgrupo, field, value)
    return _save(subgrupo, user)


@transaction.atomic
def create_subgrupo_miembro(*, user, data):
    lock_beneficiary_lifecycle_graph()
    lock_beneficiary_lifecycle(data["beneficiario"].pk)
    subgrupo = Subgrupo.objects.select_for_update().select_related("unidad").get(pk=data["subgrupo"].pk)
    beneficiario = Beneficiario.objects.select_for_update(of=("self",)).select_related(
        "persona", "unidad"
    ).get(pk=data["beneficiario"].pk)
    if (
        subgrupo.unidad.estado != "ACTIVA"
        or beneficiario.persona.estado != EstadoPersona.ACTIVO
        or not beneficiario.activo
    ):
        raise ValidationError({"subgrupo": "La unidad y el beneficiario deben estar activos."})
    miembro = SubgrupoMiembro(subgrupo=subgrupo, beneficiario=beneficiario)
    return _save(miembro, user)


@transaction.atomic
def reassign_subgrupo_miembro(*, user, miembro, subgrupo):
    lock_beneficiary_lifecycle_graph()
    source_unidad_id = SubgrupoMiembro.objects.filter(pk=miembro.pk).values_list("subgrupo__unidad_id", flat=True).get()
    destination_unidad_id = Subgrupo.objects.filter(pk=subgrupo.pk).values_list("unidad_id", flat=True).get()
    beneficiary_id = SubgrupoMiembro.objects.filter(pk=miembro.pk).values_list("beneficiario_id", flat=True).get()
    lock_beneficiary_lifecycle(beneficiary_id)
    # Keep the same lock protocol as beneficiary deactivation and membership
    # creation: subgroup -> unit -> membership -> beneficiary. In particular,
    # never lock the beneficiary before the subgroup rows are held.
    locked_subgroups = {
        subgroup.pk: subgroup
        for subgroup in Subgrupo.objects.select_for_update()
        .filter(pk__in={miembro.subgrupo_id, subgrupo.pk}).order_by("pk")
    }
    locked_units = {
        unidad.pk: unidad
        for unidad in Unidad.objects.select_for_update().select_related("grupo", "rama").filter(
            pk__in={source_unidad_id, destination_unidad_id}
        ).order_by("pk")
    }
    miembro = SubgrupoMiembro.objects.select_for_update().select_related(
        "subgrupo__unidad__grupo", "beneficiario__persona"
    ).get(pk=miembro.pk)
    destino = locked_subgroups[subgrupo.pk]
    destino.unidad = locked_units[destino.unidad_id]
    if miembro.subgrupo.unidad_id != source_unidad_id or destino.unidad_id != destination_unidad_id:
        raise ValidationError({"subgrupo": "La estructura de unidades cambio; vuelva a intentar la reasignacion."})
    source_unidad = locked_units[source_unidad_id]
    destination_unidad = locked_units[destination_unidad_id]
    beneficiario = Beneficiario.objects.select_for_update().select_related("persona").get(pk=miembro.beneficiario_id)
    if beneficiario.subgrupos_liderados.filter(lider_juvenil=beneficiario, lider_juvenil__persona__estado=EstadoPersona.ACTIVO).exists():
        raise ValidationError({"subgrupo": "No se puede reasignar un lider juvenil activo."})
    if destination_unidad.estado != "ACTIVA" or beneficiario.persona.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"subgrupo": "La unidad de destino y el beneficiario deben estar activos."})
    if destination_unidad.cupo_maximo is not None and source_unidad.pk != destination_unidad.pk:
        total = Beneficiario.objects.select_for_update().filter(
            unidad=destination_unidad, persona__estado=EstadoPersona.ACTIVO
        ).count()
        if total >= destination_unidad.cupo_maximo:
            raise ValidationError({"subgrupo": "La unidad de destino no tiene cupos disponibles."})
    beneficiario.unidad = destination_unidad
    beneficiario.rama_actual = destination_unidad.rama
    _save(beneficiario, user)
    miembro.subgrupo = destino
    # ``miembro`` was loaded with its beneficiary relation before the move;
    # replace that cached relation so model validation sees the destination.
    miembro.beneficiario = beneficiario
    _save(miembro, user)
    from organizacion.models import GrupoScout
    for group_id in {source_unidad.grupo_id, destination_unidad.grupo_id}:
        GrupoScout.objects.get(pk=group_id).recalcular_minimo_miembros()
    return miembro


@transaction.atomic
def create_adulto_unidad_rol(*, user, data):
    from api.v1.access import can_manage_group_data, is_full_access

    unidad = Unidad.objects.select_for_update().get(pk=data["unidad"].pk)
    adulto = Adulto.objects.select_for_update().select_related("persona").get(pk=data["adulto"].pk)
    if not adulto.activo or adulto.persona.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"adulto": "El adulto no está disponible para asignación."})
    existing_adult_assignments = list(
        AdultoUnidadRol.objects.select_for_update().filter(adulto_id=adulto.pk)
    )
    asignaciones = list(AdultoUnidadRol.objects.select_for_update().filter(unidad=unidad))
    # Revalidate authority under the row locks so a concurrent scope change
    # cannot keep a capability granted when the request entered the view.
    if not can_manage_group_data(user, unidad.grupo_id):
        raise PermissionDenied("No tiene permisos para asignar adultos en esta unidad")
    if not is_full_access(user) and not AdultoUnidadRol.objects.filter(
        adulto=adulto, unidad__grupo_id=unidad.grupo_id
    ).exists():
        raise PermissionDenied("El adulto debe estar vinculado de forma segura al grupo.")
    if any(asignacion.adulto_id == adulto.pk for asignacion in asignaciones):
        raise ValidationError({"adulto": "El adulto ya tiene una asignacion en esta unidad."})
    if existing_adult_assignments:
        raise ValidationError({"adulto": "El adulto ya esta asignado a una unidad."})
    if data["rol"] == RolAdultoUnidad.RESPONSABLE and any(
        asignacion.rol == RolAdultoUnidad.RESPONSABLE for asignacion in asignaciones
    ):
        raise ValidationError({"rol": "La unidad ya tiene una persona responsable."})
    try:
        with transaction.atomic():
            asignacion = _save(AdultoUnidadRol(unidad=unidad, adulto=adulto, rol=data["rol"]), user)
    except IntegrityError as exc:
        raise ValidationError({"rol": "No fue posible asignar el rol; la unidad ya tiene una persona responsable."}) from exc

    return asignacion


@transaction.atomic
def update_adulto_unidad_rol(*, user, asignacion, data):
    from api.v1.access import can_manage_group_data

    unidad_id = AdultoUnidadRol.objects.filter(pk=asignacion.pk).values_list("unidad_id", flat=True).get()
    unidad = Unidad.objects.select_for_update().get(pk=unidad_id)
    asignaciones = list(AdultoUnidadRol.objects.select_for_update().filter(unidad=unidad))
    asignacion = next(item for item in asignaciones if item.pk == asignacion.pk)
    adulto = Adulto.objects.select_for_update().select_related("persona").get(pk=asignacion.adulto_id)
    if not adulto.activo or adulto.persona.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"adulto": "El adulto no está disponible para asignación."})
    if not can_manage_group_data(user, unidad.grupo_id):
        raise PermissionDenied("No tiene permisos para editar esta asignacion")
    nuevo_rol = data.get("rol", asignacion.rol)
    if asignacion.rol == RolAdultoUnidad.RESPONSABLE and nuevo_rol != asignacion.rol:
        if not any(item.rol == RolAdultoUnidad.RESPONSABLE and item.pk != asignacion.pk for item in asignaciones):
            raise ValidationError({"rol": "No se puede remover al unico responsable de la unidad."})
    if nuevo_rol == RolAdultoUnidad.RESPONSABLE and asignacion.rol != nuevo_rol and any(
        item.rol == RolAdultoUnidad.RESPONSABLE and item.pk != asignacion.pk for item in asignaciones
    ):
        raise ValidationError({"rol": "La unidad ya tiene una persona responsable."})
    asignacion.rol = nuevo_rol
    try:
        with transaction.atomic():
            return _save(asignacion, user)
    except IntegrityError as exc:
        raise ValidationError({"rol": "No fue posible actualizar el rol; la unidad ya tiene una persona responsable."}) from exc


@transaction.atomic
def relevar_responsable_unidad(
    *, user, unidad, nuevo_adulto, responsable_actual_id=None, confirmar=False
):
    """Atomically replace a unit's responsible adult.

    The unit row is the serialization point.  Both assignment rows are locked
    before authorization is evaluated, so a confirmation cannot accidentally
    overwrite a concurrent handoff.  The incoming adult must already belong to
    the unit; this command is a handoff, not an assignment bypass.
    """
    from api.v1.access import can_relevar_responsable_unidad

    locked_user = user.__class__.objects.select_for_update().get(pk=user.pk)
    locked_unit = Unidad.objects.select_for_update().select_related("grupo").get(pk=unidad.pk)
    try:
        locked_incoming_adult = Adulto.objects.select_for_update().select_related("persona").get(pk=nuevo_adulto.pk)
    except Adulto.DoesNotExist as exc:
        raise ResponsableRelevoConflict("El contexto de responsables cambio; vuelva a cargar la unidad.") from exc
    assignments = list(
        AdultoUnidadRol.objects.select_for_update()
        .select_related("adulto__persona")
        .filter(unidad_id=locked_unit.pk)
        .order_by("pk")
    )
    current = next((row for row in assignments if row.rol == RolAdultoUnidad.RESPONSABLE), None)
    incoming = next((row for row in assignments if row.adulto_id == locked_incoming_adult.pk), None)

    # Re-check all authority while the relevant rows are locked.
    if not can_relevar_responsable_unidad(locked_user, locked_unit):
        raise PermissionDenied("No tiene permisos para relevar al responsable de esta unidad")
    if current is None or incoming is None or incoming.rol == RolAdultoUnidad.RESPONSABLE:
        raise ResponsableRelevoConflict("El contexto de responsables cambio; vuelva a cargar la unidad.")
    if responsable_actual_id is not None and current.adulto_id != responsable_actual_id:
        raise ResponsableRelevoConflict("El responsable vigente cambio; confirme nuevamente el relevo.")
    if not confirmar:
        raise ResponsableRelevoConflict("El relevo requiere confirmacion explicita.")
    if locked_unit.estado != "ACTIVA":
        raise ValidationError({"unidad": "Solo se puede relevar una unidad activa."})
    if not locked_incoming_adult.activo or locked_incoming_adult.persona.estado != EstadoPersona.ACTIVO:
        raise ValidationError({"adulto": "El adulto entrante no está disponible para asumir la responsabilidad."})
    current.rol = RolAdultoUnidad.ASISTENTE
    current.full_clean()
    current._history_user = locked_user
    current.save()
    incoming.rol = RolAdultoUnidad.RESPONSABLE
    incoming.full_clean()
    incoming._history_user = locked_user
    incoming.save()
    return incoming, current
