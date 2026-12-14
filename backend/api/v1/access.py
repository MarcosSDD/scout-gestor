from django.db.models import Q
from django.utils import timezone

from organizacion.models import GrupoScout
from personas.models import Adulto, Apoderado, ApoderadoBeneficiario, Beneficiario, EstadoPersona, Persona, RegistroProgresionScout, RolAdulto
from unidades.models import AdultoUnidadRol, CicloTrabajo, EstadoUnidad, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad


def is_full_access(user) -> bool:
    return bool(
        user
        and user.is_authenticated
        and user.is_active
        and (user.is_staff or user.is_superuser)
    )


def get_user_persona(user):
    if not user or not user.is_authenticated:
        return None
    return getattr(user, "persona", None)


def get_responsable_grupo_ids(user):
    persona = get_user_persona(user)
    if not persona or not hasattr(persona, "adulto"):
        return []
    adulto = persona.adulto
    if persona.estado != EstadoPersona.ACTIVO or not adulto.activo or not adulto.certificado_vigente:
        return []
    return list(adulto.consejos_de_grupo.values_list("grupo_id", flat=True))


def get_unidad_roles(user):
    persona = get_user_persona(user)
    if not persona or not hasattr(persona, "adulto"):
        return AdultoUnidadRol.objects.none()
    return AdultoUnidadRol.objects.filter(
        adulto=persona.adulto,
        adulto__activo=True,
        adulto__persona__estado=EstadoPersona.ACTIVO,
        adulto__certificado_inhabilidades__isnull=False,
        adulto__certificado_vigencia_hasta__gte=timezone.localdate(),
    ).exclude(adulto__certificado_inhabilidades="")


def get_unidad_ids(user):
    return list(get_unidad_roles(user).values_list("unidad_id", flat=True))


def get_structural_group_ids(user):
    """Groups whose unit structure the actor may read.

    This deliberately derives visibility from a valid unit assignment, while
    keeping the broader person and management scopes unchanged.
    """
    if is_full_access(user):
        return None
    group_ids = set(get_responsable_grupo_ids(user))
    group_ids.update(get_unidad_roles(user).values_list("unidad__grupo_id", flat=True))
    return group_ids


def get_structural_unidades_qs(user):
    """Units visible in the read-only structural area."""
    if is_full_access(user):
        return Unidad.objects.all()
    group_ids = get_structural_group_ids(user)
    if not group_ids:
        return Unidad.objects.none()
    return Unidad.objects.filter(grupo_id__in=group_ids)


def get_structural_subgrupos_qs(user):
    """Subgroups visible in the read-only structural area."""
    return Subgrupo.objects.filter(unidad__in=get_structural_unidades_qs(user))


def get_structural_subgrupo_miembros_qs(user):
    """Subgroup memberships visible in the read-only structural area."""
    return SubgrupoMiembro.objects.filter(subgrupo__in=get_structural_subgrupos_qs(user))


def get_structural_adulto_unidad_roles_qs(user):
    """Adult unit assignments visible in the read-only structural area."""
    return AdultoUnidadRol.objects.filter(unidad__in=get_structural_unidades_qs(user))


def get_editable_unidad_ids(user):
    return list(
        get_unidad_roles(user)
        .filter(rol__in=[RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE])
        .values_list("unidad_id", flat=True)
    )


def can_relevar_responsable_unidad(user, unidad: Unidad) -> bool:
    """Whether the actor may explicitly hand off this unit's responsibility."""
    if is_full_access(user) or can_manage_group_data(user, unidad.grupo_id):
        return True
    return get_unidad_roles(user).filter(
        unidad_id=unidad.pk,
        rol=RolAdultoUnidad.RESPONSABLE,
    ).exists()


def can_create_beneficiario_alta(user, unidad: Unidad, *, eligible_unit_ids=None) -> bool:
    """Creation authority for the composed beneficiary/guardian alta.

    Kept here so both HTTP views and transactional services use the same rule.
    The unit must be active; group representatives may use any unit in their
    group, while unit staff are limited to their active assigned unit.
    """
    if not unidad or unidad.estado != EstadoUnidad.ACTIVA:
        return False
    if eligible_unit_ids is not None:
        return unidad.pk in set(eligible_unit_ids)
    return get_alta_beneficiario_unidades_qs(user).filter(pk=unidad.pk).exists()


def get_apoderados_for_beneficiario_alta(user, unidad: Unidad, *, eligible_unit_ids=None):
    """Return guardians selectable for a new beneficiary in ``unidad``.

    Eligibility is deliberately global: any active adult guardian can be linked
    to a new beneficiary, even when the guardian's current beneficiaries belong
    to another unit or group.  ``unidad`` is only used to prove the actor may
    create beneficiaries there, so this endpoint cannot be used to enumerate
    guardian names without alta authority.
    """
    if not unidad or not can_create_beneficiario_alta(user, unidad, eligible_unit_ids=eligible_unit_ids):
        return Apoderado.objects.none()
    today = timezone.localdate()
    try:
        adult_cutoff = today.replace(year=today.year - 18)
    except ValueError:  # February 29 on a non-leap target year.
        adult_cutoff = today.replace(year=today.year - 18, day=28)
    return Apoderado.objects.filter(
        activo=True,
        persona__estado=EstadoPersona.ACTIVO,
        persona__fecha_nacimiento__lte=adult_cutoff,
    )


def can_select_apoderado_for_beneficiario_alta(user, unidad: Unidad, apoderado: Apoderado, *, eligible_unit_ids=None) -> bool:
    return get_apoderados_for_beneficiario_alta(
        user, unidad, eligible_unit_ids=eligible_unit_ids
    ).filter(pk=apoderado.pk).exists()


def get_alta_beneficiario_unidades_qs(user):
    """Units where the actor may perform the composed beneficiary alta.

    This intentionally does not reuse the broader read/structural scope helpers:
    the alta requires an active person, an adult profile, and a valid certificate
    for every non-staff authority path.
    """
    return _get_alta_unidades_qs(user)


def _get_alta_unidades_qs(user):
    active_units = Unidad.objects.filter(estado=EstadoUnidad.ACTIVA)
    if is_full_access(user):
        return active_units

    persona = get_user_persona(user)
    adulto = getattr(persona, "adulto", None) if persona else None
    if (
        not persona
        or persona.estado != EstadoPersona.ACTIVO
        or not adulto
        or not adulto.certificado_vigente
    ):
        return Unidad.objects.none()

    responsible_groups = adulto.consejos_de_grupo.values("grupo_id")
    assigned_units = AdultoUnidadRol.objects.filter(
        adulto=adulto,
        rol__in=[RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE],
        unidad__estado=EstadoUnidad.ACTIVA,
    ).values("unidad_id")
    return active_units.filter(Q(grupo_id__in=responsible_groups) | Q(pk__in=assigned_units)).distinct()


def get_alta_adulto_unidades_qs(user):
    return _get_alta_unidades_qs(user)


ALTA_ADULTO_ROLES_COMPLETOS = (
    RolAdultoUnidad.RESPONSABLE,
    RolAdultoUnidad.ASISTENTE,
    RolAdultoUnidad.COLABORADOR,
)
ALTA_ADULTO_ROLES_UNIDAD = (
    RolAdultoUnidad.ASISTENTE,
    RolAdultoUnidad.COLABORADOR,
)


