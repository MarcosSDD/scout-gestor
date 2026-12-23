from django.db.models import Count, Exists, OuterRef, Q

from api.v1.access import get_medical_scope_beneficiarios_qs, get_unidad_roles
from salud.models import FichaMedica
from unidades.models import EstadoUnidad, RolAdultoUnidad, Unidad


def get_assigned_unit_medical_coverage(user, group_id):
    """Aggregate coverage for the actor's own operational unit, never the group.

    An adult has at most one assignment. Group authority or staff status alone
    does not select a unit for this personal widget.
    """
    assignments = get_unidad_roles(user).filter(
        rol__in=(RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE),
    )
    unit = Unidad.objects.filter(
        pk__in=assignments.values("unidad_id"),
        grupo_id=group_id,
        estado=EstadoUnidad.ACTIVA,
    ).values("id", "nombre").first()
    if unit is None:
        return None

    records = FichaMedica.objects.filter(
        persona_id=OuterRef("persona_id"), archivada_at__isnull=True,
    )
    counts = get_medical_scope_beneficiarios_qs(user).filter(
        unidad_id=unit["id"],
    ).annotate(has_record=Exists(records)).aggregate(
        total=Count("pk", distinct=True),
        covered=Count("pk", filter=Q(has_record=True), distinct=True),
    )
    total, covered = counts["total"], counts["covered"]
    return {
        "unidad": unit,
        "total_beneficiarios_activos": total,
        "beneficiarios_con_ficha": covered,
        "beneficiarios_sin_ficha": total - covered,
        "porcentaje": round(covered / total * 100, 2) if total else 0.0,
    }
