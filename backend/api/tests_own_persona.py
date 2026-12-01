from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.test import APIClient

from personas.models import Apoderado, EstadoPersona, Persona


class OwnPersonaPatchTests(TestCase):
    def setUp(self):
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