def allowed_alta_adulto_roles(*, full_access: bool, responsible_group: bool, unit_role):
    if full_access or responsible_group:
        return ALTA_ADULTO_ROLES_COMPLETOS
    if unit_role in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE):
        return ALTA_ADULTO_ROLES_UNIDAD
    return ()


def get_alta_adulto_roles_permitidos(user, unidad):
    if not unidad:
        return ()
    responsible = unidad.grupo_id in set(get_responsable_grupo_ids(user))
    unit_role = get_unidad_roles(user).filter(
        unidad_id=unidad.pk,
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
    ).values_list("rol", flat=True).first()
    return allowed_alta_adulto_roles(
        full_access=is_full_access(user), responsible_group=responsible, unit_role=unit_role
    )


def get_alta_apoderado_beneficiarios_qs(user):
    """Active beneficiaries which may receive a newly-created guardian.

    This is deliberately narrower than the normal read scope: being a guardian
    (including being the actor's own guardian) never grants this capability.
    """
    active = Beneficiario.objects.filter(
        persona__estado=EstadoPersona.ACTIVO,
        unidad__estado=EstadoUnidad.ACTIVA,
    )
    if is_full_access(user):
        return active
    persona = get_user_persona(user)
    adulto = getattr(persona, "adulto", None) if persona else None
    if (
        not persona
        or persona.estado != EstadoPersona.ACTIVO
        or not adulto
        or not adulto.certificado_vigente
    ):
        return Beneficiario.objects.none()
    groups = adulto.consejos_de_grupo.values("grupo_id")
    assigned = AdultoUnidadRol.objects.filter(
        adulto=adulto,
        rol__in=[RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE],
        unidad__estado=EstadoUnidad.ACTIVA,
    ).values("unidad_id")
    return active.filter(Q(unidad__grupo_id__in=groups) | Q(unidad_id__in=assigned)).distinct()


def can_add_apoderado(user, beneficiario: Beneficiario) -> bool:
    return get_alta_apoderado_beneficiarios_qs(user).filter(pk=beneficiario.pk).exists()


def get_accessible_grupos_qs(user):
    if is_full_access(user):
        return GrupoScout.objects.all()

    grupo_ids = set(get_responsable_grupo_ids(user))
    unidad_ids = get_unidad_ids(user)
    if unidad_ids:
        grupo_ids.update(Unidad.objects.filter(id__in=unidad_ids).values_list("grupo_id", flat=True))

    if not grupo_ids:
        return GrupoScout.objects.none()
    return GrupoScout.objects.filter(id__in=grupo_ids)


def get_manageable_grupos_qs(user):
    """Groups on which structural administration is authorized."""
    if is_full_access(user):
        return GrupoScout.objects.all()
    return GrupoScout.objects.filter(id__in=get_responsable_grupo_ids(user))


def get_accessible_unidades_qs(user):
    if is_full_access(user):
        return Unidad.objects.all()

    grupo_ids = get_responsable_grupo_ids(user)
    unidad_ids = set(get_unidad_ids(user))
    if grupo_ids:
        unidad_ids.update(Unidad.objects.filter(grupo_id__in=grupo_ids).values_list("id", flat=True))

    if not unidad_ids:
        return Unidad.objects.none()
    return Unidad.objects.filter(id__in=unidad_ids)


def get_structure_unidades_qs(user, group_id: int):
    """Return only the units whose member data the user may see in a group tree."""
    if can_view_full_group_structure(user, group_id):
        return Unidad.objects.filter(grupo_id=group_id)

    unidad_ids = get_unidad_ids(user)
    if not unidad_ids:
        return Unidad.objects.none()
    return Unidad.objects.filter(grupo_id=group_id, id__in=unidad_ids)


def can_view_full_group_structure(user, group_id: int) -> bool:
    """Whether a valid operational leader may read a group's complete tree.

    This read-only capability is intentionally separate from
    ``can_manage_group_data``: it must never grant group-wide write authority.
    """
    if is_full_access(user) or can_manage_group_data(user, group_id):
        return True
    return get_unidad_roles(user).filter(
        unidad__grupo_id=group_id,
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
    ).exists()


def get_inactive_beneficiarios_qs(user):
    """Inactive beneficiaries visible to actors who can currently reactivate them."""
    if is_full_access(user):
        return Beneficiario.objects.filter(activo=False)
    unit_ids = get_unidad_roles(user).filter(
        unidad__estado=EstadoUnidad.ACTIVA,
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
    ).values("unidad_id")
    return Beneficiario.objects.filter(
        activo=False,
        unidad__estado=EstadoUnidad.ACTIVA,
    ).filter(
        Q(unidad_id__in=unit_ids) | Q(unidad__grupo_id__in=get_responsable_grupo_ids(user))
    ).distinct()


def get_accessible_beneficiarios_qs(user, *, include_inactive=False):
    if is_full_access(user):
        return Beneficiario.objects.all() if include_inactive else Beneficiario.objects.filter(activo=True)

    persona = get_user_persona(user)
    if not persona:
        return Beneficiario.objects.none()

    filters = Q(pk__in=[])
    if persona and hasattr(persona, "apoderado"):
        filters |= Q(relaciones_apoderados__apoderado=persona.apoderado, relaciones_apoderados__activo=True)

    unidad_ids = list(get_accessible_unidades_qs(user).values_list("id", flat=True))
    if unidad_ids:
        filters |= Q(unidad_id__in=unidad_ids)
    queryset = Beneficiario.objects.filter(filters).distinct()
    active = queryset.filter(activo=True)
    return (active | get_inactive_beneficiarios_qs(user)).distinct() if include_inactive else active


def get_medical_scope_beneficiarios_qs(user):
    """Beneficiaries whose confidential medical records ``user`` may access.

    This is deliberately narrower than general beneficiary visibility: guardians
    and collaborators may see beneficiaries elsewhere in the product, but never
    acquire access to health or emotional-regulation information from that.
    """
    queryset = Beneficiario.objects.filter(
        activo=True,
        persona__estado=EstadoPersona.ACTIVO,
        unidad__estado=EstadoUnidad.ACTIVA,
    )
    if is_full_access(user):
        return queryset

    unit_ids = get_unidad_roles(user).filter(
        unidad__estado=EstadoUnidad.ACTIVA,
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
    ).values("unidad_id")
    return queryset.filter(
        Q(unidad__grupo_id__in=get_responsable_grupo_ids(user)) | Q(unidad_id__in=unit_ids)
    ).distinct()


def can_access_medical_beneficiario(user, beneficiario: Beneficiario) -> bool:
    return bool(
        beneficiario
        and get_medical_scope_beneficiarios_qs(user).filter(pk=beneficiario.pk).exists()
    )


def get_accessible_adultos_qs(user):
    if is_full_access(user):
        return Adulto.objects.all()

    persona = get_user_persona(user)
    if persona and hasattr(persona, "adulto"):
        own = Q(persona=persona)
    else:
        own = Q(pk__in=[])

    unidad_ids = list(get_accessible_unidades_qs(user).values_list("id", flat=True))
    by_unit = Q(asignaciones_unidad__unidad_id__in=unidad_ids) if unidad_ids else Q(pk__in=[])
    return Adulto.objects.filter(own | by_unit).distinct()


