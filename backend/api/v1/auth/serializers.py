from rest_framework import serializers
from rest_framework.exceptions import AuthenticationFailed
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer, TokenRefreshSerializer
from rest_framework_simplejwt.tokens import RefreshToken, TokenError
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth import get_user_model

from api.v1.access import get_responsable_grupo_ids, get_unidad_roles, get_user_persona
from common.identity import normalize_identity_email, resolve_user_by_identity_email
from api.v1.auth.services import password_epoch_matches, password_epoch
from personas.models import EstadoPersona
from unidades.models import AdultoUnidadRol


ACCESS_STATUS_ACTIVE = "ACTIVE"
ACCESS_STATUS_PENDING_CERTIFICATE = "OPERATIONAL_ACCESS_PENDING_CERTIFICATE"
ACCESS_STATUS_NO_OPERATIONAL_ASSIGNMENT = "NO_OPERATIONAL_ASSIGNMENT"


def get_access_status(user, persona):
    """Return a minimal, non-sensitive explanation of operational access.

    This is deliberately computed from current database state rather than
    copied into a JWT.  It is informational and does not replace DRF
    permissions or scoped querysets.
    """
    adulto = getattr(persona, "adulto", None) if persona else None
    if adulto is None or persona.estado != EstadoPersona.ACTIVO:
        return ACCESS_STATUS_NO_OPERATIONAL_ASSIGNMENT, "La cuenta no tiene una asignación operativa."

    has_assignment = AdultoUnidadRol.objects.filter(adulto=adulto).exists()
    if not has_assignment:
        return ACCESS_STATUS_NO_OPERATIONAL_ASSIGNMENT, "La cuenta no tiene una asignación operativa."

    if not adulto.certificado_vigente:
        return (
            ACCESS_STATUS_PENDING_CERTIFICATE,
            "La habilitación operativa está pendiente de un certificado vigente.",
        )

    return ACCESS_STATUS_ACTIVE, "La cuenta está habilitada para operar."


def serialize_user(user):
    persona = get_user_persona(user)
    access_status, access_message = get_access_status(user, persona)
    unidad_roles = []
    if persona and hasattr(persona, "adulto"):
        unidad_roles = list(get_unidad_roles(user).values("unidad_id", "rol"))

    return {
        "id": user.id,
        "username": user.username,
        "email": user.email,
        "first_name": user.first_name,
        "last_name": user.last_name,
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "persona_id": persona.id if persona else None,
        "persona_nombre_completo": (
            persona.nombre_social or f"{persona.nombres} {persona.apellidos}" if persona else None
        ),
        "responsable_grupo_ids": get_responsable_grupo_ids(user),
        "unidad_roles": unidad_roles,
        "is_apoderado": bool(persona and hasattr(persona, "apoderado")),
        "access_status": access_status,
        "access_message": access_message,
    }


class ScoutTokenObtainPairSerializer(TokenObtainPairSerializer):
    username_field = "email"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # TokenObtainSerializer adds these fields dynamically, so configure
        # them after its initializer to let empty credentials reach the same
        # generic authentication failure as all other bad credentials.
        self.fields["email"].allow_blank = True
        self.fields["password"].allow_blank = True

    def to_internal_value(self, data):
        unexpected_fields = set(data) - {"email", "password"}
        if unexpected_fields:
            raise serializers.ValidationError({"non_field_errors": ["Only email and password are allowed."]})
        return super().to_internal_value(data)

    def validate(self, attrs):
        email = normalize_identity_email(attrs["email"])
        user = resolve_user_by_identity_email(email)
        if not email or user is None or not user.is_active or not user.check_password(attrs["password"]):
            raise AuthenticationFailed(self.error_messages["no_active_account"], "no_active_account")

        self.user = user
        refresh = self.get_token(user)
        refresh["password_epoch"] = password_epoch(user)
        data = {"refresh": str(refresh), "access": str(refresh.access_token)}
        data["user"] = serialize_user(self.user)
        return data


