from django.urls import path

from api.v1.auth.views import (
    LogoutView, MeView, ScoutTokenObtainPairView, ScoutTokenRefreshView,
    ConfirmInvitationView, UpdatePasswordView, ForgotPasswordView, ResetPasswordView,
    ValidateResetPasswordTokenView, ChangePasswordView,
)

urlpatterns = [
    path("token/", ScoutTokenObtainPairView.as_view(), name="auth-token"),
    path("token/refresh/", ScoutTokenRefreshView.as_view(), name="auth-token-refresh"),
    path("me/", MeView.as_view(), name="auth-me"),
    path("logout/", LogoutView.as_view(), name="auth-logout"),
    path("confirm/<str:token>/", ConfirmInvitationView.as_view(), name="auth-confirm-invitation"),
    path("update-password/", UpdatePasswordView.as_view(), name="auth-update-password"),
    path("forgot-password/", ForgotPasswordView.as_view(), name="auth-forgot-password"),
    path("reset-password/", ResetPasswordView.as_view(), name="auth-reset-password"),
    path("change-password/", ChangePasswordView.as_view(), name="auth-change-password"),
    path("reset-password/validate/", ValidateResetPasswordTokenView.as_view(), name="auth-reset-password-validate"),
]
