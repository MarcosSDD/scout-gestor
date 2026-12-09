from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from catalogos.models import Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Apoderado, ApoderadoBeneficiario, Beneficiario, Parentesco, Persona, RolAdulto, SexoPersona, Adulto
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


class ApoderadoEdicionScopeApiTests(TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona apoderado scope")
        distrito = Distrito.objects.create(nombre="Distrito apoderado scope", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama apoderado scope",
            edad_minima=7,
            edad_maxima=17,
            nomenclatura_subgrupos="Patrullas",
        )
        self.group = GrupoScout.objects.create(
            nombre_oficial="Grupo apoderado scope",
            zona=zona,
            distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        self.unit = Unidad.objects.create(grupo=self.group, rama=rama, nombre="Unidad autorizada")
        self.shared_group_unit = Unidad.objects.create(
            grupo=self.group,
            rama=rama,
            nombre="Otra unidad del grupo",
        )
        self.other_group = GrupoScout.objects.create(
            nombre_oficial="Grupo ajeno",
            zona=zona,
            distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion ajena",
            comuna="Comuna",
        )
        self.other_unit = Unidad.objects.create(grupo=self.other_group, rama=rama, nombre="Unidad ajena")

        child_person = Persona.objects.create(
            rut="32165498-8",
            nombres="Nina",
            apellidos="Scout",
            fecha_nacimiento=date(2012, 1, 1),
            sexo=SexoPersona.FEMENINO,
        )
        child = Beneficiario.objects.create(
            persona=child_person,
            unidad=self.unit,
            rama_actual=rama,
            fecha_ingreso=date(2024, 1, 1),
        )
        guardian_person = Persona.objects.create(
            rut="12345678-5",
            nombres="Patricia",
            apellidos="Apoderada",
            fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.FEMENINO,
            direccion="Direccion guardian",
            telefono="111",
            email="guardian@example.test",
        )
        self.guardian = Apoderado.objects.create(persona=guardian_person)
        self.relation = ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian,
            beneficiario=child,
            parentesco=Parentesco.MADRE,
        )
        shared_child_person = Persona.objects.create(
            rut="87654321-4",
            nombres="Nino",
            apellidos="Misma agrupacion",
            fecha_nacimiento=date(2013, 1, 1),
            sexo=SexoPersona.MASCULINO,
        )
        self.shared_group_child = Beneficiario.objects.create(
            persona=shared_child_person,
            unidad=self.shared_group_unit,
            rama_actual=rama,
            fecha_ingreso=date(2024, 1, 1),
        )
        self.shared_group_relation = ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian,
            beneficiario=self.shared_group_child,
            parentesco=Parentesco.PADRE,
        )

        self.actors = {
            "group": self._make_actor("group-responsable", "11111111-1", "group@example.test"),
            "unit": self._make_actor("unit-responsable", "22222222-2", "unit@example.test"),
            "assistant": self._make_actor("assistant", "33333333-3", "assistant@example.test"),
            "other": self._make_actor("other-assistant", "44444444-4", "other@example.test"),
        }
        ConsejoGrupo.objects.create(grupo=self.group, responsable_grupo=self.actors["group"].persona.adulto)
        AdultoUnidadRol.objects.create(
            unidad=self.unit,
            adulto=self.actors["unit"].persona.adulto,
            rol=RolAdultoUnidad.RESPONSABLE,
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unit,
            adulto=self.actors["assistant"].persona.adulto,
            rol=RolAdultoUnidad.ASISTENTE,
        )
        AdultoUnidadRol.objects.create(
            unidad=self.other_unit,
            adulto=self.actors["other"].persona.adulto,
            rol=RolAdultoUnidad.ASISTENTE,
        )

    def _make_actor(self, username, rut, email):
        user = get_user_model().objects.create_user(username=username, password="password")
        persona = Persona.objects.create(
            usuario=user,
            rut=rut,
            nombres=username,
            apellidos="Editor",
            fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.MASCULINO,
            email=email,
        )
        Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades=f"certificados/{username}.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        return user

    def _client(self, user):
        client = APIClient()
        client.force_authenticate(user)
        return client

    def test_scoped_editors_see_composed_capability_and_can_save(self):
        for username in ("group", "unit", "assistant"):
            with self.subTest(username=username):
                response = self._client(self.actors[username]).get(
                    f"/api/v1/personas/apoderados/{self.guardian.pk}/"
                )
                self.assertEqual(response.status_code, 200)
                self.assertTrue(response.data["meta"]["permissions"]["can_edit"])

                edit_response = self._client(self.actors[username]).get(
                    f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/"
                )
                self.assertEqual(edit_response.status_code, 200)
                self.assertTrue(edit_response.data["meta"]["permissions"]["can_edit"])
                self.assertEqual(len(edit_response.data["data"]["relaciones"]), 2)

                patch_response = self._client(self.actors[username]).patch(
                    f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
                    {
                        "persona": {"telefono": f"{username}-updated"},
                        "relaciones": [{"id": self.relation.pk, "parentesco": Parentesco.TUTOR}],
                    },
                    format="json",
                )
                self.assertEqual(patch_response.status_code, 200, patch_response.data)
                self.guardian.persona.refresh_from_db()
                self.relation.refresh_from_db()
                self.assertEqual(self.guardian.persona.telefono, f"{username}-updated")
                self.assertEqual(self.relation.parentesco, Parentesco.TUTOR)

    def test_unit_scoped_editors_can_edit_guardian_identity_when_all_scopes_are_covered(self):
        for username in ("unit", "assistant"):
            with self.subTest(username=username):
                response = self._client(self.actors[username]).patch(
                    f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
                    {
                        "persona": {
                            "nombres": f"Patricia {username}",
                            "apellidos": "Actualizada",
                            "fecha_nacimiento": "1981-02-02",
                            "sexo": SexoPersona.FEMENINO,
                            "telefono": f"{username}-phone",
                        }
                    },
                    format="json",
                )
                self.assertEqual(response.status_code, 200, response.data)
                self.guardian.persona.refresh_from_db()
                self.assertEqual(self.guardian.persona.nombres, f"Patricia {username}")
                self.assertEqual(self.guardian.persona.telefono, f"{username}-phone")

    def test_unit_editor_cannot_edit_shared_guardian_identity_if_another_scope_is_uncovered(self):
        second_child_person = Persona.objects.create(
            rut="98765432-1",
            nombres="Otro",
            apellidos="Scout",
            fecha_nacimiento=date(2013, 1, 1),
            sexo=SexoPersona.MASCULINO,
        )
        second_child = Beneficiario.objects.create(
            persona=second_child_person,
            unidad=self.other_unit,
            rama_actual=self.other_unit.rama,
            fecha_ingreso=date(2024, 1, 1),
        )
        ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian,
            beneficiario=second_child,
            parentesco=Parentesco.TUTOR,
        )

        response = self._client(self.actors["unit"]).patch(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
            {"persona": {"nombres": "No autorizado"}},
            format="json",
        )
        self.assertEqual(response.status_code, 403, response.data)
        self.guardian.persona.refresh_from_db()
        self.assertEqual(self.guardian.persona.nombres, "Patricia")

        relation_response = self._client(self.actors["unit"]).patch(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
            {"relaciones": [{"id": self.guardian.relaciones_beneficiarios.get(beneficiario=second_child).pk, "parentesco": Parentesco.MADRE}]},
            format="json",
        )
        self.assertEqual(relation_response.status_code, 403, relation_response.data)

    def test_group_responsable_can_edit_guardian_identity_and_contact(self):
        response = self._client(self.actors["group"]).patch(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
            {"persona": {"nombres": "Patricia Grupo", "email": "group-updated@example.test"}},
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.guardian.persona.refresh_from_db()
        self.assertEqual(self.guardian.persona.nombres, "Patricia Grupo")
        self.assertEqual(self.guardian.persona.email, "group-updated@example.test")

    def test_unit_editor_can_edit_shared_guardian_rut_and_other_same_group_relation(self):
        response = self._client(self.actors["assistant"]).patch(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
            {
                "persona": {"rut": "76543210-3"},
                "relaciones": [
                    {
                        "id": self.shared_group_relation.pk,
                        "parentesco": Parentesco.TUTOR,
                        "autoriza_salidas_terreno": True,
                        "fecha_autorizacion": "2025-01-01",
                    }
                ],
            },
            format="json",
        )
        self.assertEqual(response.status_code, 200, response.data)
        self.guardian.persona.refresh_from_db()
        self.shared_group_relation.refresh_from_db()
        self.assertEqual(self.guardian.persona.rut, "76543210-3")
        self.assertEqual(self.shared_group_relation.parentesco, Parentesco.TUTOR)
        self.assertTrue(self.shared_group_relation.autoriza_salidas_terreno)

    def test_shared_guardian_relationship_scope_does_not_grant_beneficiary_access(self):
        client = self._client(self.actors["assistant"])
        edit = client.get(f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/")
        self.assertEqual(edit.status_code, 200)
        self.assertEqual(len(edit.data["data"]["relaciones"]), 2)

        beneficiary = client.get(f"/api/v1/personas/beneficiarios/{self.shared_group_child.pk}/")
        self.assertEqual(beneficiary.status_code, 404)

    def test_scoped_editor_cannot_use_generic_guardian_patch(self):
        response = self._client(self.actors["assistant"]).patch(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/",
            {"es_miembro_comite": True},
            format="json",
        )
        self.assertEqual(response.status_code, 403)

    def test_scope_isolation_denies_other_unit_composed_editor(self):
        detail = self._client(self.actors["other"]).get(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/"
        )
        self.assertEqual(detail.status_code, 404)
        edit = self._client(self.actors["other"]).get(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/"
        )
        self.assertEqual(edit.status_code, 404)
        patch = self._client(self.actors["other"]).patch(
            f"/api/v1/personas/apoderados/{self.guardian.pk}/edicion/",
            {"relaciones": [{"id": self.relation.pk, "parentesco": Parentesco.TUTOR}]},
            format="json",
        )
        self.assertEqual(patch.status_code, 403)