def get_readable_adultos_qs(user):
    """Return adult profiles readable by a certified unit leader.

    Unlike the generic persona scope, this is deliberately limited to the
    adult-profile endpoints.  A current RESPONSABLE/ASISTENTE may inspect the
    team of every unit in the same group, but never an adult from another
    group.  COLABORADOR and profiles with an inactive unit or expired/missing
    certificate do not establish this scope.
    """
    if is_full_access(user):
        return Adulto.objects.all()

    persona = get_user_persona(user)
    if not persona or not hasattr(persona, "adulto"):
        return Adulto.objects.none()

    group_ids = AdultoUnidadRol.objects.filter(
        adulto=persona.adulto,
        adulto__activo=True,
        adulto__persona__estado=EstadoPersona.ACTIVO,
        adulto__certificado_inhabilidades__isnull=False,
        adulto__certificado_vigencia_hasta__gte=timezone.localdate(),
        unidad__estado=EstadoUnidad.ACTIVA,
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
    ).exclude(adulto__certificado_inhabilidades="").values("unidad__grupo_id")
    group_scope = Q(asignaciones_unidad__unidad__grupo_id__in=group_ids)
    # Preserve the existing representative read scope.  This does not grant
    # unit-manager write authority and is kept here, rather than in generic
    # Persona visibility, because this helper is only for Adulto endpoints.
    responsible_group_ids = get_responsable_grupo_ids(user)
    if responsible_group_ids:
        group_scope |= Q(asignaciones_unidad__unidad__grupo_id__in=responsible_group_ids)
    return Adulto.objects.filter(
        asignaciones_unidad__unidad__estado=EstadoUnidad.ACTIVA,
    ).filter(group_scope).distinct()


def get_accessible_apoderados_qs(user, *, include_inactive=False):
    if is_full_access(user):
        queryset = Apoderado.objects.all()
        return queryset if include_inactive else queryset.filter(activo=True)

    persona = get_user_persona(user)
    if not persona:
        return Apoderado.objects.none()

    filters = Q(pk__in=[])
    if persona and hasattr(persona, "apoderado"):
        filters |= Q(persona=persona)

    if hasattr(persona, "adulto"):
        beneficiario_ids = list(
            get_accessible_beneficiarios_qs(user, include_inactive=include_inactive).values_list("id", flat=True)
        )
        if beneficiario_ids:
            relation_filter = Q(relaciones_beneficiarios__beneficiario_id__in=beneficiario_ids)
            if not include_inactive:
                relation_filter &= Q(relaciones_beneficiarios__activo=True)
            filters |= relation_filter
    queryset = Apoderado.objects.filter(filters).distinct()
    return queryset if include_inactive else queryset.filter(activo=True)


def can_deactivate_apoderado_in_unit(user, apoderado: Apoderado, unidad: Unidad) -> bool:
    """Whether the actor may retire one guardian from one current unit only."""
    if not apoderado or not unidad or unidad.estado != EstadoUnidad.ACTIVA:
        return False
    if is_full_access(user):
        return True
    persona = get_user_persona(user)
    adulto = getattr(persona, "adulto", None) if persona else None
    if (
        not persona
        or persona.estado != EstadoPersona.ACTIVO
        or not adulto
        or not adulto.certificado_vigente
    ):
        return False
    if not ApoderadoBeneficiario.objects.filter(
        apoderado=apoderado,
        activo=True,
        beneficiario__unidad=unidad,
        beneficiario__activo=True,
        beneficiario__persona__estado=EstadoPersona.ACTIVO,
    ).exists():
        return False
    return (
        get_unidad_roles(user).filter(
            unidad=unidad,
            rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
        ).exists()
        or unidad.grupo_id in set(get_responsable_grupo_ids(user))
    )


def get_apoderado_deactivation_units(user, apoderado: Apoderado):
    """Minimal unit contexts in which the guardian can be retired."""
    unit_ids = (
        ApoderadoBeneficiario.objects.filter(
            apoderado=apoderado,
            activo=True,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
            beneficiario__unidad__estado=EstadoUnidad.ACTIVA,
        ).values_list("beneficiario__unidad_id", flat=True).distinct()
    )
    return [
        unit for unit in Unidad.objects.filter(pk__in=unit_ids).order_by("nombre")
        if can_deactivate_apoderado_in_unit(user, apoderado, unit)
    ]


def get_accessible_personas_qs(user):
    if is_full_access(user):
        return Persona.objects.all()

    persona = get_user_persona(user)
    if not persona:
        return Persona.objects.none()

    filters = Q(id=persona.id)
    filters |= Q(beneficiario__in=get_accessible_beneficiarios_qs(user))
    filters |= Q(adulto__in=get_accessible_adultos_qs(user))
    filters |= Q(apoderado__in=get_accessible_apoderados_qs(user))
    return Persona.objects.filter(filters).distinct()


def can_manage_apoderado_beneficiario(user, beneficiario: Beneficiario) -> bool:
    if is_full_access(user):
        return True
    persona = get_user_persona(user)
    adulto = getattr(persona, "adulto", None) if persona else None
    unit = getattr(beneficiario, "unidad", None)
    if (not persona or persona.estado != EstadoPersona.ACTIVO or not adulto
            or not adulto.certificado_vigente
            or not unit or unit.estado != EstadoUnidad.ACTIVA
            or beneficiario.persona.estado != EstadoPersona.ACTIVO
            or not beneficiario.activo):
        return False
    return (unit.grupo_id in set(get_responsable_grupo_ids(user))
            or unit.pk in set(get_editable_unidad_ids(user)))


def can_manage_apoderado_relation(
    user, relation, *, responsible_group_ids=None, editable_unit_ids=None
) -> bool:
    """Check one guardian<->beneficiary relation against the actor's write scope.

    Being the guardian's own person is deliberately irrelevant: kinship and
    travel authorization belong to the beneficiary's unit, not to the guardian.
    Callers may pass precomputed scope ids to keep this lock-safe.

    The rule mirrors ``can_manage_apoderado_beneficiario`` so the composed
    detail permissions and the write operations cannot diverge.
    """
    if is_full_access(user):
        return True
    beneficiary = relation.beneficiario
    unit = getattr(beneficiary, "unidad", None)
    persona = get_user_persona(user)
    adulto = getattr(persona, "adulto", None) if persona else None
    if (
        not persona
        or persona.estado != EstadoPersona.ACTIVO
        or not adulto
        or not adulto.certificado_vigente
        or not unit
        or unit.estado != EstadoUnidad.ACTIVA
        or beneficiary.persona.estado != EstadoPersona.ACTIVO
        or not beneficiary.activo
    ):
        return False
    if responsible_group_ids is None:
        responsible_group_ids = set(get_responsable_grupo_ids(user))
    if editable_unit_ids is None:
        editable_unit_ids = set(get_editable_unidad_ids(user))
    return unit.grupo_id in responsible_group_ids or unit.pk in editable_unit_ids


def can_manage_beneficiarios(user, apoderado: Apoderado) -> bool:
    """Whether the actor may administer guardian<->beneficiary links.

    A guardian administrator can either edit relationships that already exist
    within the beneficiary's unit scope, or grant a newly authorized guardian to
    an eligible beneficiary.
    """
    return bool(get_editable_apoderado_relations(user, apoderado)) or get_alta_apoderado_beneficiarios_qs(user).exists()


