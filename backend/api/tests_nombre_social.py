from datetime import date

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from rest_framework.test import APIClient

from personas.models import Beneficiario, Persona, SexoPersona
from api.v1.personas.serializers import (
    AltaAdultoSerializer,
    AltaPersonaSerializer,
    BeneficiarioEdicionSerializer,
    AdultoEdicionPersonaSerializer,
)


class NombreSocialBackendTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)
        self.user = get_user_model().objects.create_user(
            username="nombre-social-staff",
            password="password",
            is_staff=True,
        )
        self.persona = Persona.objects.create(
            rut="11111111-1",
            nombres="Nombre Legal",
            apellidos="Prueba",
            fecha_nacimiento=date(1990, 1, 1),
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="123",
            email="nombre@example.test",
        )
        Beneficiario.objects.create(persona=self.persona, fecha_ingreso=date(2020, 1, 1))

    def test_nombre_social_es_nullable_y_se_expone_en_detalle(self):
        self.assertIsNone(self.persona.nombre_social)
        self.persona.nombre_social = "Nombre Preferido"
        self.persona.full_clean()
        self.persona.save()

        client = APIClient()
        client.force_authenticate(self.user)
        response = client.get(f"/api/v1/personas/{self.persona.pk}/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"]["nombre_social"], "Nombre Preferido")

    def test_patch_persona_persiste_nombre_social(self):
        client = APIClient()
        client.force_authenticate(self.user)
        response = client.patch(
            f"/api/v1/personas/{self.persona.pk}/",
            {"nombre_social": "Nombre Preferido"},
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.persona.refresh_from_db()
        self.assertEqual(self.persona.nombre_social, "Nombre Preferido")

    def test_nombre_social_blanco_se_normaliza_y_reemplaza_el_nombre_visible(self):
        self.persona.nombre_social = "  "
        self.persona.save()
        self.persona.refresh_from_db()
        self.assertIsNone(self.persona.nombre_social)

        self.persona.nombre_social = "Alex"
        self.persona.save()
        client = APIClient()
        client.force_authenticate(self.user)
        response = client.get("/api/v1/personas/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["data"][0]["nombre_completo"], "Alex")

    def test_altas_y_ediciones_de_perfiles_aceptan_el_campo(self):
        common = {
            "rut": "22222222-2",
            "nombres": "Nombre",
            "nombre_social": "Preferido",
            "apellidos": "Adulto",
            "fecha_nacimiento": date(1990, 1, 1),
            "sexo": SexoPersona.MASCULINO,
            "direccion": "Direccion",
            "telefono": "123",
            "email": "adulto@example.test",
        }
        self.assertTrue(AltaPersonaSerializer(data=common).is_valid())
        self.assertIn("nombre_social", AltaAdultoSerializer().fields)
        for serializer_class, payload in (
            (BeneficiarioEdicionSerializer, {"persona": {"nombre_social": "Preferido"}}),
            (AdultoEdicionPersonaSerializer, {"nombre_social": "Preferido"}),
        ):
            serializer = serializer_class(data=payload)
            self.assertTrue(serializer.is_valid(), serializer.errors)
