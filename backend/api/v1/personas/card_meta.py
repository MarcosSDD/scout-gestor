from django.db.models import Q

from api.v1.access import (
    _active_editable_unit_ids,
    get_responsable_grupo_ids,
    get_user_persona,
    is_full_access,
)
from unidades.models import EstadoUnidad
from personas.models import Persona


def card_meta_for_page(*, user, page):
    """Build private-photo capabilities for the already scoped list page.

    The authorization predicates mirror ``can_view_persona_photo`` exactly,
    but resolve them for the whole page in one query instead of calling the
    permission once per row.  The list queryset must already be scoped; this
    function never expands that queryset or emits a photo URL.
    """
    rows = list(page)
    persona_ids = {row.persona_id for row in rows}
    authorized_ids = set()

    if is_full_access(user):
        authorized_ids = persona_ids
    else:
        user_persona = get_user_persona(user)
        if user_persona is not None:
            # ``can_view_persona_photo`` applies the active-unit guard only
            # after identifying a beneficiary.  Do not put that guard around
            # the whole expression: adult/apoderado cards retain their own
            # self/group policies.
            active_beneficiary = Q(beneficiario__unidad__estado=EstadoUnidad.ACTIVA)
            own_persona = Q(pk=user_persona.pk) & (
                Q(beneficiario__isnull=True) | active_beneficiary
            )
            photo_scope = own_persona

            editable_unit_ids = _active_editable_unit_ids(user)
            if editable_unit_ids:
                photo_scope |= active_beneficiary & Q(
                    beneficiario__unidad_id__in=editable_unit_ids,
                )

            responsible_group_ids = get_responsable_grupo_ids(user)
            if responsible_group_ids:
                photo_scope |= (
                    active_beneficiary
                    & Q(beneficiario__unidad__grupo_id__in=responsible_group_ids)
                    | Q(adulto__asignaciones_unidad__unidad__grupo_id__in=responsible_group_ids)
                    | Q(
                        apoderado__relaciones_beneficiarios__beneficiario__unidad__grupo_id__in=responsible_group_ids,
                        apoderado__relaciones_beneficiarios__beneficiario__unidad__isnull=False,
                    )
                )
            if hasattr(user_persona, "apoderado"):
                photo_scope |= (
                    active_beneficiary
                    & Q(
                        beneficiario__relaciones_apoderados__apoderado=user_persona.apoderado,
                        beneficiario__relaciones_apoderados__activo=True,
                    )
                )

            authorized_ids = set(
                Persona.objects.filter(pk__in=persona_ids)
                .filter(photo_scope)
                .values_list("pk", flat=True)
            )

    return {
        str(row.pk): {
            "foto_disponible": bool(row.persona.foto) if row.persona_id in authorized_ids else False,
            "can_download_photo": row.persona_id in authorized_ids,
        }
        for row in rows
    }