def get_editable_apoderado_relations(user, apoderado: Apoderado):
    """Active guardian links the actor may edit.

    Shared by the detail permissions and the composed edit payload so the
    "edit relations" action and the editable form section cannot disagree.
    """
    relations = list(
        apoderado.relaciones_beneficiarios.filter(
            activo=True,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
        )
        .select_related("beneficiario__persona", "beneficiario__unidad__rama")
        .order_by("pk")
    )
    if is_full_access(user):
        return relations
    responsible_group_ids = set(get_responsable_grupo_ids(user))
    editable_unit_ids = set(get_editable_unidad_ids(user))
    return [
        relation
        for relation in relations
        if can_manage_apoderado_relation(
            user,
            relation,
            responsible_group_ids=responsible_group_ids,
            editable_unit_ids=editable_unit_ids,
        )
    ]


def get_shared_apoderado_editable_group_ids(user) -> set[int]:
    """Return groups in which a unit manager may edit a shared guardian.

    This scope is intentionally exclusive to the composed guardian editor.  It
    lets a RESPONSABLE/ASISTENTE of one unit maintain the shared guardian data
    and links for that guardian's other active beneficiaries in the *same*
    group.  It must never be reused for beneficiary profile access.
    """
    if is_full_access(user):
        return set(GrupoScout.objects.values_list("pk", flat=True))

    group_ids = set(get_responsable_grupo_ids(user))
    editable_unit_ids = get_editable_unidad_ids(user)
    if editable_unit_ids:
        group_ids.update(
            Unidad.objects.filter(
                pk__in=editable_unit_ids,
                estado=EstadoUnidad.ACTIVA,
            ).values_list("grupo_id", flat=True)
        )
    return group_ids


def get_shared_editable_apoderado_relations(user, apoderado: Apoderado):
    """Active guardian links editable through the shared-guardian editor.

    Unlike ``get_editable_apoderado_relations``, this is group-scoped: an
    operational adult in unit A can edit this guardian's links in unit B only
    when both units belong to a group the adult currently operates.  It does
    not grant visibility or write access to beneficiary resources themselves.
    """
    relations = list(
        apoderado.relaciones_beneficiarios.filter(
            activo=True,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
            beneficiario__unidad__estado=EstadoUnidad.ACTIVA,
        )
        .select_related("beneficiario__persona", "beneficiario__unidad__rama")
        .order_by("pk")
    )
    if is_full_access(user):
        return relations
    group_ids = get_shared_apoderado_editable_group_ids(user)
    return [
        relation
        for relation in relations
        if relation.beneficiario.unidad_id
        and relation.beneficiario.unidad.grupo_id in group_ids
    ]


def get_accessible_progresiones_qs(user):
    if is_full_access(user):
        return RegistroProgresionScout.objects.filter(beneficiario__activo=True).select_related("ciclo")
    return RegistroProgresionScout.objects.filter(
        beneficiario__in=get_editable_beneficiarios_qs(user), beneficiario__activo=True
    ).select_related("ciclo").distinct()


def get_editable_beneficiarios_qs(user):
    """Beneficiaries whose operational/progression data the actor may manage."""
    if is_full_access(user):
        return Beneficiario.objects.filter(activo=True)
    group_ids = get_responsable_grupo_ids(user)
    unit_ids = get_editable_unidad_ids(user)
    filters = Q(unidad_id__in=unit_ids)
    if group_ids:
        filters |= Q(unidad__grupo_id__in=group_ids)
    return Beneficiario.objects.filter(filters, activo=True).distinct()


def can_manage_group_data(user, group_id: int, *, responsible_group_ids=None) -> bool:
    if is_full_access(user):
        return True
    if responsible_group_ids is None:
        responsible_group_ids = get_responsable_grupo_ids(user)
    return group_id in set(responsible_group_ids)


def can_edit_beneficiario(user, beneficiario: Beneficiario) -> bool:
    """Whether the actor may write operational data for ``beneficiario``.

    Read visibility intentionally includes inactive units for authorized users,
    but that must not become write authority.  Staff remains the global
    authority; every other actor needs an active target unit in addition to
    their existing unit/group scope.
    """
    if is_full_access(user):
        return True
    if not beneficiario.activo or beneficiario.persona.estado != EstadoPersona.ACTIVO:
        return False
    unit = getattr(beneficiario, "unidad", None)
    if not unit or unit.estado != EstadoUnidad.ACTIVA:
        return False
    return get_editable_beneficiarios_qs(user).filter(
        pk=beneficiario.pk,
        unidad__estado=EstadoUnidad.ACTIVA,
    ).exists()


def can_deactivate_beneficiario(user, beneficiario: Beneficiario) -> bool:
    """Deactivation authority: group representative or unit manager."""
    if is_full_access(user):
        return True
    if not beneficiario.activo or beneficiario.persona.estado != EstadoPersona.ACTIVO:
        return False
    unit = getattr(beneficiario, "unidad", None)
    if not unit or unit.estado != EstadoUnidad.ACTIVA:
        return False
    return (
        get_unidad_roles(user).filter(
            unidad_id=unit.pk,
            rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
        ).exists()
        or unit.grupo_id in set(get_responsable_grupo_ids(user))
    )


def can_reactivate_beneficiario(user, beneficiario: Beneficiario) -> bool:
    """Reactivation is restricted to the current unit/group operational authority."""
    if beneficiario.activo or beneficiario.persona.estado != EstadoPersona.ACTIVO:
        return False
    if is_full_access(user):
        return True
    unit = getattr(beneficiario, "unidad", None)
    if not unit or unit.estado != EstadoUnidad.ACTIVA:
        return False
    return (
        get_unidad_roles(user).filter(
            unidad_id=unit.pk,
            rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
        ).exists()
        or unit.grupo_id in set(get_responsable_grupo_ids(user))
    )


def can_manage_beneficiario_progression(user, beneficiario: Beneficiario) -> bool:
    return can_edit_beneficiario(user, beneficiario)


def can_edit_progresion(user, progresion: RegistroProgresionScout) -> bool:
    return can_manage_beneficiario_progression(user, progresion.beneficiario)


def get_accessible_ciclos_qs(user):
    if is_full_access(user):
        return CicloTrabajo.objects.all()
    unit_ids = get_unidad_roles(user).filter(
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
        unidad__estado=EstadoUnidad.ACTIVA,
    ).values("unidad_id")
    return CicloTrabajo.objects.filter(
        Q(unidad_id__in=unit_ids) | Q(unidad__grupo_id__in=get_responsable_grupo_ids(user))
    ).distinct()


def can_manage_ciclo(user, ciclo_or_unidad) -> bool:
    unidad = getattr(ciclo_or_unidad, "unidad", ciclo_or_unidad)
    if is_full_access(user) or unidad.grupo_id in set(get_responsable_grupo_ids(user)):
        return True
    return get_unidad_roles(user).filter(
        unidad_id=unidad.pk,
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
        unidad__estado=EstadoUnidad.ACTIVA,
    ).exists()


def can_edit_persona(user, persona: Persona) -> bool:
    return can_edit_persona_identity(user, persona) or can_edit_persona_contact(user, persona)


