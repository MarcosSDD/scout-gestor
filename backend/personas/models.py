from django.db import models
from django.conf import settings
from pathlib import Path
from uuid import uuid4

from common.models import TimeStampedModel
from common.identity import validate_and_sync_persona_user_email
from common.validators import normalizar_rut, validar_certificado_inhabilidades, validar_foto_persona, validar_rut
from simple_history.models import HistoricalRecords


def private_persona_foto_upload_to(instance, filename):
    return f"personas/fotos/{uuid4().hex}{Path(filename).suffix.lower()}"


def private_persona_portada_upload_to(instance, filename):
    return f"personas/portadas/{uuid4().hex}{Path(filename).suffix.lower()}"


def private_certificado_upload_to(instance, filename):
    return f"certificados_inhabilidades/{uuid4().hex}{Path(filename).suffix.lower()}"


class EstadoPersona(models.TextChoices):
    ACTIVO = "ACTIVO", "Activo"
    INACTIVO = "INACTIVO", "Inactivo"
    PENDIENTE_CONFIRMACION = "PENDIENTE_CONFIRMACION", "Pendiente de confirmación"


class SexoPersona(models.TextChoices):
    MASCULINO = "M", "Masculino"
    FEMENINO = "F", "Femenino"
    NO_BINARIO = "NB", "No binario"
    OTRO = "OT", "Otro"


class RolAdulto(models.TextChoices):
    GUIA = "GUIADORA", "Guiadora"
    DIRIGENTE = "DIRIGENTE", "Dirigente"
    APODERADO = "APODERADO", "Apoderado"
    RESP_GRUPO = "RESP_GRUPO", "Responsable de grupo"
    COLABORADOR = "COLABORADOR", "Colaborador"


class Parentesco(models.TextChoices):
    PADRE = "PADRE", "Padre"
    MADRE = "MADRE", "Madre"
    TUTOR = "TUTOR", "Tutor"
    ABUELO = "ABUELO", "Abuelo/a"
    OTRO = "OTRO", "Otro"


class TipoRegistroProgresion(models.TextChoices):
    INICIO_CICLO = "INICIO_CICLO", "Inicio ciclo"
    DURANTE_CICLO = "DURANTE_CICLO", "Durante el ciclo"
    FINAL_CICLO = "FINAL_CICLO", "Final de ciclo"


class Persona(TimeStampedModel):
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="persona",
    )
    rut = models.CharField(max_length=12, unique=True, validators=[validar_rut])
    nombres = models.CharField(max_length=120)
    nombre_social = models.CharField(max_length=120, null=True, blank=True)
    apellidos = models.CharField(max_length=120)
    fecha_nacimiento = models.DateField()
    sexo = models.CharField(max_length=2, choices=SexoPersona.choices)
    direccion = models.CharField(max_length=200)
    telefono = models.CharField(max_length=30)
    email = models.EmailField(blank=True)
    foto = models.ImageField(upload_to=private_persona_foto_upload_to, blank=True, null=True, validators=[validar_foto_persona])
    portada = models.ImageField(upload_to=private_persona_portada_upload_to, blank=True, null=True, validators=[validar_foto_persona])
    estado = models.CharField(max_length=24, choices=EstadoPersona.choices, default=EstadoPersona.ACTIVO)
    history = HistoricalRecords()

    class Meta:
        ordering = ["apellidos", "nombres"]
        verbose_name = "Persona"
        verbose_name_plural = "Personas"

    def __str__(self) -> str:
        return f"{self.nombres} {self.apellidos}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        if self.fecha_nacimiento and self.fecha_nacimiento > timezone.localdate():
            raise ValidationError({"fecha_nacimiento": "La fecha de nacimiento no puede ser futura"})

    def save(self, *args, **kwargs):
        self.rut = normalizar_rut(self.rut)
        self.nombre_social = (self.nombre_social.strip() or None) if self.nombre_social else None
        validate_and_sync_persona_user_email(self)
        super().save(*args, **kwargs)


