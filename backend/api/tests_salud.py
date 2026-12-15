from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Adulto, Apoderado, ApoderadoBeneficiario, Beneficiario, Parentesco, Persona, SexoPersona
from salud.models import EventoAuditoriaFichaMedica, FichaMedica
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


class MedicalFixture:
    def setUp(self):
        # DRF throttles use the shared cache, which otherwise leaks requests
        # across cases and repeated local runs of the health suite.
        cache.clear()
        self.client = APIClient()
        self.staff = get_user_model().objects.create_user("health-staff", password="pass", is_staff=True)
        zona = Zona.objects.create(nombre="Zona salud")
        distrito = Distrito.objects.create(nombre="Distrito salud", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama salud", edad_minima=7, edad_maxima=17,
            composicion_permitida=ComposicionPermitida.MIXTA, nomenclatura_subgrupos="Patrullas",
        )
        self.group = GrupoScout.objects.create(
            nombre_oficial="Grupo salud", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="C",
        )
        self.unit = Unidad.objects.create(grupo=self.group, rama=rama, nombre="Unidad salud")
        self.other_unit = Unidad.objects.create(grupo=self.group, rama=rama, nombre="Otra unidad salud")
        self.beneficiary = self._beneficiary("12345678-5", "Beneficiario", self.unit)
        self.other_beneficiary = self._beneficiary("23456789-6", "Otro", self.other_unit)

    def _beneficiary(self, rut, name, unit):
        persona = Persona.objects.create(
            rut=rut, nombres=name, apellidos="Salud", fecha_nacimiento=date(2012, 5, 20),
            sexo=SexoPersona.FEMENINO, direccion="D", telefono="1",
        )
        return Beneficiario.objects.create(persona=persona, unidad=unit, rama_actual=unit.rama, fecha_ingreso=date(2024, 1, 1))

    def _leader(self, username, role, *, unit=None, representative=False, valid_certificate=True):
        user = get_user_model().objects.create_user(username, password="pass")
        persona = Persona.objects.create(
            usuario=user, rut=f"{len(username) + 10}555555-5", nombres=username, apellidos="Lider",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO, direccion="D", telefono="1",
        )
        adult = Adulto.objects.create(
            persona=persona, rol_principal="DIRIGENTE", certificado_inhabilidades="cert.pdf",
            certificado_vigencia_hasta=date.today() + timedelta(days=30) if valid_certificate else date.today() - timedelta(days=1),
        )
        AdultoUnidadRol.objects.create(unidad=unit or self.unit, adulto=adult, rol=role)
        if representative:
            ConsejoGrupo.objects.create(grupo=self.group, responsable_grupo=adult)
        return user

    @staticmethod
    def payload():
        return {
            "schema_version": "agsch-ficha-medica-v1",
            "fecha_llenado": date.today().isoformat(),
            "datos": {
                "datos_personales": {"nacionalidad": "Chilena", "genero_declarado": "F", "estatura_m": 1.4, "peso_kg": 35},
                "contactos_emergencia": [{"nombre": "Madre", "relacion": "Madre", "telefono": "123"}],
                "datos_previsionales": {}, "antecedentes_medicos": {},
                "enfermedades": {"seleccionadas": ["ASMA"], "especificacion": "", "medicamentos_dosis_horarios": ""},
                "salud_mental": {}, "historial_clinico": {}, "condiciones_recientes": {},
                "infectocontagiosas_viajes": {}, "vacunas": {}, "gineco_obstetrica": {},
                "antecedentes_dentales": {}, "necesidades_restricciones": {"detalle": ""},
                "regulacion_emocional": {
                    "diagnostico_caracteristicas": {"respuesta": "NO", "detalle": ""},
                    "intereses_disfrute": "", "detonantes_senales": "",
                    "necesidades_especificas": {"apoyo_comunicacion": ""},
                    "estrategias_calma": "", "observaciones_adicionales": "",
                },
            },
            "declaracion_version": "agsch-declaracion-v1",
            "declaracion_aceptada": True,
            "declarante_nombre": "Madre Salud",
            "declarante_relacion": "Madre",
            "declarante_telefono": "123",
            "responsable_unidad_nombre": "Responsable Salud",
        }

    def _url(self, beneficiary=None):
        return f"/api/v1/salud/beneficiarios/{(beneficiary or self.beneficiary).pk}/fichas-medicas/"


