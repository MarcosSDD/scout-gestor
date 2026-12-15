from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from common.validators import normalizar_rut, validar_rut, validar_certificado_inhabilidades
from api.v1.access import (
    can_download_adulto_certificate,
    can_manage_apoderado_beneficiario,
    can_view_expanded_persona_pii,
    can_view_operational_persona_pii,
    can_edit_persona_contact,
    can_edit_persona_identity,
    can_view_persona_photo,
    can_view_persona_portada,
)
from personas.models import (
    Adulto,
    Apoderado,
    ApoderadoBeneficiario,
    AreaDesarrollo,
    Beneficiario,
    EstadoPersona,
    Persona,
    Parentesco,
    RegistroProgresionScout,
    RolAdulto, SexoPersona,
)
from unidades.models import Unidad, RolAdultoUnidad


class ModelValidationMixin:
    def _run_model_validation(self, instance, exclude=None):
        try:
            instance.full_clean(exclude=exclude)
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise serializers.ValidationError(details) from exc


def _persona_nombre_visible(persona):
    """Return the name intended for visual labels, preserving legal names separately."""
    return persona.nombre_social or f"{persona.nombres} {persona.apellidos}"


class PersonaListSerializer(serializers.ModelSerializer):
    nombre_completo = serializers.SerializerMethodField()

    class Meta:
        model = Persona
        fields = (
            "id",
            "nombre_completo",
            "estado",
        )

    def get_nombre_completo(self, obj):
        return _persona_nombre_visible(obj)


class PersonaDetailSerializer(serializers.ModelSerializer):
    foto_disponible = serializers.SerializerMethodField()
    portada_disponible = serializers.SerializerMethodField()
    vinculaciones = serializers.SerializerMethodField()

    class Meta:
        model = Persona
        fields = (
            "id",
            "rut",
            "nombres",
            "nombre_social",
            "apellidos",
            "fecha_nacimiento",
            "sexo",
            "direccion",
            "telefono",
            "email",
            "foto_disponible",
            "portada_disponible",
            "vinculaciones",
            "estado",
            "created_at",
            "updated_at",
        )

    def to_representation(self, instance):
        data = super().to_representation(instance)
        user = self.context.get("request").user if self.context.get("request") else None
        can_edit_identity = can_edit_persona_identity(user, instance)
        can_edit_contact = can_edit_persona_contact(user, instance)
        if can_view_expanded_persona_pii(user, instance):
            return data
        if can_view_operational_persona_pii(user, instance):
            if not can_edit_identity:
                data.pop("rut", None)
            if not can_edit_contact:
                data.pop("direccion", None)
            return data
        if not can_edit_identity:
            for field in ("rut", "fecha_nacimiento"):
                data.pop(field, None)
        if not can_edit_contact:
            for field in ("direccion", "telefono", "email"):
                data.pop(field, None)
        return data

    def get_foto_disponible(self, obj):
        request = self.context.get("request")
        user = request.user if request else None
        return bool(obj.foto and can_view_persona_photo(user, obj))

    def get_portada_disponible(self, obj):
        request = self.context.get("request")
        user = request.user if request else None
        return bool(obj.portada and can_view_persona_portada(user, obj))

    def get_vinculaciones(self, obj):
        """Return a small, own-profile-only operational summary for the UI."""
        request = self.context.get("request")
        if not request or getattr(getattr(request.user, "persona", None), "pk", None) != obj.pk:
            return None
        rows = []
        adulto = getattr(obj, "adulto", None)
        if adulto:
            for asignacion in adulto.asignaciones_unidad.select_related("unidad__grupo", "unidad__rama").filter(
                unidad__estado="ACTIVA"
            ):
                rows.append({
                    "grupo": asignacion.unidad.grupo.nombre_oficial,
                    "rama": asignacion.unidad.rama.nombre,
                    "rol": adulto.get_rol_principal_display(),
                    "unidad": asignacion.unidad.nombre,
                    "cargo": asignacion.get_rol_display(),
                })
        beneficiario = getattr(obj, "beneficiario", None)
        if beneficiario and beneficiario.unidad_id:
            rows.append({
                "grupo": beneficiario.unidad.grupo.nombre_oficial,
                "rama": beneficiario.unidad.rama.nombre,
                "rol": "Beneficiario",
                "unidad": beneficiario.unidad.nombre,
                "cargo": None,
            })
        apoderado = getattr(obj, "apoderado", None)
        if apoderado:
            for relacion in apoderado.relaciones_beneficiarios.select_related(
                "beneficiario__unidad__grupo", "beneficiario__unidad__rama"
            ).filter(activo=True, beneficiario__unidad__isnull=False):
                unidad = relacion.beneficiario.unidad
                rows.append({
                    "grupo": unidad.grupo.nombre_oficial,
                    "rama": unidad.rama.nombre,
                    "rol": "Apoderado",
                    "unidad": unidad.nombre,
                    "cargo": apoderado.rol_comite or None,
                })
        return rows


class PersonaWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    restaurar_foto = serializers.BooleanField(required=False, write_only=True, default=False)
    restaurar_portada = serializers.BooleanField(required=False, write_only=True, default=False)
    class Meta:
        model = Persona
        fields = (
            "rut",
            "nombres",
            "nombre_social",
            "apellidos",
            "fecha_nacimiento",
            "sexo",
            "direccion",
            "telefono",
            "email",
            "foto",
            "portada",
            "estado",
            "restaurar_foto",
            "restaurar_portada",
        )

    def validate_rut(self, value):
        normalized = normalizar_rut(value)
        validar_rut(normalized)
        return normalized

    def validate(self, attrs):
        if attrs.get("restaurar_foto") and attrs.get("foto") is not None:
            raise serializers.ValidationError({"foto": "No combine upload con restaurar_foto"})
        if attrs.get("restaurar_portada") and attrs.get("portada") is not None:
            raise serializers.ValidationError({"portada": "No combine upload con restaurar_portada"})
        if self.instance is None:
            candidate = Persona(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = Persona(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    @transaction.atomic
    def update(self, instance, validated_data):
        if validated_data.pop("restaurar_foto", False):
            validated_data["foto"] = None
        if validated_data.pop("restaurar_portada", False):
            validated_data["portada"] = None
        old_foto = instance.foto
        old_foto_name = old_foto.name if old_foto else None
        old_portada = instance.portada
        old_portada_name = old_portada.name if old_portada else None
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        # Legal identity changes can affect age/profile invariants.  Validate
        # every profile sharing this Persona before persisting the new values.
        for profile_name in ("adulto", "apoderado", "beneficiario"):
            profile = getattr(instance, profile_name, None)
            if profile is not None:
                # A linked profile may already carry domain-invalid data (for
                # example, an expired certificate).  Surface it as a controlled
                # 400 envelope instead of an unhandled model ValidationError;
                # the surrounding atomic block keeps the Persona write rolled
                # back and no new upload is persisted.
                self._run_model_validation(profile)
        request = self.context.get("request")
        if request:
            instance._history_user = request.user
        try:
            instance.save()
        except Exception:
            for field, old_name in ((instance.foto, old_foto_name), (instance.portada, old_portada_name)):
                if field and field.name and field.name != old_name:
                    field.storage.delete(field.name)
            raise
        if instance.foto and instance.foto.name != old_foto_name and old_foto_name:
            transaction.on_commit(lambda: old_foto.storage.delete(old_foto_name))
        if instance.portada and instance.portada.name != old_portada_name and old_portada_name:
            transaction.on_commit(lambda: old_portada.storage.delete(old_portada_name))
        return instance


class AltaAdultoSerializer(serializers.Serializer):
    unidad = serializers.PrimaryKeyRelatedField(queryset=Unidad.objects.all())
    rol_unidad = serializers.ChoiceField(choices=RolAdultoUnidad.choices)
    rut = serializers.CharField(max_length=12)
    nombres = serializers.CharField(max_length=120)
    nombre_social = serializers.CharField(max_length=120, required=False, allow_blank=True, allow_null=True)
    apellidos = serializers.CharField(max_length=120)
    fecha_nacimiento = serializers.DateField()
    sexo = serializers.ChoiceField(choices=(
        (SexoPersona.MASCULINO, "Masculino"),
        (SexoPersona.FEMENINO, "Femenino"),
    ))
    direccion = serializers.CharField(max_length=200)
    telefono = serializers.CharField(max_length=30)
    email = serializers.EmailField(required=True, allow_blank=False)
    enviar_invitacion = serializers.BooleanField(required=False, default=False)
    portada = serializers.ImageField(required=False, allow_null=True)
    foto = serializers.ImageField(required=False, allow_null=True)
    certificado_inhabilidades = serializers.FileField(
        validators=[validar_certificado_inhabilidades], required=False, allow_null=True
    )
    certificado_vigencia_hasta = serializers.DateField(required=False, allow_null=True)

    def to_internal_value(self, data):
        allowed = set(self.fields)
        unknown = set(data) - allowed
        if unknown:
            raise serializers.ValidationError({field: "Este campo no está permitido en el alta compuesta" for field in unknown})
        return super().to_internal_value(data)

    def validate_rut(self, value):
        normalized = normalizar_rut(value)
        validar_rut(normalized)
        return normalized

    def validate_certificado_vigencia_hasta(self, value):
        today = timezone.localdate()
        try:
            max_date = today.replace(year=today.year + 2)
        except ValueError:
            max_date = today.replace(year=today.year + 2, day=28)
        if value < today:
            raise serializers.ValidationError("El certificado no puede estar vencido")
        if value > max_date:
            raise serializers.ValidationError("La vigencia del certificado no puede superar dos anos")
        return value

    def validate(self, attrs):
        has_certificate = bool(attrs.get("certificado_inhabilidades"))
        has_expiry = attrs.get("certificado_vigencia_hasta") is not None
        if has_certificate != has_expiry:
            raise serializers.ValidationError({
                "certificado_inhabilidades": "El certificado y su fecha deben enviarse juntos",
                "certificado_vigencia_hasta": "El certificado y su fecha deben enviarse juntos",
            })
        return attrs

    def validate_fecha_nacimiento(self, value):
        today = timezone.localdate()
        age = today.year - value.year - ((today.month, today.day) < (value.month, value.day))
        if age < 18:
            raise serializers.ValidationError("El adulto debe ser mayor o igual a 18 anos")
        return value

class AdultoListSerializer(serializers.ModelSerializer):
    persona_nombre = serializers.SerializerMethodField()
    persona_estado = serializers.CharField(source="persona.estado", read_only=True)
    rol_principal_display = serializers.CharField(source="get_rol_principal_display", read_only=True)
    certificado_vigente = serializers.BooleanField(read_only=True)

    class Meta:
        model = Adulto
        fields = (
            "id",
            "persona",
            "persona_nombre",
            "persona_estado",
            "rol_principal",
            "rol_principal_display",
            "certificado_vigencia_hasta",
            "certificado_vigente",
            "activo",
        )

    def get_persona_nombre(self, obj):
        return _persona_nombre_visible(obj.persona)

class AdultoDetailSerializer(serializers.ModelSerializer):
    persona = PersonaDetailSerializer(read_only=True)
    certificado_vigente = serializers.BooleanField(read_only=True)
    certificado_disponible = serializers.SerializerMethodField()

    class Meta:
        model = Adulto
        fields = (
            "id",
            "persona",
            "rol_principal",
            "certificado_vigencia_hasta",
            "certificado_vigente",
            "certificado_disponible",
            "activo",
            "fecha_baja",
            "motivo_baja",
            "fecha_reactivacion",
            "motivo_reactivacion",
            "created_at",
            "updated_at",
        )

    def get_certificado_disponible(self, obj):
        request = self.context.get("request")
        user = request.user if request else None
        return bool(obj.certificado_inhabilidades and can_download_adulto_certificate(user, obj))


class AdultoBajaSerializer(serializers.Serializer):
    motivo_baja = serializers.CharField(max_length=255, allow_blank=False)

    def validate_motivo_baja(self, value):
        if not value.strip():
            raise serializers.ValidationError("El motivo de baja no puede estar vacío")
        return value.strip()

    def to_internal_value(self, data):
        unexpected = set(data) - {"motivo_baja"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la baja del adulto"
                for field in sorted(unexpected)
            })
        return super().to_internal_value(data)


class AdultoReactivacionSerializer(serializers.Serializer):
    motivo_reactivacion = serializers.CharField(max_length=255, allow_blank=False)

    def validate_motivo_reactivacion(self, value):
        if not value.strip():
            raise serializers.ValidationError("El motivo de reactivación no puede estar vacío")
        return value.strip()

    def to_internal_value(self, data):
        unexpected = set(data) - {"motivo_reactivacion"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la reactivación del adulto"
                for field in sorted(unexpected)
            })
        return super().to_internal_value(data)

class AdultoWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    certificado_inhabilidades = serializers.FileField(required=False, allow_null=True)
    certificado_vigencia_hasta = serializers.DateField(required=False, allow_null=True)
    class Meta:
        model = Adulto
        fields = (
            "persona",
            "rol_principal",
            "certificado_inhabilidades",
            "certificado_vigencia_hasta",
        )

    def validate(self, attrs):
        if self.instance is None:
            candidate = Adulto(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = Adulto(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        if instance.rol_principal == RolAdulto.APODERADO:
            Apoderado.objects.get_or_create(persona=instance.persona)
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        if instance.rol_principal == RolAdulto.APODERADO:
            Apoderado.objects.get_or_create(persona=instance.persona)
        return instance


class AdultoCertificadoRenewalSerializer(ModelValidationMixin, serializers.ModelSerializer):
    certificado_inhabilidades = serializers.FileField(required=False, allow_null=True)
    certificado_vigencia_hasta = serializers.DateField(required=False, allow_null=True)
    class Meta:
        model = Adulto
        fields = (
            "certificado_inhabilidades",
            "certificado_vigencia_hasta",
        )

    def validate(self, attrs):
        if not self.instance:
            return attrs
        candidate = Adulto(
            pk=self.instance.pk,
            persona=self.instance.persona,
            rol_principal=self.instance.rol_principal,
            certificado_inhabilidades=attrs.get("certificado_inhabilidades", self.instance.certificado_inhabilidades),
            certificado_vigencia_hasta=attrs.get("certificado_vigencia_hasta", self.instance.certificado_vigencia_hasta),
        )
        self._run_model_validation(candidate, exclude={"id", "persona"})
        return attrs

class BeneficiarioListSerializer(serializers.ModelSerializer):
    persona_nombre = serializers.SerializerMethodField()
    persona_estado = serializers.CharField(source="persona.estado", read_only=True)
    rama_nombre = serializers.CharField(source="rama_actual.nombre", read_only=True, default=None)
    unidad_nombre = serializers.CharField(source="unidad.nombre", read_only=True, default=None)
    grupo = serializers.IntegerField(source="unidad.grupo_id", read_only=True, default=None)
    grupo_nombre = serializers.CharField(source="unidad.grupo.nombre_oficial", read_only=True, default=None)

    class Meta:
        model = Beneficiario
        fields = (
            "id",
            "persona",
            "persona_nombre",
            "persona_estado",
            "rama_actual",
            "rama_nombre",
            "unidad",
            "unidad_nombre",
            "grupo",
            "grupo_nombre",
            "fecha_ingreso",
            "activo",
        )

    def get_persona_nombre(self, obj):
        return _persona_nombre_visible(obj.persona)


class BeneficiarioDetailSerializer(serializers.ModelSerializer):
    persona = PersonaDetailSerializer(read_only=True)
    registros_progresion_recientes = serializers.SerializerMethodField()
    rama_nombre = serializers.CharField(source="rama_actual.nombre", read_only=True, default=None)
    unidad_nombre = serializers.CharField(source="unidad.nombre", read_only=True, default=None)
    grupo_nombre = serializers.CharField(source="unidad.grupo.nombre_oficial", read_only=True, default=None)

    class Meta:
        model = Beneficiario
        fields = (
            "id",
            "persona",
            "rama_actual",
            "rama_nombre",
            "unidad",
            "unidad_nombre",
            "grupo_nombre",
            "fecha_ingreso",
            "registros_progresion_recientes",
            "created_at",
            "updated_at",
            "activo",
            "fecha_baja",
            "motivo_baja",
        )

    def get_registros_progresion_recientes(self, obj):
        request = self.context.get("request")
        from api.v1.access import can_edit_beneficiario

        if not request or not can_edit_beneficiario(request.user, obj):
            return []
        # The detail queryset prefetches these records with their cycle and
        # areas. Do not replace that queryset here, otherwise serializing the
        # cycle summary would reintroduce one query per record.
        registros = obj.registros_progresion.all()[:5]
        return RegistroProgresionScoutListSerializer(registros, many=True, context=self.context).data


class BeneficiarioWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = Beneficiario
        fields = (
            "persona",
            "rama_actual",
            "unidad",
            "fecha_ingreso",
        )

    def validate(self, attrs):
        if self.instance is None:
            candidate = Beneficiario(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = Beneficiario(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class BeneficiarioBajaSerializer(serializers.Serializer):
    motivo_baja = serializers.CharField(max_length=255, allow_blank=False)

    def validate_motivo_baja(self, value):
        if not value.strip():
            raise serializers.ValidationError("El motivo de baja no puede estar vacío")
        return value.strip()

    def to_internal_value(self, data):
        unexpected = set(data) - {"motivo_baja"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la baja del beneficiario"
                for field in sorted(unexpected)
            })
        return super().to_internal_value(data)


class ApoderadoBajaUnidadSerializer(BeneficiarioBajaSerializer):
    unidad_id = serializers.IntegerField(min_value=1)

    def to_internal_value(self, data):
        unexpected = set(data) - {"unidad_id", "motivo_baja"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la baja del apoderado"
                for field in sorted(unexpected)
            })
        return serializers.Serializer.to_internal_value(self, data)


class BeneficiarioEdicionSerializer(serializers.Serializer):
    """Strict, composed write contract for beneficiary profile editing."""

    class PersonaSerializer(serializers.Serializer):
        rut = serializers.CharField(max_length=12, required=False)
        nombres = serializers.CharField(max_length=120, required=False)
        nombre_social = serializers.CharField(max_length=120, required=False, allow_blank=True, allow_null=True)
        apellidos = serializers.CharField(max_length=120, required=False)
        fecha_nacimiento = serializers.DateField(required=False)
        sexo = serializers.ChoiceField(choices=Persona._meta.get_field("sexo").choices, required=False)
        direccion = serializers.CharField(max_length=200, required=False, allow_blank=True)
        telefono = serializers.CharField(max_length=30, required=False, allow_blank=True)
        email = serializers.EmailField(required=False, allow_blank=True)
        foto = serializers.ImageField(required=False, allow_null=True)
        portada = serializers.ImageField(required=False, allow_null=True)
        restaurar_foto = serializers.BooleanField(required=False, default=False)
        restaurar_portada = serializers.BooleanField(required=False, default=False)

        def to_internal_value(self, data):
            unknown = set(data) - {
                "rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo",
                "direccion", "telefono", "email", "foto", "portada",
                "restaurar_foto", "restaurar_portada",
            }
            if unknown:
                raise serializers.ValidationError({
                    field: "Este campo no puede modificarse por este endpoint"
                    for field in unknown
                })
            return super().to_internal_value(data)

        def validate(self, attrs):
            if attrs.get("restaurar_portada") and attrs.get("portada") is not None:
                raise serializers.ValidationError({"portada": "No combine upload con restaurar_portada"})
            if attrs.get("restaurar_foto") and attrs.get("foto") is not None:
                raise serializers.ValidationError({"foto": "No combine upload con restaurar_foto"})
            return attrs

        def validate_rut(self, value):
            normalized = normalizar_rut(value)
            validar_rut(normalized)
            return normalized

    class BeneficiarioSerializer(serializers.Serializer):
        fecha_ingreso = serializers.DateField(required=False)
        unidad = serializers.PrimaryKeyRelatedField(
            queryset=Unidad.objects.all(), required=False
        )

        def to_internal_value(self, data):
            unknown = set(data) - {"fecha_ingreso", "unidad"}
            if unknown:
                raise serializers.ValidationError({
                    field: "Este campo no puede modificarse por este endpoint"
                    for field in unknown
                })
            return super().to_internal_value(data)

    persona = PersonaSerializer(required=False)
    beneficiario = BeneficiarioSerializer(required=False)

    def validate(self, attrs):
        supplied = set(self.initial_data)
        allowed = {"persona", "beneficiario"}
        unknown = supplied - allowed
        if unknown:
            raise serializers.ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in unknown})
        beneficiary_data = attrs.get("beneficiario", {})
        if set(beneficiary_data) != (set(beneficiary_data) & {"fecha_ingreso", "unidad"}):
            unknown = set(beneficiary_data) - {"fecha_ingreso", "unidad"}
            raise serializers.ValidationError({"beneficiario": {field: "Este campo no puede modificarse por este endpoint" for field in unknown}})
        if not attrs or not any(attrs.values()):
            raise serializers.ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})
        if "persona" in attrs and not attrs["persona"] and "beneficiario" not in attrs:
            raise serializers.ValidationError({"persona": "Debe enviar al menos un campo para actualizar"})
        if "beneficiario" in attrs and not attrs["beneficiario"] and "persona" not in attrs:
            raise serializers.ValidationError({"beneficiario": "Debe enviar al menos un campo para actualizar"})
        return attrs


