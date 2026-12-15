import tempfile
from io import BytesIO
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image

from personas.models import Apoderado, Adulto, Beneficiario, EstadoPersona, Persona, RolAdulto


class OwnPersonaPatchTests(TestCase):
    def setUp(self):
        # ScopedRateThrottle uses the shared test-process cache.  Keep these
        # tests independent from preceding API tests that exercise file writes.
        cache.clear()
        self.addCleanup(cache.clear)
        self.user = get_user_model().objects.create_user(
            username="self", email="self@example.test", password="Password-123"
        )
        self.persona = Persona.objects.create(
            usuario=self.user, rut="12345678-5", nombres="Ana", apellidos="Scout",
            fecha_nacimiento="1980-01-01", sexo="F", direccion="Calle Uno",
            telefono="1", email="self@example.test", estado=EstadoPersona.ACTIVO,
        )
        Apoderado.objects.create(persona=self.persona)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def _image(self, name="profile.png"):
        content = BytesIO()
        Image.new("RGB", (1, 1), color="white").save(content, format="PNG")
        return SimpleUploadedFile(name, content.getvalue(), content_type="image/png")

    def _make_adulto(self, rol):
        self.persona.adulto.delete() if hasattr(self.persona, "adulto") else None
        return Adulto.objects.create(
            persona=self.persona,
            rol_principal=rol,
            certificado_inhabilidades="certificados/own.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )

    def _adulto_media_url(self, adulto):
        return f"/api/v1/personas/adultos/{adulto.pk}/edicion/"

    def test_own_dirigente_can_upload_replace_and_restore_photo_and_cover(self):
        adulto = self._make_adulto(RolAdulto.DIRIGENTE)
        for field, filename in (("foto", "photo.png"), ("portada", "cover.png")):
            response = self.client.patch(
                self._adulto_media_url(adulto),
                {"persona": '{"telefono":"media"}', field: self._image(filename)}, format="multipart",
            )
            self.assertEqual(response.status_code, 200, response.data)
            response = self.client.patch(
                self._adulto_media_url(adulto),
                {"persona": '{}', f"restaurar_{field}": "true"}, format="multipart",
            )
            self.assertEqual(response.status_code, 200, response.data)

    def test_own_guiadora_is_allowed_and_meta_matches(self):
        adulto = self._make_adulto(RolAdulto.GUIA)
        response = self.client.get(self._adulto_media_url(adulto))
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["meta"]["permissions"]["can_replace_photo"])
        self.assertTrue(response.data["meta"]["permissions"]["can_replace_portada"])

    def test_own_apoderado_and_colaborador_are_denied_but_contact_remains_allowed(self):
        for rol in (RolAdulto.APODERADO, RolAdulto.COLABORADOR):
            self._make_adulto(rol)
            response = self.client.patch(
                self._adulto_media_url(self.persona.adulto),
                {"persona": '{}', "foto": self._image()}, format="multipart",
            )
            self.assertEqual(response.status_code, 403, response.data)
            response = self.client.patch(
                self._adulto_media_url(self.persona.adulto), {"persona": {"telefono": "contacto"}}, format="json"
            )
            self.assertEqual(response.status_code, 200, response.data)

    def test_hybrid_adult_is_allowed_only_with_qualifying_role(self):
        self._make_adulto(RolAdulto.APODERADO)
        response = self.client.patch(
            self._adulto_media_url(self.persona.adulto), {"persona": '{}', "portada": self._image()}, format="multipart"
        )
        self.assertEqual(response.status_code, 403)
        self.persona.adulto.rol_principal = RolAdulto.GUIA
        self.persona.adulto.save(update_fields=["rol_principal"])
        response = self.client.patch(
            self._adulto_media_url(self.persona.adulto), {"persona": '{}', "portada": self._image()}, format="multipart"
        )
        self.assertEqual(response.status_code, 200, response.data)

    def test_multipart_media_cannot_bypass_own_role_in_composed_adult_flow(self):
        adulto = self._make_adulto(RolAdulto.COLABORADOR)
        response = self.client.patch(
            f"/api/v1/personas/adultos/{adulto.pk}/edicion/",
            {"persona": '{"telefono":"bypass"}', "foto": self._image()},
            format="multipart",
        )
        self.assertEqual(response.status_code, 403, response.data)

    def test_authorized_staff_can_manage_third_party_media_regardless_of_role(self):
        self._make_adulto(RolAdulto.APODERADO)
        Apoderado.objects.filter(persona=self.persona).delete()
        admin = get_user_model().objects.create_user(username="admin", password="Password-123", is_staff=True)
        self.client.force_authenticate(admin)
        response = self.client.patch(
            f"/api/v1/personas/{self.persona.pk}/", {"foto": self._image()}, format="multipart"
        )
        self.assertEqual(response.status_code, 200, response.data)

    def test_persona_patch_rolls_back_and_stores_no_file_when_a_linked_profile_is_invalid(self):
        # An existing profile may predate a validation rule (for example, an
        # over-limit certificate).  The Persona write must surface a controlled
        # 400, keep the previous data and persist no new upload.
        Apoderado.objects.filter(persona=self.persona).delete()
        Adulto.objects.create(
            persona=self.persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/legacy.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=800),
        )
        admin = get_user_model().objects.create_user(
            username="admin-rollback", password="Password-123", is_staff=True
        )
        self.client.force_authenticate(admin)
        with tempfile.TemporaryDirectory() as media_root, self.settings(MEDIA_ROOT=media_root):
            response = self.client.patch(
                f"/api/v1/personas/{self.persona.pk}/",
                {"foto": self._image("rollback.png")},
                format="multipart",
            )
            self.assertEqual(response.status_code, 400, response.data)
            self.assertIn("certificado_vigencia_hasta", str(response.data["error"]["details"]))
            self.persona.refresh_from_db()
            self.assertFalse(self.persona.foto)
            self.assertEqual(list(Path(media_root).rglob("*")), [])

    def test_own_guardian_can_update_identity_and_contact(self):
        response = self.client.patch(
            f"/api/v1/personas/{self.persona.pk}/",
            {
                "rut": "12.345.678-5", "nombres": "Ana María", "apellidos": "Guía",
                "fecha_nacimiento": "1981-01-01", "sexo": "F", "direccion": "Calle Dos",
                "telefono": "2", "email": "new@example.test",
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.persona.refresh_from_db()
        self.user.refresh_from_db()
        self.assertEqual(self.persona.rut, "12345678-5")
        self.assertEqual(self.persona.email, "new@example.test")
        self.assertEqual(self.user.email, "new@example.test")

    def test_own_profile_detail_exposes_no_membership_data_for_guardian_without_unit(self):
        response = self.client.get(f"/api/v1/personas/{self.persona.pk}/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["vinculaciones"], [])
        self.assertEqual(response.data["data"]["rut"], "12345678-5")
        self.assertEqual(response.data["data"]["direccion"], "Calle Uno")
        self.assertEqual(response.data["data"]["telefono"], "1")
        self.assertEqual(response.data["data"]["email"], "self@example.test")

    def test_inactive_persona_cannot_use_own_edit_exception(self):
        self.persona.estado = EstadoPersona.INACTIVO
        self.persona.save(update_fields=["estado"])
        response = self.client.patch(
            f"/api/v1/personas/{self.persona.pk}/", {"nombres": "Cambio"}, format="json"
        )
        self.assertEqual(response.status_code, 403)

    def test_guardian_cannot_replace_or_restore_portada_on_generic_endpoint(self):
        response = self.client.patch(
            f"/api/v1/personas/{self.persona.pk}/",
            {"restaurar_portada": True},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_own_guardian_beneficiary_cannot_use_generic_persona_patch(self):
        Beneficiario.objects.create(persona=self.persona, fecha_ingreso="2024-01-01")

        response = self.client.patch(
            f"/api/v1/personas/{self.persona.pk}/",
            {"telefono": "bypass", "nombres": "Cambio"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        self.persona.refresh_from_db()
        self.assertEqual(self.persona.telefono, "1")
        self.assertEqual(self.persona.nombres, "Ana")

    def test_own_guardian_adult_cannot_use_generic_persona_patch(self):
        Adulto.objects.create(
            persona=self.persona,
            rol_principal=RolAdulto.APODERADO,
            certificado_inhabilidades="certificados/hybrid.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )

        response = self.client.patch(
            f"/api/v1/personas/{self.persona.pk}/",
            {"telefono": "bypass"},
            format="json",
        )

        self.assertEqual(response.status_code, 403)
        self.persona.refresh_from_db()
        self.assertEqual(self.persona.telefono, "1")
