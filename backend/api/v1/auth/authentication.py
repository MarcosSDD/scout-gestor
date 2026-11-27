from rest_framework_simplejwt.authentication import JWTAuthentication
from rest_framework_simplejwt.exceptions import AuthenticationFailed

from api.v1.auth.services import password_epoch_matches


class PasswordEpochJWTAuthentication(JWTAuthentication):
    """Reject access tokens issued before the user's last password reset."""
    def get_user(self, validated_token):
        user = super().get_user(validated_token)
        if not password_epoch_matches(user, validated_token.get("password_epoch")):
            raise AuthenticationFailed("Token no longer valid", code="token_not_valid")
        return user
