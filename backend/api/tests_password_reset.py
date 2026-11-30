from datetime import timedelta

from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from personas.models import EstadoPersona, PasswordResetToken, Persona
from api.v1.auth.services import request_password_reset


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class PasswordResetApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="reset-user", email="reset@example.test", password="Old-password-123", is_active=True
        )
        Persona.objects.create(
            usuario=self.user, rut="12345678-5", nombres="Ana", apellidos="Scout",
            fecha_nacimiento="1980-01-01", sexo="F", direccion="x", telefono="1",
            email="reset@example.test", estado=EstadoPersona.ACTIVO,
        )

    def request(self, email):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post("/api/v1/auth/forgot-password/", {"email": email}, format="json")

    def token_from_mail(self, index=0):
        return mail.outbox[index].body.split("#token=", 1)[1].split("\n", 1)[0]

    def request_service(self):
        with self.captureOnCommitCallbacks(execute=True):
            request_password_reset(email="reset@example.test")

    def test_request_is_generic_and_token_is_hashed(self):
        first = self.request("reset@example.test")
        second = self.request("nobody@example.test")
        self.assertEqual(first.status_code, second.status_code)
        self.assertEqual(first.data, second.data)
        token = PasswordResetToken.objects.get()
        self.assertEqual(len(token.token_hash), 64)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn("#token=", mail.outbox[0].body)

    def test_reset_is_one_use_and_invalidates_existing_jwt(self):
        login = self.client.post(
            "/api/v1/auth/token/",
            {"email": self.user.email, "password": "Old-password-123"},
            format="json",
        )
        self.assertEqual(login.status_code, 200)
        refresh = login.data["data"]["refresh"]
        access = login.data["data"]["access"]
        self.request_service()
        token = PasswordResetToken.objects.get()
        from api.v1.auth.services import reset_password
        reset_password(raw_token=self.token_from_mail(), password="New-password-123")
        self.user.refresh_from_db()
        self.assertFalse(self.user.check_password("Old-password-123"))
        self.assertTrue(self.user.check_password("New-password-123"))
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        self.assertEqual(self.client.get("/api/v1/auth/me/").status_code, 401)
        self.client.credentials()
        self.assertEqual(
            self.client.post("/api/v1/auth/token/refresh/", {"refresh": refresh}, format="json").status_code,
            400,
        )
        self.assertEqual(self.client.post("/api/v1/auth/reset-password/", {"token": token.token_hash, "password": "x", "password_confirmation": "x"}).status_code, 400)

    def test_authenticated_change_revokes_sessions_and_pending_reset_tokens(self):
        login = self.client.post(
            "/api/v1/auth/token/",
            {"email": self.user.email, "password": "Old-password-123"},
            format="json",
        )
        access = login.data["data"]["access"]
        refresh = login.data["data"]["refresh"]
        self.request_service()
        raw_reset_token = self.token_from_mail()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        response = self.client.post(
            "/api/v1/auth/change-password/",
            {
                "current_password": "Old-password-123",
                "password": "Changed-password-123",
                "password_confirmation": "Changed-password-123",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.assertNotIn("password", response.content.decode().lower())
        self.client.credentials()
        self.assertEqual(self.client.get("/api/v1/auth/me/", HTTP_AUTHORIZATION=f"Bearer {access}").status_code, 401)
        self.assertEqual(self.client.post("/api/v1/auth/token/refresh/", {"refresh": refresh}, format="json").status_code, 400)
        self.assertEqual(self.client.post("/api/v1/auth/reset-password/", {"token": raw_reset_token, "password": "Other-password-123", "password_confirmation": "Other-password-123"}, format="json").status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Changed-password-123"))

    def test_authenticated_change_rejects_wrong_current_password(self):
        self.client.force_authenticate(self.user)
        response = self.client.post(
            "/api/v1/auth/change-password/",
            {"current_password": "wrong", "password": "Changed-password-123", "password_confirmation": "Changed-password-123"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("Old-password-123"))

    def test_public_validation_is_body_only_and_no_store(self):
        self.request_service()
        raw = self.token_from_mail()
        response = self.client.post("/api/v1/auth/reset-password/validate/", {"token": raw}, format="json")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["valid"], True)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertNotIn(raw, response.content.decode())

    def test_same_token_posted_twice_only_first_changes_password(self):
        self.request_service()
        raw = self.token_from_mail()
        payload = {"token": raw, "password": "New-password-123", "password_confirmation": "New-password-123"}
        first = self.client.post("/api/v1/auth/reset-password/", payload, format="json")
        self.assertEqual(first.status_code, 200)
        second = self.client.post("/api/v1/auth/reset-password/", payload, format="json")
        self.assertEqual(second.status_code, 400)
        self.assertIn("Este enlace ya no está disponible", second.data["error"]["message"])
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password("New-password-123"))

    def test_second_request_revokes_first_and_only_last_works(self):
        self.request_service()
        self.request_service()
        first, second = self.token_from_mail(0), self.token_from_mail(1)
        self.assertNotEqual(first, second)
        self.assertEqual(self.client.post("/api/v1/auth/reset-password/validate/", {"token": first}, format="json").status_code, 400)
        payload = {"token": second, "password": "New-password-123", "password_confirmation": "New-password-123"}
        self.assertEqual(self.client.post("/api/v1/auth/reset-password/", payload, format="json").status_code, 200)

    def test_expired_token_is_unavailable_in_validation_and_reset(self):
        self.request_service()
        token = PasswordResetToken.objects.get()
        token.expires_at = timezone.now() - timedelta(seconds=1)
        token.save(update_fields=["expires_at"])
        raw = self.token_from_mail()
        response = self.client.post("/api/v1/auth/reset-password/validate/", {"token": raw}, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("Este enlace ya no está disponible", response.data["error"]["message"])
