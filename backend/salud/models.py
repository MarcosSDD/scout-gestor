from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.core.validators import MinValueValidator
from django.utils import timezone
from pathlib import Path
from uuid import uuid4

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


def private_ficha_medica_adjunto_upload_to(instance, filename):
    return f"salud/fichas-medicas/{uuid4().hex}{Path(filename).suffix.lower()}"


class FichaMedicaAdjunto(models.Model):
    class EstadoPublicacion(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente de publicación"
        PUBLICADO = "PUBLICADO", "Publicado"

    class Tipo(models.TextChoices):
        SEGURO = "SEGURO", "Seguro"
        RECETA = "RECETA", "Receta"
        CARNET_CONTROL = "CARNET_CONTROL", "Carné de control"
        OTRO = "OTRO", "Otro"

    ficha = models.ForeignKey(FichaMedica, on_delete=models.PROTECT, related_name="adjuntos")
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    nombre_original = models.CharField(max_length=180)
    archivo = models.FileField(upload_to=private_ficha_medica_adjunto_upload_to, max_length=255)
    contenido_pendiente = models.BinaryField(null=True, editable=False)
    estado_publicacion = models.CharField(
        max_length=12, choices=EstadoPublicacion.choices,
        default=EstadoPublicacion.PUBLICADO,
    )
    tamano = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    mime_type = models.CharField(max_length=40)
    sha256 = models.CharField(max_length=64)
    cargado_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="adjuntos_medicos_cargados")
    created_at = models.DateTimeField(auto_now_add=True)
    archivada_at = models.DateTimeField(null=True, blank=True)
    archivada_por = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="adjuntos_medicos_archivados")
    motivo_archivo = models.CharField(max_length=255, blank=True)

    class Meta:
        ordering = ["-created_at", "-pk"]
        indexes = [
            models.Index(fields=["ficha", "created_at"], name="salud_adjunto_ficha_fecha_idx"),
            models.Index(fields=["estado_publicacion", "created_at"], name="salud_adjunto_pub_estado_idx"),
        ]
        verbose_name = "Adjunto de ficha médica"
        verbose_name_plural = "Adjuntos de ficha médica"


class EventoAuditoriaFichaMedica(models.Model):
    class Tipo(models.TextChoices):
        CREACION = "CREACION", "Creación"
        LECTURA = "LECTURA", "Lectura"
        EDICION = "EDICION", "Edición"
        CARGA_ADJUNTO = "CARGA_ADJUNTO", "Carga de adjunto"
        DESCARGA_ADJUNTO = "DESCARGA_ADJUNTO", "Descarga de adjunto"

    ficha = models.ForeignKey(FichaMedica, on_delete=models.PROTECT, related_name="eventos_auditoria")
    adjunto = models.ForeignKey(
        FichaMedicaAdjunto, on_delete=models.CASCADE, null=True, blank=True,
        related_name="eventos_auditoria",
    )
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name="eventos_ficha_medica")
    tipo = models.CharField(max_length=16, choices=Tipo.choices)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [models.Index(fields=["ficha", "tipo", "created_at"], name="salud_audit_ficha_tipo_idx")]
        constraints = [
            models.UniqueConstraint(
                fields=["adjunto", "tipo"],
                condition=models.Q(adjunto__isnull=False, tipo="CARGA_ADJUNTO"),
                name="salud_audit_adjunto_carga_uniq",
            )
        ]
        verbose_name = "Evento de auditoría de ficha médica"
        verbose_name_plural = "Eventos de auditoría de fichas médicas"
