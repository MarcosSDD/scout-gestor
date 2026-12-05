from datetime import date, timedelta
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.base import ContentFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from catalogos.models import Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Adulto, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, EstadoUnidad, RolAdultoUnidad, Unidad


class AdultoReadScopeTests(APITestCase):
    def setUp(self):
        self._media_dir = TemporaryDirectory()
        self._media_override = override_settings(MEDIA_ROOT=self._media_dir.name)
        self._media_override.enable()
        self.addCleanup(self._media_override.disable)
        self.addCleanup(self._media_dir.cleanup)

        self.zona = Zona.objects.create(nombre="Zona alcance adultos")
        self.distrito = Distrito.objects.create(nombre="Distrito alcance adultos", zona=self.zona)
        self.rama_a = Rama.objects.create(
            nombre="Rama alcance A", edad_minima=7, edad_maxima=11,
            nomenclatura_subgrupos="Patrullas",
        )
        self.rama_b = Rama.objects.create(
            nombre="Rama alcance B", edad_minima=12, edad_maxima=15,
            nomenclatura_subgrupos="Equipos",
        )
        self.group = self._group("Grupo propio")
        self.foreign_group = self._group("Grupo ajeno")
        self.unit_a = Unidad.objects.create(grupo=self.group, rama=self.rama_a, nombre="Unidad A")
        self.unit_b = Unidad.objects.create(grupo=self.group, rama=self.rama_b, nombre="Unidad B")
        self.foreign_unit = Unidad.objects.create(
            grupo=self.foreign_group, rama=self.rama_a, nombre="Unidad ajena"
        )

        self.assistant, self.assistant_adult = self._actor("asistente", RolAdultoUnidad.ASISTENTE)
        self.responsible, self.responsible_adult = self._actor("responsable", RolAdultoUnidad.RESPONSABLE)
        self.same_group_adult = self._adult("Dirigente", self.unit_b)
        self.foreign_adult = self._adult("Ajeno", self.foreign_unit)

    def _group(self, name):
        return GrupoScout.objects.create(
            nombre_oficial=name,
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Santiago",
        )

    def _adult(self, name, unit):
        person = Persona.objects.create(
            rut=f"{len(name)}{name.lower().replace(' ', '')[:8]}-1",
            nombres=name,
            apellidos="Perfil",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="123",
            email=f"{name.lower()}-{unit.pk}@example.test",
        )
        adult = Adulto.objects.create(
            persona=person,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/perfil.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        person.foto.save("perfil.png", ContentFile(b"foto de prueba"), save=False)
        person.portada.save("portada.png", ContentFile(b"portada de prueba"), save=True)
        AdultoUnidadRol.objects.create(
            adulto=adult, unidad=unit, rol=RolAdultoUnidad.COLABORADOR
        )
        return adult

    def _actor(self, username, role):
        user = get_user_model().objects.create_user(
            username=username,
            email=f"{username}@example.test",
            password="testpass123",
        )
        person = Persona.objects.create(
            usuario=user,
            rut=f"99{username[:5]}-1",
            nombres=username,
            apellidos="Actor",
            fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="123",
            email=f"{username}@example.test",
        )
        adult = Adulto.objects.create(
            persona=person,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades=f"certificados/{username}.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(adulto=adult, unidad=self.unit_a, rol=role)
        return user, adult

    def _login(self, user):
        response = self.client.post(
            reverse("v1:auth-token"),
            {"email": user.email, "password": "testpass123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['data']['access']}")

    def test_active_assistant_and_responsible_read_all_units_in_same_group_only(self):
        for actor in (self.assistant, self.responsible):
            with self.subTest(actor=actor.username):
                self._login(actor)
                response = self.client.get(reverse("v1:adultos-list"))

                self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
                ids = {item["id"] for item in response.data["data"]}
                self.assertIn(self.same_group_adult.pk, ids)
                self.assertNotIn(self.foreign_adult.pk, ids)

                own_group_detail = self.client.get(
                    reverse("v1:adultos-detail", kwargs={"pk": self.same_group_adult.pk})
                )
                foreign_detail = self.client.get(
                    reverse("v1:adultos-detail", kwargs={"pk": self.foreign_adult.pk})
                )
                self.assertEqual(own_group_detail.status_code, status.HTTP_200_OK)
                self.assertEqual(foreign_detail.status_code, status.HTTP_404_NOT_FOUND)

    def test_read_scope_does_not_grant_writes_or_certificate_downloads(self):
        for actor in (self.assistant, self.responsible):
            with self.subTest(actor=actor.username):
                self._login(actor)
                detail_url = reverse("v1:adultos-detail", kwargs={"pk": self.same_group_adult.pk})
                certificate_url = reverse(
                    "v1:adultos-certificado", kwargs={"pk": self.same_group_adult.pk}
                )

                write_response = self.client.patch(
                    detail_url, {"rol_principal": RolAdulto.GUIA}, format="json"
                )
                certificate_response = self.client.get(certificate_url)

                self.assertEqual(write_response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertEqual(certificate_response.status_code, status.HTTP_403_FORBIDDEN)

                foreign_certificate = self.client.get(
                    reverse("v1:adultos-certificado", kwargs={"pk": self.foreign_adult.pk})
                )
                self.assertEqual(foreign_certificate.status_code, status.HTTP_403_FORBIDDEN)

    def test_assistant_read_scope_does_not_open_edit_persona_or_private_media_endpoints(self):
        self._login(self.assistant)

        self.assertEqual(
            self.client.get(
                reverse("v1:adultos-edicion", kwargs={"pk": self.same_group_adult.pk})
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(
                reverse("v1:personas-detail", kwargs={"pk": self.same_group_adult.persona_id})
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.get(
                reverse("v1:personas-foto", kwargs={"pk": self.same_group_adult.persona_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(
                reverse("v1:personas-portada", kwargs={"pk": self.same_group_adult.persona_id})
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                reverse("v1:adultos-edicion", kwargs={"pk": self.same_group_adult.pk}),
                {"adulto": {"rol_principal": RolAdulto.GUIA}},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.patch(
                reverse("v1:personas-detail", kwargs={"pk": self.same_group_adult.persona_id}),
                {"telefono": "no autorizado"},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_read_scope_excludes_adults_assigned_to_inactive_units(self):
        self.unit_b.estado = EstadoUnidad.INACTIVA
        self.unit_b.save(update_fields=["estado"])
        self._login(self.assistant)

        response = self.client.get(reverse("v1:adultos-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertNotIn(self.same_group_adult.pk, {item["id"] for item in response.data["data"]})
        self.assertEqual(
            self.client.get(
                reverse("v1:adultos-detail", kwargs={"pk": self.same_group_adult.pk})
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