class FichaMedicaApiTests(MedicalFixture, TestCase):
    def test_staff_creates_multiple_records_and_list_is_private(self):
        self.client.force_authenticate(self.staff)
        first = self.client.post(self._url(), self.payload(), format="json")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(first["Cache-Control"], "private, no-store")
        created = first.data["data"]
        self.assertEqual(created["snapshot"]["persona"]["rut"], self.beneficiary.persona.rut)
        self.assertNotIn("persona", self.payload())
        second = self.client.post(self._url(), self.payload(), format="json")
        self.assertEqual(second.status_code, 201, second.data)
        listed = self.client.get(self._url())
        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.data["meta"]["count"], 2)
        self.assertNotIn("datos", listed.data["data"][0])
        self.assertNotIn("snapshot", listed.data["data"][0])
        self.assertNotIn("declarante_telefono", listed.data["data"][0])

    def test_detail_is_scoped_and_contains_sensitive_data_only_for_authorized_actor(self):
        self.client.force_authenticate(self.staff)
        created = self.client.post(self._url(), self.payload(), format="json").data["data"]
        self.client.force_authenticate(self._leader("asistente", RolAdultoUnidad.ASISTENTE))
        response = self.client.get(f"/api/v1/salud/fichas-medicas/{created['id']}/")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["data"]["datos"]["enfermedades"]["seleccionadas"], ["ASMA"])
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertTrue(EventoAuditoriaFichaMedica.objects.filter(ficha_id=created["id"], tipo="LECTURA").exists())
        self.client.force_authenticate(self._leader("otro-asistente", RolAdultoUnidad.ASISTENTE, unit=self.other_unit))
        self.assertEqual(self.client.get(f"/api/v1/salud/fichas-medicas/{created['id']}/").status_code, 404)

    def test_unit_assistant_and_group_representative_are_scoped(self):
        assistant = self._leader("asistente-salud", RolAdultoUnidad.ASISTENTE)
        self.client.force_authenticate(assistant)
        self.assertEqual(self.client.post(self._url(), self.payload(), format="json").status_code, 201)
        self.assertEqual(self.client.post(self._url(self.other_beneficiary), self.payload(), format="json").status_code, 404)
        representative = self._leader("representante-salud", RolAdultoUnidad.COLABORADOR, representative=True)
        self.client.force_authenticate(representative)
        self.assertEqual(self.client.post(self._url(self.other_beneficiary), self.payload(), format="json").status_code, 201)

    def test_collaborator_guardian_and_expired_certificate_are_denied(self):
        collaborator = self._leader("colaborador-salud", RolAdultoUnidad.COLABORADOR)
        self.client.force_authenticate(collaborator)
        self.assertEqual(self.client.get(self._url()).status_code, 404)
        expired = self._leader("vencido-salud", RolAdultoUnidad.ASISTENTE, valid_certificate=False)
        self.client.force_authenticate(expired)
        self.assertEqual(self.client.get(self._url()).status_code, 404)
        guardian_person = Persona.objects.create(
            rut="34567890-7", nombres="Apoderada", apellidos="Salud", fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.FEMENINO, direccion="D", telefono="1",
        )
        guardian = Apoderado.objects.create(persona=guardian_person)
        ApoderadoBeneficiario.objects.create(apoderado=guardian, beneficiario=self.beneficiary, parentesco=Parentesco.MADRE)
        guardian_user = get_user_model().objects.create_user("guardian-salud", password="pass")
        guardian_person.usuario = guardian_user
        guardian_person.save()
        self.client.force_authenticate(guardian_user)
        self.assertEqual(self.client.get(self._url()).status_code, 404)

    def test_payload_is_strict_and_client_cannot_provide_snapshot(self):
        self.client.force_authenticate(self.staff)
        payload = self.payload()
        payload["snapshot"] = {"forged": True}
        response = self.client.post(self._url(), payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("snapshot", response.data["error"]["details"])
        payload = self.payload()
        payload["datos"]["intruso"] = {}
        response = self.client.post(self._url(), payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("datos", response.data["error"]["details"])
        payload = self.payload()
        payload["datos"]["salud_mental"] = {"campo_intruso": "no"}
        response = self.client.post(self._url(), payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("salud_mental", response.data["error"]["details"])
        payload = self.payload()
        payload["declaracion_version"] = "declaracion-inventada"
        response = self.client.post(self._url(), payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("declaracion_version", response.data["error"]["details"])

    def test_patch_requires_fresh_revision_and_renewed_declaration(self):
        self.client.force_authenticate(self.staff)
        created = self.client.post(self._url(), self.payload(), format="json").data["data"]
        url = f"/api/v1/salud/fichas-medicas/{created['id']}/"
        body = self.payload()
        body.pop("fecha_llenado")
        body["version"] = created["updated_at"]
        body["datos"]["enfermedades"]["seleccionadas"] = ["ASMA", "EPILEPSIA"]
        self.assertEqual(self.client.patch(url, {k: v for k, v in body.items() if k != "version"}, format="json").status_code, 400)
        rejected = {**body, "declaracion_aceptada": False}
        self.assertEqual(self.client.patch(url, rejected, format="json").status_code, 400)
        response = self.client.patch(url, body, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertNotEqual(response.data["data"]["updated_at"], created["updated_at"])
        self.assertEqual(response["Cache-Control"], "private, no-store")
        self.assertEqual(self.client.patch(url, body, format="json").status_code, 409)
        ficha = FichaMedica.objects.get(pk=created["id"])
        self.assertEqual(ficha.datos["enfermedades"]["seleccionadas"], ["ASMA", "EPILEPSIA"])
        self.assertEqual(ficha.history.count(), 2)
        self.assertEqual(ficha.history.first().history_user, self.staff)
        self.assertEqual(ficha.eventos_auditoria.filter(tipo="EDICION").count(), 1)

    def test_patch_rejects_immutable_fields_and_preserves_snapshot(self):
        self.client.force_authenticate(self.staff)
        created = self.client.post(self._url(), self.payload(), format="json").data["data"]
        url = f"/api/v1/salud/fichas-medicas/{created['id']}/"
        body = self.payload()
        body.pop("fecha_llenado")
        body["version"] = created["updated_at"]
        for field, value in (("snapshot", {}), ("persona", self.other_beneficiary.persona_id), ("fecha_llenado", "2020-01-01"), ("archivada_at", None)):
            response = self.client.patch(url, {**body, field: value}, format="json")
            self.assertEqual(response.status_code, 400, response.data)
        self.beneficiary.persona.nombres = "Renombrado"
        self.beneficiary.persona.save()
        ok = self.client.patch(url, body, format="json")
        self.assertEqual(ok.status_code, 200, ok.data)
        self.assertEqual(ok.data["data"]["snapshot"], created["snapshot"])

    def test_patch_denies_lost_scope_and_other_unit_without_writing(self):
        self.client.force_authenticate(self.staff)
        created = self.client.post(self._url(), self.payload(), format="json").data["data"]
        url = f"/api/v1/salud/fichas-medicas/{created['id']}/"
        body = self.payload()
        body.pop("fecha_llenado")
        body["version"] = created["updated_at"]
        other = self._leader("health-outsider", RolAdultoUnidad.ASISTENTE, unit=self.other_unit)
        self.client.force_authenticate(other)
        self.assertEqual(self.client.patch(url, body, format="json").status_code, 404)
        holder = self._leader("health-holder", RolAdultoUnidad.ASISTENTE)
        self.client.force_authenticate(holder)
        self.assertEqual(self.client.get(url).status_code, 200)
        self.beneficiary.unidad = self.other_unit
        self.beneficiary.rama_actual = self.other_unit.rama
        self.beneficiary.save()
        self.assertEqual(self.client.patch(url, body, format="json").status_code, 404)
        self.assertEqual(FichaMedica.objects.get(pk=created["id"]).history.count(), 1)

    def test_invalid_clinical_dates_and_answer_types_return_400_without_writes(self):
        self.client.force_authenticate(self.staff)
        created = self.client.post(self._url(), self.payload(), format="json").data["data"]
        url = f"/api/v1/salud/fichas-medicas/{created['id']}/"
        for invalid in ("2026-02-30", "2099-01-01", "ayer", 123):
            body = self.payload()
            body.pop("fecha_llenado")
            body["version"] = created["updated_at"]
            body["datos"]["historial_clinico"]["hospitalizaciones_fecha"] = invalid
            response = self.client.patch(url, body, format="json")
            self.assertEqual(response.status_code, 400, response.data)
            self.assertIn("historial_clinico.hospitalizaciones_fecha", response.data["error"]["details"])
        body = self.payload()
        body.pop("fecha_llenado")
        body["version"] = created["updated_at"]
        body["datos"]["antecedentes_medicos"]["alergias"] = ["SI"]
        response = self.client.patch(url, body, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        self.assertEqual(FichaMedica.objects.get(pk=created["id"]).history.count(), 1)

    def test_patch_accepts_original_record_without_new_optional_clinical_fields(self):
        self.client.force_authenticate(self.staff)
        created = self.client.post(self._url(), self.payload(), format="json").data["data"]
        body = self.payload()
        body.pop("fecha_llenado")
        body["version"] = created["updated_at"]
        response = self.client.patch(f"/api/v1/salud/fichas-medicas/{created['id']}/", body, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["data"]["fecha_llenado"], created["fecha_llenado"])
