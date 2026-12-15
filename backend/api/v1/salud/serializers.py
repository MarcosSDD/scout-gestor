from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from salud.models import FichaMedica, FichaMedicaAdjunto
from salud.validators import DECLARACION_VERSION_AGSCH_V1, SCHEMA_VERSION_AGSCH_V1, validate_ficha_medica_data


def _validate_medical_data(*, schema_version, datos):
    try:
        validate_ficha_medica_data(schema_version=schema_version, datos=datos)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(
            exc.message_dict if hasattr(exc, "message_dict") else {"datos": exc.messages}
        ) from exc


class FichaMedicaListSerializer(serializers.ModelSerializer):
    class Meta:
        model = FichaMedica
        fields = ("id", "schema_version", "fecha_llenado", "created_at", "updated_at")


class FichaMedicaDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = FichaMedica
        fields = (
            "id", "schema_version", "fecha_llenado", "datos", "snapshot",
            "declaracion_version", "declaracion_aceptada", "declarante_nombre",
            "declarante_relacion", "declarante_telefono", "responsable_unidad_nombre",
            "created_at", "updated_at",
        )


class FichaMedicaCreateSerializer(serializers.Serializer):
    schema_version = serializers.ChoiceField(choices=[SCHEMA_VERSION_AGSCH_V1])
    fecha_llenado = serializers.DateField()
    datos = serializers.JSONField()
    declaracion_version = serializers.ChoiceField(choices=[DECLARACION_VERSION_AGSCH_V1])
    declaracion_aceptada = serializers.BooleanField()
    declarante_nombre = serializers.CharField(max_length=160)
    declarante_relacion = serializers.CharField(max_length=80)
    declarante_telefono = serializers.CharField(max_length=30)
    responsable_unidad_nombre = serializers.CharField(max_length=160)

    def validate(self, attrs):
        unknown = set(self.initial_data) - set(self.fields)
        if unknown:
            raise serializers.ValidationError({field: "Este campo no está permitido." for field in unknown})
        _validate_medical_data(schema_version=attrs["schema_version"], datos=attrs["datos"])
        if not attrs["declaracion_aceptada"]:
            raise serializers.ValidationError({"declaracion_aceptada": "Debe aceptar la declaración para registrar la ficha."})
        return attrs


class FichaMedicaUpdateSerializer(FichaMedicaCreateSerializer):
    """A full replacement of the clinical declaration, guarded by an exact revision."""

    version = serializers.DateTimeField(required=True)
    schema_version = serializers.ChoiceField(choices=[SCHEMA_VERSION_AGSCH_V1], required=False)
    fecha_llenado = serializers.DateField(read_only=True)

    def validate(self, attrs):
        unknown = set(self.initial_data) - set(self.fields)
        if unknown:
            raise serializers.ValidationError({field: "Este campo no está permitido." for field in unknown})
        if "fecha_llenado" in self.initial_data:
            raise serializers.ValidationError({"fecha_llenado": "La fecha original no se puede modificar."})
        _validate_medical_data(
            schema_version=attrs.get("schema_version", SCHEMA_VERSION_AGSCH_V1),
            datos=attrs["datos"],
        )
        if not attrs["declaracion_aceptada"]:
            raise serializers.ValidationError({"declaracion_aceptada": "Debe renovar la declaración para guardar cambios."})
        return attrs


class FichaMedicaAdjuntoUploadSerializer(serializers.Serializer):
    tipo = serializers.ChoiceField(choices=FichaMedicaAdjunto.Tipo.choices)
    archivo = serializers.FileField(allow_empty_file=False)

    def validate(self, attrs):
        unexpected = set(self.initial_data) - {"tipo", "archivo"}
        if unexpected:
            raise serializers.ValidationError({field: "Este campo no está permitido." for field in unexpected})
        return attrs


class FichaMedicaAdjuntoSerializer(serializers.ModelSerializer):
    class Meta:
        model = FichaMedicaAdjunto
        fields = ("id", "tipo", "nombre_original", "tamano", "mime_type", "created_at")
