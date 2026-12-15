from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from catalogos.models import Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Adulto, EstadoPersona, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


def image_file(name="unit.png", color="green"):
    output = BytesIO()
    Image.new("RGB", (24, 16), color).save(output, "PNG")
    return SimpleUploadedFile(name, output.getvalue(), content_type="image/png")


@override_settings(MEDIA_ROOT="/tmp/opencode/scouts-unit-branding-tests")
class UnidadBrandingApiTests(TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona branding")
        distrito = Distrito.objects.create(nombre="Distrito branding", zona=zona)
        rama = Rama.objects.create(nombre="Branding", edad_minima=7, edad_maxima=18, nomenclatura_subgrupos="Patrullas")
        grupo = GrupoScout.objects.create(nombre_oficial="Grupo branding", zona=zona, distrito=distrito, tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="x", comuna="x")
        self.unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad branding")
        self.user = get_user_model().objects.create_user("responsable", email="responsable@example.test")
        persona = Persona.objects.create(usuario=self.user, rut="12345678-5", nombres="Responsable", apellidos="Unidad", fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO, direccion="x", telefono="1", email=self.user.email, estado=EstadoPersona.ACTIVO)
        adulto = Adulto.objects.create(persona=persona, rol_principal=RolAdulto.GUIA, certificado_inhabilidades="certificados/test.pdf", certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=10))
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.RESPONSABLE)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_unit_responsible_can_replace_restore_and_download_branding(self):
        detail = self.client.get(f"/api/v1/unidades/{self.unidad.pk}/")
        self.assertTrue(detail.data["meta"]["permissions"]["can_manage_branding"])
        self.assertTrue(detail.data["meta"]["permissions"]["can_edit"])
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/branding/", {"logo": image_file(), "portada": image_file("cover.png", "blue")}, format="multipart"
        )
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["data"]["logo_disponible"])
        self.assertTrue(response.data["data"]["portada_disponible"])
        download = self.client.get(f"/api/v1/unidades/{self.unidad.pk}/logo/")
        self.assertEqual(download.status_code, 200)
        self.assertEqual(download["Cache-Control"], "private, no-store")
        restored = self.client.patch(f"/api/v1/unidades/{self.unidad.pk}/branding/", {"restaurar_logo": "true"}, format="multipart")
        self.assertEqual(restored.status_code, 200)
        self.assertFalse(restored.data["data"]["logo_disponible"])

    def test_composed_patch_persists_structure_and_branding_together(self):
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/",
            {"nombre": "Unidad compuesta", "logo": image_file("composed.png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.nombre, "Unidad compuesta")
        self.assertTrue(self.unidad.logo)

    def test_composed_patch_rejects_state_and_does_not_store_branding(self):
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/",
            {"nombre": "No debe persistir", "estado": "INACTIVA", "logo": image_file("rollback.png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("operación específica de baja o reactivación", str(response.data))
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.nombre, "Unidad branding")
        self.assertFalse(self.unidad.logo)

    def test_composed_patch_rejects_unknown_or_immutable_fields_atomically(self):
        for field, value in (("grupo", self.unidad.grupo_id), ("rama", self.unidad.rama_id)):
            with self.subTest(field=field):
                response = self.client.patch(
                    f"/api/v1/unidades/{self.unidad.pk}/",
                    {"nombre": "No debe persistir", field: value},
                    format="json",
                )
                self.assertEqual(response.status_code, 400)
                self.assertIn(field, response.data["error"]["details"])
                self.unidad.refresh_from_db()
                self.assertEqual(self.unidad.nombre, "Unidad branding")

    def test_assistant_cannot_manage_branding(self):
        AdultoUnidadRol.objects.filter(unidad=self.unidad).update(rol=RolAdultoUnidad.ASISTENTE)
        response = self.client.patch(f"/api/v1/unidades/{self.unidad.pk}/branding/", {"logo": image_file()}, format="multipart")
        self.assertEqual(response.status_code, 403)

    def test_assistant_cannot_edit_structural_fields(self):
        AdultoUnidadRol.objects.filter(unidad=self.unidad).update(rol=RolAdultoUnidad.ASISTENTE)
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/",
            {"nombre": "No autorizado"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.nombre, "Unidad branding")

    def test_responsible_cannot_deactivate_unit_with_existing_assignment(self):
        # Deactivation with linked adults/beneficiaries belongs to the specific
        # baja command; the generic PATCH must reject the state field instead of
        # silently ignoring it.
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/",
            {"estado": "INACTIVA"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("operación específica de baja o reactivación", str(response.data))
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "ACTIVA")

    def test_baja_command_blocks_deactivation_with_existing_assignment(self):
        response = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/baja/",
            {"motivo_baja": "Cierre no permitido"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("dirigentes y/o beneficiarios", str(response.data))
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "ACTIVA")

    def test_responsible_cannot_reactivate_inactive_unit(self):
        self.unidad.estado = "INACTIVA"
        self.unidad.save(update_fields=["estado"])
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/",
            {"estado": "ACTIVA"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertIn("operación específica de baja o reactivación", str(response.data))
        reactivation = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/",
            {"motivo": "Intento no autorizado"},
            format="json",
        )
        self.assertEqual(reactivation.status_code, 403)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "INACTIVA")

    def test_rejects_conflicting_restore_and_upload(self):
        response = self.client.patch(f"/api/v1/unidades/{self.unidad.pk}/branding/", {"logo": image_file(), "restaurar_logo": "true"}, format="multipart")
        self.assertEqual(response.status_code, 400)

    def test_rejects_empty_branding_write(self):
        response = self.client.patch(f"/api/v1/unidades/{self.unidad.pk}/branding/", {}, format="multipart")
        self.assertEqual(response.status_code, 400)
