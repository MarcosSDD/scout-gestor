from datetime import date, timedelta
from io import BytesIO

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from PIL import Image

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Adulto, Beneficiario, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


class AdultoEdicionApiTests(TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona edicion")
        distrito = Distrito.objects.create(nombre="Distrito edicion", zona=zona)
        rama = Rama.objects.create(nombre="Rama edicion", edad_minima=10, edad_maxima=18, nomenclatura_subgrupos="Patrullas")
        grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo edicion", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna",
        )
        self.unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad edicion")
        self.user = get_user_model().objects.create_user(username="editor", password="password", is_staff=True)
        persona = Persona.objects.create(
            usuario=self.user, rut="11111111-1", nombres="Nombre", apellidos="Adulto",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
            direccion="Direccion", telefono="1", email="editor@example.test",
        )
        self.adulto = Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/editor.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=self.adulto, rol=RolAdultoUnidad.ASISTENTE)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_get_expone_secciones_y_catalogos_autorizados(self):
        response = self.client.get(f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["adulto"]["rol_principal"], RolAdulto.DIRIGENTE)
        self.assertTrue(response.data["meta"]["permissions"]["can_manage_adult_assignments"])
        self.assertEqual(response.data["data"]["asignaciones"][0]["unidad_nombre"], self.unidad.nombre)
        self.assertEqual(len(response.data["meta"]["catalogos"]["cargos_unidad"]), 3)

    def test_get_edicion_beneficiario_expone_nombre_social_con_permiso_de_identidad(self):
        persona = Persona.objects.create(
            rut="66666666-6",
            nombres="Nombre legal",
            nombre_social="Nombre preferido",
            apellidos="Beneficiario",
            fecha_nacimiento=date(2012, 1, 1),
            sexo=SexoPersona.MASCULINO,
        )
        beneficiario = Beneficiario.objects.create(
            persona=persona,
            rama_actual=self.unidad.rama,
            unidad=self.unidad,
            fecha_ingreso=date(2024, 1, 1),
        )

        response = self.client.get(f"/api/v1/personas/beneficiarios/{beneficiario.pk}/edicion/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["meta"]["permissions"]["can_edit_identity"])
        self.assertEqual(response.data["data"]["persona"]["nombre_social"], "Nombre preferido")

    def test_patch_actualiza_cargo_de_asignacion_existente(self):
        assignment = self.adulto.asignaciones_unidad.get()
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"asignaciones": [{"id": assignment.pk, "rol": RolAdultoUnidad.COLABORADOR}]},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        assignment.refresh_from_db()
        self.assertEqual(assignment.rol, RolAdultoUnidad.COLABORADOR)

    def test_patch_compuesto_mueve_la_unica_asignacion_a_unidad_restringida(self):
        unit_mujeres = Unidad.objects.create(
            grupo=self.unidad.grupo, rama=self.unidad.rama, nombre="Unidad Mujeres", tipo_composicion=ComposicionPermitida.SOLO_MUJERES,
        )
        assignment = self.adulto.asignaciones_unidad.get()
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"asignacion": {"unidad": unit_mujeres.pk, "rol": RolAdultoUnidad.ASISTENTE}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        assignment.refresh_from_db()
        self.assertEqual(assignment.unidad_id, unit_mujeres.id)
        self.assertEqual(assignment.rol, RolAdultoUnidad.ASISTENTE)
        self.assertEqual(AdultoUnidadRol.objects.filter(adulto=self.adulto).count(), 1)

    def test_patch_compuesto_permite_mover_al_unico_responsable(self):
        destination = Unidad.objects.create(
            grupo=self.unidad.grupo,
            rama=self.unidad.rama,
            nombre="Unidad destino responsable",
        )
        assignment = self.adulto.asignaciones_unidad.get()
        assignment.rol = RolAdultoUnidad.RESPONSABLE
        assignment.save()

        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"asignacion": {"unidad": destination.pk, "rol": RolAdultoUnidad.RESPONSABLE}},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(
            AdultoUnidadRol.objects.filter(
                unidad=self.unidad,
                rol=RolAdultoUnidad.RESPONSABLE,
            ).exists(),
        )
        self.assertTrue(
            AdultoUnidadRol.objects.filter(
                adulto=self.adulto,
                unidad=destination,
                rol=RolAdultoUnidad.RESPONSABLE,
            ).exists(),
        )

    def test_patch_compuesto_rechaza_mezclar_movimiento_y_edicion_de_cargo(self):
        assignment = self.adulto.asignaciones_unidad.get()
        destination = Unidad.objects.create(
            grupo=self.unidad.grupo,
            rama=self.unidad.rama,
            nombre="Unidad destino combinada",
        )

        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {
                "asignacion": {"unidad": destination.pk, "rol": RolAdultoUnidad.ASISTENTE},
                "asignaciones": [{"id": assignment.pk, "rol": RolAdultoUnidad.COLABORADOR}],
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        assignment.refresh_from_db()
        self.assertEqual(assignment.unidad_id, self.unidad.id)

    def test_patch_rechaza_id_de_asignacion_de_otro_adulto(self):
        other_persona = Persona.objects.create(
            rut="33333333-3", nombres="Otro", apellidos="Adulto",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
        )
        other = Adulto.objects.create(
            persona=other_persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/otro.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        foreign_assignment = AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=other, rol=RolAdultoUnidad.COLABORADOR,
        )
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"asignaciones": [{"id": foreign_assignment.pk, "rol": RolAdultoUnidad.ASISTENTE}]},
            format="json",
        )
        self.assertEqual(response.status_code, 400)

    def test_patch_compuesto_revierte_cargo_si_falla_persona(self):
        other_persona = Persona.objects.create(
            rut="44444444-4", nombres="Responsable", apellidos="Existente",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
        )
        other = Adulto.objects.create(
            persona=other_persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/responsable.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=other, rol=RolAdultoUnidad.RESPONSABLE,
        )
        assignment = self.adulto.asignaciones_unidad.get()
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {
                "persona": {"telefono": "rollback"},
                "asignaciones": [{"id": assignment.pk, "rol": RolAdultoUnidad.RESPONSABLE}],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.adulto.persona.refresh_from_db()
        assignment.refresh_from_db()
        self.assertEqual(self.adulto.persona.telefono, "1")
        self.assertEqual(assignment.rol, RolAdultoUnidad.ASISTENTE)

    def test_patch_compuesto_actualiza_persona_y_rol_en_una_operacion(self):
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"persona": {"telefono": "999"}, "adulto": {"rol_principal": RolAdulto.GUIA}},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.adulto.refresh_from_db()
        self.assertEqual(self.adulto.persona.telefono, "999")
        self.assertEqual(self.adulto.rol_principal, RolAdulto.GUIA)

    def test_patch_multipart_normaliza_secciones_y_foto(self):
        image = Image.new("RGB", (1, 1), color="white")
        content = BytesIO()
        image.save(content, format="PNG")
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {
                "persona": '{"telefono":"777"}',
                "foto": SimpleUploadedFile("foto.png", content.getvalue(), content_type="image/png"),
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.adulto.persona.refresh_from_db()
        self.assertEqual(self.adulto.persona.telefono, "777")
        self.assertTrue(self.adulto.persona.foto)

    def test_patch_multipart_portada_sola_y_restore(self):
        image = Image.new("RGB", (1, 1), color="blue")
        content = BytesIO()
        image.save(content, format="PNG")
        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"portada": SimpleUploadedFile("portada.png", content.getvalue(), content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.adulto.persona.refresh_from_db()
        self.assertTrue(self.adulto.persona.portada)

        response = self.client.patch(
            f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/",
            {"restaurar_portada": "true"},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.adulto.persona.refresh_from_db()
        self.assertFalse(self.adulto.persona.portada)

    def test_beneficiario_multipart_imagen_y_restore_van_a_persona(self):
        persona = Persona.objects.create(
            rut="55555555-5", nombres="Beneficiario", apellidos="Prueba",
            fecha_nacimiento=date(2012, 1, 1), sexo=SexoPersona.MASCULINO,
            direccion="Direccion beneficiario", telefono="555", email="beneficiario@example.test",
        )
        beneficiary = Beneficiario.objects.create(
            persona=persona, rama_actual=self.unidad.rama, unidad=self.unidad,
            fecha_ingreso=date(2024, 1, 1),
        )
        image = Image.new("RGB", (1, 1), color="red")
        content = BytesIO()
        image.save(content, format="PNG")
        response = self.client.patch(
            f"/api/v1/personas/beneficiarios/{beneficiary.pk}/edicion/",
            {"foto": SimpleUploadedFile("beneficiario.png", content.getvalue(), content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200, response.data)
        persona.refresh_from_db()
        self.assertTrue(persona.foto)

        response = self.client.patch(
            f"/api/v1/personas/beneficiarios/{beneficiary.pk}/edicion/",
            {"restaurar_foto": "true"},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        persona.refresh_from_db()
        self.assertFalse(persona.foto)

    def test_persona_generica_portada_y_restore(self):
        image = Image.new("RGB", (1, 1), color="yellow")
        content = BytesIO()
        image.save(content, format="PNG")
        response = self.client.patch(
            f"/api/v1/personas/{self.adulto.persona.pk}/",
            {"portada": SimpleUploadedFile("generica.png", content.getvalue(), content_type="image/png")},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.adulto.persona.refresh_from_db()
        self.assertTrue(self.adulto.persona.portada)
        response = self.client.patch(
            f"/api/v1/personas/{self.adulto.persona.pk}/",
            {"restaurar_portada": "true"},
            format="multipart",
        )
        self.assertEqual(response.status_code, 200)
        self.adulto.persona.refresh_from_db()
        self.assertFalse(self.adulto.persona.portada)

    def test_get_expone_direccion_a_editor_operativo_con_permiso_contacto(self):
        user = get_user_model().objects.create_user(username="asistente", password="password")
        persona = Persona.objects.create(
            usuario=user, rut="22222222-2", nombres="Editor", apellidos="Unidad",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
            direccion="Otra direccion", telefono="2", email="asistente@example.test",
        )
        actor = Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/asistente.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=actor, rol=RolAdultoUnidad.ASISTENTE,
        )
        self.client.force_authenticate(user)

        response = self.client.get(f"/api/v1/personas/adultos/{self.adulto.pk}/edicion/")

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["meta"]["permissions"]["can_edit_contact"])
        self.assertEqual(response.data["data"]["persona"]["direccion"], "Direccion")
        self.assertEqual(response.data["data"]["persona"]["telefono"], "1")
