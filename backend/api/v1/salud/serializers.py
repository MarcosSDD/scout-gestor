from rest_framework import serializers

from salud.models import FichaMedica
from salud.validators import DECLARACION_VERSION_AGSCH_V1, SCHEMA_VERSION_AGSCH_V1, validate_ficha_medica_data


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
        validate_ficha_medica_data(schema_version=attrs["schema_version"], datos=attrs["datos"])
        if not attrs["declaracion_aceptada"]:
            raise serializers.ValidationError({"declaracion_aceptada": "Debe aceptar la declaración para registrar la ficha."})
        return attrs
