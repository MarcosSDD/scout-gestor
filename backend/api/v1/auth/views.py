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
)
from api.v1.responses import success_response
from api.v1.personas.services import confirm_account_invitation, invitation_status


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


class ConfirmInvitationView(APIView):
    permission_classes = [AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "invitation_confirm"

    def get(self, request, token):
        invitation = invitation_status(token)
        if invitation is None:
            raise serializers.ValidationError({"token": "La invitación no es válida o expiró"})
        return success_response(
            data={"valid": True, "expires_at": invitation.expires_at},
            message="Invitación válida",
        )


class UpdatePasswordView(APIView):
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
                details = exc.message_dict if hasattr(exc, "message_dict") else {"non_field_errors": exc.messages}
                raise serializers.ValidationError(details) from exc
            raise
        return success_response(data={"persona_id": persona.pk}, message="Cuenta confirmada")
