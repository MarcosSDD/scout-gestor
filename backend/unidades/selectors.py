from django.db.models import Count, IntegerField, OuterRef, Subquery, Value
from django.db.models.functions import Coalesce

from personas.models import Beneficiario, EstadoPersona
from unidades.models import AdultoUnidadRol, Subgrupo, Unidad


def duplicate_adult_unit_role_pairs():
    """Return duplicate adult/unit assignments that block the role migration."""
    return (
        AdultoUnidadRol.objects.values("unidad_id", "adulto_id")
        .annotate(total=Count("id"))
        .filter(total__gt=1)
        .order_by("unidad_id", "adulto_id")
    )


def duplicate_adult_assignments():
    """Return adults assigned to more than one unit, before enforcing the invariant."""
    return (
        AdultoUnidadRol.objects.values("adulto_id")
        .annotate(total=Count("id"), unidades=Count("unidad_id", distinct=True))
        .filter(unidades__gt=1)
        .order_by("adulto_id")
    )


def unidad_detail_summary(unidad_id: int) -> dict[str, int]:
    """Return one unit's structural counters using a single SQL query."""
    active_beneficiarios = (
        Beneficiario.objects.filter(
            unidad_id=OuterRef("pk"), persona__estado=EstadoPersona.ACTIVO
        )
        .values("unidad_id")
        .annotate(total=Count("pk"))
        .values("total")
    )
    subgroups = (
        Subgrupo.objects.filter(unidad_id=OuterRef("pk"))
        .values("unidad_id")
        .annotate(total=Count("pk"))
        .values("total")
    )
    adult_assignments = (
        AdultoUnidadRol.objects.filter(unidad_id=OuterRef("pk"))
        .values("unidad_id")
        .annotate(total=Count("pk"))
        .values("total")
    )
    row = (
        Unidad.objects.filter(pk=unidad_id)
        .annotate(
            beneficiarios_activos=Coalesce(
                Subquery(active_beneficiarios, output_field=IntegerField()), Value(0)
            ),
            subgrupos_count=Coalesce(
                Subquery(subgroups, output_field=IntegerField()), Value(0)
            ),
            adultos_asignados=Coalesce(
                Subquery(adult_assignments, output_field=IntegerField()), Value(0)
            ),
        )
        .values("beneficiarios_activos", "subgrupos_count", "adultos_asignados")
        .get()
    )
    return {
        "beneficiarios_activos": row["beneficiarios_activos"],
        "subgrupos": row["subgrupos_count"],
        "adultos_asignados": row["adultos_asignados"],
    }