class Adulto(TimeStampedModel):
    persona = models.OneToOneField(Persona, on_delete=models.CASCADE, related_name="adulto")
    rol_principal = models.CharField(max_length=20, choices=RolAdulto.choices)
    certificado_inhabilidades = models.FileField(
        upload_to=private_certificado_upload_to,
        validators=[validar_certificado_inhabilidades],
        blank=True,
        null=True,
    )
    certificado_vigencia_hasta = models.DateField(blank=True, null=True)
    # The adult operational profile has its own lifecycle.  Do not use
    # Persona.estado here: an adult may also be an apoderado or retain a user
    # account and those are separate concerns.
    activo = models.BooleanField(default=True)
    fecha_baja = models.DateTimeField(null=True, blank=True)
    motivo_baja = models.CharField(max_length=255, blank=True)
    baja_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="adultos_dados_de_baja",
    )
    fecha_reactivacion = models.DateTimeField(null=True, blank=True)
    motivo_reactivacion = models.CharField(max_length=255, blank=True)
    reactivado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="adultos_reactivados",
    )
    history = HistoricalRecords()

    class Meta:
        verbose_name = "Adulto"
        verbose_name_plural = "Adultos"

    def __str__(self) -> str:
        return f"Adulto: {self.persona}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        certificado = bool(self.certificado_inhabilidades)
        vigencia = self.certificado_vigencia_hasta
        puede_pendiente = self.rol_principal in {RolAdulto.GUIA, RolAdulto.DIRIGENTE}
        if certificado != bool(vigencia):
            raise ValidationError({
                "certificado_inhabilidades": "El certificado y su fecha deben enviarse juntos",
                "certificado_vigencia_hasta": "El certificado y su fecha deben enviarse juntos",
            })
        if not puede_pendiente and not certificado:
            raise ValidationError({"certificado_inhabilidades": "El certificado es obligatorio"})
        if vigencia is not None and vigencia < timezone.localdate():
            raise ValidationError({"certificado_vigencia_hasta": "El certificado no puede estar vencido"})
        if vigencia is not None:
            hoy = timezone.localdate()
            try:
                max_vigencia = hoy.replace(year=hoy.year + 2)
            except ValueError:  # 29 de febrero
                max_vigencia = hoy.replace(year=hoy.year + 2, day=28)
            if vigencia > max_vigencia:
                raise ValidationError({"certificado_vigencia_hasta": "La vigencia del certificado no puede superar dos anos"})

        hoy = timezone.localdate()
        edad = hoy.year - self.persona.fecha_nacimiento.year
        if (hoy.month, hoy.day) < (self.persona.fecha_nacimiento.month, self.persona.fecha_nacimiento.day):
            edad -= 1
        if edad < 18:
            raise ValidationError({"persona": "El adulto debe ser mayor o igual a 18 anos"})

        roles_dirigencia = {RolAdulto.GUIA, RolAdulto.DIRIGENTE, RolAdulto.RESP_GRUPO}
        if self.rol_principal in roles_dirigencia and hasattr(self.persona, "beneficiario"):
            raise ValidationError({"persona": "Un beneficiario no puede ser registrado como dirigente"})

    def save(self, *args, **kwargs):
        super().save(*args, **kwargs)
        if self.rol_principal == RolAdulto.APODERADO:
            Apoderado.objects.get_or_create(persona=self.persona)

    @property
    def certificado_vigente(self) -> bool:
        from django.utils import timezone

        return bool(
            self.certificado_inhabilidades
            and self.certificado_vigencia_hasta
            and self.certificado_vigencia_hasta >= timezone.localdate()
        )


class InvitacionCuenta(TimeStampedModel):
    """One-time, hashed account invitation for a linked Persona."""
    persona = models.ForeignKey(Persona, on_delete=models.CASCADE, related_name="invitaciones_cuenta")
    usuario = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="invitaciones_cuenta")
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)
    class EstadoEntrega(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        ENVIADA = "ENVIADA", "Enviada"
        ERROR = "ERROR", "Error de entrega"

    estado_entrega = models.CharField(max_length=12, choices=EstadoEntrega.choices, default=EstadoEntrega.PENDIENTE)
    delivery_error = models.CharField(max_length=500, blank=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="invitaciones_cuenta_creadas",
    )

    class Meta:
        indexes = [models.Index(fields=["persona", "expires_at"])]

    @property
    def usable(self):
        from django.utils import timezone
        return not self.used_at and not self.revoked_at and self.expires_at > timezone.now()


class PasswordResetToken(TimeStampedModel):
    """One-use password reset secret; only its digest is persisted."""
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="password_reset_tokens"
    )
    token_hash = models.CharField(max_length=64, unique=True)
    expires_at = models.DateTimeField()
    used_at = models.DateTimeField(null=True, blank=True)
    revoked_at = models.DateTimeField(null=True, blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class EstadoEntrega(models.TextChoices):
        PENDIENTE = "PENDIENTE", "Pendiente"
        ENVIADA = "ENVIADA", "Enviada"
        ERROR = "ERROR", "Error de entrega"

    estado_entrega = models.CharField(max_length=12, choices=EstadoEntrega.choices, default=EstadoEntrega.PENDIENTE)
    delivery_error = models.CharField(max_length=500, blank=True)

    class Meta:
        indexes = [models.Index(fields=["usuario", "expires_at"])]

    @property
    def usable(self):
        from django.utils import timezone
        return not self.used_at and not self.revoked_at and self.expires_at > timezone.now()


class PasswordSecurityState(TimeStampedModel):
    """Persistent password epoch used to reject already-issued access JWTs."""
    usuario = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="password_security_state")
    password_changed_at = models.DateTimeField(null=True, blank=True)


