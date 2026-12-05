from datetime import date
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from PIL import Image
from rest_framework.test import APIClient

from personas.models import Adulto, Beneficiario, Persona, RolAdulto, SexoPersona
from catalogos.models import Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from unidades.models import (
    AdultoUnidadRol,
    RolAdultoUnidad,
    Unidad,
)


class StrictAdultMediaPolicyTests(TestCase):
    def setUp(self):
        self.user_model = get_user_model()
        self.zone = Zona.objects.create(nombre="Zona media")
        self.district = Distrito.objects.create(nombre="Distrito media", zona=self.zone)
        self.group = GrupoScout.objects.create(
            nombre_oficial="Grupo media",
            zona=self.zone,
            distrito=self.district,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        self.rama = Rama.objects.create(
            nombre="Rama media", edad_minima=11, edad_maxima=15,
            nomenclatura_subgrupos="Patrullas",
        )
        self.unit = Unidad.objects.create(grupo=self.group, rama=self.rama, nombre="Unidad media")

    @staticmethod
    def image(name="media.png"):
        stream = BytesIO()
        Image.new("RGB", (1, 1), color="white").save(stream, format="PNG")
        return SimpleUploadedFile(name, stream.getvalue(), content_type="image/png")

    def actor(self, username, *, unit_role):
        user = self.user_model.objects.create_user(username=username, password="Password-123")
        digits = str(10000000 + user.pk)
        total = sum(int(digit) * (2 + index % 6) for index, digit in enumerate(reversed(digits)))
        remainder = 11 - total % 11
        verifier = "0" if remainder == 11 else "K" if remainder == 10 else str(remainder)
        persona = Persona.objects.create(
            usuario=user,
            rut=f"{digits}-{verifier}",
            nombres=username,
            apellidos="Actor",
            fecha_nacimiento=date(1980, 1, 1),
            sexo="M",
            direccion="Direccion",
            telefono="1",
            email=f"{username}@example.test",
        )
        adulto = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/media.pdf",
            certificado_vigencia_hasta=date(2099, 1, 1),
        )
        AdultoUnidadRol.objects.create(unidad=self.unit, adulto=adulto, rol=unit_role)
        return user, adulto

    def test_unit_operator_can_replace_beneficiary_photo_and_cover_but_not_adult_media(self):
        assistant, _ = self.actor("assistant", unit_role=RolAdultoUnidad.ASISTENTE)
        _, target = self.actor("responsable", unit_role=RolAdultoUnidad.RESPONSABLE)
        beneficiary_persona = Persona.objects.create(
            rut="20.000.003-K",
            nombres="Beneficiario",
            apellidos="Media",
            fecha_nacimiento=date(2013, 1, 1),
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="1",
            email="beneficiario-media@example.test",
        )
        beneficiary = Beneficiario.objects.create(
            persona=beneficiary_persona,
            unidad=self.unit,
            rama_actual=self.rama,
            fecha_ingreso=date(2026, 1, 1),
        )
        client = APIClient()
        client.force_authenticate(assistant)
        adult_url = f"/api/v1/personas/adultos/{target.pk}/edicion/"
        beneficiary_url = f"/api/v1/personas/beneficiarios/{beneficiary.pk}/edicion/"

        detail = client.get(adult_url)
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertFalse(detail.data["meta"]["permissions"]["can_replace_photo"])
        self.assertFalse(detail.data["meta"]["permissions"]["can_replace_portada"])

        persona_url = f"/api/v1/personas/{target.persona_id}/"
        persona_detail = client.get(persona_url)
        self.assertEqual(persona_detail.status_code, 200, persona_detail.data)
        self.assertFalse(persona_detail.data["meta"]["permissions"]["can_replace_photo"])
        self.assertFalse(persona_detail.data["meta"]["permissions"]["can_replace_portada"])

        upload = client.patch(
            adult_url,
            {"persona": "{}", "foto": self.image()},
            format="multipart",
        )
        self.assertEqual(upload.status_code, 403, upload.data)
        photo_upload = client.patch(
            beneficiary_url,
            {"foto": self.image("beneficiary.png")},
            format="multipart",
        )
        self.assertEqual(photo_upload.status_code, 200, photo_upload.data)
        cover_upload = client.patch(
            beneficiary_url,
            {"portada": self.image("cover.png")},
            format="multipart",
        )
        self.assertEqual(cover_upload.status_code, 200, cover_upload.data)
        restore = client.patch(
            beneficiary_url,
            {"persona": "{}", "restaurar_portada": "true"},
            format="multipart",
        )
        self.assertEqual(restore.status_code, 200, restore.data)

    def test_responsable_can_replace_beneficiary_cover_in_exact_unit(self):
        responsible, _ = self.actor("responsible-cover", unit_role=RolAdultoUnidad.RESPONSABLE)
        beneficiary_persona = Persona.objects.create(
            rut="20.000.004-8",
            nombres="Beneficiario",
            apellidos="Responsable",
            fecha_nacimiento=date(2013, 1, 1),
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="1",
            email="beneficiario-responsable@example.test",
        )
        beneficiary = Beneficiario.objects.create(
            persona=beneficiary_persona,
            unidad=self.unit,
            rama_actual=self.rama,
            fecha_ingreso=date(2026, 1, 1),
        )
        client = APIClient()
        client.force_authenticate(responsible)
        url = f"/api/v1/personas/beneficiarios/{beneficiary.pk}/edicion/"
        detail = client.get(url)
        self.assertEqual(detail.status_code, 200, detail.data)
        self.assertTrue(detail.data["meta"]["permissions"]["can_replace_photo"])
        self.assertTrue(detail.data["meta"]["permissions"]["can_replace_portada"])
        upload = client.patch(url, {"portada": self.image("responsible-cover.png")}, format="multipart")
        self.assertEqual(upload.status_code, 200, upload.data)

    def test_unit_operator_cannot_replace_beneficiary_cover_in_other_unit(self):
        other_unit = Unidad.objects.create(grupo=self.group, rama=self.rama, nombre="Otra unidad")
        other_persona = Persona.objects.create(
            rut="20.000.005-6",
            nombres="Beneficiario",
            apellidos="Otra unidad",
            fecha_nacimiento=date(2013, 1, 1),
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="1",
            email="beneficiario-otra-unidad@example.test",
        )
        other = Beneficiario.objects.create(
            persona=other_persona,
            unidad=other_unit,
            rama_actual=self.rama,
            fecha_ingreso=date(2026, 1, 1),
        )
        assistant, _ = self.actor("assistant-other-unit", unit_role=RolAdultoUnidad.ASISTENTE)
        client = APIClient()
        client.force_authenticate(assistant)
        response = client.patch(
            f"/api/v1/personas/{other.persona_id}/",
            {"portada": self.image("other-unit-cover.png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 404, response.data)

    def test_staff_remains_authorized_for_upload_and_restore(self):
        _, target = self.actor("target", unit_role=RolAdultoUnidad.RESPONSABLE)
        staff = self.user_model.objects.create_user(
            username="media-admin", password="Password-123", is_staff=True,
        )
        client = APIClient()
        client.force_authenticate(staff)
        url = f"/api/v1/personas/adultos/{target.pk}/edicion/"

        upload = client.patch(
            url,
            {"persona": "{}", "portada": self.image("cover.png")},
            format="multipart",
        )
        self.assertEqual(upload.status_code, 200, upload.data)
        restore = client.patch(
            url,
            {"persona": "{}", "restaurar_portada": "true"},
            format="multipart",
        )
        self.assertEqual(restore.status_code, 200, restore.data)