def get_persona_write_scopes(persona: Persona) -> dict[str, set[int] | bool]:
    """Resolve every authoritative active scope affected by a Persona write.

    This is deliberately separate from ``get_persona_group_ids``: the latter is
    used by read and private-file capabilities, where changing its semantics
    would silently broaden access.  ``indeterminate`` covers a profile or
    relationship whose operational scope cannot be established.
    """
    group_ids: set[int] = set()
    group_only_ids: set[int] = set()
    unit_ids: set[int] = set()
    indeterminate = False

    def add_unit(unit_id, group_id):
        nonlocal indeterminate
        if unit_id is None or group_id is None:
            indeterminate = True
        else:
            unit_ids.add(unit_id)
            group_ids.add(group_id)

    if hasattr(persona, "beneficiario"):
        beneficiario = persona.beneficiario
        if beneficiario.unidad_id and beneficiario.unidad.estado == EstadoUnidad.ACTIVA:
            add_unit(beneficiario.unidad_id, beneficiario.unidad.grupo_id)
        elif beneficiario.unidad_id is None and persona.estado == "ACTIVO":
            indeterminate = True

    if hasattr(persona, "adulto"):
        adulto = persona.adulto
        assignments = adulto.asignaciones_unidad.filter(unidad__estado=EstadoUnidad.ACTIVA)
        for assignment in assignments:
            add_unit(assignment.unidad_id, assignment.unidad.grupo_id)
        # A responsible adult can affect a group even before receiving a unit.
        council_groups = set(adulto.consejos_de_grupo.values_list("grupo_id", flat=True))
        group_ids.update(council_groups)
        group_only_ids.update(council_groups)
        if not assignments.exists() and not adulto.consejos_de_grupo.exists() and persona.estado == "ACTIVO":
            indeterminate = True

    if hasattr(persona, "apoderado"):
        relations = persona.apoderado.relaciones_beneficiarios.filter(activo=True, beneficiario__persona__estado="ACTIVO")
        for relation in relations:
            beneficiary = relation.beneficiario
            if beneficiary.unidad_id and beneficiary.unidad.estado == EstadoUnidad.ACTIVA:
                add_unit(beneficiary.unidad_id, beneficiary.unidad.grupo_id)
            elif beneficiary.unidad_id is None:
                indeterminate = True
        if not relations.exists() and persona.estado == "ACTIVO":
            indeterminate = True

    return {
        "group_ids": group_ids,
        "unit_ids": unit_ids,
        "group_only_ids": group_only_ids,
        "indeterminate": indeterminate,
    }


def _active_editable_unit_ids(user) -> set[int]:
    return set(
        get_unidad_roles(user)
        .filter(rol__in=[RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE], unidad__estado=EstadoUnidad.ACTIVA)
        .values_list("unidad_id", flat=True)
    )


def _covers_persona_scopes(user, scopes, *, identity: bool) -> bool:
    if is_full_access(user):
        return True
    if scopes["indeterminate"] or not scopes["group_ids"]:
        return False
    responsible_groups = set(get_responsable_grupo_ids(user))
    if identity:
        # Unit responsibility is intentionally insufficient for legal identity.
        return scopes["group_ids"].issubset(responsible_groups)
    editable_units = _active_editable_unit_ids(user)
    return all(
        group_id in responsible_groups or unit_id in editable_units
        for unit_id, group_id in _persona_scope_pairs(scopes)
    )


def _persona_scope_pairs(scopes):
    # Unit scopes are the operationally narrow authority. Group-only scopes
    # (ConsejoGrupo) are represented with no unit and require a representative.
    # Resolve unit group IDs without relying on client input.
    unit_groups = dict(Unidad.objects.filter(id__in=scopes["unit_ids"]).values_list("id", "grupo_id"))
    pairs = {(unit_id, unit_groups.get(unit_id)) for unit_id in scopes["unit_ids"]}
    pairs.update((None, group_id) for group_id in scopes["group_only_ids"])
    pairs.update((None, group_id) for group_id in scopes["group_ids"] if group_id not in unit_groups.values())
    return pairs


def can_edit_persona_identity(user, persona: Persona) -> bool:
    """Return whether the actor may edit identity and status fields."""
    if is_full_access(user):
        return True
    # A linked account is always authoritative for its own legal identity.  This
    # does not grant any authority over profiles, assignments, or third parties.
    user_persona = get_user_persona(user)
    if user_persona and user_persona.pk == persona.pk and persona.estado == EstadoPersona.ACTIVO:
        return True
    return _covers_persona_scopes(user, get_persona_write_scopes(persona), identity=True)


def can_edit_beneficiario_persona_identity(user, beneficiario: Beneficiario) -> bool:
    """Authorize the non-RUT identity fields in a beneficiary edit.

    Representatives and staff retain the legal-identity authority already
    granted by ``can_edit_persona_identity``.  A unit responsible or assistant
    may edit a beneficiary assigned to that same active unit, but only when
    every active scope of a shared Persona remains covered by that operator's
    authority.
    This helper deliberately does not broaden the generic Persona endpoint.
    """
    if can_edit_persona_identity(user, beneficiario.persona):
        return True
    if not beneficiario.unidad_id or beneficiario.unidad.estado != EstadoUnidad.ACTIVA:
        return False
    is_unit_operator = get_unidad_roles(user).filter(
        unidad_id=beneficiario.unidad_id,
        rol__in=[RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE],
    ).exists()
    return is_unit_operator and _covers_persona_scopes(
        user,
        get_persona_write_scopes(beneficiario.persona),
        identity=False,
    )


def can_edit_persona_contact(user, persona: Persona) -> bool:
    if is_full_access(user):
        return True
    user_persona = get_user_persona(user)
    if user_persona and user_persona.pk == persona.pk and persona.estado == EstadoPersona.ACTIVO:
        return True
    if user_persona and user_persona.pk == persona.pk and hasattr(user_persona, "apoderado"):
        return True
    return _covers_persona_scopes(user, get_persona_write_scopes(persona), identity=False)


def can_edit_apoderado_persona_identity(user, apoderado: Apoderado) -> bool:
    """Authorize identity edits on the composed guardian surface.

    The generic Persona policy intentionally requires group authority for legal
    identity.  The composed guardian editor has a narrower exception: a unit
    RESPONSABLE/ASISTENTE may edit a shared guardian identity when that unit
    authority covers every active scope of the Persona.  This does not broaden
    the generic Persona endpoint, which rejects guardian writes altogether.
    """
    if not apoderado:
        return False
    persona = apoderado.persona
    if can_edit_persona_identity(user, persona):
        return True
    # The exception applies only to a guardian-only Persona.  A hybrid profile
    # keeps the stricter, all-profile policy above so this surface cannot
    # become a bypass for beneficiary/adult data shared with the same identity.
    if hasattr(persona, "beneficiario") or hasattr(persona, "adulto"):
        return False
    relations = list(
        apoderado.relaciones_beneficiarios.filter(
            activo=True,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
            beneficiario__unidad__estado=EstadoUnidad.ACTIVA,
        ).select_related("beneficiario__unidad")
    )
    if not relations:
        return False
    group_ids = {relation.beneficiario.unidad.grupo_id for relation in relations}
    # Shared editing deliberately stops at the group boundary.  An actor may
    # operate several groups, but that must not merge a guardian's identities
    # across them into one write scope.
    return len(group_ids) == 1 and group_ids.issubset(get_shared_apoderado_editable_group_ids(user))


def can_edit_apoderado_persona_contact(user, apoderado: Apoderado) -> bool:
    """Authorize contact edits on the composed guardian surface."""
    if not apoderado:
        return False
    return can_edit_persona_contact(user, apoderado.persona) or can_edit_apoderado_persona_identity(user, apoderado)


