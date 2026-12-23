from django.contrib.auth import get_user_model
from django.db import connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone

from api.tests_salud import MedicalFixture
from api.v1.dashboard.selectors import get_assigned_unit_medical_coverage
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Apoderado, ApoderadoBeneficiario, EstadoPersona, Parentesco, Persona
from salud.models import EventoAuditoriaFichaMedica, FichaMedica
from salud.services import create_ficha_medica
from unidades.models import AdultoUnidadRol, EstadoUnidad, RolAdultoUnidad


class DashboardMedicalCoverageTests(MedicalFixture, TestCase):
    def setUp(self):
        super().setUp()
        self.leader = self._leader("coverage-leader", RolAdultoUnidad.ASISTENTE)
        self.url = reverse("v1:dashboard-grupo", kwargs={"pk": self.group.pk})

    def _get(self, user=None, url=None):
        self.client.force_authenticate(user or self.leader)
        return self.client.get(url or self.url)

    def _record(self, beneficiary=None):
        data = self.payload()
        data["fecha_llenado"] = timezone.localdate()
        return create_ficha_medica(
            user=self.staff,
            beneficiario_id=(beneficiary or self.beneficiary).pk,
            data=data,
        )

    def _coverage(self):
        response = self._get()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        return response.data["data"]["cobertura_fichas_medicas"]

    def test_requires_authentication(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 401)

    def test_counts_each_beneficiary_once_and_only_the_assigned_unit(self):
        self._beneficiary("34567890-7", "Pendiente", self.unit)
        self._record()
        self._record()
        self._record(self.other_beneficiary)
        self.assertEqual(self._coverage(), {
            "unidad": {"id": self.unit.pk, "nombre": self.unit.nombre},
            "total_beneficiarios_activos": 2,
            "beneficiarios_con_ficha": 1,
            "beneficiarios_sin_ficha": 1,
            "porcentaje": 50.0,
        })

    def test_zero_partial_and_complete_coverage(self):
        self.assertEqual(self._coverage()["porcentaje"], 0.0)
        self._record()
        self.assertEqual(self._coverage()["porcentaje"], 100.0)
        self._beneficiary("34567890-7", "Pendiente uno", self.unit)
        self._beneficiary("45678901-8", "Pendiente dos", self.unit)
        self.assertEqual(self._coverage()["porcentaje"], 33.33)

    def test_empty_unit_returns_zero_counts(self):
        self.beneficiary.activo = False
        self.beneficiary.save(update_fields=["activo"])
        coverage = self._coverage()
        self.assertEqual(coverage["total_beneficiarios_activos"], 0)
        self.assertEqual(coverage["beneficiarios_con_ficha"], 0)
        self.assertEqual(coverage["beneficiarios_sin_ficha"], 0)
        self.assertEqual(coverage["porcentaje"], 0.0)

    def test_excludes_inactive_personas_and_beneficiary_profiles(self):
        inactive = self._beneficiary("34567890-7", "Inactivo", self.unit)
        self._record(inactive)
        inactive.activo = False
        inactive.save(update_fields=["activo"])
        inactive_person = self._beneficiary("45678901-8", "Persona inactiva", self.unit)
        self._record(inactive_person)
        inactive_person.persona.estado = EstadoPersona.INACTIVO
        inactive_person.persona.save(update_fields=["estado"])
        self.assertEqual(self._coverage()["total_beneficiarios_activos"], 1)
        self.assertEqual(self._coverage()["beneficiarios_con_ficha"], 0)

    def test_archived_records_do_not_count_but_any_unarchived_record_does(self):
        record = self._record()
        FichaMedica.objects.filter(pk=record.pk).update(archivada_at=timezone.now())
        self.assertEqual(self._coverage()["beneficiarios_con_ficha"], 0)
        self._record()
        self.assertEqual(self._coverage()["beneficiarios_con_ficha"], 1)

    def test_uses_current_unit_not_historical_snapshot(self):
        record = self._record()
        self.beneficiary.unidad = self.other_unit
        self.beneficiary.save(update_fields=["unidad"])
        self.assertEqual(self._coverage()["total_beneficiarios_activos"], 0)
        AdultoUnidadRol.objects.filter(adulto=self.leader.persona.adulto).update(unidad=self.other_unit)
        coverage = self._coverage()
        self.assertEqual(coverage["unidad"]["id"], self.other_unit.pk)
        self.assertEqual(coverage["total_beneficiarios_activos"], 2)
        self.assertEqual(coverage["beneficiarios_con_ficha"], 1)
        record.refresh_from_db()
        self.assertEqual(record.snapshot["organizacion"]["unidad_nombre"], self.unit.nombre)

    def test_responsible_and_assistant_can_see_their_coverage(self):
        for role in (RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE):
            with self.subTest(role=role):
                AdultoUnidadRol.objects.filter(adulto=self.leader.persona.adulto).update(rol=role)
                self.assertIsNotNone(self._coverage())

    def test_collaborator_sees_dashboard_but_no_medical_coverage(self):
        AdultoUnidadRol.objects.filter(adulto=self.leader.persona.adulto).update(rol=RolAdultoUnidad.COLABORADOR)
        self.assertIsNone(self._coverage())

    def test_inactive_unit_has_no_coverage(self):
        self.unit.estado = EstadoUnidad.INACTIVA
        self.unit.save(update_fields=["estado"])
        self.assertIsNone(self._coverage())

    def test_expired_or_pending_certificate_does_not_grant_access(self):
        adult = self.leader.persona.adulto
        for expiry in (timezone.localdate() - timezone.timedelta(days=1), None):
            with self.subTest(expiry=expiry):
                adult.certificado_vigencia_hasta = expiry
                adult.save(update_fields=["certificado_vigencia_hasta"])
                response = self._get()
                self.assertEqual(response.status_code, 403)
                self.assertNotIn("data", response.data)

    def test_inactive_adult_or_persona_cannot_access_coverage(self):
        adult = self.leader.persona.adulto
        adult.activo = False
        adult.save(update_fields=["activo"])
        self.assertEqual(self._get().status_code, 403)
        adult.activo = True
        adult.save(update_fields=["activo"])
        self.leader.persona.estado = EstadoPersona.INACTIVO
        self.leader.persona.save(update_fields=["estado"])
        self.assertEqual(self._get().status_code, 403)

    def test_guiadora_has_the_same_operational_scope_as_dirigente(self):
        adult = self.leader.persona.adulto
        adult.rol_principal = "GUIADORA"
        adult.save(update_fields=["rol_principal"])
        self.leader.persona.sexo = "F"
        self.leader.persona.save(update_fields=["sexo"])
        self.assertEqual(self._coverage()["unidad"]["id"], self.unit.pk)

    def test_staff_without_assignment_has_no_personal_widget(self):
        response = self._get(self.staff)
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["data"]["cobertura_fichas_medicas"])

    def test_group_authority_does_not_expand_the_widget_scope(self):
        ConsejoGrupo.objects.create(grupo=self.group, responsable_grupo=self.leader.persona.adulto)
        self._record(self.other_beneficiary)
        self.assertEqual(self._coverage()["total_beneficiarios_activos"], 1)
        self.assertEqual(self._coverage()["beneficiarios_con_ficha"], 0)
        AdultoUnidadRol.objects.filter(adulto=self.leader.persona.adulto).delete()
        self.assertIsNone(self._coverage())

    def test_other_group_is_denied_and_cannot_be_selected_through_query_params(self):
        other_group = GrupoScout.objects.create(
            nombre_oficial="Grupo externo", zona=self.group.zona, distrito=self.group.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="C",
        )
        other_url = reverse("v1:dashboard-grupo", kwargs={"pk": other_group.pk})
        self.assertEqual(self._get(url=other_url).status_code, 403)
        response = self._get(url=f"{self.url}?unidad_id={self.other_unit.pk}")
        self.assertEqual(response.data["data"]["cobertura_fichas_medicas"]["unidad"]["id"], self.unit.pk)
        self.leader.is_staff = True
        self.leader.save(update_fields=["is_staff"])
        response = self._get(url=other_url)
        self.assertEqual(response.status_code, 200)
        self.assertIsNone(response.data["data"]["cobertura_fichas_medicas"])

    def test_unlinked_user_and_guardian_cannot_acquire_medical_scope(self):
        user = get_user_model().objects.create_user("unlinked-coverage")
        self.assertEqual(self._get(user).status_code, 403)
        guardian_persona = Persona.objects.create(
            usuario=user, rut="34567890-7", nombres="Apoderada", apellidos="Salud",
            fecha_nacimiento="1980-01-01", sexo="F", direccion="D", telefono="1",
        )
        guardian = Apoderado.objects.create(persona=guardian_persona)
        ApoderadoBeneficiario.objects.create(
            apoderado=guardian, beneficiario=self.beneficiary, parentesco=Parentesco.MADRE,
        )
        self.assertEqual(self._get(user).status_code, 403)

    def test_aggregate_does_not_read_clinical_data_or_add_queries_per_beneficiary(self):
        self._record()
        get_assigned_unit_medical_coverage(self.leader, self.group.pk)
        with CaptureQueriesContext(connection) as before:
            get_assigned_unit_medical_coverage(self.leader, self.group.pk)
        for index in range(5):
            self._beneficiary(f"7000000{index}-5", f"Scout {index}", self.unit)
        with CaptureQueriesContext(connection) as after:
            get_assigned_unit_medical_coverage(self.leader, self.group.pk)
        self.assertEqual(len(before), len(after))
        sql = " ".join(query["sql"] for query in after).lower()
        self.assertNotIn('"datos"', sql)
        self.assertNotIn('"snapshot"', sql)
        self.assertFalse(EventoAuditoriaFichaMedica.objects.filter(tipo="LECTURA").exists())
