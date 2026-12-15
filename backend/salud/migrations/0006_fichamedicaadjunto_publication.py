from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("salud", "0005_alter_eventoauditoriafichamedica_tipo_and_more")]

    operations = [
        migrations.AddField(
            model_name="fichamedicaadjunto",
            name="contenido_pendiente",
            field=models.BinaryField(editable=False, null=True),
        ),
        migrations.AddField(
            model_name="fichamedicaadjunto",
            name="estado_publicacion",
            field=models.CharField(
                choices=[("PENDIENTE", "Pendiente de publicación"), ("PUBLICADO", "Publicado")],
                default="PUBLICADO", max_length=12,
            ),
        ),
        migrations.AddIndex(
            model_name="fichamedicaadjunto",
            index=models.Index(
                fields=["estado_publicacion", "created_at"],
                name="salud_adjunto_pub_estado_idx",
            ),
        ),
        migrations.AddField(
            model_name="eventoauditoriafichamedica",
            name="adjunto",
            field=models.ForeignKey(
                blank=True, null=True, on_delete=models.deletion.CASCADE,
                related_name="eventos_auditoria", to="salud.fichamedicaadjunto",
            ),
        ),
        migrations.AddConstraint(
            model_name="eventoauditoriafichamedica",
            constraint=models.UniqueConstraint(
                condition=models.Q(adjunto__isnull=False, tipo="CARGA_ADJUNTO"),
                fields=("adjunto", "tipo"), name="salud_audit_adjunto_carga_uniq",
            ),
        ),
    ]