def can_edit_beneficiario_persona_contact(user, beneficiario: Beneficiario) -> bool:
    """Contact authority for VS-04, excluding the own-guardian exception.

    A guardian's self-contact exception applies only to the guardian's own
    Persona.  It must never authorize editing a beneficiary Persona, including
    when that Persona also has a guardian profile.
    """
    if is_full_access(user):
        return True
    return _covers_persona_scopes(user, get_persona_write_scopes(beneficiario.persona), identity=False)


def can_replace_persona_photo(user, persona: Persona) -> bool:
    """Return whether ``user`` may replace the profile photo on ``persona``.

    Media authority is deliberately separate from contact/identity authority:
    Unit operators may replace only a beneficiary's profile photo in their
    unit. Group representatives may replace photos for profiles in their
    group, but neither rule ever grants authority over a shared guardian
    Persona.
    """
    if is_full_access(user):
        return True

    user_persona = get_user_persona(user)
    if user_persona and user_persona.pk == persona.pk:
        adulto = getattr(persona, "adulto", None)
        return (
            persona.estado == EstadoPersona.ACTIVO
            and adulto is not None
            and adulto.rol_principal in {RolAdulto.DIRIGENTE, RolAdulto.GUIA}
        )

    if persona.estado != EstadoPersona.ACTIVO:
        return False

    # A shared Persona may carry more than one profile.  Do not let a
    # beneficiary relation turn an adult or guardian third-party Persona into
    # a media target for a unit operator.
    target_adulto = getattr(persona, "adulto", None)
    if target_adulto is not None:
        group_ids = set(
            target_adulto.asignaciones_unidad.filter(unidad__estado=EstadoUnidad.ACTIVA)
            .values_list("unidad__grupo_id", flat=True)
        )
        return bool(group_ids & set(get_responsable_grupo_ids(user)))
    if getattr(persona, "apoderado", None) is not None:
        return False

    # Unit RESPONSABLE/ASISTENTE authority is only for an active beneficiary
    # assigned to the exact same active unit.  Do not use generic Persona
    # scopes here: those include shared guardian relationships.
    beneficiario = getattr(persona, "beneficiario", None)
    if beneficiario and beneficiario.unidad_id and beneficiario.unidad.estado == EstadoUnidad.ACTIVA:
        if beneficiario.unidad_id in _active_editable_unit_ids(user):
            return True
        if beneficiario.unidad.grupo_id in set(get_responsable_grupo_ids(user)):
            return True

    # A group representative may manage adult profiles assigned to an active
    # unit in that representative's group.  A council/group scope alone is
    # not enough, and unit operators do not gain third-party adult authority.
    # There is intentionally no fallback through Apoderado relations.  A
    # shared guardian Persona must never receive a global media bypass.
    return False


def can_view_persona_portada(user, persona: Persona) -> bool:
    if is_full_access(user):
        return True
    if not (hasattr(persona, "beneficiario") or hasattr(persona, "adulto")):
        return False
    return can_view_persona_photo(user, persona)


def can_replace_persona_portada(user, persona: Persona) -> bool:
    """Return whether ``user`` may replace the cover image on ``persona``.

    Unit RESPONSABLE/ASISTENTE roles may manage both media fields for an active
    beneficiary in their exact active unit. Covers are also available to staff
    and group representatives for active profiles in their group.
    """
    if is_full_access(user):
        return True

    user_persona = get_user_persona(user)
    if user_persona and user_persona.pk == persona.pk:
        adulto = getattr(persona, "adulto", None)
        return (
            persona.estado == EstadoPersona.ACTIVO
            and adulto is not None
            and adulto.rol_principal in {RolAdulto.DIRIGENTE, RolAdulto.GUIA}
        )

    if persona.estado != EstadoPersona.ACTIVO:
        return False
    if getattr(persona, "apoderado", None) is not None:
        return False

    if getattr(persona, "adulto", None) is not None:
        group_ids = set(
            persona.adulto.asignaciones_unidad.filter(unidad__estado=EstadoUnidad.ACTIVA)
            .values_list("unidad__grupo_id", flat=True)
        )
    elif getattr(persona, "beneficiario", None) is not None:
        beneficiario = persona.beneficiario
        if not beneficiario.unidad_id or beneficiario.unidad.estado != EstadoUnidad.ACTIVA:
            return False
        if beneficiario.unidad_id in _active_editable_unit_ids(user):
            return True
        group_ids = {beneficiario.unidad.grupo_id}
    else:
        return False

    return bool(group_ids & set(get_responsable_grupo_ids(user)))


def can_view_persona_photo(user, persona: Persona) -> bool:
    """Return whether the actor may download a person's private photo."""
    if is_full_access(user):
        return True

    # A beneficiary without an active unit has no valid operational scope.
    # Reject it before the self/guardian/group fallbacks so a group
    # representative cannot use a stale beneficiary association to download
    # private images.  This branch is intentionally limited to beneficiaries;
    # generic Persona, adult, and guardian policies remain unchanged.
    if hasattr(persona, "beneficiario"):
        beneficiario = persona.beneficiario
        if not (
            beneficiario.unidad_id
            and Unidad.objects.filter(pk=beneficiario.unidad_id, estado=EstadoUnidad.ACTIVA).exists()
        ):
            return False
        if beneficiario.unidad_id in _active_editable_unit_ids(user):
            return True

    user_persona = get_user_persona(user)
    if not user_persona:
        return False
    if user_persona.pk == persona.pk:
        return True

    if hasattr(persona, "beneficiario") and hasattr(user_persona, "apoderado"):
        if persona.beneficiario.relaciones_apoderados.filter(apoderado=user_persona.apoderado, activo=True).exists():
            return True

    # A guardian Persona can be shared by several beneficiary relations.  Those
    # relations are sufficient for the guardian-specific branch above, but must
    # not be converted into group media authority.  This also covers a Persona
    # that is both an adult and a guardian: group representatives may access the
    # adult profile, never the shared guardian identity.
    if hasattr(persona, "apoderado"):
        return False

    return bool(get_persona_group_ids(persona) & set(get_responsable_grupo_ids(user)))


def can_edit_adulto(user, adulto: Adulto) -> bool:
    return is_full_access(user)


def can_manage_adulto_team(user, adulto: Adulto) -> bool:
    """Authority to edit an adult record from the team-management flow."""
    if not adulto.activo:
        return False
    if is_full_access(user):
        return True
    group_ids = set(
        adulto.asignaciones_unidad.filter(unidad__estado=EstadoUnidad.ACTIVA)
        .values_list("unidad__grupo_id", flat=True)
    )
    # Unit roles are operational roles. Only a representative covering every
    # active group of a shared adult profile may edit the adult team record.
    return bool(group_ids and group_ids.issubset(set(get_responsable_grupo_ids(user))))


def can_send_invitation(user, adulto: Adulto) -> bool:
    """Use the same unit/group authority as the adult alta, never frontend metadata."""
    if not adulto or adulto.persona.estado != EstadoPersona.PENDIENTE_CONFIRMACION:
        return False
    if not adulto.persona.usuario_id or adulto.persona.usuario.is_active or not adulto.persona.email:
        return False
    if is_full_access(user):
        return True
    assignments = list(adulto.asignaciones_unidad.select_related("unidad").filter(unidad__estado=EstadoUnidad.ACTIVA))
    if not assignments:
        return False
    responsible_groups = set(get_responsable_grupo_ids(user))
    editable_units = set(get_editable_unidad_ids(user))
    return all(a.unidad.grupo_id in responsible_groups or a.unidad_id in editable_units for a in assignments)