class ApoderadoEdicionPersonaSerializer(serializers.Serializer):
    """Strict persona subset accepted by the atomic guardian edit."""

    rut = serializers.CharField(max_length=12, required=False)
    nombres = serializers.CharField(max_length=120, required=False)
    apellidos = serializers.CharField(max_length=120, required=False)
    fecha_nacimiento = serializers.DateField(required=False)
    sexo = serializers.ChoiceField(choices=Persona._meta.get_field("sexo").choices, required=False)
    direccion = serializers.CharField(max_length=200, required=False, allow_blank=True)
    telefono = serializers.CharField(max_length=30, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)

    def to_internal_value(self, data):
        unknown = set(data) - {
            "rut", "nombres", "apellidos", "fecha_nacimiento", "sexo",
            "direccion", "telefono", "email",
        }
        if unknown:
            raise serializers.ValidationError({
                field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)
            })
        return super().to_internal_value(data)

    def validate_rut(self, value):
        normalized = normalizar_rut(value)
        validar_rut(normalized)
        return normalized


class ApoderadoEdicionRelationSerializer(serializers.Serializer):
    id = serializers.IntegerField(min_value=1)
    parentesco = serializers.ChoiceField(choices=Parentesco.choices, required=False)
    autoriza_salidas_terreno = serializers.BooleanField(required=False)
    fecha_autorizacion = serializers.DateField(required=False, allow_null=True)

    def to_internal_value(self, data):
        unknown = set(data) - {
            "id", "parentesco", "autoriza_salidas_terreno", "fecha_autorizacion"
        }
        if unknown:
            raise serializers.ValidationError({
                field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)
            })
        return super().to_internal_value(data)


