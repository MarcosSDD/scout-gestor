from pathlib import Path
from uuid import uuid4

from django.conf import settings
from django.db import models

from catalogos.models import ComposicionPermitida
from common.models import TimeStampedModel
from common.validators import validar_imagen_unidad
from simple_history.models import HistoricalRecords


class EstadoUnidad(models.TextChoices):
    ACTIVA = "ACTIVA", "Activa"
    INACTIVA = "INACTIVA", "Inactiva"


class RolAdultoUnidad(models.TextChoices):
    RESPONSABLE = "RESPONSABLE", "Responsable de unidad"
    ASISTENTE = "ASISTENTE", "Asistente"
    COLABORADOR = "COLABORADOR", "Colaborador"


def private_unidad_logo_upload_to(instance, filename):
    return f"unidades/{instance.pk or 'new'}/logo/{uuid4().hex}{Path(filename).suffix.lower()}"


def private_unidad_portada_upload_to(instance, filename):
    return f"unidades/{instance.pk or 'new'}/portada/{uuid4().hex}{Path(filename).suffix.lower()}"


class Unidad(TimeStampedModel):
    grupo = models.ForeignKey("organizacion.GrupoScout", on_delete=models.CASCADE, related_name="unidades")
    rama = models.ForeignKey("catalogos.Rama", on_delete=models.PROTECT, related_name="unidades")
    nombre = models.CharField(max_length=120)
    tipo_composicion = models.CharField(
        max_length=20,
        choices=ComposicionPermitida.choices,
        blank=True,
    )
    estado = models.CharField(max_length=10, choices=EstadoUnidad.choices, default=EstadoUnidad.ACTIVA)
    fecha_baja = models.DateTimeField(null=True, blank=True)
    motivo_baja = models.CharField(max_length=255, blank=True, null=True, default="")
    baja_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="unidades_dadas_de_baja",
    )
    cupo_maximo = models.PositiveIntegerField(null=True, blank=True)
    logo = models.ImageField(upload_to=private_unidad_logo_upload_to, blank=True, null=True, validators=[validar_imagen_unidad])
    portada = models.ImageField(upload_to=private_unidad_portada_upload_to, blank=True, null=True, validators=[validar_imagen_unidad])
    history = HistoricalRecords()

    class Meta:
        ordering = ["nombre"]
        constraints = [
            models.UniqueConstraint(fields=["grupo", "nombre"], name="uq_unidad_nombre_por_grupo"),
        ]
        verbose_name = "Unidad"
        verbose_name_plural = "Unidades"

    def __str__(self) -> str:
        return self.nombre

    def composicion_actual(self) -> str:
        return self.tipo_composicion or self.rama.composicion_permitida

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from personas.models import EstadoPersona

        if self.estado == EstadoUnidad.ACTIVA and (self.fecha_baja or self.motivo_baja or self.baja_por_id):
            raise ValidationError({"estado": "Una unidad activa no puede tener datos de baja."})
        if self.pk and self.cupo_maximo is not None:
            activos = self.beneficiarios.filter(activo=True, persona__estado=EstadoPersona.ACTIVO).count()
            if activos > self.cupo_maximo:
                raise ValidationError({"cupo_maximo": "El cupo no puede ser menor que los beneficiarios activos."})


class Subgrupo(TimeStampedModel):
    nombre = models.CharField(max_length=100)
    unidad = models.ForeignKey(Unidad, on_delete=models.CASCADE, related_name="subgrupos")
    lider_juvenil = models.ForeignKey(
        "personas.Beneficiario",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="subgrupos_liderados",
    )
    history = HistoricalRecords()

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["unidad", "nombre"], name="uq_subgrupo_nombre_por_unidad"),
        ]
        verbose_name = "Subgrupo"
        verbose_name_plural = "Subgrupos"

    def __str__(self) -> str:
        return f"{self.nombre} ({self.unidad.nombre})"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError

        if self.lider_juvenil_id:
            if self.lider_juvenil.unidad_id != self.unidad_id:
                raise ValidationError({"lider_juvenil": "El lider juvenil debe pertenecer a la misma unidad"})
            if not SubgrupoMiembro.objects.filter(subgrupo_id=self.pk, beneficiario_id=self.lider_juvenil_id).exists():
                raise ValidationError({"lider_juvenil": "El lider juvenil debe ser miembro actual del subgrupo."})