def can_download_adulto_certificate(user, adulto: Adulto) -> bool:
    if is_full_access(user):
        return True
    group_ids = set(adulto.asignaciones_unidad.values_list("unidad__grupo_id", flat=True))
    return bool(group_ids & set(get_responsable_grupo_ids(user)))


def can_renew_adulto_certificate(user, adulto: Adulto) -> bool:
    return can_download_adulto_certificate(user, adulto)


def can_reassign_beneficiario(user, beneficiario: Beneficiario, destination: Unidad) -> bool:
    """Return whether the actor may move a beneficiary between assignments."""
    if is_full_access(user):
        return True
    if not beneficiario.unidad_id or not destination or beneficiario.unidad.estado != EstadoUnidad.ACTIVA:
        return False
    if destination.estado != EstadoUnidad.ACTIVA:
        return False

    source_unit_id = beneficiario.unidad_id
    destination_unit_id = destination.id
    responsable_groups = set(get_responsable_grupo_ids(user))
    if responsable_groups:
        source_group_id = beneficiario.unidad.grupo_id
        if source_group_id in responsable_groups and destination.grupo_id in responsable_groups:
            return True

    editable_unit_ids = set(get_editable_unidad_ids(user))
    return source_unit_id in editable_unit_ids and destination_unit_id in editable_unit_ids


def get_beneficiario_reassignment_unidades_qs(user, beneficiario: Beneficiario):
    """Active destinations allowed by the source-and-destination policy."""
    active = Unidad.objects.filter(estado=EstadoUnidad.ACTIVA)
    if is_full_access(user):
        return active
    if not beneficiario or not beneficiario.unidad_id:
        return active.none()
    responsible_groups = set(get_responsable_grupo_ids(user))
    if beneficiario.unidad.grupo_id in responsible_groups:
        return active.filter(grupo_id__in=responsible_groups)
    editable = set(get_editable_unidad_ids(user))
    if beneficiario.unidad_id not in editable:
        return active.none()
    return active.filter(pk__in=editable)


def can_edit_apoderado(user, apoderado: Apoderado) -> bool:
    user_persona = get_user_persona(user)
    return bool(is_full_access(user) or (user_persona and getattr(user_persona, "apoderado", None) == apoderado))


def can_edit_apoderado_committee(user, apoderado: Apoderado) -> bool:
    return is_full_access(user)


def can_edit_unidad(user, unidad: Unidad, *, responsible_group_ids=None) -> bool:
    """Whether ``user`` may edit the complete unit resource.

    Unit leadership is deliberately narrower than group representation: only
    the current responsible of this *active* unit, with the same operational
    certificate requirements used by the rest of the API, gets unit-edit
    authority.  In particular, an assignment left on an inactive unit must
    not be a way to reactivate it.
    """
    if can_manage_group_data(user, unidad.grupo_id, responsible_group_ids=responsible_group_ids):
        return True
    if is_full_access(user) or unidad.estado != EstadoUnidad.ACTIVA:
        return False
    return get_unidad_roles(user).filter(
        unidad_id=unidad.pk,
        unidad__estado=EstadoUnidad.ACTIVA,
        rol=RolAdultoUnidad.RESPONSABLE,
    ).exists()


def can_reactivate_unidad(user, unidad: Unidad, *, responsible_group_ids=None) -> bool:
    """Whether the actor may explicitly reactivate an inactive unit.

    Reactivation is a group-governance operation.  In particular, an adult
    assignment left on an inactive unit is historical data and must not grant
    its former holder authority to reopen that unit.
    """
    if not unidad or unidad.estado != EstadoUnidad.INACTIVA:
        return False
    return can_manage_group_data(
        user,
        unidad.grupo_id,
        responsible_group_ids=responsible_group_ids,
    )


def can_manage_unidad_memberships(user, unidad: Unidad, *, editable_unit_ids=None) -> bool:
    """Whether the actor may manage memberships and subgroup structure in a unit."""
    if can_manage_group_data(user, unidad.grupo_id):
        return True
    if editable_unit_ids is None:
        editable_unit_ids = get_editable_unidad_ids(user)
    return unidad.pk in set(editable_unit_ids)


def can_create_subgrupo(user, unidad: Unidad, *, editable_unit_ids=None) -> bool:
    """Whether the actor may create subgroups in the assigned unit."""
    return can_manage_unidad_memberships(
        user,
        unidad,
        editable_unit_ids=editable_unit_ids,
    )


def can_edit_subgrupo(user, subgrupo: Subgrupo, *, editable_unit_ids=None) -> bool:
    """Whether the actor may edit a subgroup in its assigned unit."""
    return can_manage_unidad_memberships(
        user,
        subgrupo.unidad,
        editable_unit_ids=editable_unit_ids,
    )


def can_manage_unidad_branding(user, unidad: Unidad) -> bool:
    """Only group authority or the current responsible of an active unit."""
    if can_manage_group_data(user, unidad.grupo_id):
        return True
    if is_full_access(user) or unidad.estado != EstadoUnidad.ACTIVA:
        return False
    return get_unidad_roles(user).filter(
        unidad_id=unidad.pk,
        unidad__estado=EstadoUnidad.ACTIVA,
        rol=RolAdultoUnidad.RESPONSABLE,
    ).exists()


def get_persona_detail_permissions(user, persona: Persona) -> dict[str, bool]:
    return {
        "can_edit": can_edit_persona(user, persona),
        "can_edit_identity": can_edit_persona_identity(user, persona),
        "can_edit_contact": can_edit_persona_contact(user, persona),
        "can_replace_photo": can_replace_persona_photo(user, persona),
        "can_download_photo": can_view_persona_photo(user, persona),
        "can_replace_portada": can_replace_persona_portada(user, persona),
        "can_download_portada": can_view_persona_portada(user, persona),
    }


def can_manage_adult_assignments(user, adulto: Adulto) -> bool:
    """Authority to add or edit this adult's unit assignments.

    Unit leaders are intentionally excluded: only staff or a representative of
    a group where the adult is already assigned may manage the assignments.
    """
    if is_full_access(user):
        return True
    group_ids = set(
        adulto.asignaciones_unidad.filter(unidad__estado=EstadoUnidad.ACTIVA)
        .values_list("unidad__grupo_id", flat=True)
    )
    return bool(group_ids & set(get_responsable_grupo_ids(user)))


def get_editable_principal_roles(user, adulto: Adulto) -> list[str]:
    """Roles the actor may assign through the adult profile PATCH."""
    if is_full_access(user):
        return list(RolAdulto.values)
    if not can_manage_adulto_team(user, adulto):
        return []
    # B11-05: representatives may not grant group responsibility or guardianship
    # from this flow; those remain staff-only.
    return [RolAdulto.DIRIGENTE, RolAdulto.GUIA, RolAdulto.COLABORADOR]


