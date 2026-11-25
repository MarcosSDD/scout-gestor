from django.db import migrations, models
from django.db.models import Count


def abort_if_adult_has_multiple_units(apps, schema_editor):
    Assignment = apps.get_model("unidades", "AdultoUnidadRol")
    duplicates = list(
        Assignment.objects.values("adulto_id")
        .annotate(total=Count("id"), unidades=Count("unidad_id", distinct=True))
        .filter(unidades__gt=1)
        .order_by("adulto_id")
    )
    if duplicates:
        report = ", ".join(
            f"adulto={row['adulto_id']} asignaciones={row['total']} unidades={row['unidades']}"
            for row in duplicates
        )
        raise RuntimeError(
            "No se puede aplicar la regla de una asignacion por adulto. "
            f"Corrija estas filas: {report}. "
            "Ejecute verificar_asignaciones_adulto para obtener el reporte."
        )


class Migration(migrations.Migration):
    dependencies = [("unidades", "0003_adultounidadrol_one_role_per_unit")]

    operations = [
        migrations.RunPython(abort_if_adult_has_multiple_units, migrations.RunPython.noop),
        migrations.RemoveConstraint(
            model_name="adultounidadrol",
            name="uq_adulto_por_unidad",
        ),
        migrations.AddConstraint(
            model_name="adultounidadrol",
            constraint=models.UniqueConstraint(fields=("adulto",), name="uq_adulto_una_asignacion"),
        ),
    ]
