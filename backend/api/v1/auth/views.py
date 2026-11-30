from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework import serializers
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from api.v1.auth.serializers import (
    LogoutSerializer,
    MeSerializer,
    ScoutTokenObtainPairSerializer,
    ScoutTokenRefreshSerializer,
    serialize_user,
    UpdatePasswordSerializer,
    ForgotPasswordSerializer, ResetPasswordSerializer, ResetPasswordTokenValidationSerializer,
    ChangePasswordSerializer,
)
from api.v1.responses import success_response
from api.v1.personas.services import confirm_account_invitation, invitation_status
from api.v1.auth.services import (
    TOKEN_UNAVAILABLE_MESSAGE, password_reset_token_status,
    request_password_reset, reset_password, change_password,
)


class NoStoreTokenViewMixin:
    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        response["Pragma"] = "no-cache"
        return response


class ScoutTokenObtainPairView(TokenObtainPairView):
    serializer_class = ScoutTokenObtainPairSerializer
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth"

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return success_response(data=serializer.validated_data, message="Token issued")


class ScoutTokenRefreshView(TokenRefreshView):
    serializer_class = ScoutTokenRefreshSerializer
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "auth_refresh"

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return success_response(data=serializer.validated_data, message="Token refreshed")


class MeView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        data = MeSerializer(serialize_user(request.user)).data
        return success_response(data=data, message="Authenticated user")


class LogoutView(APIView):
    permission_classes = [AllowAny]

    def post(self, request):
        serializer = LogoutSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return success_response(data=None, message="Logout successful")


class ConfirmInvitationView(NoStoreTokenViewMixin, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "invitation_confirm"

    def get(self, request, token):
        invitation = invitation_status(token)
        if invitation is None:
            raise serializers.ValidationError({"detail": TOKEN_UNAVAILABLE_MESSAGE, "token": [TOKEN_UNAVAILABLE_MESSAGE]})
        return success_response(
            data={"valid": True, "expires_at": invitation.expires_at},
            message="Invitación válida",
        )


class UpdatePasswordView(NoStoreTokenViewMixin, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "invitation_confirm"

    def post(self, request):
        serializer = UpdatePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            persona = confirm_account_invitation(
                raw_token=serializer.validated_data["token"],
                password=serializer.validated_data["password"],
            )
        except serializers.ValidationError:
            raise
        except Exception as exc:
            from django.core.exceptions import ValidationError
            if isinstance(exc, ValidationError):
                details = {"detail": exc.messages[0], "token": exc.messages}
                raise serializers.ValidationError(details) from exc
            raise
        return success_response(data={"persona_id": persona.pk}, message="Cuenta confirmada")


class ForgotPasswordView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_request"

    def post(self, request):
        serializer = ForgotPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        request_password_reset(email=serializer.validated_data["email"])
        return success_response(data=None, message="Si el correo es válido, recibirás instrucciones para restablecer tu contraseña.")


class ResetPasswordView(NoStoreTokenViewMixin, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_confirm"

    def post(self, request):
        serializer = ResetPasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            reset_password(raw_token=serializer.validated_data["token"], password=serializer.validated_data["password"])
        except DjangoValidationError as exc:
            details = {"detail": exc.messages[0], "token": exc.messages}
            raise serializers.ValidationError(details) from exc
        return success_response(data=None, message="Contraseña restablecida")


class ChangePasswordView(NoStoreTokenViewMixin, APIView):
    permission_classes = [IsAuthenticated]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_change"

    def post(self, request):
        serializer = ChangePasswordSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            change_password(
                user=request.user,
                current_password=serializer.validated_data["current_password"],
                password=serializer.validated_data["password"],
            )
        except DjangoValidationError as exc:
            raise serializers.ValidationError({"detail": exc.messages[0]}) from exc
        return success_response(data=None, message="Contraseña actualizada. Inicia sesión nuevamente.")


class ValidateResetPasswordTokenView(NoStoreTokenViewMixin, APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "password_reset_confirm"

    def post(self, request):
        serializer = ResetPasswordTokenValidationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        token = password_reset_token_status(raw_token=serializer.validated_data["token"])
        if token is None:
            raise serializers.ValidationError({"detail": TOKEN_UNAVAILABLE_MESSAGE, "token": [TOKEN_UNAVAILABLE_MESSAGE]})
        return success_response(
            data={"valid": True, "expires_at": token.expires_at},
            message="Enlace disponible",
        )
