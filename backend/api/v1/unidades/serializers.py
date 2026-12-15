import copy

from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils import timezone
from rest_framework import serializers

from unidades.models import AdultoUnidadRol, CicloTrabajo, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad


class ModelValidationMixin:
    def _run_model_validation(self, instance):
        try:
            instance.full_clean()
        except DjangoValidationError as exc:
            details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
            raise serializers.ValidationError(details) from exc


class UnidadListSerializer(serializers.ModelSerializer):
    grupo_nombre = serializers.CharField(source="grupo.nombre_oficial", read_only=True)
    rama_nombre = serializers.CharField(source="rama.nombre", read_only=True)
    logo_disponible = serializers.BooleanField(source="logo", read_only=True)
    portada_disponible = serializers.BooleanField(source="portada", read_only=True)

    class Meta:
        model = Unidad
        fields = (
            "id",
            "grupo",
            "grupo_nombre",
            "rama",
            "rama_nombre",
            "nombre",
            "tipo_composicion",
            "estado",
            "cupo_maximo",
            "logo_disponible",
            "portada_disponible",
        )


class UnidadDetailSerializer(serializers.ModelSerializer):
    grupo_nombre = serializers.CharField(source="grupo.nombre_oficial", read_only=True)
    rama_nombre = serializers.CharField(source="rama.nombre", read_only=True)
    logo_disponible = serializers.BooleanField(source="logo", read_only=True)
    portada_disponible = serializers.BooleanField(source="portada", read_only=True)
    baja_por_nombre = serializers.SerializerMethodField()

    def get_baja_por_nombre(self, obj):
        return obj.baja_por.get_full_name() or obj.baja_por.get_username() if obj.baja_por_id else None

    class Meta:
        model = Unidad
        fields = (
            "id",
            "grupo",
            "grupo_nombre",
            "rama",
            "rama_nombre",
            "nombre",
            "tipo_composicion",
            "estado",
            "cupo_maximo",
            "created_at",
            "updated_at",
            "fecha_baja",
            "motivo_baja",
            "baja_por_nombre",
            "logo_disponible",
            "portada_disponible",
        )


class UnidadBrandingSerializer(serializers.Serializer):
    logo = serializers.ImageField(required=False)
    portada = serializers.ImageField(required=False)
    restaurar_logo = serializers.BooleanField(required=False, default=False)
    restaurar_portada = serializers.BooleanField(required=False, default=False)

    def validate(self, attrs):
        if not any(
            field in attrs or attrs.get(f"restaurar_{field}")
            for field in ("logo", "portada")
        ):
            raise serializers.ValidationError("Seleccione una imagen o una restauración.")
        for field in ("logo", "portada"):
            if field in attrs and attrs.get(f"restaurar_{field}"):
                raise serializers.ValidationError({field: "No puede subir y restaurar la misma imagen."})
        return attrs


class UnidadComposedWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    """Strict PATCH contract for structure and private branding together."""

    logo = serializers.ImageField(required=False, allow_null=True)
    portada = serializers.ImageField(required=False, allow_null=True)
    restaurar_logo = serializers.BooleanField(required=False, default=False)
    restaurar_portada = serializers.BooleanField(required=False, default=False)

    class Meta:
        model = Unidad
        fields = (
            "nombre", "tipo_composicion", "cupo_maximo",
            "logo", "portada", "restaurar_logo", "restaurar_portada",
        )

    def validate(self, attrs):
        # DRF silently discards unknown keys, which would let a payload mixing
        # ``estado`` with valid fields persist the latter while ignoring the
        # state transition.  Reject the whole request instead: baja/reactivación
        # and immutable context have their own guarded commands.
        unexpected = set(self.initial_data) - set(self.Meta.fields)
        if unexpected:
            raise serializers.ValidationError({
                field: (
                    "Use la operación específica de baja o reactivación de unidad."
                    if field == "estado"
                    else "Este campo no puede modificarse por este endpoint."
                )
                for field in unexpected
            })
        for field in ("logo", "portada"):
            if field in attrs and attrs.get(field) is not None and attrs.get(f"restaurar_{field}"):
                raise serializers.ValidationError({field: "No puede subir y restaurar la misma imagen."})
        meaningful_branding = any(field in attrs for field in ("logo", "portada")) or any(
            attrs.get(field) for field in ("restaurar_logo", "restaurar_portada")
        )
        structural = any(field in attrs for field in ("nombre", "tipo_composicion", "estado", "cupo_maximo"))
        if not structural and not meaningful_branding:
            raise serializers.ValidationError("El PATCH debe incluir al menos un campo.")

        candidate = copy.copy(self.instance)
        for field in ("nombre", "tipo_composicion", "cupo_maximo"):
            if field in attrs:
                setattr(candidate, field, attrs[field])
        self._run_model_validation(candidate)
        return attrs


class UnidadWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = Unidad
        fields = (
            "grupo",
            "rama",
            "nombre",
            "tipo_composicion",
            "estado",
            "cupo_maximo",
        )

    def validate(self, attrs):
        if self.instance is None and attrs.get("estado") == "INACTIVA":
            raise serializers.ValidationError({"estado": "Las unidades nuevas deben crearse activas."})
        if self.instance is None:
            candidate = Unidad(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = Unidad(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class UnidadBajaSerializer(serializers.Serializer):
    motivo_baja = serializers.CharField(max_length=255, allow_blank=False)

    def validate_motivo_baja(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("El motivo de baja no puede estar vacío")
        return value

    def to_internal_value(self, data):
        unexpected = set(data) - {"motivo_baja"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la baja de la unidad"
                for field in sorted(unexpected)
            })
        return super().to_internal_value(data)


class UnidadReactivacionSerializer(serializers.Serializer):
    motivo = serializers.CharField(max_length=255, allow_blank=False)

    def validate_motivo(self, value):
        value = value.strip()
        if not value:
            raise serializers.ValidationError("El motivo de reactivación no puede estar vacío")
        return value

    def to_internal_value(self, data):
        unexpected = set(data) - {"motivo"}
        if unexpected:
            raise serializers.ValidationError({
                field: "Este campo no está permitido en la reactivación de la unidad"
                for field in sorted(unexpected)
            })
        return super().to_internal_value(data)


class CicloTrabajoSerializer(serializers.ModelSerializer):
    unidad_nombre = serializers.CharField(source="unidad.nombre", read_only=True)

    class Meta:
        model = CicloTrabajo
        fields = ("id", "unidad", "unidad_nombre", "activo", "fecha_inicio", "fecha_termino", "enfasis",
                  "observaciones_inicio", "observaciones_salida", "creado_por", "cerrado_por", "cerrado_at",
                  "created_at", "updated_at")
        read_only_fields = ("activo", "creado_por", "cerrado_por", "cerrado_at", "created_at", "updated_at")


class CicloTrabajoWriteSerializer(serializers.ModelSerializer):
    class Meta:
        model = CicloTrabajo
        fields = ("unidad", "fecha_inicio", "fecha_termino", "enfasis", "observaciones_inicio", "observaciones_salida")

    def validate(self, attrs):
        today = timezone.localdate()
        try:
            max_date = today.replace(year=today.year + 2)
        except ValueError:
            max_date = today.replace(year=today.year + 2, day=28)
        inicio = attrs.get("fecha_inicio", getattr(self.instance, "fecha_inicio", None))
        termino = attrs.get("fecha_termino", getattr(self.instance, "fecha_termino", None))
        errors = {}
        if inicio and inicio > max_date:
            errors["fecha_inicio"] = "La fecha de inicio no puede superar dos anos desde hoy."
        if termino and termino > max_date:
            errors["fecha_termino"] = "La fecha de término no puede superar dos anos desde hoy."
        if inicio and termino and termino < inicio:
            errors["fecha_termino"] = "La fecha de término no puede ser anterior al inicio."
        if errors:
            raise serializers.ValidationError(errors)
        if self.instance is None and attrs.get("observaciones_salida"):
            raise serializers.ValidationError({"observaciones_salida": "La observación de salida se registra al cerrar el ciclo."})
        return attrs


class AdultoUnidadRolListSerializer(serializers.ModelSerializer):
    unidad_nombre = serializers.CharField(source="unidad.nombre", read_only=True)
    adulto_persona_nombre = serializers.SerializerMethodField()

    class Meta:
        model = AdultoUnidadRol
        fields = (
            "id",
            "unidad",
            "unidad_nombre",
            "adulto",
            "adulto_persona_nombre",
            "rol",
        )

    def get_adulto_persona_nombre(self, obj):
        persona = obj.adulto.persona
        return persona.nombre_social or f"{persona.nombres} {persona.apellidos}"


class AdultoUnidadRolWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = AdultoUnidadRol
        fields = (
            "unidad",
            "adulto",
            "rol",
        )

    def validate(self, attrs):
        if self.instance is None:
            candidate = AdultoUnidadRol(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = AdultoUnidadRol(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class ResponsableRelevoSerializer(serializers.Serializer):
    """Explicit optimistic-concurrency contract for a unit handoff."""

    nuevo_responsable_adulto_id = serializers.IntegerField(min_value=1)
    responsable_actual_adulto_id = serializers.IntegerField(min_value=1, required=False)
    confirmar = serializers.BooleanField(default=False)

    def to_internal_value(self, data):
        unknown = set(data) - {
            "nuevo_responsable_adulto_id", "responsable_actual_adulto_id", "confirmar"
        }
        if unknown:
            raise serializers.ValidationError({
                field: "Este campo no puede modificarse por este endpoint" for field in sorted(unknown)
            })
        return super().to_internal_value(data)


class SubgrupoListSerializer(serializers.ModelSerializer):
    unidad_nombre = serializers.CharField(source="unidad.nombre", read_only=True)

    class Meta:
        model = Subgrupo
        fields = (
            "id",
            "nombre",
            "unidad",
            "unidad_nombre",
            "lider_juvenil",
        )


class SubgrupoWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = Subgrupo
        fields = (
            "nombre",
            "unidad",
            "lider_juvenil",
        )

    def validate(self, attrs):
        if self.instance is None:
            candidate = Subgrupo(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = Subgrupo(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class SubgrupoMiembroListSerializer(serializers.ModelSerializer):
    subgrupo_nombre = serializers.CharField(source="subgrupo.nombre", read_only=True)
    beneficiario_persona_nombre = serializers.SerializerMethodField()

    class Meta:
        model = SubgrupoMiembro
        fields = (
            "id",
            "subgrupo",
            "subgrupo_nombre",
            "beneficiario",
            "beneficiario_persona_nombre",
        )

    def get_beneficiario_persona_nombre(self, obj):
        persona = obj.beneficiario.persona
        return persona.nombre_social or f"{persona.nombres} {persona.apellidos}"


class SubgrupoMiembroWriteSerializer(ModelValidationMixin, serializers.ModelSerializer):
    class Meta:
        model = SubgrupoMiembro
        fields = (
            "subgrupo",
            "beneficiario",
        )

    def validate(self, attrs):
        if self.instance is None:
            candidate = SubgrupoMiembro(**attrs)
            self._run_model_validation(candidate)
        return attrs

    def create(self, validated_data):
        instance = SubgrupoMiembro(**validated_data)
        self._run_model_validation(instance)
        instance.save()
        return instance

    def update(self, instance, validated_data):
        for key, value in validated_data.items():
            setattr(instance, key, value)
        self._run_model_validation(instance)
        instance.save()
        return instance


class SubgrupoMiembroReasignacionSerializer(serializers.Serializer):
    subgrupo = serializers.PrimaryKeyRelatedField(queryset=Subgrupo.objects.all())


class OpcionGrupoSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField(source="nombre_oficial")


class OpcionUnidadSerializer(serializers.ModelSerializer):
    grupo_nombre = serializers.CharField(source="grupo.nombre_oficial", read_only=True)

    class Meta:
        model = Unidad
        fields = ("id", "nombre", "grupo_nombre", "rama", "estado")


class OpcionAltaBeneficiarioUnidadSerializer(serializers.ModelSerializer):
    grupo_nombre = serializers.CharField(source="grupo.nombre_oficial", read_only=True)
    rama_nombre = serializers.CharField(source="rama.nombre", read_only=True)

    class Meta:
        model = Unidad
        fields = ("id", "nombre", "grupo", "grupo_nombre", "rama", "rama_nombre")


class OpcionAltaAdultoUnidadSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.CharField()
    grupo = serializers.IntegerField(source="grupo_id")
    grupo_nombre = serializers.CharField(source="grupo.nombre_oficial")
    rama = serializers.IntegerField(source="rama_id")
    rama_nombre = serializers.CharField(source="rama.nombre")
    roles_permitidos = serializers.ListField(
        child=serializers.ChoiceField(choices=RolAdultoUnidad.choices)
    )


class OpcionUnidadQuerySerializer(serializers.Serializer):
    rama_id = serializers.IntegerField(required=True, min_value=1)


class OpcionPersonaSerializer(serializers.Serializer):
    id = serializers.IntegerField()
    nombre = serializers.SerializerMethodField()

    def get_nombre(self, obj):
        return f"{obj.persona.nombres} {obj.persona.apellidos}"


class OpcionDestinoMembresiaSerializer(serializers.ModelSerializer):
    unidad_nombre = serializers.CharField(source="unidad.nombre", read_only=True)

    class Meta:
        model = Subgrupo
        fields = ("id", "nombre", "unidad", "unidad_nombre")