class ApoderadoEdicionSerializer(serializers.Serializer):
    """Strict composed contract for one atomic guardian edit."""

    persona = ApoderadoEdicionPersonaSerializer(required=False)
    # Committee data is intentionally not represented by this contract.
    apoderado = serializers.DictField(required=False)
    relaciones = ApoderadoEdicionRelationSerializer(many=True, required=False)

    def to_internal_value(self, data):
        unknown = set(data) - {"persona", "apoderado", "relaciones"}
        if unknown:
            raise serializers.ValidationError({
                field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)
            })
        return super().to_internal_value(data)

    def validate(self, attrs):
        supplied = set(self.initial_data)
        if not supplied:
            raise serializers.ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})
        if "apoderado" in attrs and attrs["apoderado"]:
            raise serializers.ValidationError({
                "apoderado": "Este endpoint no modifica campos del perfil de apoderado"
            })
        if not any(key != "apoderado" or value for key, value in attrs.items()):
            raise serializers.ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})
        relations = attrs.get("relaciones", [])
        ids = [item["id"] for item in relations]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError({"relaciones": "No puede repetir relaciones"})
        for item in relations:
            if not set(item) - {"id"}:
                raise serializers.ValidationError({"relaciones": "Cada relacion debe incluir campos editables"})
            if item.get("autoriza_salidas_terreno") and not item.get("fecha_autorizacion"):
                raise serializers.ValidationError({
                    "relaciones": "La fecha es obligatoria cuando autoriza salidas"
                })
        return attrs


class AdultoEdicionPersonaSerializer(serializers.Serializer):
    """Persona fields accepted by the composed adult edit."""

    rut = serializers.CharField(max_length=12, required=False)
    nombres = serializers.CharField(max_length=120, required=False)
    nombre_social = serializers.CharField(max_length=120, required=False, allow_blank=True, allow_null=True)
    apellidos = serializers.CharField(max_length=120, required=False)
    fecha_nacimiento = serializers.DateField(required=False)
    sexo = serializers.ChoiceField(choices=Persona._meta.get_field("sexo").choices, required=False)
    direccion = serializers.CharField(max_length=200, required=False, allow_blank=True)
    telefono = serializers.CharField(max_length=30, required=False, allow_blank=True)
    email = serializers.EmailField(required=False, allow_blank=True)
    foto = serializers.ImageField(required=False, allow_null=True)
    portada = serializers.ImageField(required=False, allow_null=True)
    restaurar_foto = serializers.BooleanField(required=False, default=False)
    restaurar_portada = serializers.BooleanField(required=False, default=False)

    def to_internal_value(self, data):
        unknown = set(data) - {
            "rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo",
            "direccion", "telefono", "email", "foto", "portada", "restaurar_foto", "restaurar_portada",
        }
        if unknown:
            raise serializers.ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)})
        return super().to_internal_value(data)

    def validate(self, attrs):
        if attrs.get("restaurar_foto") and attrs.get("foto") is not None:
            raise serializers.ValidationError({"foto": "No combine upload con restaurar_foto"})
        if attrs.get("restaurar_portada") and attrs.get("portada") is not None:
            raise serializers.ValidationError({"portada": "No combine upload con restaurar_portada"})
        return attrs

    def validate_rut(self, value):
        normalized = normalizar_rut(value)
        validar_rut(normalized)
        return normalized


class AdultoEdicionAsignacionSerializer(serializers.Serializer):
    unidad = serializers.PrimaryKeyRelatedField(queryset=Unidad.objects.all())
    rol = serializers.ChoiceField(choices=RolAdultoUnidad.choices)

    def to_internal_value(self, data):
        unknown = set(data) - {"unidad", "rol"}
        if unknown:
            raise serializers.ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)})
        return super().to_internal_value(data)


class AdultoEdicionAsignacionExistenteSerializer(serializers.Serializer):
    """Cargo editable de una asignación que ya existe."""

    id = serializers.IntegerField(min_value=1)
    rol = serializers.ChoiceField(choices=RolAdultoUnidad.choices)

    def to_internal_value(self, data):
        unknown = set(data) - {"id", "rol"}
        if unknown:
            raise serializers.ValidationError({
                field: "Este campo no puede modificarse por este endpoint"
                for field in sorted(unknown)
            })
        return super().to_internal_value(data)


class AdultoEdicionAdultoSerializer(serializers.Serializer):
    rol_principal = serializers.ChoiceField(choices=RolAdulto.choices, required=False)

    def to_internal_value(self, data):
        unknown = set(data) - {"rol_principal"}
        if unknown:
            raise serializers.ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)})
        return super().to_internal_value(data)


class AdultoEdicionRelevoSerializer(serializers.Serializer):
    """Handoff context when editing the incoming adult's profile."""

    unidad = serializers.PrimaryKeyRelatedField(queryset=Unidad.objects.all())
    responsable_actual_adulto_id = serializers.IntegerField(min_value=1, required=False)
    confirmar = serializers.BooleanField(default=False)

    def to_internal_value(self, data):
        unknown = set(data) - {"unidad", "responsable_actual_adulto_id", "confirmar"}
        if unknown:
            raise serializers.ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)})
        return super().to_internal_value(data)


