from datetime import timedelta

from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from api.tests_adulto_baja import AdultoBajaApiTests
from personas.models import Adulto


class AdultoReactivacionApiTests(TestCase):
    make_adulto = AdultoBajaApiTests.make_adulto

    def setUp(self):
        AdultoBajaApiTests.setUp(self)
        self.client = APIClient()
        self.client.force_authenticate(self.staff)
        response = self.client.post(
            f"/api/v1/personas/adultos/{self.target.pk}/baja/",
            {"motivo_baja": "Interrupción temporal"}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def reactivate(self, data):
        return self.client.post(
            f"/api/v1/personas/adultos/{self.target.pk}/reactivacion/", data, format="json"
        )

    def test_reactivation_preserves_assignment_and_records_audit(self):
        assignment = self.target.asignaciones_unidad.get()

        response = self.reactivate({"motivo_reactivacion": "Retoma sus funciones"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        adulto = Adulto.objects.get(pk=self.target.pk)
        preserved = adulto.asignaciones_unidad.get()
        self.assertTrue(adulto.activo)
        self.assertEqual(preserved.pk, assignment.pk)
        self.assertEqual(preserved.unidad_id, assignment.unidad_id)
        self.assertEqual(preserved.rol, assignment.rol)
        self.assertIsNone(adulto.fecha_baja)
        self.assertEqual(adulto.motivo_baja, "")
        self.assertIsNone(adulto.baja_por)
        self.assertEqual(adulto.motivo_reactivacion, "Retoma sus funciones")
        self.assertEqual(adulto.reactivado_por, self.staff)

    def test_reactivation_requires_current_certificate_and_is_not_repeatable(self):
        Adulto.objects.filter(pk=self.target.pk).update(
            certificado_vigencia_hasta=timezone.localdate() - timedelta(days=1)
        )
        response = self.reactivate({"motivo_reactivacion": "Vuelve"})
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.target.refresh_from_db()
        self.assertFalse(self.target.activo)

        Adulto.objects.filter(pk=self.target.pk).update(
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30)
        )
        self.assertEqual(self.reactivate({"motivo_reactivacion": "Vuelve"}).status_code, status.HTTP_200_OK)
        self.assertEqual(self.reactivate({"motivo_reactivacion": "Duplicado"}).status_code, status.HTTP_403_FORBIDDEN)

    def test_reactivation_rejects_empty_or_unexpected_payload(self):
        self.assertEqual(self.reactivate({"motivo_reactivacion": " "}).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            self.reactivate({"motivo_reactivacion": "Vuelve", "activo": True}).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
