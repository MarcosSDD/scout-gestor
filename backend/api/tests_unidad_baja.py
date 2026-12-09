from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient

from catalogos.models import Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Adulto, Beneficiario, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


class UnidadBajaApiTests(TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona unidad baja")
        distrito = Distrito.objects.create(nombre="Distrito unidad baja", zona=zona)
        rama = Rama.objects.create(nombre="Rama unidad baja", edad_minima=7, edad_maxima=17)
        grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo unidad baja", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="C",
        )
        self.unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad baja")
        self.user = get_user_model().objects.create_user("staff-unidad-baja", is_staff=True)
        self.client = APIClient()
        self.client.force_authenticate(self.user)

    def test_baja_persists_reason_actor_and_timestamp(self):
        response = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/baja/",
            {"motivo_baja": "Cierre administrativo"}, format="json",
        )
        self.assertEqual(response.status_code, 200)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "INACTIVA")
        self.assertEqual(self.unidad.motivo_baja, "Cierre administrativo")
        self.assertEqual(self.unidad.baja_por_id, self.user.pk)
        self.assertIsNotNone(self.unidad.fecha_baja)

    def test_baja_requires_non_blank_reason_and_rejects_extra_fields(self):
        self.assertEqual(
            self.client.post(f"/api/v1/unidades/{self.unidad.pk}/baja/", {"motivo_baja": " "}, format="json").status_code,
            400,
        )
        self.assertEqual(
            self.client.post(f"/api/v1/unidades/{self.unidad.pk}/baja/", {"motivo_baja": "x", "estado": "INACTIVA"}, format="json").status_code,
            400,
        )

    def test_baja_preserves_integrity_when_unit_has_adult_assignment(self):
        # The command must not leave a partially closed unit behind.
        # A repeated command must not overwrite the original audit data.
        self.client.post(f"/api/v1/unidades/{self.unidad.pk}/baja/", {"motivo_baja": "Cierre"}, format="json")
        response = self.client.post(f"/api/v1/unidades/{self.unidad.pk}/baja/", {"motivo_baja": "Otro"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.motivo_baja, "Cierre")

    def test_generic_patch_cannot_bypass_the_deactivation_command(self):
        response = self.client.patch(
            f"/api/v1/unidades/{self.unidad.pk}/",
            {"estado": "INACTIVA"},
            format="json",
        )
        self.assertEqual(response.status_code, 400)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "ACTIVA")

    def test_baja_is_blocked_when_a_beneficiary_is_still_linked(self):
        persona = Persona.objects.create(
            rut="11111111-1", nombres="Beneficiaria", apellidos="Vinculada",
            fecha_nacimiento="2012-01-01", sexo=SexoPersona.FEMENINO,
            direccion="D", telefono="1",
        )
        Beneficiario.objects.create(
            persona=persona, unidad=self.unidad, rama_actual=self.unidad.rama,
            fecha_ingreso="2024-01-01",
        )

        response = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/baja/",
            {"motivo_baja": "Cierre"}, format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "ACTIVA")


class UnidadReactivacionApiTests(TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona unidad reactivación")
        distrito = Distrito.objects.create(nombre="Distrito unidad reactivación", zona=zona)
        rama = Rama.objects.create(nombre="Rama unidad reactivación", edad_minima=7, edad_maxima=17)
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo unidad reactivación", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="C",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=rama, nombre="Unidad reactivación")
        self.staff = get_user_model().objects.create_user("staff-unidad-reactivacion", is_staff=True)
        self.client = APIClient()

    def baja(self):
        self.client.force_authenticate(self.staff)
        response = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/baja/",
            {"motivo_baja": "Cierre temporal"}, format="json",
        )
        self.assertEqual(response.status_code, 200)

    def test_reactivation_clears_current_baja_but_keeps_historical_row(self):
        self.baja()
        self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/",
            {"motivo": "Retoma operaciones"}, format="json",
        )
        self.assertEqual(self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/",
            {"motivo": "Duplicada"}, format="json",
        ).status_code, 400)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "ACTIVA")
        self.assertIsNone(self.unidad.fecha_baja)
        self.assertEqual(self.unidad.motivo_baja, "")
        self.assertIsNone(self.unidad.baja_por_id)
        self.assertTrue(self.unidad.history.filter(
            estado="INACTIVA", motivo_baja="Cierre temporal", baja_por_id=self.staff.pk,
        ).exists())

    def test_reactivation_requires_motivo_and_rejects_extra_fields(self):
        self.baja()
        self.assertEqual(self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/", {}, format="json",
        ).status_code, 400)
        self.assertEqual(self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/",
            {"motivo": "Reapertura", "estado": "ACTIVA"}, format="json",
        ).status_code, 400)

    def test_former_unit_responsible_cannot_reactivate(self):
        persona = Persona.objects.create(
            rut="22222222-2", nombres="Antiguo", apellidos="Responsable",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
            direccion="D", telefono="1", email="antiguo@example.test",
        )
        adulto = Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        actor = get_user_model().objects.create_user("former-unit-responsible", password="pass")
        Persona.objects.filter(pk=persona.pk).update(usuario=actor)
        self.baja()
        # This represents the historical assignment retained after a closure;
        # the command must not use it as current authority.
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.RESPONSABLE,
        )
        self.client.force_authenticate(actor)
        response = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/",
            {"motivo": "Intento no autorizado"}, format="json",
        )
        self.assertEqual(response.status_code, 403)
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "INACTIVA")

    def test_current_group_responsible_can_reactivate_and_meta_matches(self):
        persona = Persona.objects.create(
            rut="33333333-3", nombres="Actual", apellidos="Representante",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.FEMENINO,
            direccion="D", telefono="1", email="actual@example.test",
        )
        adulto = Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        actor = get_user_model().objects.create_user("current-group-responsible", password="pass")
        Persona.objects.filter(pk=persona.pk).update(usuario=actor)
        ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=adulto)
        self.baja()

        self.client.force_authenticate(actor)
        detail = self.client.get(f"/api/v1/unidades/{self.unidad.pk}/")
        self.assertEqual(detail.status_code, 200)
        self.assertTrue(detail.data["meta"]["permissions"]["can_reactivate"])
        response = self.client.post(
            f"/api/v1/unidades/{self.unidad.pk}/reactivacion/",
            {"motivo": "Nuevo responsable de grupo"}, format="json",
        )
        self.assertEqual(response.status_code, 200)
