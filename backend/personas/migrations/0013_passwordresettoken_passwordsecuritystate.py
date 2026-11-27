from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("personas", "0012_invitacioncuenta_delivery_error_and_more")]

    operations = [
        migrations.CreateModel(
            name="PasswordResetToken",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("token_hash", models.CharField(max_length=64, unique=True)),
                ("expires_at", models.DateTimeField()),
                ("used_at", models.DateTimeField(blank=True, null=True)),
                ("revoked_at", models.DateTimeField(blank=True, null=True)),
                ("sent_at", models.DateTimeField(blank=True, null=True)),
                ("estado_entrega", models.CharField(choices=[("PENDIENTE", "Pendiente"), ("ENVIADA", "Enviada"), ("ERROR", "Error de entrega")], default="PENDIENTE", max_length=12)),
                ("delivery_error", models.CharField(blank=True, max_length=500)),
                ("usuario", models.ForeignKey(on_delete=models.deletion.CASCADE, related_name="password_reset_tokens", to=settings.AUTH_USER_MODEL)),
            ],
            options={"indexes": [models.Index(fields=["usuario", "expires_at"], name="personas_pa_usuario_d58cb2_idx")]},
        ),
        migrations.CreateModel(
            name="PasswordSecurityState",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("password_changed_at", models.DateTimeField(blank=True, null=True)),
                ("usuario", models.OneToOneField(on_delete=models.deletion.CASCADE, related_name="password_security_state", to=settings.AUTH_USER_MODEL)),
            ],
        ),
    ]