class SubgrupoMiembro(TimeStampedModel):
    subgrupo = models.ForeignKey(Subgrupo, on_delete=models.CASCADE, related_name="miembros")
    beneficiario = models.ForeignKey("personas.Beneficiario", on_delete=models.CASCADE, related_name="membresias_subgrupo")
    history = HistoricalRecords()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["subgrupo", "beneficiario"],
                name="uq_subgrupo_beneficiario",
            )
        ]
        verbose_name = "Miembro de subgrupo"
        verbose_name_plural = "Miembros de subgrupo"

    def __str__(self) -> str:
        return f"{self.beneficiario.persona} en {self.subgrupo.nombre}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError

        if self.beneficiario.unidad_id != self.subgrupo.unidad_id:
            raise ValidationError({"beneficiario": "El beneficiario debe pertenecer a la misma unidad del subgrupo"})

        miembro_en_unidad = SubgrupoMiembro.objects.filter(
            beneficiario_id=self.beneficiario_id,
            subgrupo__unidad_id=self.subgrupo.unidad_id,
        ).exclude(pk=self.pk)

        if miembro_en_unidad.exists():
            raise ValidationError({"beneficiario": "El beneficiario ya pertenece a otro subgrupo de la misma unidad"})


class AdultoUnidadRol(TimeStampedModel):
    unidad = models.ForeignKey(Unidad, on_delete=models.CASCADE, related_name="equipo_adulto")
    adulto = models.ForeignKey("personas.Adulto", on_delete=models.PROTECT, related_name="asignaciones_unidad")
    rol = models.CharField(max_length=20, choices=RolAdultoUnidad.choices)
    history = HistoricalRecords()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["unidad", "rol"],
                condition=models.Q(rol=RolAdultoUnidad.RESPONSABLE),
                name="uq_responsable_por_unidad",
            ),
            models.UniqueConstraint(
                fields=["adulto"],
                name="uq_adulto_una_asignacion",
            ),
        ]
        verbose_name = "Rol adulto en unidad"
        verbose_name_plural = "Roles adultos en unidad"

    def __str__(self) -> str:
        return f"{self.adulto.persona} - {self.get_rol_display()}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        if self.unidad.estado != EstadoUnidad.ACTIVA:
            raise ValidationError({"unidad": "Solo se pueden asignar adultos a unidades activas."})
        if (
            self.adulto.certificado_vigencia_hasta is not None
            and self.adulto.certificado_vigencia_hasta < timezone.localdate()
        ):
            raise ValidationError("No se puede asignar un adulto con certificado vencido")
        if self.adulto_id and AdultoUnidadRol.objects.filter(adulto_id=self.adulto_id).exclude(pk=self.pk).exists():
            raise ValidationError({"adulto": "El adulto ya tiene una asignación en otra unidad."})


class CicloTrabajo(TimeStampedModel):
    """Work cycle for one unit; at most one may be active at a time."""

    unidad = models.ForeignKey(Unidad, on_delete=models.PROTECT, related_name="ciclos_trabajo")
    activo = models.BooleanField(default=True)
    fecha_inicio = models.DateField()
    fecha_termino = models.DateField()
    enfasis = models.CharField(max_length=255, blank=True, default="")
    observaciones_inicio = models.TextField(blank=True, default="")
    observaciones_salida = models.TextField(blank=True, default="")
    creado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="ciclos_trabajo_creados"
    )
    cerrado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="ciclos_trabajo_cerrados",
    )
    cerrado_at = models.DateTimeField(null=True, blank=True)
    history = HistoricalRecords()

    class Meta:
        ordering = ["-fecha_inicio", "-created_at"]
        constraints = [
            models.UniqueConstraint(
                fields=["unidad"], condition=models.Q(activo=True), name="uq_ciclo_activo_por_unidad"
            ),
        ]

    def clean(self):
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        if self.activo and self.unidad.estado != EstadoUnidad.ACTIVA:
            raise ValidationError({"unidad": "Solo se puede abrir un ciclo en una unidad activa."})
        if self.fecha_inicio and self.fecha_termino and self.fecha_termino < self.fecha_inicio:
            raise ValidationError({"fecha_termino": "La fecha de término no puede ser anterior al inicio."})
        hoy = timezone.localdate()
        try:
            max_fecha = hoy.replace(year=hoy.year + 2)
        except ValueError:  # 29 de febrero
            max_fecha = hoy.replace(year=hoy.year + 2, day=28)
        if self.fecha_inicio and self.fecha_inicio > max_fecha:
            raise ValidationError({"fecha_inicio": "La fecha de inicio no puede superar dos anos desde hoy."})
        if self.fecha_termino and self.fecha_termino > max_fecha:
            raise ValidationError({"fecha_termino": "La fecha de término no puede superar dos anos desde hoy."})
        if self.activo and (self.cerrado_por_id or self.cerrado_at):
            raise ValidationError({"activo": "Un ciclo activo no puede tener datos de cierre."})
        if not self.activo and not self.observaciones_salida.strip():
            raise ValidationError({"observaciones_salida": "La observación de salida es obligatoria para cerrar el ciclo."})

# Create your models here.
