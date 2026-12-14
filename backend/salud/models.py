from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone

from common.models import TimeStampedModel
from salud.validators import SCHEMA_VERSION_AGSCH_V1, validate_ficha_medica_data
from simple_history.models import HistoricalRecords


class FichaMedica(TimeStampedModel):
    persona = models.ForeignKey("personas.Persona", on_delete=models.PROTECT, related_name="fichas_medicas")
    schema_version = models.CharField(max_length=80, default=SCHEMA_VERSION_AGSCH_V1)
    fecha_llenado = models.DateField()
    datos = models.JSONField()
    snapshot = models.JSONField(editable=False)
    declaracion_version = models.CharField(max_length=80)
    declaracion_aceptada = models.BooleanField(default=False)
    declarante_nombre = models.CharField(max_length=160)
    declarante_relacion = models.CharField(max_length=80)
    declarante_telefono = models.CharField(max_length=30)
    responsable_unidad_nombre = models.CharField(max_length=160)
    creada_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="fichas_medicas_creadas")
    actualizada_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="fichas_medicas_actualizadas")
    archivada_at = models.DateTimeField(null=True, blank=True)
    archivada_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="fichas_medicas_archivadas")
    motivo_archivo = models.CharField(max_length=255, blank=True)
    history = HistoricalRecords()

    class Meta:
        ordering = ["-fecha_llenado", "-created_at"]
        indexes = [models.Index(fields=["persona", "fecha_llenado"], name="salud_ficha_persona_fecha_idx")]
        verbose_name = "Ficha médica"
        verbose_name_plural = "Fichas médicas"

    def clean(self):
        errors = {}
        try:
            validate_ficha_medica_data(schema_version=self.schema_version, datos=self.datos)
        except ValidationError as exc:
            errors.update(exc.message_dict if hasattr(exc, "message_dict") else {"datos": exc.messages})
        if not self.declaracion_aceptada:
            errors["declaracion_aceptada"] = "Debe aceptar la declaración para registrar la ficha."
        if self.fecha_llenado and self.fecha_llenado > timezone.localdate():
            errors["fecha_llenado"] = "La fecha de llenado no puede ser futura."
        if errors:
            raise ValidationError(errors)


class EventoAuditoriaFichaMedica(models.Model):
    class Tipo(models.TextChoices):
        CREACION = "CREACION", "Creación"
        LECTURA = "LECTURA", "Lectura"
        EDICION = "EDICION", "Edición"

    ficha = models.ForeignKey(FichaMedica, on_delete=models.PROTECT, related_name="eventos_auditoria")
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="eventos_ficha_medica")
    tipo = models.CharField(max_length=16, choices=Tipo.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["ficha", "tipo", "created_at"], name="salud_audit_ficha_tipo_idx")]
        verbose_name = "Evento de auditoría de ficha médica"
        verbose_name_plural = "Eventos de auditoría de fichas médicas"