def get_adulto_detail_permissions(user, adulto: Adulto) -> dict[str, bool]:
    return {
        # The adult detail PATCH is governed by the team-management policy,
        # not by the legacy staff-only helper.  Keep this flag aligned with
        # the endpoint so representatives see the capability they actually
        # have, while unit leaders remain denied by can_manage_adulto_team.
        "can_edit": can_manage_adulto_team(user, adulto),
        # Editing the shared Persona identity reuses the Persona policy; the
        # adult profile PATCH never accepts identity fields.
        "can_edit_persona": can_edit_persona(user, adulto.persona),
        "can_manage_adult_assignments": can_manage_adult_assignments(user, adulto),
        "can_download_photo": can_view_persona_photo(user, adulto.persona),
        "can_replace_photo": can_replace_persona_photo(user, adulto.persona),
        "can_replace_portada": can_replace_persona_portada(user, adulto.persona),
        "can_download_portada": can_view_persona_portada(user, adulto.persona),
        "can_download_certificate": can_download_adulto_certificate(user, adulto),
        "can_renew_certificate": can_renew_adulto_certificate(user, adulto),
        "can_send_invitation": can_send_invitation(user, adulto),
        "can_deactivate": can_deactivate_adulto(user, adulto),
        "can_reactivate": can_reactivate_adulto(user, adulto),
    }


def can_deactivate_adulto(user, adulto: Adulto) -> bool:
    """Whether an adult profile can be logically retired by the actor."""
    if not adulto or not adulto.activo:
        return False
    return can_manage_adulto_team(user, adulto)


def can_reactivate_adulto(user, adulto: Adulto) -> bool:
    """Whether an inactive adult can safely recover its preserved assignment."""
    if not adulto or adulto.activo or adulto.persona.estado != EstadoPersona.ACTIVO:
        return False
    assignments = adulto.asignaciones_unidad.filter(unidad__estado=EstadoUnidad.ACTIVA)
    group_ids = set(assignments.values_list("unidad__grupo_id", flat=True))
    if not group_ids:
        return False
    if is_full_access(user):
        return True
    return group_ids.issubset(set(get_responsable_grupo_ids(user)))


def get_beneficiario_detail_permissions(user, beneficiario: Beneficiario) -> dict[str, bool]:
    can_edit_identity = can_edit_beneficiario_persona_identity(user, beneficiario)
    can_edit_contact = can_edit_beneficiario_persona_contact(user, beneficiario)
    can_edit_profile_data = can_edit_beneficiario(user, beneficiario)
    return {
        "can_edit": can_edit_identity or can_edit_contact or can_edit_profile_data,
        "can_edit_identity": can_edit_identity,
        "can_edit_contact": can_edit_contact,
        "can_edit_profile_data": can_edit_profile_data,
        "can_download_photo": can_view_persona_photo(user, beneficiario.persona),
        "can_replace_photo": can_replace_persona_photo(user, beneficiario.persona),
        "can_replace_portada": can_replace_persona_portada(user, beneficiario.persona),
        "can_download_portada": can_view_persona_portada(user, beneficiario.persona),
        "can_manage_progression": can_edit_profile_data,
        "can_view_medical_records": can_access_medical_beneficiario(user, beneficiario),
        "can_reassign_unit": bool(beneficiario.unidad_id) and get_beneficiario_reassignment_unidades_qs(
            user, beneficiario
        ).exists(),
        "can_add_apoderado": can_add_apoderado(user, beneficiario),
        "can_deactivate": can_deactivate_beneficiario(user, beneficiario),
        "can_reactivate": can_reactivate_beneficiario(user, beneficiario),
    }


def get_beneficiario_deactivation_meta(user, beneficiario: Beneficiario) -> dict:
    relations = ApoderadoBeneficiario.objects.filter(
        beneficiario=beneficiario, activo=True
    )
    guardian_ids = list(relations.values_list("apoderado_id", flat=True))
    guardians_with_other_active = set(
        ApoderadoBeneficiario.objects.filter(
            apoderado_id__in=guardian_ids,
            activo=True,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
        ).exclude(beneficiario_id=beneficiario.pk).values_list("apoderado_id", flat=True)
    )
    return {
        "can_deactivate": can_deactivate_beneficiario(user, beneficiario),
        "beneficiario_activo": bool(
            beneficiario.activo and beneficiario.persona.estado == EstadoPersona.ACTIVO
        ),
        "apoderados_activos": len(guardian_ids),
        "apoderados_que_se_deshabilitaran": sum(
            guardian_id not in guardians_with_other_active for guardian_id in guardian_ids
        ),
    }


def get_apoderado_detail_permissions(user, apoderado: Apoderado) -> dict[str, bool]:
    # The generic guardian PATCH intentionally remains limited to the guardian's
    # own profile.  The composed editor is a separate, scoped surface: group
    # representatives and unit managers may edit authorized identity/contact
    # fields and/or relationships belonging to units they administer.
    can_edit_composed = bool(
        can_edit_persona_identity(user, apoderado.persona)
        or can_edit_persona_contact(user, apoderado.persona)
        or get_shared_editable_apoderado_relations(user, apoderado)
    )
    return {
        "can_edit": bool(can_edit_apoderado(user, apoderado) or can_edit_composed),
        "can_download_photo": can_view_persona_photo(user, apoderado.persona),
        "can_edit_committee": can_edit_apoderado_committee(user, apoderado),
        "can_edit_relationships": bool(get_shared_editable_apoderado_relations(user, apoderado)),
        "can_manage_beneficiaries": can_manage_beneficiarios(user, apoderado),
    }


def get_unidad_detail_permissions(user, unidad: Unidad) -> dict[str, bool]:
    return {"can_edit": can_edit_unidad(user, unidad)}


def get_persona_group_ids(persona: Persona) -> set[int]:
    group_ids = set()
    if hasattr(persona, "beneficiario") and persona.beneficiario.unidad_id:
        group_ids.add(persona.beneficiario.unidad.grupo_id)
    if hasattr(persona, "adulto"):
        group_ids.update(persona.adulto.asignaciones_unidad.values_list("unidad__grupo_id", flat=True))
    if hasattr(persona, "apoderado"):
        group_ids.update(
            persona.apoderado.relaciones_beneficiarios.exclude(beneficiario__unidad__isnull=True).values_list(
                "beneficiario__unidad__grupo_id", flat=True
            )
        )
    return group_ids


def can_view_expanded_persona_pii(user, persona: Persona) -> bool:
    if is_full_access(user):
        return True
    # Guardians need their own contact data to update it; other unit roles do
    # not gain broader PII merely by viewing their own personnel record.
    if get_user_persona(user) == persona and hasattr(persona, "apoderado"):
        return True
    return bool(get_persona_group_ids(persona) & set(get_responsable_grupo_ids(user)))


def can_view_operational_persona_pii(user, persona: Persona) -> bool:
    if can_view_expanded_persona_pii(user, persona):
        return True
    return bool(
        get_persona_group_ids(persona)
        & set(Unidad.objects.filter(id__in=get_editable_unidad_ids(user)).values_list("grupo_id", flat=True))
    )


def can_view_dashboard_group(user, group_id: int) -> bool:
    return get_accessible_grupos_qs(user).filter(id=group_id).exists()


def get_accessible_subgrupos_qs(user):
    if is_full_access(user):
        return Subgrupo.objects.all()
    return Subgrupo.objects.filter(unidad__in=get_accessible_unidades_qs(user))


def get_accessible_subgrupo_miembros_qs(user):
    if is_full_access(user):
        return SubgrupoMiembro.objects.all()
    return SubgrupoMiembro.objects.filter(subgrupo__in=get_accessible_subgrupos_qs(user))