class Apoderado(TimeStampedModel):
    persona = models.OneToOneField(Persona, on_delete=models.CASCADE, related_name="apoderado")
    es_miembro_comite = models.BooleanField(default=False)
    rol_comite = models.CharField(max_length=20, blank=True)
    history = HistoricalRecords()
    activo = models.BooleanField(default=True)
    fecha_baja = models.DateTimeField(null=True, blank=True)
    motivo_baja = models.CharField(max_length=255, blank=True)
    baja_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="apoderados_dados_de_baja",
    )
    baja_beneficiario = models.ForeignKey(
        "Beneficiario", on_delete=models.SET_NULL, null=True, blank=True,
        related_name="apoderados_desactivados_por_baja",
    )

    class Meta:
        verbose_name = "Apoderado"
        verbose_name_plural = "Apoderados"

    def __str__(self) -> str:
        return f"Apoderado: {self.persona}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        hoy = timezone.localdate()
        edad = hoy.year - self.persona.fecha_nacimiento.year
        if (hoy.month, hoy.day) < (self.persona.fecha_nacimiento.month, self.persona.fecha_nacimiento.day):
            edad -= 1
        if edad < 18:
            raise ValidationError({"persona": "El apoderado debe ser mayor o igual a 18 anos"})


class Beneficiario(TimeStampedModel):
    persona = models.OneToOneField(Persona, on_delete=models.CASCADE, related_name="beneficiario")
    rama_actual = models.ForeignKey(
        "catalogos.Rama",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="beneficiarios",
    )
    unidad = models.ForeignKey(
        "unidades.Unidad",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="beneficiarios",
    )
    fecha_ingreso = models.DateField()
    history = HistoricalRecords()
    activo = models.BooleanField(default=True)
    fecha_baja = models.DateTimeField(null=True, blank=True)
    motivo_baja = models.CharField(max_length=255, blank=True)
    baja_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="beneficiarios_dados_de_baja",
    )

    class Meta:
        verbose_name = "Beneficiario"
        verbose_name_plural = "Beneficiarios"

    def __str__(self) -> str:
        return f"Beneficiario: {self.persona}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError

        from catalogos.models import ComposicionPermitida

        if self.unidad_id and self.rama_actual_id and self.unidad.rama_id != self.rama_actual_id:
            raise ValidationError({"rama_actual": "La rama actual debe coincidir con la rama de la unidad"})

        if self.unidad_id:
            if self.activo and self.persona.estado == EstadoPersona.ACTIVO and self.unidad.cupo_maximo is not None:
                activos = Beneficiario.objects.filter(
                    unidad_id=self.unidad_id, activo=True, persona__estado=EstadoPersona.ACTIVO
                ).exclude(pk=self.pk).count()
                if activos >= self.unidad.cupo_maximo:
                    raise ValidationError({"unidad": "La unidad no tiene cupos disponibles."})
            composicion = self.unidad.composicion_actual()
            sexo = self.persona.sexo

            if composicion == ComposicionPermitida.SOLO_HOMBRES and sexo != SexoPersona.MASCULINO:
                raise ValidationError({"persona": "La unidad permite solo beneficiarios hombres"})

            if composicion == ComposicionPermitida.SOLO_MUJERES and sexo != SexoPersona.FEMENINO:
                raise ValidationError({"persona": "La unidad permite solo beneficiarias mujeres"})

        from django.utils import timezone

        if self.fecha_ingreso and self.fecha_ingreso > timezone.localdate():
            raise ValidationError({"fecha_ingreso": "La fecha de ingreso no puede ser futura"})