class AdultoEdicionSerializer(serializers.Serializer):
    """Strict contract for the single atomic adult profile edit."""

    persona = AdultoEdicionPersonaSerializer(required=False)
    adulto = AdultoEdicionAdultoSerializer(required=False)
    asignacion = AdultoEdicionAsignacionSerializer(required=False, allow_null=True)
    asignaciones = AdultoEdicionAsignacionExistenteSerializer(many=True, required=False)
    relevo = AdultoEdicionRelevoSerializer(required=False)

    def to_internal_value(self, data):
        unknown = set(data) - {"persona", "adulto", "asignacion", "asignaciones", "relevo"}
        if unknown:
            raise serializers.ValidationError({field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)})
        return super().to_internal_value(data)

    def validate(self, attrs):
        if not attrs:
            raise serializers.ValidationError({"non_field_errors": "Debe enviar al menos un campo para actualizar"})
        adulto = attrs.get("adulto", {})
        if "adulto" in attrs and not adulto:
            raise serializers.ValidationError({"adulto": "Debe enviar al menos un campo para actualizar"})
        if "asignacion" in attrs and attrs["asignacion"] is None:
            raise serializers.ValidationError({"asignacion": "Debe incluir unidad y rol"})
        if "asignaciones" in attrs and not attrs["asignaciones"]:
            raise serializers.ValidationError({"asignaciones": "Debe incluir al menos una asignación"})
        if "asignacion" in attrs and "asignaciones" in attrs:
            raise serializers.ValidationError({
                "asignacion": "No combine asignacion con asignaciones en la misma solicitud"
            })
        asignaciones = attrs.get("asignaciones", [])
        ids = [item["id"] for item in asignaciones]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError({"asignaciones": "No puede repetir asignaciones"})
        return attrs


class BeneficiarioAsignacionSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = Beneficiario
        fields = (
            "rama_actual",
            "unidad",
        )

    def validate(self, attrs):
        unidad = attrs.get("unidad")
        rama_actual = attrs.get("rama_actual")
        errors = {}
        if unidad is None:
            errors["unidad"] = "La unidad de destino es obligatoria"
        if rama_actual is None:
            errors["rama_actual"] = "La rama actual es obligatoria"
        if unidad and rama_actual and unidad.rama_id != rama_actual.id:
            errors["rama_actual"] = "La rama actual debe coincidir con la rama de la unidad"
        if errors:
            raise serializers.ValidationError(errors)

        candidate = Beneficiario(
            pk=self.instance.pk if self.instance else None,
            persona=self.instance.persona if self.instance else None,
            rama_actual=rama_actual,
            unidad=unidad,
            fecha_ingreso=self.instance.fecha_ingreso if self.instance else None,
        )
        self._run_model_validation(candidate, exclude={"id", "persona"})
        return attrs

class AreaDesarrolloSerializer(serializers.ModelSerializer):
    class Meta:
        model = AreaDesarrollo
        fields = (
            "id",
            "codigo",
            "nombre",
            "definicion",
            "personaje_simbolo",
            "lema",
        )


class RegistroProgresionScoutListSerializer(serializers.ModelSerializer):
    beneficiario_persona_nombre = serializers.SerializerMethodField()
    areas = AreaDesarrolloSerializer(many=True, read_only=True)
    ciclo_resumen = serializers.SerializerMethodField()

    class Meta:
        model = RegistroProgresionScout
        fields = (
            "id",
            "beneficiario",
            "ciclo",
            "ciclo_resumen",
            "beneficiario_persona_nombre",
            "fecha",
            "tipo",
            "texto",
            "areas",
            "created_at",
            "updated_at",
        )

    def get_beneficiario_persona_nombre(self, obj):
        return _persona_nombre_visible(obj.beneficiario.persona)

    def get_ciclo_resumen(self, obj):
        ciclo = obj.ciclo
        if ciclo is None:
            return None
        return {
            "id": ciclo.id,
            "enfasis": ciclo.enfasis,
            "fecha_inicio": ciclo.fecha_inicio.isoformat(),
            "fecha_termino": ciclo.fecha_termino.isoformat(),
        }


class RegistroProgresionScoutWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    areas = serializers.PrimaryKeyRelatedField(queryset=AreaDesarrollo.objects.all(), many=True)
    confirmar_sin_ciclo = serializers.BooleanField(required=False, default=False, write_only=True)

    class Meta:
        model = RegistroProgresionScout
        fields = (
            "beneficiario",
            "fecha",
            "tipo",
            "texto",
            "areas",
            "confirmar_sin_ciclo",
        )

    def validate(self, attrs):
        areas = attrs.get("areas")
        if self.instance is None and not areas:
            raise serializers.ValidationError({"areas": "Debe seleccionar al menos un area de desarrollo"})
        if self.instance is not None and "areas" in attrs and not areas:
            raise serializers.ValidationError({"areas": "Debe seleccionar al menos un area de desarrollo"})

        fecha = attrs.get("fecha", getattr(self.instance, "fecha", None))
        if fecha and fecha > timezone.localdate():
            raise serializers.ValidationError({"fecha": "La fecha no puede ser futura"})

        candidate_data = attrs.copy()
        candidate_data.pop("areas", None)
        candidate_data.pop("confirmar_sin_ciclo", None)
        if self.instance is None:
            candidate = RegistroProgresionScout(**candidate_data)
        else:
            candidate = self.instance
            for key, value in candidate_data.items():
                setattr(candidate, key, value)
        self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        areas = validated_data.pop("areas")
        instance = RegistroProgresionScout(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        instance.areas.set(areas)
        return instance

    def update(self, instance, validated_data):
        areas = validated_data.pop("areas", None)
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        if areas is not None:
            instance.areas.set(areas)
        return instance

class ApoderadoListSerializer(serializers.ModelSerializer):
    persona_nombre = serializers.SerializerMethodField()
    persona_estado = serializers.CharField(source="persona.estado", read_only=True)
    activo_contextual = serializers.SerializerMethodField()

    class Meta:
        model = Apoderado
        fields = (
            "id",
            "persona",
            "persona_nombre",
            "persona_estado",
            "es_miembro_comite",
            "rol_comite",
            "activo",
            "activo_contextual",
        )

    def get_persona_nombre(self, obj):
        return _persona_nombre_visible(obj.persona)

    def get_activo_contextual(self, obj):
        unidad_id = self.context.get("unidad_id")
        if not unidad_id:
            return obj.activo
        return ApoderadoBeneficiario.objects.filter(
            apoderado=obj,
            beneficiario__unidad_id=unidad_id,
            activo=True,
            beneficiario__activo=True,
            beneficiario__persona__estado=EstadoPersona.ACTIVO,
        ).exists()


class ApoderadoDetailSerializer(serializers.ModelSerializer):
    persona = PersonaDetailSerializer(read_only=True)

    class Meta:
        model = Apoderado
        fields = (
            "id",
            "persona",
            "es_miembro_comite",
            "rol_comite",
            "created_at",
            "updated_at",
            "activo",
            "fecha_baja",
            "motivo_baja",
        )


class ApoderadoWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = Apoderado
        fields = (
            "persona",
            "es_miembro_comite",
            "rol_comite",
        )

    def validate(self, attrs):
        if self.instance is None:
            candidate = Apoderado(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = Apoderado(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class ApoderadoBeneficiarioListSerializer(serializers.ModelSerializer):
    apoderado_persona_nombre = serializers.SerializerMethodField()
    beneficiario_persona_nombre = serializers.SerializerMethodField()
    beneficiario_persona_estado = serializers.SerializerMethodField()
    beneficiario_unidad_nombre = serializers.SerializerMethodField()
    beneficiario_unidad = serializers.IntegerField(source="beneficiario.unidad_id", read_only=True)
    beneficiario_rama_nombre = serializers.SerializerMethodField()
    can_manage = serializers.SerializerMethodField()
    can_unlink = serializers.SerializerMethodField()

    class Meta:
        model = ApoderadoBeneficiario
        fields = (
            "id",
            "apoderado",
            "apoderado_persona_nombre",
            "beneficiario",
            "beneficiario_persona_nombre",
            "beneficiario_persona_estado",
            "beneficiario_unidad_nombre",
            "beneficiario_unidad",
            "beneficiario_rama_nombre",
            "parentesco",
            "autoriza_salidas_terreno",
            "fecha_autorizacion",
            "activo",
            "fecha_baja",
            "motivo_baja",
            "can_manage",
            "can_unlink",
        )

    def get_apoderado_persona_nombre(self, obj):
        return _persona_nombre_visible(obj.apoderado.persona)

    def get_beneficiario_persona_nombre(self, obj):
        return _persona_nombre_visible(obj.beneficiario.persona)

    def get_beneficiario_persona_estado(self, obj):
        return obj.beneficiario.persona.estado

    def get_beneficiario_unidad_nombre(self, obj):
        unidad = obj.beneficiario.unidad if obj.beneficiario.unidad_id else None
        return unidad.nombre if unidad else None

    def get_beneficiario_rama_nombre(self, obj):
        unidad = obj.beneficiario.unidad if obj.beneficiario.unidad_id else None
        return unidad.rama.nombre if unidad else None

    def get_can_manage(self, obj):
        user = getattr(self.context.get("request"), "user", None)
        return bool(user and user.is_authenticated and can_manage_apoderado_beneficiario(user, obj.beneficiario))

    def get_can_unlink(self, obj):
        if not obj.activo or not self.get_can_manage(obj):
            return False
        beneficiary_has_another_guardian = ApoderadoBeneficiario.objects.filter(
            beneficiario_id=obj.beneficiario_id,
            activo=True,
        ).exclude(pk=obj.pk).exists()
        guardian_has_another_beneficiary = ApoderadoBeneficiario.objects.filter(
            apoderado_id=obj.apoderado_id,
            activo=True,
        ).exclude(pk=obj.pk).exists()
        return beneficiary_has_another_guardian and guardian_has_another_beneficiary


class ApoderadoBeneficiarioWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = ApoderadoBeneficiario
        fields = (
            "apoderado",
            "beneficiario",
            "parentesco",
            "autoriza_salidas_terreno",
            "fecha_autorizacion",
        )
        # The service owns the locked uniqueness/re-activation decision.  A
        # retired relation has the same database key and must reach that
        # service so it can be restored atomically.
        validators = []


    def validate(self, attrs):
        relation = self.instance or ApoderadoBeneficiario(**attrs)

        if self.instance:
            for key, value in attrs.items():
                setattr(relation, key, value)

        if relation.autoriza_salidas_terreno and not relation.fecha_autorizacion:
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha es obligatoria cuando autoriza salidas"})
        if relation.fecha_autorizacion and relation.fecha_autorizacion > timezone.localdate():
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha de autorizacion no puede ser futura"})

        if relation.apoderado.persona.estado != EstadoPersona.ACTIVO:
            raise serializers.ValidationError({"apoderado": "El apoderado debe estar activo"})

        if relation.beneficiario.persona.estado != EstadoPersona.ACTIVO:
            raise serializers.ValidationError({"beneficiario": "El beneficiario debe estar activo"})

        return attrs

    def create(self, validated_data):
        instance = ApoderadoBeneficiario(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class ApoderadoBeneficiarioBajaSerializer(serializers.Serializer):
    motivo_baja = serializers.CharField(max_length=255, allow_blank=False)

    def validate_motivo_baja(self, value):
        if not value.strip():
            raise serializers.ValidationError("El motivo de baja no puede estar vacío")
        return value

    def to_internal_value(self, data):
        unexpected = set(data) - {"activo", "motivo_baja"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la baja de la relación"
                for field in sorted(unexpected)
            })
        return super().to_internal_value(data)


class ValidarRutSerializer(serializers.Serializer):
    rut = serializers.CharField()

    def validate_rut(self, value):
        normalized = normalizar_rut(value)
        validar_rut(normalized)
        return normalized


class AltaPersonaSerializer(ModelValidationMixin, serializers.ModelSerializer):
    """Identity fields accepted by the composed beneficiary alta only."""

    class Meta:
        model = Persona
        fields = (
            "rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo",
            "direccion", "telefono", "email",
        )

    def to_internal_value(self, data):
        unexpected = set(data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError(
                {field: "Este campo no está permitido en el alta compuesta" for field in sorted(unexpected)}
            )
        return super().to_internal_value(data)

    def validate_rut(self, value):
        normalized = normalizar_rut(value)
        validar_rut(normalized)
        return normalized


class AltaBeneficiarioSerializer(AltaPersonaSerializer):
    fecha_ingreso = serializers.DateField()
    portada = serializers.ImageField(required=False, allow_null=True)
    foto = serializers.ImageField(required=False, allow_null=True)

    def validate_fecha_ingreso(self, value):
        if value > timezone.localdate():
            raise serializers.ValidationError("La fecha de ingreso no puede ser futura")
        return value

    class Meta(AltaPersonaSerializer.Meta):
        fields = AltaPersonaSerializer.Meta.fields + ("fecha_ingreso", "portada", "foto")


class AltaApoderadoSerializer(AltaPersonaSerializer):
    pass


class AltaBeneficiarioConApoderadoSerializer(serializers.Serializer):
    """Strict nested input; unit is the only relationship supplied by clients."""

    unidad = serializers.PrimaryKeyRelatedField(queryset=Unidad.objects.all())
    beneficiario = AltaBeneficiarioSerializer()
    apoderado = AltaApoderadoSerializer()
    parentesco = serializers.ChoiceField(choices=Parentesco.choices)
    autoriza_salidas_terreno = serializers.BooleanField(default=False)
    fecha_autorizacion = serializers.DateField(required=False, allow_null=True)

    def to_internal_value(self, data):
        unexpected = set(data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError(
                {field: "Este campo no está permitido en el alta compuesta" for field in sorted(unexpected)}
            )
        return super().to_internal_value(data)

    def validate(self, attrs):
        if attrs["autoriza_salidas_terreno"] and not attrs.get("fecha_autorizacion"):
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha es obligatoria cuando autoriza salidas"})
        if attrs.get("fecha_autorizacion") and attrs["fecha_autorizacion"] > timezone.localdate():
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha de autorizacion no puede ser futura"})
        return attrs


class AltaBeneficiarioConApoderadoExistenteSerializer(serializers.Serializer):
    """Strict payload for adding a beneficiary to an existing guardian."""

    unidad = serializers.PrimaryKeyRelatedField(queryset=Unidad.objects.all())
    beneficiario = AltaBeneficiarioSerializer()
    # Keep lookup out of serializer validation so an unavailable ID has the
    # same generic authorization response as an existing out-of-scope ID.
    apoderado = serializers.IntegerField(min_value=1)
    parentesco = serializers.ChoiceField(choices=Parentesco.choices)
    autoriza_salidas_terreno = serializers.BooleanField(default=False)
    fecha_autorizacion = serializers.DateField(required=False, allow_null=True)

    def to_internal_value(self, data):
        unexpected = set(data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError(
                {field: "Este campo no está permitido en el alta con apoderado existente" for field in sorted(unexpected)}
            )
        return super().to_internal_value(data)

    def validate(self, attrs):
        if attrs["autoriza_salidas_terreno"] and not attrs.get("fecha_autorizacion"):
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha es obligatoria cuando autoriza salidas"})
        if attrs.get("fecha_autorizacion") and attrs["fecha_autorizacion"] > timezone.localdate():
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha de autorizacion no puede ser futura"})
        return attrs


class ApoderadoAltaOptionSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre_completo = serializers.SerializerMethodField()

    def get_nombre_completo(self, obj):
        return _persona_nombre_visible(obj.persona)


class AltaApoderadoRelacionSerializer(serializers.Serializer):
    beneficiario = serializers.IntegerField(min_value=1)
    parentesco = serializers.ChoiceField(choices=Parentesco.choices)
    autoriza_salidas_terreno = serializers.BooleanField(default=False)
    fecha_autorizacion = serializers.DateField(required=False, allow_null=True)

    def to_internal_value(self, data):
        unexpected = set(data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError({field: "Este campo no está permitido en el alta de apoderado" for field in sorted(unexpected)})
        return super().to_internal_value(data)

    def validate(self, attrs):
        if attrs["autoriza_salidas_terreno"] and not attrs.get("fecha_autorizacion"):
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha es obligatoria cuando autoriza salidas"})
        if attrs.get("fecha_autorizacion") and attrs["fecha_autorizacion"] > timezone.localdate():
            raise serializers.ValidationError({"fecha_autorizacion": "La fecha de autorizacion no puede ser futura"})
        return attrs


class AltaApoderadoConBeneficiariosSerializer(serializers.Serializer):
    apoderado = AltaApoderadoSerializer()
    relaciones = AltaApoderadoRelacionSerializer(many=True, min_length=1, max_length=50)

    def to_internal_value(self, data):
        unexpected = set(data) - set(self.fields)
        if unexpected:
            raise serializers.ValidationError({field: "Este campo no está permitido en el alta de apoderado" for field in sorted(unexpected)})
        return super().to_internal_value(data)

    def validate_relaciones(self, value):
        ids = [item["beneficiario"] for item in value]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError("No puede repetir beneficiarios")
        return value
