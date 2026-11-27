from datetime import timedelta
from django.contrib.auth import get_user_model
from django.core import mail
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from api.v1.personas.services import (
    confirm_account_invitation,
    invitation_status,
    issue_account_invitation,
)
from personas.models import EstadoPersona, InvitacionCuenta, Persona


@override_settings(EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend")
class AccountInvitationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = get_user_model().objects.create_user(
            username="pending-user", email="pending@example.test", password=None, is_active=False,
        )
        self.user.set_unusable_password()
        self.user.save()
        self.persona = Persona.objects.create(
            usuario=self.user, rut="12345678-5", nombres="Ana", apellidos="Scout",
            fecha_nacimiento="1980-01-01", sexo="F", direccion="x", telefono="1",
            email="pending@example.test", estado=EstadoPersona.PENDIENTE_CONFIRMACION,
        )

    def test_token_is_hashed_and_mail_is_after_commit(self):
        with self.captureOnCommitCallbacks(execute=True):
            raw = issue_account_invitation(persona=self.persona)
        self.assertEqual(len(InvitacionCuenta.objects.get().token_hash), 64)
        self.assertNotEqual(raw, InvitacionCuenta.objects.get().token_hash)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(raw, mail.outbox[0].body)
        expected_expiry = timezone.localtime(
            InvitacionCuenta.objects.get().expires_at
        ).strftime("%d/%m/%Y")
        self.assertIn(expected_expiry, mail.outbox[0].body)
        self.assertEqual(mail.outbox[0].alternatives[0][1], "text/html")
        self.assertIn("Crear contraseña y activar cuenta", mail.outbox[0].alternatives[0][0])
        self.assertIn(raw, mail.outbox[0].alternatives[0][0])
        self.assertEqual(len(mail.outbox[0].attachments), 1)
        self.assertEqual(mail.outbox[0].attachments[0].get_content_type(), "image/png")
        self.assertEqual(mail.outbox[0].attachments[0]["Content-ID"], "<scout-gestor-logo>")

    def test_confirmation_activates_account_and_is_one_use(self):
        raw = issue_account_invitation(persona=self.persona)
        confirm_account_invitation(raw_token=raw, password="A-secure-password-123")
        self.user.refresh_from_db()
        self.persona.refresh_from_db()
        self.assertTrue(self.user.is_active)
        self.assertTrue(self.user.check_password("A-secure-password-123"))
        self.assertEqual(self.persona.estado, EstadoPersona.ACTIVO)
        self.assertIsNone(invitation_status(raw))

    def test_resend_revokes_previous_token(self):
        first = issue_account_invitation(persona=self.persona)
        second = issue_account_invitation(persona=self.persona)
        self.assertIsNone(invitation_status(first))
        self.assertIsNotNone(invitation_status(second))

    def test_expired_token_is_not_usable(self):
        raw = issue_account_invitation(persona=self.persona)
        invitation = InvitacionCuenta.objects.get()
        invitation.expires_at = timezone.now() - timedelta(seconds=1)
        invitation.save(update_fields=["expires_at"])
        self.assertIsNone(invitation_status(raw))

    def test_api_validation_is_not_cached_after_repeated_confirmation(self):
        raw = issue_account_invitation(persona=self.persona)
        valid = self.client.get(f"/api/v1/auth/confirm/{raw}/")
        self.assertEqual(valid.status_code, 200)
        self.assertEqual(valid["Cache-Control"], "no-store")
        payload = {"token": raw, "password": "A-secure-password-123", "password_confirmation": "A-secure-password-123"}
        self.assertEqual(self.client.post("/api/v1/auth/update-password/", payload, format="json").status_code, 200)
        repeated = self.client.post("/api/v1/auth/update-password/", payload, format="json")
        self.assertEqual(repeated.status_code, 400)
        self.assertIn("Este enlace ya no está disponible", repeated.data["error"]["message"])
        unavailable = self.client.get(f"/api/v1/auth/confirm/{raw}/")
        self.assertEqual(unavailable.status_code, 400)
        self.assertEqual(unavailable["Cache-Control"], "no-store")
        self.assertIn("Este enlace ya no está disponible", unavailable.data["error"]["message"])
