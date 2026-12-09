from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Adulto, EstadoPersona, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad
from unidades.services import relevar_responsable_unidad
from api.v1.access import get_unidad_roles


class AdultoBajaApiTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        zona = Zona.objects.create(nombre="Zona baja adulto")
        distrito = Distrito.objects.create(nombre="Distrito baja adulto", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama baja adulto", edad_minima=7, edad_maxima=17,
            composicion_permitida=ComposicionPermitida.MIXTA, nomenclatura_subgrupos="Patrullas",
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo baja adulto", distrito=distrito, zona=zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=rama, nombre="Unidad baja adulto")
        self.staff = get_user_model().objects.create_user("staff-baja-adulto", password="pass", is_staff=True)
        self.target = self.make_adulto("Objetivo", RolAdultoUnidad.ASISTENTE)

    def make_adulto(self, name, unit_role):
        suffix = Persona.objects.count() + 10000000
        persona = Persona.objects.create(
            rut=f"{suffix}-K", nombres=name, apellidos="Prueba", fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.MASCULINO, direccion="Direccion", telefono="123", email=f"{name}@example.test",
        )
        adulto = Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=unit_role)
        return adulto

    def baja(self, actor, adulto, data):
        self.client.force_authenticate(actor)
        return self.client.post(f"/api/v1/personas/adultos/{adulto.pk}/baja/", data, format="json")

    def test_staff_deactivates_only_adult_profile_and_preserves_assignment(self):
        assignment_id = self.target.asignaciones_unidad.get().pk

        response = self.baja(self.staff, self.target, {"motivo_baja": "Fin de servicio"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.target.refresh_from_db()
        self.target.persona.refresh_from_db()
        self.assertFalse(self.target.activo)
        self.assertEqual(self.target.motivo_baja, "Fin de servicio")
        self.assertEqual(self.target.baja_por, self.staff)
        self.assertEqual(self.target.persona.estado, EstadoPersona.ACTIVO)
        self.assertTrue(AdultoUnidadRol.objects.filter(pk=assignment_id).exists())

    def test_responsable_requires_explicit_handoff_first(self):
        responsible = self.make_adulto("Responsable", RolAdultoUnidad.RESPONSABLE)

        response = self.baja(self.staff, responsible, {"motivo_baja": "Salida"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        responsible.refresh_from_db()
        self.assertTrue(responsible.activo)

    def test_group_representative_can_deactivate_and_target_loses_unit_scope(self):
        representative = self.make_adulto("Representante actor", RolAdultoUnidad.COLABORADOR)
        actor = get_user_model().objects.create_user("representante-baja", password="pass")
        Persona.objects.filter(pk=representative.persona_id).update(usuario=actor)
        ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=representative)
        target_user = get_user_model().objects.create_user("adulto-retirado", password="pass")
        Persona.objects.filter(pk=self.target.persona_id).update(usuario=target_user)

        response = self.baja(actor, self.target, {"motivo_baja": "Fin de servicio"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(get_unidad_roles(target_user).exists())

    def test_inactive_adult_cannot_be_promoted_to_unit_responsible(self):
        current = self.make_adulto("Responsable vigente", RolAdultoUnidad.RESPONSABLE)
        self.assertEqual(
            self.baja(self.staff, self.target, {"motivo_baja": "Fin de servicio"}).status_code,
            status.HTTP_200_OK,
        )

        with self.assertRaisesMessage(ValidationError, "adulto entrante no está disponible"):
            relevar_responsable_unidad(
                user=self.staff,
                unidad=self.unidad,
                nuevo_adulto=self.target,
                responsable_actual_id=current.pk,
                confirmar=True,
            )

    def test_group_representative_requires_governance_replacement_first(self):
        representative = self.make_adulto("Representante", RolAdultoUnidad.ASISTENTE)
        ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=representative)

        response = self.baja(self.staff, representative, {"motivo_baja": "Salida"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        representative.refresh_from_db()
        self.assertTrue(representative.activo)

    def test_reason_and_unexpected_fields_are_rejected(self):
        self.assertEqual(self.baja(self.staff, self.target, {"motivo_baja": " "}).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.baja(self.staff, self.target, {"motivo_baja": "Salida", "activo": False}).status_code, status.HTTP_400_BAD_REQUEST)