class AreaDesarrollo(TimeStampedModel):
    codigo = models.CharField(max_length=30, unique=True)
    nombre = models.CharField(max_length=80)
    definicion = models.TextField()
    personaje_simbolo = models.CharField(max_length=80, blank=True)
    lema = models.CharField(max_length=80, blank=True)

    class Meta:
        ordering = ["nombre"]
        verbose_name = "Area de desarrollo"
        verbose_name_plural = "Areas de desarrollo"

    def __str__(self) -> str:
        return self.nombre


class RegistroProgresionScout(TimeStampedModel):
    beneficiario = models.ForeignKey(Beneficiario, on_delete=models.CASCADE, related_name="registros_progresion")
    ciclo = models.ForeignKey("unidades.CicloTrabajo", on_delete=models.SET_NULL, null=True, blank=True, related_name="registros_progresion")
    fecha = models.DateField()
    tipo = models.CharField(max_length=20, choices=TipoRegistroProgresion.choices)
    texto = models.TextField()
    areas = models.ManyToManyField(AreaDesarrollo, related_name="registros_progresion")
    history = HistoricalRecords(m2m_fields=[areas])

    class Meta:
        ordering = ["-fecha", "-created_at"]
        verbose_name = "Registro de progresion scout"
        verbose_name_plural = "Registros de progresion scout"

    def __str__(self) -> str:
        return f"{self.beneficiario.persona} - {self.get_tipo_display()} - {self.fecha}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        if not self.texto or not self.texto.strip():
            raise ValidationError({"texto": "El texto de progresion es obligatorio"})

        if self.fecha and self.fecha > timezone.localdate():
            raise ValidationError({"fecha": "La fecha no puede ser futura"})

        if self.beneficiario_id and (
            self.beneficiario.persona.estado != EstadoPersona.ACTIVO or not self.beneficiario.activo
        ):
            raise ValidationError({"beneficiario": "El beneficiario debe estar activo"})
        if self.ciclo_id and self.ciclo.unidad_id != self.beneficiario.unidad_id:
            raise ValidationError({"ciclo": "El ciclo debe pertenecer a la unidad del beneficiario."})


class ApoderadoBeneficiario(TimeStampedModel):
    apoderado = models.ForeignKey(
        Apoderado,
        on_delete=models.CASCADE,
        related_name="relaciones_beneficiarios",
    )
    beneficiario = models.ForeignKey(
        Beneficiario,
        on_delete=models.CASCADE,
        related_name="relaciones_apoderados",
    )
    parentesco = models.CharField(max_length=20, choices=Parentesco.choices)
    autoriza_salidas_terreno = models.BooleanField(default=False)
    fecha_autorizacion = models.DateField(null=True, blank=True)
    activo = models.BooleanField(default=True)
    fecha_baja = models.DateTimeField(null=True, blank=True)
    motivo_baja = models.CharField(max_length=255, blank=True)
    baja_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="relaciones_apoderado_beneficiario_dadas_de_baja",
    )
    baja_beneficiario = models.ForeignKey(
        Beneficiario, on_delete=models.SET_NULL, null=True, blank=True,
        related_name="relaciones_suspendidas_por_baja",
    )
    history = HistoricalRecords()

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=["apoderado", "beneficiario"],
                name="uq_apoderado_beneficiario",
            )
        ]
        indexes = [
            models.Index(fields=["beneficiario", "activo"], name="rel_benef_activo_idx"),
            models.Index(fields=["apoderado", "activo"], name="rel_apod_activo_idx"),
        ]
        verbose_name = "Relacion apoderado-beneficiario"
        verbose_name_plural = "Relaciones apoderado-beneficiario"

    def __str__(self) -> str:
        return f"{self.apoderado.persona} -> {self.beneficiario.persona}"

    def clean(self) -> None:
        from django.core.exceptions import ValidationError
        from django.utils import timezone

        if self.activo and (self.fecha_baja or self.motivo_baja or self.baja_por_id):
            raise ValidationError({"activo": "Una relacion activa no puede tener datos de baja"})
        if not self.activo and not self.fecha_baja:
            raise ValidationError({"fecha_baja": "La fecha de baja es obligatoria"})
        if self.fecha_autorizacion and self.fecha_autorizacion > timezone.localdate():
            raise ValidationError({"fecha_autorizacion": "La fecha de autorizacion no puede ser futura"})

# Create your models here.