class ScoutTokenRefreshSerializer(TokenRefreshSerializer):
    def validate(self, attrs):
        try:
            refresh_token = RefreshToken(attrs["refresh"])
            data = super().validate(attrs)
            user = get_user_model().objects.get(pk=refresh_token["user_id"])
            if not password_epoch_matches(user, refresh_token.get("password_epoch")):
                raise TokenError("Token no longer valid")
            return data
        except TokenError as exc:
            raise serializers.ValidationError({"refresh": str(exc)}) from exc


class LogoutSerializer(serializers.Serializer):
    refresh = serializers.CharField()

    def validate(self, attrs):
        refresh = attrs.get("refresh")
        try:
            token = RefreshToken(refresh)
            token.blacklist()
        except TokenError as exc:
            raise serializers.ValidationError({"refresh": str(exc)}) from exc
        return attrs


class MeSerializer(serializers.Serializer):
    id = serializers.IntegerField(read_only=True)
    username = serializers.CharField(read_only=True)
    email = serializers.EmailField(read_only=True)
    first_name = serializers.CharField(read_only=True)
    last_name = serializers.CharField(read_only=True)
    is_staff = serializers.BooleanField(read_only=True)
    is_superuser = serializers.BooleanField(read_only=True)
    persona_id = serializers.IntegerField(read_only=True, allow_null=True)
    persona_nombre_completo = serializers.CharField(read_only=True, allow_null=True)
    responsable_grupo_ids = serializers.ListField(read_only=True)
    unidad_roles = serializers.ListField(read_only=True)
    is_apoderado = serializers.BooleanField(read_only=True)
    access_status = serializers.ChoiceField(
        choices=(
            ACCESS_STATUS_ACTIVE,
            ACCESS_STATUS_PENDING_CERTIFICATE,
            ACCESS_STATUS_NO_OPERATIONAL_ASSIGNMENT,
        ),
        read_only=True,
    )
    access_message = serializers.CharField(read_only=True)


class UpdatePasswordSerializer(serializers.Serializer):
    token = serializers.CharField(min_length=32, max_length=128, trim_whitespace=True)
    password = serializers.CharField(write_only=True, min_length=8, max_length=128, style={"input_type": "password"})
    password_confirmation = serializers.CharField(write_only=True, min_length=8, max_length=128, style={"input_type": "password"})

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirmation"]:
            raise serializers.ValidationError({"password_confirmation": "Las contraseñas no coinciden"})
        from api.v1.personas.services import invitation_status
        invitation = invitation_status(attrs["token"])
        if invitation is None:
            message = "Este enlace ya no está disponible: pudo haberse utilizado, vencido o reemplazado."
            raise serializers.ValidationError({"detail": message, "token": [message]})
        try:
            validate_password(attrs["password"], user=invitation.usuario)
        except Exception as exc:
            from django.core.exceptions import ValidationError as DjangoValidationError
            if isinstance(exc, DjangoValidationError):
                raise serializers.ValidationError({"password": exc.messages}) from exc
            raise
        return attrs


class ForgotPasswordSerializer(serializers.Serializer):
    email = serializers.EmailField()


class ResetPasswordSerializer(serializers.Serializer):
    token = serializers.CharField(min_length=32, max_length=128, trim_whitespace=True)
    password = serializers.CharField(write_only=True, min_length=8, max_length=128, style={"input_type": "password"})
    password_confirmation = serializers.CharField(write_only=True, min_length=8, max_length=128, style={"input_type": "password"})

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirmation"]:
            raise serializers.ValidationError({"password_confirmation": "Las contraseñas no coinciden"})
        return attrs


class ChangePasswordSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True, trim_whitespace=False)
    password = serializers.CharField(write_only=True, min_length=8, max_length=128, trim_whitespace=False)
    password_confirmation = serializers.CharField(write_only=True, min_length=8, max_length=128, trim_whitespace=False)

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirmation"]:
            raise serializers.ValidationError({"password_confirmation": "Las contraseñas no coinciden"})
        return attrs


class ResetPasswordTokenValidationSerializer(serializers.Serializer):
    token = serializers.CharField(min_length=32, max_length=128, trim_whitespace=True)
