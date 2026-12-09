import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("personas", "0016_apoderado_activo_apoderado_baja_por_and_more")]

    operations = [
        migrations.AddField(
            model_name="apoderado",
            name="baja_beneficiario",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="apoderados_desactivados_por_baja", to="personas.beneficiario"),
        ),
        migrations.AddField(
            model_name="apoderadobeneficiario",
            name="baja_beneficiario",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="relaciones_suspendidas_por_baja", to="personas.beneficiario"),
        ),
        migrations.AddField(
            model_name="historicalapoderado",
            name="baja_beneficiario",
            field=models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.DO_NOTHING, related_name="+", to="personas.beneficiario"),
        ),
        migrations.AddField(
            model_name="historicalapoderadobeneficiario",
            name="baja_beneficiario",
            field=models.ForeignKey(blank=True, db_constraint=False, null=True, on_delete=django.db.models.deletion.DO_NOTHING, related_name="+", to="personas.beneficiario"),
        ),
    ]
