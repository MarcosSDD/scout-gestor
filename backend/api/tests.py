import json
import os
import shutil
import tempfile
from datetime import date, timedelta
from io import BytesIO
from unittest.mock import patch

from django.conf import settings
from django.core.cache import cache
from django.test import SimpleTestCase
from django.utils import timezone
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase
from PIL import Image
from pypdf import PdfWriter

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from formacion.models import AdultoGradoFormacion, GradoFormacion
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import (
    Adulto,
    Apoderado,
    ApoderadoBeneficiario,
    AreaDesarrollo,
    Beneficiario,
    EstadoPersona,
    Parentesco,
    Persona,
    RegistroProgresionScout,
    RolAdulto,
    SexoPersona,
    TipoRegistroProgresion,
)
from unidades.models import AdultoUnidadRol, CicloTrabajo, EstadoUnidad, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad
from api.v1.personas.serializers import AltaBeneficiarioConApoderadoSerializer
from api.v1.personas.services import edit_beneficiario_compuesto


class SecurityConfigurationTests(SimpleTestCase):
    def test_api_authentication_is_jwt_only(self):
        authentication_classes = settings.REST_FRAMEWORK["DEFAULT_AUTHENTICATION_CLASSES"]

        self.assertIn("rest_framework_simplejwt.authentication.JWTAuthentication", authentication_classes)
        self.assertNotIn("rest_framework.authentication.SessionAuthentication", authentication_classes)
        self.assertFalse(any("oauth2" in backend.lower() for backend in authentication_classes))

    def test_sensitive_endpoint_throttle_rates_are_configured(self):
        rates = settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"]

        self.assertEqual(rates["auth"], "120/min")
        self.assertEqual(rates["auth_refresh"], "120/min")
        self.assertEqual(rates["file_upload"], "20/hour")


class ApiTests(APITestCase):
    def test_health_endpoint_es_publico_y_responde_formato_estandar(self):
        response = self.client.get(reverse("v1:health"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["status"], "ok")
        self.assertEqual(response.data["data"]["version"], "v1")

    def test_readiness_endpoint_es_publico_y_verifica_base_de_datos(self):
        response = self.client.get(reverse("v1:health-ready"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["status"], "ready")

    def test_endpoint_protegido_retorna_error_estandar(self):
        response = self.client.get(reverse("v1:protected-ping"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data["success"])
        self.assertIn("error", response.data)


class AuthApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="responsable1",
            password="testpass123",
            email="resp1@scouts.cl",
            first_name="Ana",
            last_name="Rojas",
        )

    def _login(self, email="resp1@scouts.cl", password="testpass123"):
        return self.client.post(reverse("v1:auth-token"), {"email": email, "password": password}, format="json")

    def test_token_login_exitoso(self):
        response = self._login()

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("access", response.data["data"])
        self.assertIn("refresh", response.data["data"])
        self.assertEqual(response.data["data"]["user"]["username"], "responsable1")

    def test_token_login_is_case_insensitive_and_rejects_username(self):
        response = self._login("RESP1@SCOUTS.CL")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        rejected = self.client.post(
            reverse("v1:auth-token"), {"username": "responsable1", "password": "testpass123"}, format="json"
        )
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)

    def test_token_login_invalid_credentials_are_generic(self):
        response = self._login(password="badpass")
        empty_email = self._login(email="")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data["success"])
        self.assertIn("error", response.data)
        self.assertEqual(empty_email.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(empty_email.data["error"]["message"], response.data["error"]["message"])

    def test_token_login_prefers_linked_persona_email(self):
        persona = Persona.objects.create(
            usuario=self.user,
            rut="11111111-1",
            nombres="Ana",
            apellidos="Rojas",
            fecha_nacimiento="1990-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Direccion",
            telefono="123",
            email="persona@scouts.cl",
        )

        self.user.refresh_from_db()
        self.assertEqual(self.user.email, persona.email)
        self.assertEqual(self._login("PERSONA@SCOUTS.CL").status_code, status.HTTP_200_OK)
        self.assertEqual(self._login("resp1@scouts.cl").status_code, status.HTTP_401_UNAUTHORIZED)

    def test_token_login_rejects_inactive_and_ambiguous_email_generically(self):
        self.user.is_active = False
        self.user.save(update_fields=["is_active"])
        inactive = self._login()
        other = get_user_model().objects.create_user(username="other", email="resp1@scouts.cl", password="testpass123")
        self.user.is_active = True
        self.user.save(update_fields=["is_active"])
        ambiguous = self._login()

        self.assertEqual(inactive.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(ambiguous.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(inactive.data["error"]["message"], ambiguous.data["error"]["message"])
        self.assertIsNotNone(other.pk)

    def test_linked_persona_email_sync_does_not_overwrite_on_blank_or_conflict(self):
        persona = Persona.objects.create(
            usuario=self.user,
            rut="11111111-1",
            nombres="Ana",
            apellidos="Rojas",
            fecha_nacimiento="1990-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Direccion",
            telefono="123",
            email="original@scouts.cl",
        )
        persona.email = "UPDATED@SCOUTS.CL"
        persona.save()
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "updated@scouts.cl")

        persona.email = ""
        persona.save()
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "updated@scouts.cl")

        other = get_user_model().objects.create_user(username="other", email="conflict@scouts.cl", password="testpass123")
        persona.email = "conflict@scouts.cl"
        with self.assertRaises(ValidationError):
            persona.save()
        self.user.refresh_from_db()
        self.assertEqual(self.user.email, "updated@scouts.cl")
        self.assertIsNotNone(other.pk)

    def test_token_refresh_exitoso(self):
        login = self._login()
        refresh = login.data["data"]["refresh"]

        response = self.client.post(reverse("v1:auth-token-refresh"), {"refresh": refresh}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("access", response.data["data"])

    def test_me_requiere_auth(self):
        response = self.client.get(reverse("v1:auth-me"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data["success"])

    def test_me_devuelve_usuario(self):
        login = self._login()
        access = login.data["data"]["access"]

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")
        response = self.client.get(reverse("v1:auth-me"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["username"], "responsable1")
        self.assertIsNone(response.data["data"]["persona_nombre_completo"])

    def _assign_adult(self, *, certificate=False):
        persona = Persona.objects.create(
            usuario=self.user,
            rut="11111111-1",
            nombres="Ana",
            apellidos="Rojas",
            fecha_nacimiento="1990-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Direccion",
            telefono="123",
            email="resp1@scouts.cl",
        )
        adulto = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.GUIA,
            certificado_inhabilidades="certificado.pdf" if certificate else None,
            certificado_vigencia_hasta=date.today() + timedelta(days=30) if certificate else None,
        )
        zona = Zona.objects.create(nombre="Zona auth status")
        distrito = Distrito.objects.create(nombre="Distrito auth status", zona=zona)
        grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo auth status",
            distrito=distrito,
            zona=zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        rama = Rama.objects.create(
            nombre="Rama auth status",
            edad_minima=7,
            edad_maxima=11,
            nomenclatura_subgrupos="Patrullas",
        )
        unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad auth status")
        AdultoUnidadRol.objects.create(unidad=unidad, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)

    def test_token_y_me_informan_asignacion_pendiente_sin_certificado(self):
        self._assign_adult()

        login = self._login()
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        user_data = login.data["data"]["user"]
        self.assertEqual(user_data["persona_nombre_completo"], "Ana Rojas")
        self.assertEqual(user_data["access_status"], "OPERATIONAL_ACCESS_PENDING_CERTIFICATE")
        self.assertEqual(
            user_data["access_message"],
            "La habilitación operativa está pendiente de un certificado vigente.",
        )

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['data']['access']}")
        me = self.client.get(reverse("v1:auth-me"))
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["data"]["persona_nombre_completo"], "Ana Rojas")
        self.assertEqual(me.data["data"]["access_status"], "OPERATIONAL_ACCESS_PENDING_CERTIFICATE")

    def test_token_y_me_informan_adulto_operativo_habilitado(self):
        self._assign_adult(certificate=True)

        login = self._login()
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        self.assertEqual(login.data["data"]["user"]["access_status"], "ACTIVE")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['data']['access']}")
        me = self.client.get(reverse("v1:auth-me"))
        self.assertEqual(me.data["data"]["access_status"], "ACTIVE")

    def test_token_y_me_informan_cuenta_sin_asignacion_operativa(self):
        login = self._login()
        self.assertEqual(login.status_code, status.HTTP_200_OK)
        self.assertEqual(login.data["data"]["user"]["access_status"], "NO_OPERATIONAL_ASSIGNMENT")

        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['data']['access']}")
        me = self.client.get(reverse("v1:auth-me"))
        self.assertEqual(me.data["data"]["access_status"], "NO_OPERATIONAL_ASSIGNMENT")

    def test_logout_blacklistea_refresh(self):
        login = self._login()
        refresh = login.data["data"]["refresh"]

        logout_response = self.client.post(reverse("v1:auth-logout"), {"refresh": refresh}, format="json")
        self.assertEqual(logout_response.status_code, status.HTTP_200_OK)
        self.assertTrue(logout_response.data["success"])

        refresh_response = self.client.post(
            reverse("v1:auth-token-refresh"),
            {"refresh": refresh},
            format="json",
        )
        self.assertEqual(refresh_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(refresh_response.data["success"])

class CatalogosApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="cataloguser",
            password="testpass123",
            email="catalog@scouts.cl",
        )

        self.zona_metropolitana, _ = Zona.objects.get_or_create(nombre="Zona Metropolitana")
        self.zona_norte, _ = Zona.objects.get_or_create(nombre="Zona Norte Test")

        self.distrito_santiago, _ = Distrito.objects.get_or_create(
            nombre="Distrito Santiago",
            zona=self.zona_metropolitana,
        )
        self.distrito_huelen, _ = Distrito.objects.get_or_create(
            nombre="Distrito Huelen",
            zona=self.zona_metropolitana,
        )
        self.distrito_arica, _ = Distrito.objects.get_or_create(
            nombre="Distrito Arica Test",
            zona=self.zona_norte,
        )

        Rama.objects.update_or_create(
            nombre="Manada",
            defaults={
                "edad_minima": 7,
                "edad_maxima": 11,
                "composicion_permitida": ComposicionPermitida.MIXTA,
                "nomenclatura_subgrupos": "Seisenas",
                "activa": True,
            },
        )
        Rama.objects.update_or_create(
            nombre="Rama Inactiva",
            defaults={
                "edad_minima": 21,
                "edad_maxima": 25,
                "composicion_permitida": ComposicionPermitida.MIXTA,
                "nomenclatura_subgrupos": "Equipos",
                "activa": False,
            },
        )

    def _authenticate(self):
        login = self.client.post(
            reverse("v1:auth-token"),
            {"email": "catalog@scouts.cl", "password": "testpass123"},
            format="json",
        )
        access = login.data["data"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

    def test_catalogos_requiere_autenticacion(self):
        response = self.client.get(reverse("v1:catalogos-zonas"))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data["success"])

    def test_zonas_lista_con_formato_estandar_y_meta(self):
        self._authenticate()
        response = self.client.get(reverse("v1:catalogos-zonas"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertIn("data", response.data)
        self.assertIn("meta", response.data)
        self.assertGreaterEqual(response.data["meta"]["count"], 2)

    def test_distritos_filtra_por_zona(self):
        self._authenticate()
        response = self.client.get(
            reverse("v1:catalogos-distritos"),
            {"zona_id": self.zona_metropolitana.id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        nombres = {item["nombre"] for item in response.data["data"]}
        self.assertEqual(nombres, {"Distrito Santiago", "Distrito Huelen"})

    def test_ramas_filtra_activa_true(self):
        self._authenticate()
        response = self.client.get(reverse("v1:catalogos-ramas"), {"activa": "true"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(len(response.data["data"]), 1)
        self.assertEqual(response.data["data"][0]["nombre"], "Manada")

    def test_catalogos_busqueda_por_nombre(self):
        self._authenticate()
        response = self.client.get(reverse("v1:catalogos-zonas"), {"search": "metro"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(len(response.data["data"]), 1)
        self.assertEqual(response.data["data"][0]["nombre"], "Zona Metropolitana")


class GrupoScoutApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="grupouser",
            password="testpass123",
            email="grupos@scouts.cl",
            is_staff=True,
        )
        Persona.objects.create(
            usuario=self.user,
            rut="11.111.110-7",
            nombres="Grupo",
            apellidos="Tester",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="123",
            email="grupos@scouts.cl",
        )
        self.zona_centro, _ = Zona.objects.get_or_create(nombre="Zona Centro API")
        self.zona_sur, _ = Zona.objects.get_or_create(nombre="Zona Sur API")
        self.distrito_centro, _ = Distrito.objects.get_or_create(nombre="Distrito Centro API", zona=self.zona_centro)
        self.distrito_sur, _ = Distrito.objects.get_or_create(nombre="Distrito Sur API", zona=self.zona_sur)

    def _authenticate(self):
        login = self.client.post(
            reverse("v1:auth-token"),
            {"email": "grupos@scouts.cl", "password": "testpass123"},
            format="json",
        )
        access = login.data["data"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

    def _grupo_payload(self, **kwargs):
        payload = {
            "nombre_oficial": "Grupo Scout API",
            "zona": self.zona_centro.id,
            "distrito": self.distrito_centro.id,
            "tipo_grupo": TipoGrupo.PLURICONFESIONAL,
            "religion": "",
            "estado_vigencia": "ACTIVO",
            "direccion": "Calle Principal 123",
            "comuna": "Santiago",
            "referencia": "Frente a plaza",
            "logo": "https://cdn.scouts.cl/logos/grupo-api.png",
        }
        payload.update(kwargs)
        return payload

    def _grupo_model_kwargs(self, **kwargs):
        payload = self._grupo_payload(**kwargs)
        payload["zona"] = Zona.objects.get(pk=payload["zona"])
        payload["distrito"] = Distrito.objects.get(pk=payload["distrito"])
        return payload

    def test_grupos_requiere_autenticacion(self):
        response = self.client.get(reverse("v1:grupos-list"))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data["success"])

    def test_grupo_create_exitoso(self):
        self._authenticate()
        response = self.client.post(reverse("v1:grupos-list"), self._grupo_payload(), format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["nombre_oficial"], "Grupo Scout API")

    def test_grupo_create_falla_por_distrito_fuera_de_zona(self):
        self._authenticate()
        payload = self._grupo_payload(distrito=self.distrito_sur.id)
        response = self.client.post(reverse("v1:grupos-list"), payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertIn("distrito", str(response.data["error"]["details"]).lower())

    def test_grupo_create_confesional_sin_religion(self):
        self._authenticate()
        payload = self._grupo_payload(tipo_grupo=TipoGrupo.CONFESIONAL, religion="")
        response = self.client.post(reverse("v1:grupos-list"), payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertIn("religion", str(response.data["error"]["details"]).lower())

    def test_grupo_patch_actualiza_logo(self):
        self._authenticate()
        grupo = GrupoScout.objects.create(**self._grupo_model_kwargs(nombre_oficial="Grupo Patch API"))

        response = self.client.patch(
            reverse("v1:grupos-detail", kwargs={"pk": grupo.id}),
            {"logo": "/srv/scouts/logos/grupo-patch.png"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["logo"], "/srv/scouts/logos/grupo-patch.png")

    def test_grupos_lista_filtra_por_zona_y_search(self):
        self._authenticate()
        GrupoScout.objects.create(**self._grupo_model_kwargs(nombre_oficial="Grupo Centro", logo=""))
        GrupoScout.objects.create(
            **self._grupo_model_kwargs(
                nombre_oficial="Grupo Sur",
                zona=self.zona_sur.id,
                distrito=self.distrito_sur.id,
                logo="",
            )
        )

        response = self.client.get(reverse("v1:grupos-list"), {"zona_id": self.zona_centro.id, "search": "Centro"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(len(response.data["data"]), 1)
        self.assertEqual(response.data["data"][0]["nombre_oficial"], "Grupo Centro")
        self.assertIn("total_beneficiarios_activos", response.data["data"][0])
        self.assertIn("total_adultos_activos", response.data["data"][0])

    def test_grupo_calcular_minimo(self):
        self._authenticate()
        rama, _ = Rama.objects.get_or_create(
            nombre="Manada API",
            defaults={
                "edad_minima": 7,
                "edad_maxima": 11,
                "composicion_permitida": ComposicionPermitida.MIXTA,
                "nomenclatura_subgrupos": "Seisenas",
                "activa": True,
            },
        )
        grupo = GrupoScout.objects.create(**self._grupo_model_kwargs(nombre_oficial="Grupo Minimo API", logo=""))
        unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad API")

        persona_b = Persona.objects.create(
            rut="44444444-4",
            nombres="Ben",
            apellidos="Scout",
            fecha_nacimiento="2014-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="123",
            email="ben@scouts.cl",
        )
        Beneficiario.objects.create(persona=persona_b, rama_actual=rama, unidad=unidad, fecha_ingreso="2024-01-01")

        persona_a = Persona.objects.create(
            rut="55555555-5",
            nombres="Adulto",
            apellidos="Scout",
            fecha_nacimiento="1985-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="123",
            email="adulto@scouts.cl",
        )
        adulto = Adulto.objects.create(
            persona=persona_a,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=unidad, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)

        response = self.client.post(reverse("v1:grupos-calcular-minimo", kwargs={"pk": grupo.id}), {}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["minimo_miembros_calculado"], 2)
        self.assertEqual(response.data["data"]["estado_vigencia"], "OBSERVACION")


class PersonasUnidadesApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.media_root = tempfile.mkdtemp()
        self.override_media = override_settings(MEDIA_ROOT=self.media_root)
        self.override_media.enable()
        self.addCleanup(self.override_media.disable)
        self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)

        self.user = get_user_model().objects.create_user(
            username="stage4user",
            password="testpass123",
            email="stage4@scouts.cl",
            is_staff=True,
        )
        Persona.objects.create(
            usuario=self.user,
            rut="11.111.112-3",
            nombres="Stage4",
            apellidos="Tester",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="123",
            email="stage4@scouts.cl",
        )
        self.zona, _ = Zona.objects.get_or_create(nombre="Zona Stage 4")
        self.distrito, _ = Distrito.objects.get_or_create(nombre="Distrito Stage 4", zona=self.zona)
        self.rama, _ = Rama.objects.get_or_create(
            nombre="Tropa Stage 4",
            defaults={
                "edad_minima": 11,
                "edad_maxima": 15,
                "composicion_permitida": ComposicionPermitida.SOLO_HOMBRES,
                "nomenclatura_subgrupos": "Patrullas",
                "activa": True,
            },
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo Stage 4",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Dir 123",
            comuna="Santiago",
            logo="",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad Stage 4")

    def _authenticate(self):
        login = self.client.post(
            reverse("v1:auth-token"),
            {"email": "stage4@scouts.cl", "password": "testpass123"},
            format="json",
        )
        access = login.data["data"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

    def _persona_payload(self, **kwargs):
        payload = {
            "rut": "12.345.678-5",
            "nombres": "Persona",
            "apellidos": "Stage4",
            "fecha_nacimiento": "2000-01-01",
            "sexo": SexoPersona.MASCULINO,
            "direccion": "Calle 100",
            "telefono": "+56911111111",
            "email": "persona.stage4@scouts.cl",
            "estado": "ACTIVO",
        }
        payload.update(kwargs)
        return payload

    def _create_persona_fixture(self, **kwargs):
        return Persona.objects.create(**self._persona_payload(**kwargs))

    def _create_beneficiario_fixture(self, persona, *, fecha_ingreso="2024-01-01"):
        return Beneficiario.objects.create(
            persona=persona,
            rama_actual=self.rama,
            unidad=self.unidad,
            fecha_ingreso=fecha_ingreso,
        )

    def test_beneficiarios_estado_filtra_activo_propio_y_permite_inactivos(self):
        activo_persona_inactiva = self._create_persona_fixture(
            rut="20.000.026-8", nombres="Activo", apellidos="PersonaInactiva",
            estado=EstadoPersona.INACTIVO, email="beneficiario-activo@example.test",
        )
        activo = self._create_beneficiario_fixture(activo_persona_inactiva)
        inactivo_persona_activa = self._create_persona_fixture(
            rut="20.000.027-6", nombres="Inactivo", apellidos="PersonaActiva",
            estado=EstadoPersona.ACTIVO, email="beneficiario-inactivo@example.test",
        )
        inactivo = self._create_beneficiario_fixture(inactivo_persona_activa)
        inactivo.activo = False
        inactivo.save(update_fields=["activo"])

        self._authenticate()

        activos = self.client.get(reverse("v1:beneficiarios-list"), {"estado": "ACTIVO"})
        inactivos = self.client.get(reverse("v1:beneficiarios-list"), {"estado": "INACTIVO"})
        todos = self.client.get(reverse("v1:beneficiarios-list"))

        self.assertEqual(activos.status_code, status.HTTP_200_OK)
        self.assertEqual(inactivos.status_code, status.HTTP_200_OK)
        self.assertEqual(todos.status_code, status.HTTP_200_OK)
        self.assertIn(activo.id, {item["id"] for item in activos.data["data"]})
        self.assertNotIn(inactivo.id, {item["id"] for item in activos.data["data"]})
        self.assertEqual({item["id"] for item in inactivos.data["data"]}, {inactivo.id})
        self.assertTrue({activo.id, inactivo.id}.issubset({item["id"] for item in todos.data["data"]}))

    def _foto_png(self, name="foto.png"):
        image = Image.new("RGB", (1, 1), color="white")
        buffer = BytesIO()
        image.save(buffer, format="PNG")
        png_bytes = buffer.getvalue()
        return SimpleUploadedFile(name, png_bytes, content_type="image/png")

    def _certificado_pdf(self, name="certificado.pdf"):
        buffer = BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        writer.write(buffer)
        return SimpleUploadedFile(name, buffer.getvalue(), content_type="application/pdf")

    def _create_alta_actor(
        self,
        *,
        username,
        rut,
        estado=EstadoPersona.ACTIVO,
        certificado_dias=30,
        rol=None,
        responsable_grupo=False,
    ):
        user = get_user_model().objects.create_user(
            username=username,
            email=f"{username}@scouts.cl",
            password="testpass123",
        )
        persona = Persona.objects.create(
            usuario=user,
            rut=rut,
            nombres=username,
            apellidos="Alta",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Direccion",
            telefono="123",
            email=f"{username}@scouts.cl",
            estado=estado,
        )
        adulto = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades=self._certificado_pdf(f"{username}.pdf"),
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=certificado_dias),
        )
        if rol:
            AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=rol)
        if responsable_grupo:
            ConsejoGrupo.objects.update_or_create(
                grupo=self.grupo,
                defaults={"responsable_grupo": adulto},
            )
        return user

    def _alta_options_ids(self):
        response = self.client.get(reverse("v1:unidades-opciones-altas-beneficiario"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return {item["id"] for item in response.data["data"]}

    def test_personas_y_unidades_requieren_autenticacion(self):
        personas_response = self.client.get(reverse("v1:personas-list"))
        unidades_response = self.client.get(reverse("v1:unidades-list"))

        self.assertEqual(personas_response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(unidades_response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_debug_sirve_solo_fotos_publicas_y_no_certificados(self):
        response = self.client.get("/media/certificados_inhabilidades/test.pdf")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_validar_rut_normaliza_y_confirma(self):
        self._authenticate()

        response = self.client.post(reverse("v1:personas-validar-rut"), {"rut": "12.345.678-5"}, format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["rut"], "12345678-5")
        self.assertTrue(response.data["data"]["valido"])

    def test_persona_create_y_patch(self):
        self._authenticate()

        create_response = self.client.post(reverse("v1:personas-list"), self._persona_payload(), format="json")
        self.assertEqual(create_response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_persona_create_con_foto(self):
        self._authenticate()
        payload = self._persona_payload(foto=self._foto_png())

        response = self.client.post(reverse("v1:personas-list"), payload, format="multipart")

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_persona_patch_actualiza_foto(self):
        self._authenticate()
        persona_id = self._create_persona_fixture().id

        response = self.client.patch(
            reverse("v1:personas-detail", kwargs={"pk": persona_id}),
            {"foto": self._foto_png("foto-actualizada.png")},
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn("foto", response.data["data"])
        self.assertTrue(response.data["data"]["foto_disponible"])

    def test_persona_foto_rechaza_extension_no_permitida(self):
        self._authenticate()
        archivo = SimpleUploadedFile("foto.txt", b"no-es-imagen", content_type="text/plain")
        payload = self._persona_payload(foto=archivo)

        response = self.client.post(reverse("v1:personas-list"), payload, format="multipart")

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_adulto_create_falla_si_certificado_vencido(self):
        self._authenticate()
        persona_id = self._create_persona_fixture(rut="11.111.111-1", email="adulto.stage4@scouts.cl").id

        response = self.client.post(
            reverse("v1:adultos-list"),
            {
                "persona": persona_id,
                "rol_principal": RolAdulto.DIRIGENTE,
                "certificado_inhabilidades": self._certificado_pdf(),
                "certificado_vigencia_hasta": str(timezone.localdate() - timezone.timedelta(days=1)),
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertIn("certificado_vigencia_hasta", str(response.data["error"]["details"]))

    def test_adultos_lista_expone_display_y_filtra_por_guiadora(self):
        self._authenticate()
        guiadora = Adulto.objects.create(
            persona=Persona.objects.create(**self._persona_payload(rut="44.444.444-4", email="guiadora@example.test", sexo=SexoPersona.FEMENINO)),
            rol_principal=RolAdulto.GUIA,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        Adulto.objects.create(
            persona=Persona.objects.create(**self._persona_payload(rut="55.555.555-5", email="dirigente@example.test")),
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )

        response = self.client.get(reverse("v1:adultos-list"), {"rol_principal": RolAdulto.GUIA})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data["data"]], [guiadora.id])
        self.assertEqual(response.data["data"][0]["rol_principal"], "GUIADORA")
        self.assertEqual(response.data["data"][0]["rol_principal_display"], "Guiadora")

    def test_listados_de_perfiles_incluyen_card_meta_solo_con_opt_in(self):
        self._authenticate()
        persona = self._create_persona_fixture(
            rut="66.666.667-4", email="card-meta@example.test", foto=self._foto_png()
        )
        adulto = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/card-meta.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        beneficiario = self._create_beneficiario_fixture(persona)
        apoderado = Apoderado.objects.create(persona=persona)

        for route, profile_id in (
            ("v1:adultos-list", adulto.id),
            ("v1:beneficiarios-list", beneficiario.id),
            ("v1:apoderados-list", apoderado.id),
        ):
            default_response = self.client.get(reverse(route))
            self.assertEqual(default_response.status_code, status.HTTP_200_OK)
            self.assertNotIn("cards", default_response.data.get("meta", {}))

            response = self.client.get(reverse(route), {"include_card_meta": "true"})
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(
                response.data["meta"]["cards"][str(profile_id)],
                {"foto_disponible": True, "can_download_photo": True},
            )

        photo_response = self.client.get(reverse("v1:personas-foto", kwargs={"pk": persona.id}))
        self.assertEqual(photo_response.status_code, status.HTTP_200_OK)

    def test_card_meta_deniega_foto_sin_revelar_existencia_y_coincide_con_endpoint(self):
        actor = self._create_alta_actor(
            username="card-reader",
            rut="66.666.668-2",
            rol=RolAdultoUnidad.COLABORADOR,
        )
        self.client.credentials()
        login = self.client.post(
            reverse("v1:auth-token"),
            {"email": "card-reader@scouts.cl", "password": "testpass123"},
            format="json",
        )
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['data']['access']}")
        target_persona = self._create_persona_fixture(
            rut="66.666.669-0", email="card-target@example.test", foto=self._foto_png()
        )
        target = self._create_beneficiario_fixture(target_persona)

        response = self.client.get(reverse("v1:beneficiarios-list"), {"include_card_meta": "true"})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["meta"]["cards"][str(target.id)],
            {"foto_disponible": False, "can_download_photo": False},
        )
        photo_response = self.client.get(reverse("v1:personas-foto", kwargs={"pk": target_persona.id}))
        self.assertEqual(photo_response.status_code, status.HTTP_403_FORBIDDEN)

    def test_card_meta_beneficiarios_respeta_rol_certificado_y_unidad_activa(self):
        target_persona = self._create_persona_fixture(
            rut="66.666.670-4", email="card-scope-target@example.test", foto=self._foto_png()
        )
        target = self._create_beneficiario_fixture(target_persona)

        for index, role in enumerate((RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)):
            actor = self._create_alta_actor(
                username=f"card-scope-{index}",
                rut=f"66.666.67{index}-0",
                rol=role,
            )
            self.client.force_authenticate(actor)
            response = self.client.get(reverse("v1:beneficiarios-list"), {"include_card_meta": "true"})
            self.assertEqual(response.status_code, status.HTTP_200_OK)
            self.assertEqual(
                response.data["meta"]["cards"][str(target.id)],
                {"foto_disponible": True, "can_download_photo": True},
            )

        collaborator = self._create_alta_actor(
            username="card-scope-collaborator",
            rut="66.666.673-8",
            rol=RolAdultoUnidad.COLABORADOR,
        )
        self.client.force_authenticate(collaborator)
        response = self.client.get(reverse("v1:beneficiarios-list"), {"include_card_meta": "true"})
        self.assertEqual(
            response.data["meta"]["cards"][str(target.id)],
            {"foto_disponible": False, "can_download_photo": False},
        )

        expired = self._create_alta_actor(
            username="card-scope-expired",
            rut="66.666.674-6",
            certificado_dias=-1,
            rol=RolAdultoUnidad.ASISTENTE,
        )
        from api.v1.personas.card_meta import card_meta_for_page

        cards = card_meta_for_page(user=expired, page=[target])
        self.assertEqual(
            cards[str(target.id)],
            {"foto_disponible": False, "can_download_photo": False},
        )

    def test_card_meta_no_concede_foto_en_unidad_ajena_o_inactiva(self):
        from api.v1.personas.card_meta import card_meta_for_page

        actor = self._create_alta_actor(
            username="card-scope-local", rut="66.666.675-4", rol=RolAdultoUnidad.ASISTENTE
        )
        unidad_ajena = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad ajena card")
        unidad_inactiva = Unidad.objects.create(
            grupo=self.grupo,
            rama=self.rama,
            nombre="Unidad inactiva card",
            estado=EstadoUnidad.INACTIVA,
        )
        personas = [
            self._create_persona_fixture(
                rut=f"66.666.67{index}-0", email=f"card-unit-{index}@example.test", foto=self._foto_png()
            )
            for index in (6, 7)
        ]
        foreign = Beneficiario.objects.create(
            persona=personas[0], rama_actual=self.rama, unidad=unidad_ajena, fecha_ingreso="2024-01-01"
        )
        inactive = Beneficiario.objects.create(
            persona=personas[1], rama_actual=self.rama, unidad=unidad_inactiva, fecha_ingreso="2024-01-01"
        )

        cards = card_meta_for_page(user=actor, page=[foreign, inactive])

        self.assertEqual(cards[str(foreign.id)], {"foto_disponible": False, "can_download_photo": False})
        self.assertEqual(cards[str(inactive.id)], {"foto_disponible": False, "can_download_photo": False})

    def test_card_meta_mantiene_paridad_para_adulto_y_apoderado(self):
        from api.v1.personas.card_meta import card_meta_for_page

        own_user = self._create_alta_actor(
            username="card-own-profile", rut="66.666.676-2", rol=RolAdultoUnidad.ASISTENTE
        )
        own_adulto = own_user.persona.adulto
        own_apoderado = Apoderado.objects.create(persona=own_user.persona)
        own_cards = card_meta_for_page(user=own_user, page=[own_adulto, own_apoderado])
        self.assertEqual(
            own_cards[str(own_adulto.id)], {"foto_disponible": False, "can_download_photo": True}
        )
        self.assertEqual(
            own_cards[str(own_apoderado.id)], {"foto_disponible": False, "can_download_photo": True}
        )

        representative = self._create_alta_actor(
            username="card-representative",
            rut="66.666.677-0",
            rol=RolAdultoUnidad.COLABORADOR,
            responsable_grupo=True,
        )
        adult_persona = self._create_persona_fixture(
            rut="66.666.678-9", email="card-adult-target@example.test"
        )
        adult = Adulto.objects.create(
            persona=adult_persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/card-adult-target.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            adulto=adult, unidad=self.unidad, rol=RolAdultoUnidad.COLABORADOR
        )
        guardian_persona = self._create_persona_fixture(
            rut="66.666.679-7", email="card-guardian-target@example.test"
        )
        guardian = Apoderado.objects.create(persona=guardian_persona)
        beneficiary = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="66.666.680-8", email="card-related-beneficiary@example.test")
        )
        ApoderadoBeneficiario.objects.create(
            apoderado=guardian,
            beneficiario=beneficiary,
            parentesco=Parentesco.MADRE,
        )
        representative_cards = card_meta_for_page(user=representative, page=[adult, guardian])
        self.assertTrue(representative_cards[str(adult.id)]["can_download_photo"])
        self.assertFalse(representative_cards[str(guardian.id)]["can_download_photo"])

        # A group representative retains media access to beneficiaries, but a
        # beneficiary relation must not grant access to the guardian Persona.
        beneficiary_cards = card_meta_for_page(user=representative, page=[beneficiary])
        self.assertTrue(beneficiary_cards[str(beneficiary.id)]["can_download_photo"])

    def test_card_meta_se_limita_a_la_pagina_actual(self):
        self._authenticate()
        adultos = []
        for index in range(21):
            persona = self._create_persona_fixture(
                rut=f"7000000{index}-0", email=f"card-page-{index}@example.test"
            )
            adultos.append(
                Adulto.objects.create(
                    persona=persona,
                    rol_principal=RolAdulto.DIRIGENTE,
                    certificado_inhabilidades="certificados/card-page.pdf",
                    certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
                )
            )

        first_page = self.client.get(reverse("v1:adultos-list"), {"include_card_meta": "true"})
        second_page = self.client.get(
            reverse("v1:adultos-list"), {"include_card_meta": "true", "page": 2}
        )

        self.assertEqual(first_page.status_code, status.HTTP_200_OK)
        self.assertEqual(second_page.status_code, status.HTTP_200_OK)
        self.assertEqual(len(first_page.data["meta"]["cards"]), 20)
        self.assertEqual(len(second_page.data["meta"]["cards"]), 1)
        self.assertEqual(
            set(first_page.data["meta"]["cards"]) | set(second_page.data["meta"]["cards"]),
            {str(adulto.id) for adulto in adultos},
        )

    def test_apoderado_beneficiario_valida_fecha_autorizacion(self):
        self._authenticate()

        beneficiario = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="22.222.222-2", email="benef.stage4@scouts.cl")
        )
        apoderado = Apoderado.objects.create(
            persona=self._create_persona_fixture(
                rut="33.333.333-3", email="apod.stage4@scouts.cl", sexo=SexoPersona.FEMENINO,
                fecha_nacimiento="1980-01-01",
            )
        )

        response = self.client.post(
            reverse("v1:apoderados-beneficiarios-list"),
            {
                "apoderado": apoderado.id,
                "beneficiario": beneficiario.id,
                "parentesco": Parentesco.MADRE,
                "autoriza_salidas_terreno": True,
                "fecha_autorizacion": None,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertIn("fecha_autorizacion", str(response.data["error"]["details"]))

    def test_areas_desarrollo_lista_catalogo_base(self):
        self._authenticate()

        response = self.client.get(reverse("v1:areas-desarrollo-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        codigos = {item["codigo"] for item in response.data["data"]}
        self.assertEqual(
            codigos,
            {"CORPORALIDAD", "CREATIVIDAD", "CARACTER", "AFECTIVIDAD", "SOCIABILIDAD", "ESPIRITUALIDAD"},
        )

    def test_progresion_create_y_filtra_por_beneficiario_area_y_tipo(self):
        self._authenticate()
        beneficiario_id = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="99.999.999-9", email="progresion.stage4@scouts.cl")
        ).id
        area = AreaDesarrollo.objects.get(codigo="CREATIVIDAD")

        create_response = self.client.post(
            reverse("v1:progresiones-list"),
            {
                "beneficiario": beneficiario_id,
                "fecha": str(timezone.localdate()),
                "tipo": TipoRegistroProgresion.DURANTE_CICLO,
                "texto": "Participa proponiendo soluciones nuevas.",
                "areas": [area.id],
                "confirmar_sin_ciclo": True,
            },
            format="json",
        )

        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(create_response.data["data"]["areas"][0]["codigo"], "CREATIVIDAD")
        self.assertIsNone(create_response.data["data"]["ciclo_resumen"])

        list_response = self.client.get(
            reverse("v1:progresiones-list"),
            {"beneficiario_id": beneficiario_id, "area_id": area.id, "tipo": TipoRegistroProgresion.DURANTE_CICLO},
        )
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(list_response.data["data"]), 1)

    def test_progresion_expone_resumen_de_ciclo_en_listado_detalle_y_beneficiario(self):
        self._authenticate()
        beneficiario = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="12.000.005-7", email="progresion-ciclo.stage4@scouts.cl")
        )
        ciclo = CicloTrabajo.objects.create(
            unidad=self.unidad,
            creado_por=self.user,
            fecha_inicio="2026-01-01",
            fecha_termino="2026-06-30",
            enfasis="Vida al aire libre",
        )
        area = AreaDesarrollo.objects.get(codigo="CREATIVIDAD")

        create_response = self.client.post(
            reverse("v1:progresiones-list"),
            {
                "beneficiario": beneficiario.id,
                "fecha": "2026-01-15",
                "tipo": TipoRegistroProgresion.INICIO_CICLO,
                "texto": "Comienza el ciclo.",
                "areas": [area.id],
            },
            format="json",
        )

        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        expected = {
            "id": ciclo.id,
            "enfasis": "Vida al aire libre",
            "fecha_inicio": "2026-01-01",
            "fecha_termino": "2026-06-30",
        }
        registro_id = create_response.data["data"]["id"]
        self.assertEqual(create_response.data["data"]["ciclo_resumen"], expected)

        list_response = self.client.get(reverse("v1:progresiones-list"), {"beneficiario_id": beneficiario.id})
        self.assertEqual(list_response.status_code, status.HTTP_200_OK)
        self.assertEqual(list_response.data["data"][0]["ciclo_resumen"], expected)

        detail_response = self.client.get(reverse("v1:progresiones-detail", kwargs={"pk": registro_id}))
        self.assertEqual(detail_response.status_code, status.HTTP_200_OK)
        self.assertEqual(detail_response.data["data"]["ciclo_resumen"], expected)

        beneficiario_response = self.client.get(
            reverse("v1:beneficiarios-detail", kwargs={"pk": beneficiario.id})
        )
        self.assertEqual(beneficiario_response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            beneficiario_response.data["data"]["registros_progresion_recientes"][0]["ciclo_resumen"],
            expected,
        )

    def test_progresion_requiere_area_y_no_permite_fecha_futura(self):
        self._authenticate()
        beneficiario_id = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="10.000.005-9", email="progresion-error.stage4@scouts.cl")
        ).id

        sin_area_response = self.client.post(
            reverse("v1:progresiones-list"),
            {
                "beneficiario": beneficiario_id,
                "fecha": str(timezone.localdate()),
                "tipo": TipoRegistroProgresion.INICIO_CICLO,
                "texto": "Inicio de ciclo.",
                "areas": [],
            },
            format="json",
        )
        self.assertEqual(sin_area_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("areas", str(sin_area_response.data["error"]["details"]))

        area = AreaDesarrollo.objects.get(codigo="CARACTER")
        fecha_futura_response = self.client.post(
            reverse("v1:progresiones-list"),
            {
                "beneficiario": beneficiario_id,
                "fecha": str(timezone.localdate() + timezone.timedelta(days=1)),
                "tipo": TipoRegistroProgresion.INICIO_CICLO,
                "texto": "Inicio de ciclo.",
                "areas": [area.id],
            },
            format="json",
        )
        self.assertEqual(fecha_futura_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("fecha", str(fecha_futura_response.data["error"]["details"]))

    def test_progresiones_page_size_tres_y_navegacion_conservan_el_envelope(self):
        self._authenticate()
        beneficiario = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="10.000.006-7", email="progresion-page@scouts.cl")
        )
        area = AreaDesarrollo.objects.get(codigo="CARACTER")
        registros = []
        for days_ago in range(7):
            registro = RegistroProgresionScout.objects.create(
                beneficiario=beneficiario,
                fecha=timezone.localdate() - timezone.timedelta(days=days_ago),
                tipo=TipoRegistroProgresion.DURANTE_CICLO,
                texto=f"Registro {days_ago}",
            )
            registro.areas.add(area)
            registros.append(registro)

        first = self.client.get(
            reverse("v1:progresiones-list"),
            {"beneficiario_id": beneficiario.id, "page": 1, "page_size": 3},
        )
        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(len(first.data["data"]), 3)
        self.assertEqual(first.data["meta"]["count"], 7)
        self.assertIsNone(first.data["meta"]["previous"])
        self.assertIsNotNone(first.data["meta"]["next"])
        self.assertEqual(
            [item["id"] for item in first.data["data"]],
            [registro.id for registro in registros[:3]],
        )

        second = self.client.get(first.data["meta"]["next"])
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(len(second.data["data"]), 3)
        self.assertIsNotNone(second.data["meta"]["previous"])
        self.assertEqual(
            [item["id"] for item in second.data["data"]],
            [registro.id for registro in registros[3:6]],
        )

    def test_progresiones_page_size_invalido_se_rechaza_y_excesivo_se_acota(self):
        self._authenticate()
        invalid = self.client.get(
            reverse("v1:progresiones-list"), {"page_size": "0"}
        )
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(invalid.data["success"])
        self.assertIn("page_size", invalid.data["error"]["details"])

        malformed = self.client.get(
            reverse("v1:progresiones-list"), {"page_size": "nope"}
        )
        self.assertEqual(malformed.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("page_size", malformed.data["error"]["details"])

        beneficiario = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="10.000.007-5", email="progresion-limit@scouts.cl")
        )
        area = AreaDesarrollo.objects.get(codigo="CARACTER")
        for index in range(101):
            registro = RegistroProgresionScout.objects.create(
                beneficiario=beneficiario,
                fecha=timezone.localdate(),
                tipo=TipoRegistroProgresion.DURANTE_CICLO,
                texto=f"Registro limite {index}",
            )
            registro.areas.add(area)

        too_large = self.client.get(
            reverse("v1:progresiones-list"),
            {"beneficiario_id": beneficiario.id, "page_size": "100000"},
        )
        self.assertEqual(too_large.status_code, status.HTTP_200_OK)
        self.assertEqual(too_large.data["meta"]["count"], 101)
        self.assertEqual(len(too_large.data["data"]), 100)

    def test_unidades_adulto_rol_no_se_restringe_por_sexo(self):
        self._authenticate()

        persona_id = self._create_persona_fixture(
            rut="44.444.444-4", email="adulta.stage4@scouts.cl", sexo=SexoPersona.FEMENINO,
        ).id

        adulto_response = self.client.post(
            reverse("v1:adultos-list"),
            {
                "persona": persona_id,
                "rol_principal": RolAdulto.GUIA,
                "certificado_inhabilidades": self._certificado_pdf(),
                "certificado_vigencia_hasta": str(timezone.localdate() + timezone.timedelta(days=30)),
            },
            format="multipart",
        )
        adulto_id = adulto_response.data["data"]["id"]

        response = self.client.post(
            reverse("v1:unidades-adultos-roles-list"),
            {
                "unidad": self.unidad.id,
                "adulto": adulto_id,
                "rol": RolAdultoUnidad.ASISTENTE,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["success"])

    def test_subgrupo_y_miembro_crud_base(self):
        self._authenticate()

        beneficiario_id = self._create_beneficiario_fixture(
            self._create_persona_fixture(rut="55.555.555-5", email="subgrupo.stage4@scouts.cl")
        ).id

        subgrupo_response = self.client.post(
            reverse("v1:subgrupos-list"),
            {"nombre": "Patrulla Roja", "unidad": self.unidad.id},
            format="json",
        )
        self.assertEqual(subgrupo_response.status_code, status.HTTP_201_CREATED)
        subgrupo_id = subgrupo_response.data["data"]["id"]

        miembro_response = self.client.post(
            reverse("v1:subgrupos-miembros-list"),
            {"subgrupo": subgrupo_id, "beneficiario": beneficiario_id},
            format="json",
        )
        self.assertEqual(miembro_response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(miembro_response.data["success"])

        lider_response = self.client.patch(
            reverse("v1:subgrupos-detail", args=[subgrupo_id]),
            {"lider_juvenil": beneficiario_id},
            format="json",
        )
        self.assertEqual(lider_response.status_code, status.HTTP_200_OK)

        listado_response = self.client.get(reverse("v1:subgrupos-miembros-list"), {"subgrupo_id": subgrupo_id})
        self.assertEqual(listado_response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(listado_response.data["data"]), 1)
        self.assertEqual(listado_response.data["data"][0]["beneficiario"], beneficiario_id)

    def test_beneficiario_no_puede_crearse_como_adulto_dirigente(self):
        self._authenticate()

        persona_id = self._create_persona_fixture(
            rut="66.666.666-6", email="ben-dirigente@scouts.cl", fecha_nacimiento="2000-01-01",
        ).id
        self._create_beneficiario_fixture(Persona.objects.get(pk=persona_id))

        adulto_response = self.client.post(
            reverse("v1:adultos-list"),
            {
                "persona": persona_id,
                "rol_principal": RolAdulto.DIRIGENTE,
                "certificado_inhabilidades": self._certificado_pdf(),
                "certificado_vigencia_hasta": str(timezone.localdate() + timezone.timedelta(days=30)),
            },
            format="multipart",
        )

        self.assertEqual(adulto_response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("persona", str(adulto_response.data["error"]["details"]))

    def test_adulto_con_rol_apoderado_crea_apoderado_automaticamente(self):
        self._authenticate()

        persona_id = self._create_persona_fixture(
            rut="77.777.777-7", email="adulto-apoderado@scouts.cl", sexo=SexoPersona.FEMENINO,
        ).id

        adulto_response = self.client.post(
            reverse("v1:adultos-list"),
            {
                "persona": persona_id,
                "rol_principal": RolAdulto.APODERADO,
                "certificado_inhabilidades": self._certificado_pdf(),
                "certificado_vigencia_hasta": str(timezone.localdate() + timezone.timedelta(days=30)),
            },
            format="multipart",
        )

        self.assertEqual(adulto_response.status_code, status.HTTP_201_CREATED)

        apoderados_response = self.client.get(reverse("v1:apoderados-list"))
        self.assertEqual(apoderados_response.status_code, status.HTTP_200_OK)
        persona_ids = {item["persona"] for item in apoderados_response.data["data"]}
        self.assertIn(persona_id, persona_ids)

    def test_actualizar_adulto_a_rol_apoderado_lo_agrega_a_listado_apoderados(self):
        self._authenticate()

        persona_id = self._create_persona_fixture(
            rut="88.888.888-8", email="adulto-update-apoderado@scouts.cl",
        ).id

        adulto_response = self.client.post(
            reverse("v1:adultos-list"),
            {
                "persona": persona_id,
                "rol_principal": RolAdulto.DIRIGENTE,
                "certificado_inhabilidades": self._certificado_pdf(),
                "certificado_vigencia_hasta": str(timezone.localdate() + timezone.timedelta(days=30)),
            },
            format="multipart",
        )
        adulto_id = adulto_response.data["data"]["id"]

        patch_response = self.client.patch(
            reverse("v1:adultos-detail", kwargs={"pk": adulto_id}),
            {"rol_principal": RolAdulto.APODERADO},
            format="json",
        )
        self.assertEqual(patch_response.status_code, status.HTTP_200_OK)

        apoderados_response = self.client.get(reverse("v1:apoderados-list"))
        self.assertEqual(apoderados_response.status_code, status.HTTP_200_OK)
        persona_ids = {item["persona"] for item in apoderados_response.data["data"]}
        self.assertIn(persona_id, persona_ids)

    def _alta_payload(self, *, child_rut="22.222.222-2", guardian_rut="33.333.333-3", child_birth="2010-01-01"):
        return {
            "unidad": self.unidad.id,
            "beneficiario": {
                "rut": child_rut,
                "nombres": "Beneficiario",
                "apellidos": "Alta",
                "fecha_nacimiento": child_birth,
                "sexo": SexoPersona.MASCULINO,
                "direccion": "Direccion",
                "telefono": "123",
                "email": "beneficiario.alta@example.test",
                "fecha_ingreso": "2026-01-01",
            },
            "apoderado": {
                "rut": guardian_rut,
                "nombres": "Apoderado",
                "apellidos": "Alta",
                "fecha_nacimiento": "1980-01-01",
                "sexo": SexoPersona.FEMENINO,
                "direccion": "Direccion",
                "telefono": "456",
                "email": "apoderado.alta@example.test",
            },
            "parentesco": Parentesco.MADRE,
        }

    def test_alta_compuesta_crea_relacion_y_advierte_edad_fuera_de_rama(self):
        self._authenticate()
        response = self.client.post(
            reverse("v1:personas-alta-beneficiario"), self._alta_payload(), format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["data"]["rama_actual"], self.rama.id)
        self.assertEqual(response.data["meta"]["warnings"][0]["code"], "EDAD_FUERA_RAMA")
        self.assertEqual(Beneficiario.objects.count(), 1)
        self.assertEqual(Apoderado.objects.count(), 1)
        self.assertEqual(ApoderadoBeneficiario.objects.count(), 1)
        self.assertEqual(Beneficiario.objects.get().rama_actual_id, self.rama.id)
        self.assertIsNone(Persona.objects.get(rut="22222222-2").usuario_id)
        self.assertEqual(GrupoScout.objects.get(pk=self.grupo.pk).minimo_miembros_calculado, 1)

    def test_alta_compuesta_es_409_sin_revelar_rut_duplicado(self):
        self._authenticate()
        first = self.client.post(
            reverse("v1:personas-alta-beneficiario"), self._alta_payload(), format="json"
        )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        response = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            self._alta_payload(child_rut="44.444.444-4", guardian_rut="22.222.222-2"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["error"]["message"], "No se pudo completar el alta")
        self.assertNotIn("Beneficiario", str(response.data))
        self.assertEqual(Persona.objects.count(), 3)

    def test_alta_y_opciones_requieren_autenticacion_explicita(self):
        self.client.logout()
        payload = self._alta_payload()

        alta = self.client.post(reverse("v1:personas-alta-beneficiario"), payload, format="json")
        opciones = self.client.get(reverse("v1:unidades-opciones-altas-beneficiario"))

        self.assertEqual(alta.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(opciones.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_alta_y_opciones_no_permiten_post_genericos_ni_exponen_unidades_inactivas(self):
        self._authenticate()
        self.unidad.estado = "INACTIVA"
        self.unidad.save(update_fields=["estado"])

        alta = self.client.post(reverse("v1:personas-list"), self._persona_payload(), format="json")
        beneficiario = self.client.post(
            reverse("v1:beneficiarios-list"), {"persona": 1, "unidad": self.unidad.id}, format="json"
        )
        opciones = self.client.get(reverse("v1:unidades-opciones-altas-beneficiario"))

        self.assertEqual(alta.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertEqual(beneficiario.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertEqual(opciones.data["data"], [])

    def test_servicio_revalida_autorizacion_despues_de_bloquear_unidad(self):
        outsider = get_user_model().objects.create_user(username="alta-outsider", password="testpass123")
        serializer = AltaBeneficiarioConApoderadoSerializer(data=self._alta_payload())
        self.assertTrue(serializer.is_valid(), serializer.errors)
        from api.v1.personas.services import create_beneficiario_con_apoderado

        with self.assertRaises(ValidationError):
            create_beneficiario_con_apoderado(user=outsider, data=serializer.validated_data)
        self.assertEqual(Beneficiario.objects.count(), 0)
        self.assertEqual(Apoderado.objects.count(), 0)

    def test_servicio_no_usa_staff_obsoleto_despues_de_revocarlo(self):
        user = get_user_model().objects.create_user(
            username="alta-revoked-staff",
            password="testpass123",
            is_staff=True,
        )
        serializer = AltaBeneficiarioConApoderadoSerializer(data=self._alta_payload())
        self.assertTrue(serializer.is_valid(), serializer.errors)
        get_user_model().objects.filter(pk=user.pk).update(is_staff=False)

        from api.v1.personas.services import create_beneficiario_con_apoderado

        with self.assertRaises(ValidationError):
            create_beneficiario_con_apoderado(user=user, data=serializer.validated_data)
        self.assertEqual(Beneficiario.objects.count(), 0)
        self.assertEqual(Apoderado.objects.count(), 0)

    def _assert_no_new_alta_records(self, counts):
        self.assertEqual(Persona.objects.count(), counts["personas"])
        self.assertEqual(Beneficiario.objects.count(), counts["beneficiarios"])
        self.assertEqual(Apoderado.objects.count(), counts["apoderados"])
        self.assertEqual(ApoderadoBeneficiario.objects.count(), counts["relaciones"])

    def test_alta_rechaza_unidad_llena_y_no_deja_registros_parciales(self):
        existing_persona = self._create_persona_fixture(
            rut="77.777.777-7", email="cupo.ocupado@example.test", fecha_nacimiento="2010-01-01"
        )
        Beneficiario.objects.create(
            persona=existing_persona,
            rama_actual=self.rama,
            unidad=self.unidad,
            fecha_ingreso="2026-01-01",
        )
        self.unidad.cupo_maximo = 1
        self.unidad.save(update_fields=["cupo_maximo"])
        counts = {
            "personas": Persona.objects.count(),
            "beneficiarios": Beneficiario.objects.count(),
            "apoderados": Apoderado.objects.count(),
            "relaciones": ApoderadoBeneficiario.objects.count(),
        }
        self._authenticate()

        response = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            self._alta_payload(child_rut="88.888.888-8", guardian_rut="99.999.999-9"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self._assert_no_new_alta_records(counts)

    def test_alta_rechaza_composicion_incompatible_y_hace_rollback(self):
        self.unidad.tipo_composicion = ComposicionPermitida.SOLO_MUJERES
        self.unidad.save(update_fields=["tipo_composicion"])
        counts = {
            "personas": Persona.objects.count(),
            "beneficiarios": Beneficiario.objects.count(),
            "apoderados": Apoderado.objects.count(),
            "relaciones": ApoderadoBeneficiario.objects.count(),
        }
        self._authenticate()

        response = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            self._alta_payload(child_rut="88.888.888-8", guardian_rut="99.999.999-9"),
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self._assert_no_new_alta_records(counts)

    def test_alta_hace_rollback_si_falla_la_validacion_del_apoderado(self):
        counts = {
            "personas": Persona.objects.count(),
            "beneficiarios": Beneficiario.objects.count(),
            "apoderados": Apoderado.objects.count(),
            "relaciones": ApoderadoBeneficiario.objects.count(),
        }
        self._authenticate()

        payload = self._alta_payload(child_rut="88.888.888-8", guardian_rut="99.999.999-9")
        payload["apoderado"]["fecha_nacimiento"] = "2010-01-01"
        response = self.client.post(
            reverse("v1:personas-alta-beneficiario"), payload, format="json"
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self._assert_no_new_alta_records(counts)

    def test_alta_rechaza_autorizacion_de_salida_sin_fecha_sin_crear_registros(self):
        counts = {
            "personas": Persona.objects.count(),
            "beneficiarios": Beneficiario.objects.count(),
            "apoderados": Apoderado.objects.count(),
            "relaciones": ApoderadoBeneficiario.objects.count(),
        }
        payload = self._alta_payload(child_rut="88.888.888-8", guardian_rut="99.999.999-9")
        payload["autoriza_salidas_terreno"] = True
        self._authenticate()

        response = self.client.post(reverse("v1:personas-alta-beneficiario"), payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("fecha_autorizacion", str(response.data["error"]["details"]))
        self._assert_no_new_alta_records(counts)

    def test_alta_rechaza_identidades_y_estados_inyectados_sin_crear_registros(self):
        counts = {
            "personas": Persona.objects.count(),
            "beneficiarios": Beneficiario.objects.count(),
            "apoderados": Apoderado.objects.count(),
            "relaciones": ApoderadoBeneficiario.objects.count(),
        }
        payload = self._alta_payload(child_rut="88.888.888-8", guardian_rut="99.999.999-9")
        payload["beneficiario"].update(
            {"persona": self.user.persona.id, "rama_actual": self.rama.id, "usuario": self.user.id, "estado": "INACTIVO"}
        )
        payload["apoderado"].update(
            {"persona": self.user.persona.id, "usuario": self.user.id, "estado": "INACTIVO"}
        )
        self._authenticate()

        response = self.client.post(reverse("v1:personas-alta-beneficiario"), payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self._assert_no_new_alta_records(counts)

    def test_alta_scope_exige_adulto_activo_certificado_vigente_y_rol_habilitante(self):
        active_assistant = self._create_alta_actor(
            username="alta-assistant-active",
            rut="11.111.114-1",
            rol=RolAdultoUnidad.ASISTENTE,
        )
        self.client.force_authenticate(user=active_assistant)
        self.assertIn(self.unidad.id, self._alta_options_ids())
        allowed = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            self._alta_payload(child_rut="22.222.222-2", guardian_rut="33.333.333-3"),
            format="json",
        )
        self.assertEqual(allowed.status_code, status.HTTP_201_CREATED)

        active_representative = self._create_alta_actor(
            username="alta-representative-active",
            rut="44.444.445-4",
            responsable_grupo=True,
        )
        self.client.force_authenticate(user=active_representative)
        self.assertIn(self.unidad.id, self._alta_options_ids())

        inactive_representative = self._create_alta_actor(
            username="alta-representative-inactive",
            rut="55.555.556-5",
            estado=EstadoPersona.INACTIVO,
            responsable_grupo=True,
        )
        self.client.force_authenticate(user=inactive_representative)
        denied = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            self._alta_payload(child_rut="66.666.666-6", guardian_rut="77.777.777-7"),
            format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn(self.unidad.id, self._alta_options_ids())

        expired_responsible = self._create_alta_actor(
            username="alta-responsible-expired",
            rut="88.888.889-8",
            certificado_dias=-1,
            rol=RolAdultoUnidad.RESPONSABLE,
        )
        self.client.force_authenticate(user=expired_responsible)
        denied = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            self._alta_payload(child_rut="99.999.999-9", guardian_rut="10.000.005-9"),
            format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertNotIn(self.unidad.id, self._alta_options_ids())

    def test_alta_scope_deniega_apoderado_y_colaborador(self):
        guardian_user = get_user_model().objects.create_user(
            username="alta-guardian", email="alta-guardian@scouts.cl", password="testpass123"
        )
        guardian_persona = Persona.objects.create(
            usuario=guardian_user,
            rut="12.000.001-9",
            nombres="Guardian",
            apellidos="Alta",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Direccion",
            telefono="123",
            email="alta-guardian@scouts.cl",
        )
        Apoderado.objects.create(persona=guardian_persona)

        collaborator = self._create_alta_actor(
            username="alta-collaborator",
            rut="13.000.002-7",
            rol=RolAdultoUnidad.COLABORADOR,
        )
        for user, child_rut, guardian_rut in (
            (guardian_user, "22.222.222-2", "33.333.333-3"),
            (collaborator, "44.444.444-4", "55.555.555-5"),
        ):
            self.client.force_authenticate(user=user)
            denied = self.client.post(
                reverse("v1:personas-alta-beneficiario"),
                self._alta_payload(child_rut=child_rut, guardian_rut=guardian_rut),
                format="json",
            )
            self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
            self.assertNotIn(self.unidad.id, self._alta_options_ids())

    def _existing_guardian(self, *, guardian_rut="33.333.333-3", child_rut="44.444.444-4", name="Guardian"):
        guardian_person = self._create_persona_fixture(
            rut=guardian_rut, nombres=name, apellidos="Existente", fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.FEMENINO, email=f"{name.lower()}@example.test",
        )
        guardian = Apoderado.objects.create(persona=guardian_person)
        child_person = self._create_persona_fixture(
            rut=child_rut, nombres="Relacion", apellidos="Activa", fecha_nacimiento="2012-01-01",
            email=f"{child_rut.replace('.', '').replace('-', '')}@example.test",
        )
        child = self._create_beneficiario_fixture(child_person)
        ApoderadoBeneficiario.objects.create(apoderado=guardian, beneficiario=child, parentesco=Parentesco.MADRE)
        return guardian

    def _valid_rut(self, number):
        digits = str(number)
        total = sum(int(digit) * (2 + index % 6) for index, digit in enumerate(reversed(digits)))
        remainder = 11 - (total % 11)
        check = "0" if remainder == 11 else "K" if remainder == 10 else str(remainder)
        return f"{digits[:2]}.{digits[2:5]}.{digits[5:]}-{check}"

    def _existing_alta_payload(self, guardian_id, *, child_rut="55.555.555-5"):
        payload = self._alta_payload(child_rut=child_rut)
        payload["apoderado"] = guardian_id
        return payload

    def test_vs02_alta_existente_crea_solo_beneficiario_y_no_muta_guardian(self):
        guardian = self._existing_guardian()
        before = {
            "persona": guardian.persona_id,
            "nombre": guardian.persona.nombres,
            "telefono": guardian.persona.telefono,
            "relaciones": guardian.relaciones_beneficiarios.count(),
        }
        self._authenticate()

        response = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id), format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Apoderado.objects.get(pk=guardian.pk).persona_id, before["persona"])
        self.assertEqual(Persona.objects.get(pk=guardian.persona_id).nombres, before["nombre"])
        self.assertEqual(Persona.objects.get(pk=guardian.persona_id).telefono, before["telefono"])
        self.assertEqual(guardian.relaciones_beneficiarios.count(), before["relaciones"] + 1)
        self.assertEqual(Beneficiario.objects.filter(persona__rut="55555555-5").count(), 1)

    def test_vs02_alta_apoderado_existente_multipart_con_imagenes(self):
        guardian = self._existing_guardian()
        self._authenticate()

        beneficiary_payload = {
            key: value for key, value in self._existing_alta_payload(guardian.id)["beneficiario"].items()
            if key not in {"foto", "portada"}
        }
        payload = {
            "unidad": self.unidad.id,
            "beneficiario": json.dumps(beneficiary_payload),
            "apoderado": str(guardian.id),
            "parentesco": Parentesco.MADRE,
            "autoriza_salidas_terreno": False,
            "foto": self._foto_png("beneficiario-alta.png"),
            "portada": self._foto_png("portada-alta.png"),
        }
        response = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            payload,
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        beneficiary = Beneficiario.objects.get(persona__rut="55555555-5")
        self.assertTrue(beneficiary.persona.foto)
        self.assertTrue(beneficiary.persona.portada)

    def test_alta_compuesta_multipart_con_apoderado_nuevo(self):
        self._authenticate()

        payload = {
            "unidad": self.unidad.id,
            "beneficiario": json.dumps({
                "rut": "22.222.222-2",
                "nombres": "Beneficiario",
                "apellidos": "Alta",
                "fecha_nacimiento": "2010-01-01",
                "sexo": SexoPersona.MASCULINO,
                "direccion": "Direccion",
                "telefono": "123",
                "email": "beneficiario.alta@example.test",
                "fecha_ingreso": "2026-01-01",
            }),
            "apoderado": json.dumps({
                "rut": "33.333.333-3",
                "nombres": "Apoderado",
                "apellidos": "Alta",
                "fecha_nacimiento": "1980-01-01",
                "sexo": SexoPersona.FEMENINO,
                "direccion": "Direccion",
                "telefono": "456",
                "email": "apoderado.alta@example.test",
            }),
            "parentesco": Parentesco.MADRE,
            "foto": self._foto_png("beneficiario-alta-nuevo.png"),
            "portada": self._foto_png("portada-alta-nuevo.png"),
        }
        response = self.client.post(
            reverse("v1:personas-alta-beneficiario"),
            payload,
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_vs02_opciones_exige_unidad_id_y_no_expone_pii(self):
        guardian = self._existing_guardian()
        self._authenticate()

        missing = self.client.get(reverse("v1:personas-opciones-apoderados-alta"))
        wrong_alias = self.client.get(reverse("v1:personas-opciones-apoderados-alta"), {"unit_id": self.unidad.id})
        response = self.client.get(
            reverse("v1:personas-opciones-apoderados-alta"),
            {"unidad_id": self.unidad.id, "search": "Guardian"},
        )

        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(wrong_alias.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["data"][0]["id"], guardian.id)
        self.assertEqual(response.data["data"][0]["nombre_completo"], "Guardian Existente")
        self.assertEqual(set(response.data["data"][0]), {"id", "nombre_completo"})
        self.assertNotIn("rut", str(response.data))
        self.assertNotIn("telefono", str(response.data))

    def test_vs02_opciones_pagina_y_busca_solo_nombre(self):
        for index in range(21):
            guardian = self._existing_guardian(
                guardian_rut=self._valid_rut(10000000 + index),
                child_rut=self._valid_rut(20000000 + index),
                name=f"Guardian{index:02d}",
            )
            guardian.persona.email = f"unique-{index}@example.test"
            guardian.persona.save(update_fields=["email"])
        self._authenticate()

        first = self.client.get(reverse("v1:personas-opciones-apoderados-alta"), {"unidad_id": self.unidad.id})
        searched = self.client.get(
            reverse("v1:personas-opciones-apoderados-alta"),
            {"unidad_id": self.unidad.id, "search": "Guardian20"},
        )

        self.assertEqual(first.status_code, status.HTTP_200_OK)
        self.assertEqual(first.data["meta"]["count"], 21)
        self.assertEqual(len(first.data["data"]), 20)
        self.assertEqual(searched.status_code, status.HTTP_200_OK)
        self.assertEqual(len(searched.data["data"]), 1)
        self.assertEqual(searched.data["data"][0]["nombre_completo"], "Guardian20 Existente")

    def test_vs02_opciones_y_alta_aceptan_apoderado_de_otro_grupo_o_sin_relaciones(self):
        cross_group_guardian = self._existing_guardian(
            guardian_rut=self._valid_rut(10000021), child_rut=self._valid_rut(10000022), name="CrossGroup"
        )
        other_zona, _ = Zona.objects.get_or_create(nombre="Zona VS02 externa")
        other_distrito, _ = Distrito.objects.get_or_create(nombre="Distrito VS02 externo", zona=other_zona)
        other_grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo VS02 externo", distrito=other_distrito, zona=other_zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Dir", comuna="Santiago",
        )
        other_unit = Unidad.objects.create(grupo=other_grupo, rama=self.rama, nombre="Unidad externa")
        cross_beneficiary = cross_group_guardian.relaciones_beneficiarios.get().beneficiario
        cross_beneficiary.unidad = other_unit
        cross_beneficiary.rama_actual = other_unit.rama
        cross_beneficiary.save(update_fields=["unidad", "rama_actual"])

        unrelated_guardian = Apoderado.objects.create(
            persona=self._create_persona_fixture(
                rut=self._valid_rut(10000023), nombres="Sin", apellidos="Relaciones",
                fecha_nacimiento="1985-01-01", email="sin-relaciones@example.test",
            )
        )
        self._authenticate()

        cross_group = self.client.get(
            reverse("v1:personas-opciones-apoderados-alta"),
            {"unidad_id": self.unidad.id, "search": "CrossGroup"},
        )
        unrelated = self.client.get(
            reverse("v1:personas-opciones-apoderados-alta"),
            {"unidad_id": self.unidad.id, "search": "Relaciones"},
        )
        created = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(cross_group_guardian.id, child_rut=self._valid_rut(10000024)),
            format="json",
        )

        self.assertEqual(cross_group.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in cross_group.data["data"]], [cross_group_guardian.id])
        self.assertEqual(unrelated.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in unrelated.data["data"]], [unrelated_guardian.id])
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)

    def test_vs02_deniega_guardian_propio_colaborador_y_relacion_fuera_de_unidad(self):
        own_guardian = self._existing_guardian(guardian_rut="66.666.666-6", child_rut="77.777.777-7")
        guardian_user = get_user_model().objects.create_user(
            username="vs02-own-guardian", email="vs02-own@example.test", password="testpass123"
        )
        own_guardian.persona.usuario = guardian_user
        own_guardian.persona.email = guardian_user.email
        own_guardian.persona.save(update_fields=["usuario", "email"])
        collaborator = self._create_alta_actor(
            username="vs02-collaborator", rut="88.888.888-8", rol=RolAdultoUnidad.COLABORADOR,
        )
        self.client.force_authenticate(user=guardian_user)
        own = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(own_guardian.id, child_rut="99.999.999-9"), format="json",
        )
        self.client.force_authenticate(user=collaborator)
        collaborator_response = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(own_guardian.id, child_rut="10.000.005-9"), format="json",
        )

        self.assertEqual(own.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(collaborator_response.status_code, status.HTTP_403_FORBIDDEN)

    def test_vs02_deniega_guardian_inactivo_y_menor_y_permite_relacion_inactiva(self):
        inactive_guardian = self._existing_guardian(guardian_rut="10.000.006-7", child_rut="10.000.007-5")
        inactive_guardian.persona.estado = EstadoPersona.INACTIVO
        inactive_guardian.persona.save(update_fields=["estado"])
        inactive_relation_guardian = self._existing_guardian(
            guardian_rut="10.000.008-3", child_rut="10.000.009-1", name="RelationInactive"
        )
        relation = inactive_relation_guardian.relaciones_beneficiarios.get()
        relation.beneficiario.persona.estado = EstadoPersona.INACTIVO
        relation.beneficiario.persona.save(update_fields=["estado"])
        self._authenticate()

        inactive = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(inactive_guardian.id), format="json",
        )
        relation_inactive = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(inactive_relation_guardian.id, child_rut="99.999.999-9"), format="json",
        )

        self.assertEqual(inactive.status_code, status.HTTP_403_FORBIDDEN)
        # Guardian eligibility is global: the state of its previous relations
        # no longer restricts selecting an otherwise active adult guardian.
        self.assertEqual(relation_inactive.status_code, status.HTTP_201_CREATED)

        underage_guardian = self._existing_guardian(
            guardian_rut="10.000.016-7", child_rut="10.000.017-5", name="Underage"
        )
        underage_guardian.persona.fecha_nacimiento = "2010-01-01"
        underage_guardian.persona.save(update_fields=["fecha_nacimiento"])
        underage = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(underage_guardian.id, child_rut="88.888.888-8"), format="json",
        )
        self.assertEqual(underage.status_code, status.HTTP_403_FORBIDDEN)

    def test_vs02_asistente_y_representante_permitidos_y_apoderado_de_otra_unidad_tambien(self):
        guardian = self._existing_guardian()
        other_unit = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad Fuera VS02")
        related_beneficiary = guardian.relaciones_beneficiarios.get().beneficiario
        related_beneficiary.unidad = other_unit
        related_beneficiary.rama_actual = other_unit.rama
        related_beneficiary.save(update_fields=["unidad", "rama_actual"])

        assistant = self._create_alta_actor(
            username="vs02-assistant", rut=self._valid_rut(10000012), rol=RolAdultoUnidad.ASISTENTE,
        )
        self.client.force_authenticate(user=assistant)
        outside_unit = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id), format="json",
        )
        self.assertEqual(outside_unit.status_code, status.HTTP_201_CREATED)

        related_beneficiary.unidad = self.unidad
        related_beneficiary.rama_actual = self.unidad.rama
        related_beneficiary.save(update_fields=["unidad", "rama_actual"])
        assistant_allowed = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id, child_rut=self._valid_rut(10000013)), format="json",
        )
        self.assertEqual(assistant_allowed.status_code, status.HTTP_201_CREATED)

        representative = self._create_alta_actor(
            username="vs02-representative", rut=self._valid_rut(10000014), responsable_grupo=True,
        )
        self.client.force_authenticate(user=representative)
        representative_allowed = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id, child_rut=self._valid_rut(10000015)), format="json",
        )
        self.assertEqual(representative_allowed.status_code, status.HTTP_201_CREATED)

    def test_vs02_payload_estricto_duplicado_privado_y_rollback_por_cupo(self):
        guardian = self._existing_guardian()
        self._authenticate()
        strict = self._existing_alta_payload(guardian.id)
        strict["estado"] = "INACTIVO"
        rejected = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"), strict, format="json"
        )
        self.assertEqual(rejected.status_code, status.HTTP_400_BAD_REQUEST)

        duplicate = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id, child_rut="44.444.444-4"), format="json",
        )
        self.assertEqual(duplicate.status_code, status.HTTP_409_CONFLICT)
        self.assertNotIn("Guardian", str(duplicate.data))

        self.unidad.cupo_maximo = 1
        self.unidad.save(update_fields=["cupo_maximo"])
        before = Persona.objects.count()
        full = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id, child_rut="10.000.011-5"), format="json",
        )
        self.assertEqual(full.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Persona.objects.count(), before)

    def test_vs02_rechaza_composicion_incompatible_sin_registros_parciales(self):
        guardian = self._existing_guardian()
        self.unidad.tipo_composicion = ComposicionPermitida.SOLO_MUJERES
        self.unidad.save(update_fields=["tipo_composicion"])
        self._authenticate()
        before = Persona.objects.count()

        response = self.client.post(
            reverse("v1:personas-alta-beneficiario-apoderado-existente"),
            self._existing_alta_payload(guardian.id, child_rut="10.000.019-1"), format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Persona.objects.count(), before)

    def test_vs03_alta_apoderado_usa_relaciones_y_devuelve_dto_compuesto(self):
        target_persona = self._create_persona_fixture(
            rut="10.100.001-K", nombres="Objetivo", apellidos="Uno", fecha_nacimiento="2012-01-01",
        )
        target = self._create_beneficiario_fixture(target_persona)
        self._authenticate()
        payload = {
            "apoderado": {
                "rut": "10.100.002-8", "nombres": "Nuevo", "apellidos": "Apoderado",
                "fecha_nacimiento": "1980-01-01", "sexo": SexoPersona.FEMENINO,
                "direccion": "Direccion", "telefono": "123", "email": "nuevo@example.test",
            },
            "relaciones": [{"beneficiario": target.id, "parentesco": Parentesco.MADRE}],
        }
        response = self.client.post(reverse("v1:personas-alta-apoderado"), payload, format="json")

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(set(response.data["data"]), {"apoderado", "apoderado_beneficiarios"})
        self.assertEqual(len(response.data["data"]["apoderado_beneficiarios"]), 1)
        self.assertEqual(response.data["data"]["apoderado_beneficiarios"][0]["beneficiario"], target.id)
        self.assertEqual(Apoderado.objects.count(), 1)
        self.assertEqual(ApoderadoBeneficiario.objects.count(), 1)


class EstructuraJerarquiaApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="stage5user",
            password="testpass123",
            email="stage5@scouts.cl",
            is_staff=True,
        )
        Persona.objects.create(
            usuario=self.user,
            rut="11.111.113-1",
            nombres="Stage5",
            apellidos="Tester",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="123",
            email="stage5@scouts.cl",
        )

        self.zona = Zona.objects.create(nombre="Zona Stage 5")
        self.distrito = Distrito.objects.create(nombre="Distrito Stage 5", zona=self.zona)
        self.rama_tropa = Rama.objects.create(
            nombre="Tropa Stage 5",
            edad_minima=11,
            edad_maxima=15,
            composicion_permitida=ComposicionPermitida.SOLO_HOMBRES,
            nomenclatura_subgrupos="Patrullas",
            activa=True,
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo Stage 5",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Dir 555",
            comuna="Santiago",
            logo="",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama_tropa, nombre="Unidad Stage 5")
        self.unidad_2 = Unidad.objects.create(grupo=self.grupo, rama=self.rama_tropa, nombre="Unidad Stage 5 B")

    def _authenticate(self):
        login = self.client.post(
            reverse("v1:auth-token"),
            {"email": "stage5@scouts.cl", "password": "testpass123"},
            format="json",
        )
        access = login.data["data"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

    def _crear_persona(self, *, rut, nombres, sexo, fecha_nacimiento, email):
        return Persona.objects.create(
            rut=rut,
            nombres=nombres,
            apellidos="Stage5",
            fecha_nacimiento=fecha_nacimiento,
            sexo=sexo,
            direccion="Dir",
            telefono="123",
            email=email,
        )

    def test_estructura_requiere_autenticacion(self):
        response = self.client.get(reverse("v1:grupos-estructura", kwargs={"pk": self.grupo.id}))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_beneficiario_falla_si_rama_no_coincide_con_unidad(self):
        self._authenticate()
        rama_otra = Rama.objects.create(
            nombre="Clan Stage 5",
            edad_minima=17,
            edad_maxima=21,
            composicion_permitida=ComposicionPermitida.MIXTA,
            nomenclatura_subgrupos="Equipos",
            activa=True,
        )
        persona = self._crear_persona(
            rut="66.666.666-6",
            nombres="BenRama",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="2012-01-01",
            email="benrama@scouts.cl",
        )

        response = self.client.post(
            reverse("v1:beneficiarios-list"),
            {
                "persona": persona.id,
                "rama_actual": rama_otra.id,
                "unidad": self.unidad.id,
                "fecha_ingreso": "2024-01-01",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_beneficiario_falla_por_composicion_unidad(self):
        self._authenticate()
        persona = self._crear_persona(
            rut="77.777.777-7",
            nombres="BenComposicion",
            sexo=SexoPersona.FEMENINO,
            fecha_nacimiento="2012-01-01",
            email="bencomposicion@scouts.cl",
        )

        response = self.client.post(
            reverse("v1:beneficiarios-list"),
            {
                "persona": persona.id,
                "rama_actual": self.rama_tropa.id,
                "unidad": self.unidad.id,
                "fecha_ingreso": "2024-01-01",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_subgrupo_falla_si_lider_no_pertenece_a_unidad(self):
        self._authenticate()
        persona = self._crear_persona(
            rut="88.888.888-8",
            nombres="BenLider",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="2012-01-01",
            email="benlider@scouts.cl",
        )
        beneficiario = Beneficiario.objects.create(
            persona=persona,
            rama_actual=self.rama_tropa,
            unidad=self.unidad_2,
            fecha_ingreso="2024-01-01",
        )

        response = self.client.post(
            reverse("v1:subgrupos-list"),
            {
                "nombre": "Patrulla Error",
                "unidad": self.unidad.id,
                "lider_juvenil": beneficiario.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("lider_juvenil", str(response.data["error"]["details"]))

    def test_subgrupo_miembro_falla_si_beneficiario_no_pertenece_unidad(self):
        self._authenticate()
        persona_ok = self._crear_persona(
            rut="11.111.111-1",
            nombres="BenOk",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="2012-01-01",
            email="benok@scouts.cl",
        )
        benef_ok = Beneficiario.objects.create(
            persona=persona_ok,
            rama_actual=self.rama_tropa,
            unidad=self.unidad,
            fecha_ingreso="2024-01-01",
        )
        subgrupo = Subgrupo.objects.create(nombre="Patrulla Azul", unidad=self.unidad, lider_juvenil=benef_ok)

        persona_otro = self._crear_persona(
            rut="22.222.222-2",
            nombres="BenOtro",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="2012-01-01",
            email="benotro@scouts.cl",
        )
        benef_otro = Beneficiario.objects.create(
            persona=persona_otro,
            rama_actual=self.rama_tropa,
            unidad=self.unidad_2,
            fecha_ingreso="2024-01-01",
        )

        response = self.client.post(
            reverse("v1:subgrupos-miembros-list"),
            {
                "subgrupo": subgrupo.id,
                "beneficiario": benef_otro.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("beneficiario", str(response.data["error"]["details"]))

    def test_subgrupo_miembro_falla_si_ya_esta_en_otro_subgrupo_misma_unidad(self):
        self._authenticate()
        persona = self._crear_persona(
            rut="33.333.333-3",
            nombres="BenDuplicado",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="2012-01-01",
            email="benduplicado@scouts.cl",
        )
        benef = Beneficiario.objects.create(
            persona=persona,
            rama_actual=self.rama_tropa,
            unidad=self.unidad,
            fecha_ingreso="2024-01-01",
        )
        subgrupo_a = Subgrupo.objects.create(nombre="Patrulla A", unidad=self.unidad, lider_juvenil=benef)
        subgrupo_b = Subgrupo.objects.create(nombre="Patrulla B", unidad=self.unidad)
        self.client.post(
            reverse("v1:subgrupos-miembros-list"),
            {"subgrupo": subgrupo_a.id, "beneficiario": benef.id},
            format="json",
        )

        response = self.client.post(
            reverse("v1:subgrupos-miembros-list"),
            {"subgrupo": subgrupo_b.id, "beneficiario": benef.id},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("beneficiario", str(response.data["error"]["details"]))

    def test_estructura_devuelve_arbol_y_alerta_etaria_rn05(self):
        self._authenticate()

        persona_ben = self._crear_persona(
            rut="44.444.444-4",
            nombres="BenAlerta",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="2005-01-01",
            email="benalerta@scouts.cl",
        )
        beneficiario = Beneficiario.objects.create(
            persona=persona_ben,
            rama_actual=self.rama_tropa,
            unidad=self.unidad,
            fecha_ingreso="2024-01-01",
        )

        persona_adulto = self._crear_persona(
            rut="55.555.555-5",
            nombres="AdultoTree",
            sexo=SexoPersona.MASCULINO,
            fecha_nacimiento="1988-01-01",
            email="adultotree@scouts.cl",
        )
        adulto = Adulto.objects.create(
            persona=persona_adulto,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)
        subgrupo = Subgrupo.objects.create(nombre="Patrulla Tree", unidad=self.unidad, lider_juvenil=beneficiario)
        self.client.post(
            reverse("v1:subgrupos-miembros-list"),
            {"subgrupo": subgrupo.id, "beneficiario": beneficiario.id},
            format="json",
        )

        response = self.client.get(reverse("v1:grupos-estructura", kwargs={"pk": self.grupo.id}))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["id"], self.grupo.id)
        self.assertGreaterEqual(response.data["data"]["resumen"]["total_unidades"], 2)
        self.assertEqual(response.data["data"]["resumen"]["total_beneficiarios"], 1)
        self.assertEqual(response.data["data"]["resumen"]["total_adultos"], 1)
        self.assertEqual(response.data["data"]["resumen"]["total_subgrupos"], 1)
        self.assertEqual(response.data["data"]["resumen"]["total_alertas_etarias"], 1)

        ramas = response.data["data"]["ramas"]
        self.assertGreaterEqual(len(ramas), 1)
        unidad_payload = ramas[0]["unidades"][0]
        self.assertIn("beneficiarios", unidad_payload)
        self.assertEqual(unidad_payload["beneficiarios"][0]["alertas"][0]["code"], "EDAD_FUERA_DE_RANGO")


class DashboardApiTests(APITestCase):
    def setUp(self):
        self.user = get_user_model().objects.create_user(
            username="stage6user",
            password="testpass123",
            email="stage6@scouts.cl",
        )
        self.zona = Zona.objects.create(nombre="Zona Stage 6")
        self.distrito = Distrito.objects.create(nombre="Distrito Stage 6", zona=self.zona)
        self.rama = Rama.objects.create(
            nombre="Rama Stage 6",
            edad_minima=11,
            edad_maxima=15,
            composicion_permitida=ComposicionPermitida.MIXTA,
            nomenclatura_subgrupos="Patrullas",
            activa=True,
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo Stage 6",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Dir 666",
            comuna="Santiago",
            logo="",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad Stage 6")
        persona_user = Persona.objects.create(
            usuario=self.user,
            rut="10.999.999-5",
            nombres="Usuario",
            apellidos="Dashboard",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="999",
            email="stage6@scouts.cl",
        )
        adulto_user = Adulto.objects.create(
            persona=persona_user,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto_user, rol=RolAdultoUnidad.COLABORADOR)

    def _authenticate(self):
        login = self.client.post(
            reverse("v1:auth-token"),
            {"email": "stage6@scouts.cl", "password": "testpass123"},
            format="json",
        )
        access = login.data["data"]["access"]
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {access}")

    def _crear_persona(self, *, rut, nombres, apellidos, fecha_nacimiento, sexo=SexoPersona.MASCULINO, estado="ACTIVO"):
        return Persona.objects.create(
            rut=rut,
            nombres=nombres,
            apellidos=apellidos,
            fecha_nacimiento=fecha_nacimiento,
            sexo=sexo,
            direccion="Dir",
            telefono="123",
            email=f"{rut.replace('.', '').replace('-', '')}@scouts.cl",
            estado=estado,
        )

    def test_dashboard_requiere_autenticacion(self):
        response = self.client.get(reverse("v1:dashboard-grupo", kwargs={"pk": self.grupo.id}))
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_dashboard_grupo_vacio_devuelve_kpis_en_cero(self):
        self._authenticate()
        response = self.client.get(reverse("v1:dashboard-grupo", kwargs={"pk": self.grupo.id}))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["kpis"]["total_miembros"], 1)
        self.assertEqual(response.data["data"]["kpis"]["total_adultos_activos"], 1)
        self.assertEqual(response.data["data"]["kpis"]["porcentaje_adultos_con_formacion"], 0.0)
        self.assertEqual(response.data["data"]["kpis"]["porcentaje_beneficiarios_con_apoderado_activo"], 0.0)
        self.assertEqual(response.data["data"]["alertas"]["cumpleanos_semana"], [])

    def test_dashboard_calcula_kpis_y_cumpleanos_semana(self):
        self._authenticate()
        hoy = timezone.localdate()

        persona_b1 = self._crear_persona(
            rut="10.000.000-8",
            nombres="Ben",
            apellidos="DosDias",
            fecha_nacimiento=hoy.replace(year=hoy.year - 12) + timezone.timedelta(days=2),
        )
        ben1 = Beneficiario.objects.create(persona=persona_b1, rama_actual=self.rama, unidad=self.unidad, fecha_ingreso=hoy)

        persona_b2 = self._crear_persona(
            rut="10.000.001-6",
            nombres="Ben",
            apellidos="FueraRango",
            fecha_nacimiento=hoy.replace(year=hoy.year - 13) + timezone.timedelta(days=10),
        )
        ben2 = Beneficiario.objects.create(persona=persona_b2, rama_actual=self.rama, unidad=self.unidad, fecha_ingreso=hoy)

        persona_ap = self._crear_persona(
            rut="10.000.002-4",
            nombres="Apo",
            apellidos="Activo",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.FEMENINO,
        )
        apoderado = Apoderado.objects.create(persona=persona_ap)
        ApoderadoBeneficiario.objects.create(
            apoderado=apoderado,
            beneficiario=ben1,
            parentesco=Parentesco.MADRE,
            autoriza_salidas_terreno=True,
            fecha_autorizacion=hoy,
        )

        persona_a1 = self._crear_persona(
            rut="10.000.003-2",
            nombres="Adulto",
            apellidos="TresDias",
            fecha_nacimiento=hoy.replace(year=hoy.year - 30) + timezone.timedelta(days=3),
        )
        adulto1 = Adulto.objects.create(
            persona=persona_a1,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=hoy + timezone.timedelta(days=30),
        )

        persona_a2 = self._crear_persona(
            rut="10.000.004-0",
            nombres="Adulto",
            apellidos="SinFormacion",
            fecha_nacimiento="1988-05-01",
        )
        adulto2 = Adulto.objects.create(
            persona=persona_a2,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=hoy + timezone.timedelta(days=30),
        )

        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto1, rol=RolAdultoUnidad.ASISTENTE)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto2, rol=RolAdultoUnidad.COLABORADOR)

        grado = GradoFormacion.objects.create(nivel="Basico", especialidad="Tropa")
        AdultoGradoFormacion.objects.create(adulto=adulto1, grado=grado, fecha_obtencion=hoy)

        response = self.client.get(reverse("v1:dashboard-grupo", kwargs={"pk": self.grupo.id}))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["data"]["kpis"]["total_beneficiarios_activos"], 2)
        self.assertEqual(response.data["data"]["kpis"]["total_adultos_activos"], 3)
        self.assertEqual(response.data["data"]["kpis"]["total_miembros"], 5)
        self.assertEqual(response.data["data"]["kpis"]["adultos_con_formacion"], 1)
        self.assertEqual(response.data["data"]["kpis"]["porcentaje_adultos_con_formacion"], 33.33)
        self.assertEqual(response.data["data"]["kpis"]["beneficiarios_con_apoderado_activo"], 1)
        self.assertEqual(response.data["data"]["kpis"]["porcentaje_beneficiarios_con_apoderado_activo"], 50.0)

        cumpleanos = response.data["data"]["alertas"]["cumpleanos_semana"]
        self.assertEqual(len(cumpleanos), 2)
        self.assertEqual(cumpleanos[0]["dias_restantes"], 2)
        self.assertEqual(cumpleanos[0]["tipo"], "BENEFICIARIO")
        self.assertEqual(cumpleanos[1]["dias_restantes"], 3)
        self.assertEqual(cumpleanos[1]["tipo"], "ADULTO")

        tipos = {item["tipo"] for item in cumpleanos}
        self.assertEqual(tipos, {"BENEFICIARIO", "ADULTO"})


class RbacApiTests(APITestCase):
    def setUp(self):
        self.zona = Zona.objects.create(nombre="Zona RBAC")
        self.distrito = Distrito.objects.create(nombre="Distrito RBAC", zona=self.zona)
        self.rama = Rama.objects.create(
            nombre="Rama RBAC",
            edad_minima=11,
            edad_maxima=15,
            composicion_permitida=ComposicionPermitida.MIXTA,
            nomenclatura_subgrupos="Patrullas",
            activa=True,
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo RBAC",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Dir",
            comuna="Comuna",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad RBAC")
        self.unidad_misma_grupo = Unidad.objects.create(
            grupo=self.grupo,
            rama=self.rama,
            nombre="Unidad RBAC Mismo Grupo",
        )
        self.grupo_otro = GrupoScout.objects.create(
            nombre_oficial="Grupo RBAC Otro",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Dir",
            comuna="Comuna",
        )
        self.unidad_otra = Unidad.objects.create(grupo=self.grupo_otro, rama=self.rama, nombre="Unidad RBAC Otra")

        self.staff = get_user_model().objects.create_user("staff", email="staff@example.test", password="testpass123", is_staff=True)

        self.user_resp = get_user_model().objects.create_user("resp", email="resp@example.test", password="testpass123")
        persona_resp = Persona.objects.create(
            usuario=self.user_resp,
            rut="20.000.000-5",
            nombres="Resp",
            apellidos="Grupo",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="1", email="resp@example.test",
        )
        adulto_resp = Adulto.objects.create(
            persona=persona_resp,
            rol_principal=RolAdulto.RESP_GRUPO,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=adulto_resp)

        self.user_asistente = get_user_model().objects.create_user("asis", email="asis@example.test", password="testpass123")
        persona_asis = Persona.objects.create(
            usuario=self.user_asistente,
            rut="20.000.001-3",
            nombres="Asis",
            apellidos="Unidad",
            fecha_nacimiento="1985-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Dir",
            telefono="2", email="asis@example.test",
        )
        adulto_asis = Adulto.objects.create(
            persona=persona_asis,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto_asis, rol=RolAdultoUnidad.ASISTENTE)

        self.user_colab = get_user_model().objects.create_user("colab", email="colab@example.test", password="testpass123")
        persona_colab = Persona.objects.create(
            usuario=self.user_colab,
            rut="20.000.002-1",
            nombres="Colab",
            apellidos="Unidad",
            fecha_nacimiento="1986-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="3", email="colab@example.test",
        )
        adulto_colab = Adulto.objects.create(
            persona=persona_colab,
            rol_principal=RolAdulto.COLABORADOR,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto_colab, rol=RolAdultoUnidad.COLABORADOR)

        persona_ben = Persona.objects.create(
            rut="20.000.003-k",
            nombres="Ben",
            apellidos="Uno",
            fecha_nacimiento="2013-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="4",
        )
        self.beneficiario = Beneficiario.objects.create(
            persona=persona_ben,
            rama_actual=self.rama,
            unidad=self.unidad,
            fecha_ingreso=timezone.localdate(),
        )
        persona_ben.foto = "personas/fotos/beneficiario-privado.png"
        persona_ben.save(update_fields=["foto"])
        persona_ben_otro = Persona.objects.create(
            rut="20.000.009-0",
            nombres="Ben",
            apellidos="Otro",
            fecha_nacimiento="2013-02-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="9",
        )
        self.beneficiario_otro = Beneficiario.objects.create(
            persona=persona_ben_otro,
            rama_actual=self.rama,
            unidad=self.unidad_otra,
            fecha_ingreso=timezone.localdate(),
        )
        persona_ben_mismo_grupo = Persona.objects.create(
            rut="20.000.010-4",
            nombres="Ben",
            apellidos="MismoGrupo",
            fecha_nacimiento="2013-03-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="10",
        )
        self.beneficiario_mismo_grupo = Beneficiario.objects.create(
            persona=persona_ben_mismo_grupo,
            rama_actual=self.rama,
            unidad=self.unidad_misma_grupo,
            fecha_ingreso=timezone.localdate(),
        )

        self.user_apo = get_user_model().objects.create_user("apo", email="apo@example.test", password="testpass123")
        persona_apo = Persona.objects.create(
            usuario=self.user_apo,
            rut="20.000.004-8",
            nombres="Apo",
            apellidos="Uno",
            fecha_nacimiento="1981-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Dir",
            telefono="5", email="apo@example.test",
        )
        apoderado = Apoderado.objects.create(persona=persona_apo)
        self.rel = ApoderadoBeneficiario.objects.create(
            apoderado=apoderado,
            beneficiario=self.beneficiario,
            parentesco=Parentesco.MADRE,
            autoriza_salidas_terreno=True,
            fecha_autorizacion=timezone.localdate(),
        )
        self.area = AreaDesarrollo.objects.create(codigo="RBAC", nombre="RBAC", definicion="RBAC")
        self.user_sin_persona = get_user_model().objects.create_user("nopersona", email="nopersona@example.test", password="testpass123")

    def _auth(self, username):
        login = self.client.post(reverse("v1:auth-token"), {"email": f"{username}@example.test", "password": "testpass123"}, format="json")
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['data']['access']}")

    def test_relationship_deactivation_domain_error_is_a_controlled_400(self):
        self._auth("staff")
        response = self.client.patch(
            reverse("v1:apoderados-beneficiarios-detail", kwargs={"pk": self.rel.pk}),
            {"activo": False, "motivo_baja": "Cambio familiar"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertEqual(response.data["error"]["code"], "invalid")
        self.assertIn("relacion", response.data["error"]["details"])

    def test_relationship_deactivation_rejects_whitespace_reason_with_controlled_400(self):
        self._auth("staff")
        response = self.client.patch(
            reverse("v1:apoderados-beneficiarios-detail", kwargs={"pk": self.rel.pk}),
            {"activo": False, "motivo_baja": " \t\n "},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])
        self.assertEqual(response.data["error"]["code"], "invalid")
        self.assertIn("motivo_baja", response.data["error"]["details"])

    def test_dashboard_visible_para_adulto_unidad(self):
        self._auth("colab")
        response = self.client.get(reverse("v1:dashboard-grupo", kwargs={"pk": self.grupo.id}))
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_colaborador_no_puede_editar_beneficiario(self):
        self._auth("colab")
        response = self.client.patch(
            reverse("v1:beneficiarios-detail", kwargs={"pk": self.beneficiario.id}),
            {"fecha_ingreso": str(timezone.localdate())},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_asistente_puede_editar_beneficiario(self):
        self._auth("asis")
        response = self.client.patch(
            reverse("v1:beneficiarios-detail", kwargs={"pk": self.beneficiario.id}),
            {"fecha_ingreso": str(timezone.localdate())},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_operadores_no_pueden_editar_beneficiario_de_unidad_inactiva(self):
        self.unidad.estado = EstadoUnidad.INACTIVA
        self.unidad.save(update_fields=["estado"])

        for username in ("asis", "resp"):
            with self.subTest(username=username):
                self._auth(username)
                for route in ("v1:beneficiarios-detail", "v1:beneficiarios-edicion"):
                    response = self.client.patch(
                        reverse(route, kwargs={"pk": self.beneficiario.pk}),
                        {"fecha_ingreso": "2025-01-02"}
                        if route.endswith("detail")
                        else {"beneficiario": {"fecha_ingreso": "2025-01-02"}},
                        format="json",
                    )
                    self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN, response.data)

        self.beneficiario.refresh_from_db()
        self.assertEqual(str(self.beneficiario.fecha_ingreso), str(timezone.localdate()))

    def test_staff_puede_editar_beneficiario_de_unidad_inactiva(self):
        self.unidad.estado = EstadoUnidad.INACTIVA
        self.unidad.save(update_fields=["estado"])
        self._auth("staff")

        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.pk}),
            {"beneficiario": {"fecha_ingreso": "2025-01-02"}},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.beneficiario.refresh_from_db()
        self.assertEqual(str(self.beneficiario.fecha_ingreso), "2025-01-02")

    def test_responsable_y_asistente_pueden_gestionar_foto_y_portada_de_su_unidad(self):
        for username, color, role in (
            ("resp", "red", None),
            ("asis", "blue", RolAdultoUnidad.ASISTENTE),
            ("asis", "green", RolAdultoUnidad.RESPONSABLE),
        ):
            with self.subTest(username=username, role=role):
                if role:
                    AdultoUnidadRol.objects.filter(
                        adulto__persona__usuario=self.user_asistente
                    ).update(rol=role)
                self._auth(username)
                image = Image.new("RGB", (1, 1), color=color)
                content = BytesIO()
                image.save(content, format="PNG")
                edit_url = reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.pk})
                response = self.client.patch(
                    edit_url,
                    {"foto": SimpleUploadedFile("beneficiario.png", content.getvalue(), content_type="image/png")},
                    format="multipart",
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
                response = self.client.patch(
                    edit_url,
                    {"portada": SimpleUploadedFile("portada.png", content.getvalue(), content_type="image/png")},
                    format="multipart",
                )
                expected_cover = True
                self.assertEqual(
                    response.status_code,
                    status.HTTP_200_OK if expected_cover else status.HTTP_403_FORBIDDEN,
                    response.data,
                )
                response = self.client.patch(
                    edit_url,
                    {"restaurar_foto": "true"},
                    format="multipart",
                )
                self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
                response = self.client.patch(
                    edit_url,
                    {"restaurar_portada": "true"},
                    format="multipart",
                )
                self.assertEqual(
                    response.status_code,
                    status.HTTP_200_OK if expected_cover else status.HTTP_403_FORBIDDEN,
                    response.data,
                )

    def test_edicion_compuesta_limpia_archivos_si_falla_validacion_posterior(self):
        """Uploads must not survive a rollback caused after Persona.save()."""
        old_foto_name = self.beneficiario.persona.foto.name
        existing_files = {}
        for directory in ("personas/fotos", "personas/portadas"):
            path = f"{settings.MEDIA_ROOT}/{directory}"
            existing_files[directory] = set(os.listdir(path)) if os.path.isdir(path) else set()

        def uploaded(name):
            content = BytesIO()
            Image.new("RGB", (1, 1), color="white").save(content, format="PNG")
            return SimpleUploadedFile(name, content.getvalue(), content_type="image/png")

        with self.assertRaises(ValidationError):
            with patch.object(Beneficiario, "full_clean", side_effect=ValidationError("fallo posterior")):
                edit_beneficiario_compuesto(
                    user=self.user_asistente,
                    beneficiario=self.beneficiario,
                    data={
                        "persona": {
                            "foto": uploaded("rollback-foto.png"),
                            "portada": uploaded("rollback-portada.png"),
                        }
                    },
                )

        self.beneficiario.persona.refresh_from_db()
        self.assertEqual(self.beneficiario.persona.foto.name, old_foto_name)
        for directory in ("personas/fotos", "personas/portadas"):
            path = f"{settings.MEDIA_ROOT}/{directory}"
            current_files = set(os.listdir(path)) if os.path.isdir(path) else set()
            self.assertEqual(current_files, existing_files[directory])

    def test_colaborador_y_unidad_ajena_no_tienen_capacidad_ni_descarga_de_imagenes(self):
        for username, beneficiary in (("colab", self.beneficiario), ("asis", self.beneficiario_otro)):
            with self.subTest(username=username):
                self._auth(username)
                detail = self.client.get(reverse("v1:beneficiarios-detail", kwargs={"pk": beneficiary.pk}))
                self.assertEqual(detail.status_code, status.HTTP_200_OK if username == "colab" else status.HTTP_404_NOT_FOUND)
                if username == "colab":
                    self.assertFalse(detail.data["meta"]["permissions"]["can_download_photo"])
                    self.assertFalse(detail.data["meta"]["permissions"]["can_download_portada"])
                for route in ("v1:personas-foto", "v1:personas-portada"):
                    response = self.client.get(reverse(route, kwargs={"pk": beneficiary.persona_id}))
                    self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_responsable_grupo_no_descarga_imagenes_de_beneficiario_sin_unidad_activa(self):
        self._auth("resp")
        self.unidad.estado = EstadoUnidad.INACTIVA
        self.unidad.save(update_fields=["estado"])

        for route in ("v1:personas-foto", "v1:personas-portada"):
            response = self.client.get(reverse(route, kwargs={"pk": self.beneficiario.persona_id}))
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_edicion_beneficiario_get_expone_capacidades_y_campos_editables(self):
        self._auth("asis")
        response = self.client.get(reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.id}))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        permissions = response.data["meta"]["permissions"]
        self.assertEqual(
            set(("can_edit", "can_edit_identity", "can_edit_contact", "can_replace_photo", "can_replace_portada", "can_download_portada", "can_edit_profile_data", "can_reassign_unit")),
            set(permissions),
        )
        self.assertTrue(permissions["can_edit"])
        self.assertTrue(permissions["can_edit_identity"])
        self.assertTrue(permissions["can_edit_contact"])
        self.assertTrue(permissions["can_edit_profile_data"])
        self.assertTrue(permissions["can_reassign_unit"])
        self.assertEqual(response.data["data"]["contexto"]["rama"]["nombre"], "Rama RBAC")
        self.assertEqual(response.data["data"]["contexto"]["unidad"]["nombre"], "Unidad RBAC")
        self.assertIn("fecha_ingreso", response.data["data"]["beneficiario"])
        self.assertEqual(
            set(response.data["data"]["persona"]),
            {"rut", "nombres", "nombre_social", "apellidos", "fecha_nacimiento", "sexo", "direccion", "telefono", "email", "portada_disponible"},
        )
        self.assertIn("rut", response.data["data"]["persona"])
        self.assertNotIn("estado", response.data["data"]["persona"])

    def test_asistente_puede_editar_identidad_de_beneficiario_sin_rut(self):
        self._auth("asis")
        self.beneficiario.persona.foto = None
        self.beneficiario.persona.save(update_fields=["foto"])
        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.id}),
            {"persona": {
                "nombres": "Nombre actualizado",
                "nombre_social": "Nombre social",
                "apellidos": "Apellido actualizado",
                "fecha_nacimiento": "2012-12-31",
                "sexo": SexoPersona.FEMENINO,
            }},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.beneficiario.persona.refresh_from_db()
        self.assertEqual(self.beneficiario.persona.nombres, "Nombre actualizado")
        self.assertEqual(self.beneficiario.persona.nombre_social, "Nombre social")
        self.assertEqual(self.beneficiario.persona.apellidos, "Apellido actualizado")
        self.assertEqual(str(self.beneficiario.persona.fecha_nacimiento), "2012-12-31")
        self.assertEqual(self.beneficiario.persona.sexo, SexoPersona.FEMENINO)

    def test_asistente_puede_editar_rut_de_beneficiario_autorizado_y_se_normaliza(self):
        self._auth("asis")
        self.beneficiario.persona.foto = None
        self.beneficiario.persona.save(update_fields=["foto"])
        before_nombre = self.beneficiario.persona.nombres
        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.id}),
            {"persona": {"rut": "20.000.011-0", "nombres": "Nombre actualizado"}},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.beneficiario.persona.refresh_from_db()
        self.assertEqual(self.beneficiario.persona.rut, "20000011-0")
        self.assertNotEqual(self.beneficiario.persona.nombres, before_nombre)

    def test_reasignacion_compuesta_persiste_unidad_y_deriva_rama(self):
        self._auth("resp")
        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.id}),
            {"beneficiario": {"unidad": self.unidad_misma_grupo.id}},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.beneficiario.refresh_from_db()
        self.assertEqual(self.beneficiario.unidad_id, self.unidad_misma_grupo.id)
        self.assertEqual(self.beneficiario.rama_actual_id, self.unidad_misma_grupo.rama_id)

    def test_reasignacion_fuera_del_grupo_no_muta_el_origen(self):
        self._auth("resp")
        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.id}),
            {"beneficiario": {"unidad": self.unidad_otra.id}},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.beneficiario.refresh_from_db()
        self.assertEqual(self.beneficiario.unidad_id, self.unidad.id)

    def test_edicion_beneficiario_rechaza_inyeccion_anidada_sin_escritura(self):
        self._auth("asis")
        before = self.beneficiario.persona.estado
        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": self.beneficiario.id}),
            {"persona": {"estado": "INACTIVO"}},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Persona.objects.get(pk=self.beneficiario.persona_id).estado, before)

    def test_guardian_hibrido_no_usa_excepcion_propia_para_contacto_de_beneficiario(self):
        user = get_user_model().objects.create_user("hybrid", email="hybrid@example.test", password="testpass123")
        persona = Persona.objects.create(
            usuario=user,
            rut="20.000.011-2",
            nombres="Hibrido",
            apellidos="Beneficiario",
            fecha_nacimiento="2013-04-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Original",
            telefono="11",
        )
        beneficiary = Beneficiario.objects.create(
            persona=persona,
            rama_actual=self.rama,
            unidad=self.unidad,
            fecha_ingreso=timezone.localdate(),
        )
        guardian = Apoderado.objects.create(persona=persona)
        ApoderadoBeneficiario.objects.create(
            apoderado=guardian,
            beneficiario=self.beneficiario,
            parentesco=Parentesco.MADRE,
        )
        ApoderadoBeneficiario.objects.create(
            apoderado=guardian,
            beneficiario=beneficiary,
            parentesco=Parentesco.MADRE,
        )
        self.client.force_authenticate(user=user)

        detail = self.client.get(reverse("v1:beneficiarios-edicion", kwargs={"pk": beneficiary.id}))
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertFalse(detail.data["meta"]["permissions"]["can_edit_contact"])
        response = self.client.patch(
            reverse("v1:beneficiarios-edicion", kwargs={"pk": beneficiary.id}),
            {"persona": {"direccion": "No autorizado"}},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Persona.objects.get(pk=persona.pk).direccion, "Original")

    def test_asistente_puede_crear_progresion_unidad(self):
        self._auth("asis")
        response = self.client.post(
            reverse("v1:progresiones-list"),
            {
                "beneficiario": self.beneficiario.id,
                "fecha": str(timezone.localdate()),
                "tipo": TipoRegistroProgresion.DURANTE_CICLO,
                "texto": "Avance",
                "areas": [self.area.id],
                "confirmar_sin_ciclo": True,
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_apoderado_edita_solo_su_persona(self):
        self._auth("apo")
        response_ok = self.client.patch(
            reverse("v1:apoderados-edicion", kwargs={"pk": self.rel.apoderado_id}),
            {"persona": {"telefono": "999"}},
            format="json",
        )
        self.assertEqual(response_ok.status_code, status.HTTP_200_OK)

        response_forbidden = self.client.patch(
            reverse("v1:personas-detail", kwargs={"pk": self.beneficiario.persona.id}),
            {"telefono": "888"},
            format="json",
        )
        self.assertEqual(response_forbidden.status_code, status.HTTP_403_FORBIDDEN)

    def test_apoderado_puede_actualizar_sus_datos_personales(self):
        self._auth("apo")

        response = self.client.patch(
            reverse("v1:personas-detail", kwargs={"pk": self.user_apo.persona.id}),
            {"nombres": "Cambio no autorizado", "telefono": "999"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user_apo.persona.refresh_from_db()
        self.assertEqual(self.user_apo.persona.nombres, "Cambio no autorizado")

    def test_responsable_grupo_edita_persona_de_adulto_en_su_unica_unidad(self):
        persona = Persona.objects.create(
            rut="20.000.020-k", nombres="Adulto", apellidos="Una Unidad",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO,
            direccion="Original", telefono="20",
        )
        adult = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad,
            adulto=adult,
            rol=RolAdultoUnidad.ASISTENTE,
        )
        target_url = reverse("v1:personas-detail", kwargs={"pk": persona.pk})
        self._auth("resp")

        self.assertEqual(
            self.client.patch(target_url, {"nombres": "Actualizada"}, format="json").status_code,
            status.HTTP_200_OK,
        )
        self.assertEqual(
            self.client.patch(target_url, {"telefono": "777"}, format="json").status_code,
            status.HTTP_200_OK,
        )

    def test_responsable_de_unidad_no_edita_perfil_con_alcance_adicional_y_no_identidad(self):
        shared_persona = Persona.objects.create(
            rut="20.000.023-4", nombres="Adulto", apellidos="Dos Unidades",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO,
            direccion="Original", telefono="23",
        )
        shared_adulto = Adulto.objects.create(
            persona=shared_persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=shared_adulto, rol=RolAdultoUnidad.ASISTENTE)
        shared_guardian = Apoderado.objects.create(persona=shared_persona)
        scoped_beneficiary = Beneficiario.objects.create(
            persona=Persona.objects.create(
                rut="20.000.025-0", nombres="Beneficiario", apellidos="Misma Unidad",
                fecha_nacimiento="2013-01-01", sexo=SexoPersona.MASCULINO,
                direccion="Dir", telefono="25",
            ),
            rama_actual=self.rama,
            unidad=self.unidad_misma_grupo,
            fecha_ingreso=timezone.localdate(),
        )
        ApoderadoBeneficiario.objects.create(
            apoderado=shared_guardian,
            beneficiario=scoped_beneficiary,
            parentesco=Parentesco.MADRE,
        )
        target_url = reverse("v1:personas-detail", kwargs={"pk": shared_persona.pk})

        self._auth("asis")
        self.assertEqual(self.client.patch(target_url, {"telefono": "31"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.patch(target_url, {"nombres": "No"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(self.client.get(target_url).data["meta"]["permissions"]["can_edit"])


    def test_apoderado_hibrido_edita_sus_datos_personales(self):
        # Add a unit-management scope to the guardian to exercise the hybrid case.
        Adulto.objects.create(
            persona=self.user_apo.persona,
            rol_principal=RolAdulto.APODERADO,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=self.user_apo.persona.adulto, rol=RolAdultoUnidad.ASISTENTE
        )
        self._auth("apo")
        url = reverse("v1:personas-detail", kwargs={"pk": self.user_apo.persona.pk})
        self.assertEqual(self.client.patch(url, {"telefono": "42"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        composed_url = reverse("v1:apoderados-edicion", kwargs={"pk": self.rel.apoderado_id})
        self.assertEqual(self.client.patch(composed_url, {"persona": {"telefono": "42"}}, format="json").status_code, status.HTTP_200_OK)
        self.assertEqual(self.client.patch(url, {"nombres": "No"}, format="json").status_code, status.HTTP_403_FORBIDDEN)

    def test_colaborador_y_usuario_sin_persona_no_mutan_persona(self):
        url = reverse("v1:personas-detail", kwargs={"pk": self.beneficiario.persona.pk})
        original = self.beneficiario.persona.telefono
        self._auth("colab")
        self.assertEqual(self.client.patch(url, {"telefono": "51"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.patch(url, {}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self._auth("nopersona")
        self.assertEqual(self.client.patch(url, {"telefono": "52"}, format="json").status_code, status.HTTP_404_NOT_FOUND)
        self.beneficiario.persona.refresh_from_db()
        self.assertEqual(self.beneficiario.persona.telefono, original)

    def test_estado_es_inmutable_incluso_para_staff(self):
        self._auth("staff")
        url = reverse("v1:personas-detail", kwargs={"pk": self.beneficiario.persona.pk})
        response = self.client.patch(url, {"estado": "INACTIVO"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.beneficiario.persona.refresh_from_db()
        self.assertEqual(self.beneficiario.persona.estado, "ACTIVO")

    def test_payload_mixto_no_actualiza_contacto_si_identidad_no_autorizada(self):
        self._auth("asis")
        url = reverse("v1:personas-detail", kwargs={"pk": self.beneficiario.persona.pk})
        response = self.client.patch(url, {"telefono": "61", "nombres": "No"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.beneficiario.persona.refresh_from_db()
        self.assertEqual(self.beneficiario.persona.telefono, "4")
        self.assertEqual(self.beneficiario.persona.nombres, "Ben")

    def test_adulto_activo_sin_asignacion_puede_editar_su_propio_contacto(self):
        user = get_user_model().objects.create_user("unassigned", email="unassigned@example.test", password="testpass123")
        persona = Persona.objects.create(
            usuario=user, rut="20.000.024-2", nombres="Sin", apellidos="Asignacion",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.MASCULINO,
            direccion="Original", telefono="24", email="unassigned@example.test",
        )
        Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        self._auth("unassigned")
        response = self.client.patch(
            reverse("v1:personas-detail", kwargs={"pk": persona.pk}), {"telefono": "99"}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def _valid_pdf(self, name="certificado.pdf"):
        stream = BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        writer.write(stream)
        return SimpleUploadedFile(name, stream.getvalue(), content_type="application/pdf")

    def test_responsable_puede_renovar_certificado_y_preserva_rol(self):
        adulto = self.user_asistente.persona.adulto
        previous_role = adulto.rol_principal
        previous_history_count = adulto.history.count()
        self._auth("resp")

        response = self.client.patch(
            reverse("v1:adultos-certificado", kwargs={"pk": adulto.pk}),
            {
                "certificado_inhabilidades": self._valid_pdf("renovado.pdf"),
                "certificado_vigencia_hasta": str(timezone.localdate() + timezone.timedelta(days=90)),
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        adulto.refresh_from_db()
        self.assertEqual(adulto.rol_principal, previous_role)
        self.assertNotEqual(adulto.certificado_inhabilidades.name, "certificados/test.pdf")
        self.assertTrue(adulto.certificado_inhabilidades.storage.exists(adulto.certificado_inhabilidades.name))
        self.assertGreater(adulto.history.count(), previous_history_count)
        self.assertEqual(adulto.history.first().history_user, self.user_resp)

    def test_asistente_no_puede_renovar_certificado(self):
        self._auth("asis")

        response = self.client.patch(
            reverse("v1:adultos-certificado", kwargs={"pk": self.user_resp.persona.adulto.pk}),
            {
                "certificado_inhabilidades": self._valid_pdf(),
                "certificado_vigencia_hasta": str(timezone.localdate() + timezone.timedelta(days=90)),
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_asistente_no_puede_reasignar_fuera_de_su_unica_unidad(self):
        self._auth("asis")

        same_group = self.client.patch(
            reverse("v1:beneficiarios-asignacion", kwargs={"pk": self.beneficiario.id}),
            {"rama_actual": self.rama.id, "unidad": self.unidad_misma_grupo.id},
            format="json",
        )
        self.assertEqual(same_group.status_code, status.HTTP_403_FORBIDDEN)

        denied = self.client.patch(
            reverse("v1:beneficiarios-asignacion", kwargs={"pk": self.beneficiario.id}),
            {"rama_actual": self.rama.id, "unidad": self.unidad_otra.id},
            format="json",
        )
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)

    def test_reasignacion_rechaza_miembro_de_subgrupo_y_rama_incompatible(self):
        subgrupo = Subgrupo.objects.create(nombre="Patrulla", unidad=self.unidad)
        SubgrupoMiembro.objects.create(subgrupo=subgrupo, beneficiario=self.beneficiario)
        self._auth("staff")

        stranded = self.client.patch(
            reverse("v1:beneficiarios-asignacion", kwargs={"pk": self.beneficiario.id}),
            {"rama_actual": self.rama.id, "unidad": self.unidad_misma_grupo.id},
            format="json",
        )
        self.assertEqual(stranded.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("unidad", stranded.data["error"]["details"])

    def test_reasignacion_rechaza_lider_de_subgrupo(self):
        Subgrupo.objects.create(nombre="Patrulla Liderada", unidad=self.unidad, lider_juvenil=self.beneficiario)
        self._auth("staff")

        response = self.client.patch(
            reverse("v1:beneficiarios-asignacion", kwargs={"pk": self.beneficiario.id}),
            {"rama_actual": self.rama.id, "unidad": self.unidad_misma_grupo.id},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("unidad", response.data["error"]["details"])
        self.beneficiario.refresh_from_db()
        self.assertEqual(self.beneficiario.unidad_id, self.unidad.id)

    def test_responsable_grupo_puede_editar_unidad(self):
        self._auth("resp")
        response = self.client.patch(
            reverse("v1:unidades-detail", kwargs={"pk": self.unidad.id}),
            {"cupo_maximo": 40},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_usuario_autenticado_sin_persona_no_accede_dominio(self):
        self._auth("nopersona")
        grupos = self.client.get(reverse("v1:grupos-list"))
        self.assertEqual(grupos.status_code, status.HTTP_200_OK)
        self.assertEqual(grupos.data["data"], [])

        dashboard = self.client.get(reverse("v1:dashboard-grupo", kwargs={"pk": self.grupo.id}))
        self.assertEqual(dashboard.status_code, status.HTTP_403_FORBIDDEN)

    def test_colaborador_no_lista_beneficiarios_de_otra_unidad(self):
        self._auth("colab")
        response = self.client.get(reverse("v1:beneficiarios-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = {item["id"] for item in response.data["data"]}
        self.assertIn(self.beneficiario.id, ids)
        self.assertNotIn(self.beneficiario_otro.id, ids)

    def test_colaborador_no_lista_subgrupos_de_otra_unidad(self):
        subgrupo_local = Subgrupo.objects.create(nombre="Patrulla Local", unidad=self.unidad)
        subgrupo_otro = Subgrupo.objects.create(nombre="Patrulla Otra", unidad=self.unidad_otra)
        self._auth("colab")
        response = self.client.get(reverse("v1:subgrupos-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = {item["id"] for item in response.data["data"]}
        self.assertIn(subgrupo_local.id, ids)
        self.assertNotIn(subgrupo_otro.id, ids)

    def test_adulto_unidad_ve_solo_sus_unidades_en_estructura_grupo(self):
        subgrupo_local = Subgrupo.objects.create(nombre="Patrulla Local Estructura", unidad=self.unidad)
        Subgrupo.objects.create(nombre="Patrulla Privada", unidad=self.unidad_misma_grupo)
        persona_adulta_privada = Persona.objects.create(
            rut="20.000.011-2",
            nombres="Adulta",
            apellidos="Privada",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.FEMENINO,
            direccion="Dir",
            telefono="11",
        )
        adulta_privada = Adulto.objects.create(
            persona=persona_adulta_privada,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad_misma_grupo,
            adulto=adulta_privada,
            rol=RolAdultoUnidad.ASISTENTE,
        )
        self._auth("colab")

        response = self.client.get(reverse("v1:grupos-estructura", kwargs={"pk": self.grupo.id}))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        estructura = response.data["data"]
        unidades = [unidad for rama in estructura["ramas"] for unidad in rama["unidades"]]
        unit_ids = {unidad["id"] for unidad in unidades}
        serialized = str(estructura)

        self.assertEqual(unit_ids, {self.unidad.id})
        self.assertEqual(estructura["resumen"]["total_unidades"], 1)
        self.assertIn(subgrupo_local.id, {item["id"] for item in unidades[0]["subgrupos"]})
        self.assertNotIn(self.unidad_misma_grupo.id, unit_ids)
        self.assertNotIn(self.beneficiario_mismo_grupo.persona.rut, serialized)
        self.assertNotIn("MismoGrupo", serialized)
        self.assertNotIn(persona_adulta_privada.rut, serialized)
        self.assertNotIn("Privada", serialized)

    def test_asistente_ve_estructura_completa_del_grupo_sin_rut(self):
        subgrupo = Subgrupo.objects.create(
            nombre="Patrulla Asistente", unidad=self.unidad_misma_grupo
        )
        self._auth("asis")

        response = self.client.get(
            reverse("v1:grupos-estructura", kwargs={"pk": self.grupo.id})
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        estructura = response.data["data"]
        unidades = [unidad for rama in estructura["ramas"] for unidad in rama["unidades"]]
        unit_ids = {unidad["id"] for unidad in unidades}
        serialized = str(estructura)

        self.assertEqual(unit_ids, {self.unidad.id, self.unidad_misma_grupo.id})
        self.assertEqual(estructura["resumen"]["total_unidades"], 2)
        self.assertIn(
            subgrupo.id,
            {item["id"] for unidad in unidades for item in unidad["subgrupos"]},
        )
        self.assertNotIn(self.beneficiario_mismo_grupo.persona.rut, serialized)

    def test_responsable_grupo_ve_estructura_completa(self):
        self._auth("resp")

        response = self.client.get(reverse("v1:grupos-estructura", kwargs={"pk": self.grupo.id}))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        unit_ids = {unidad["id"] for rama in response.data["data"]["ramas"] for unidad in rama["unidades"]}
        self.assertEqual(unit_ids, {self.unidad.id, self.unidad_misma_grupo.id})

    def test_apoderado_y_usuario_sin_persona_no_acceden_estructura(self):
        for username in ("apo", "nopersona"):
            self._auth(username)
            response = self.client.get(reverse("v1:grupos-estructura", kwargs={"pk": self.grupo.id}))
            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_apoderado_no_lista_beneficiarios_no_relacionados(self):
        self._auth("apo")
        response = self.client.get(reverse("v1:beneficiarios-list"))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = {item["id"] for item in response.data["data"]}
        self.assertEqual(ids, {self.beneficiario.id})

    def test_opciones_unidades_staff_incluye_activas_e_inactivas_y_payload_minimo(self):
        self.unidad_misma_grupo.estado = "INACTIVA"
        self.unidad_misma_grupo.save()
        self._auth("staff")

        response = self.client.get(
            reverse("v1:unidades-opciones-unidades"), {"rama_id": self.rama.id}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(
            {item["id"] for item in response.data["data"]},
            {self.unidad.id, self.unidad_misma_grupo.id, self.unidad_otra.id},
        )
        self.assertEqual(
            set(response.data["data"][0]), {"id", "nombre", "grupo_nombre", "rama", "estado"}
        )
        self.assertEqual(
            [(item["grupo_nombre"], item["nombre"]) for item in response.data["data"]],
            sorted((item["grupo_nombre"], item["nombre"]) for item in response.data["data"]),
        )

    def test_opciones_unidades_resp_y_adulto_unidad_respetan_alcance(self):
        self._auth("resp")
        responsable_response = self.client.get(
            reverse("v1:unidades-opciones-unidades"), {"rama_id": self.rama.id}
        )
        self.assertEqual(responsable_response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            {item["id"] for item in responsable_response.data["data"]},
            {self.unidad.id, self.unidad_misma_grupo.id},
        )

        self._auth("asis")
        unidad_response = self.client.get(
            reverse("v1:unidades-opciones-unidades"), {"rama_id": self.rama.id}
        )
        self.assertEqual(unidad_response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in unidad_response.data["data"]}, {self.unidad.id})

    def test_opciones_unidades_apoderado_incluye_solo_unidad_de_beneficiario_relacionado(self):
        self._auth("apo")

        response = self.client.get(
            reverse("v1:unidades-opciones-unidades"), {"rama_id": self.rama.id}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in response.data["data"]}, {self.unidad.id})
        self.assertNotIn(self.unidad_otra.id, {item["id"] for item in response.data["data"]})

    def test_opciones_unidades_requiere_rama_id_entero_positivo(self):
        self._auth("staff")
        url = reverse("v1:unidades-opciones-unidades")

        for params in ({}, {"rama_id": "invalida"}, {"rama_id": 0}, {"rama_id": -1}):
            response = self.client.get(url, params)
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertFalse(response.data["success"])
            self.assertIn("rama_id", response.data["error"]["details"])

    def test_opciones_unidades_requiere_autenticacion(self):
        response = self.client.get(
            reverse("v1:unidades-opciones-unidades"), {"rama_id": self.rama.id}
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertFalse(response.data["success"])

    def test_opciones_unidades_devuelve_todas_las_opciones_sin_paginar(self):
        unidades_adicionales = [
            Unidad(grupo=self.grupo, rama=self.rama, nombre=f"Unidad masiva {indice:02d}")
            for indice in range(21)
        ]
        Unidad.objects.bulk_create(unidades_adicionales)
        self._auth("staff")

        response = self.client.get(
            reverse("v1:unidades-opciones-unidades"), {"rama_id": self.rama.id}
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data["data"]), 24)
        self.assertNotIn("meta", response.data)

    def test_listados_omiten_pii_y_ruta_de_certificado(self):
        self._auth("staff")

        personas = self.client.get(reverse("v1:personas-list"))
        adultos = self.client.get(reverse("v1:adultos-list"))

        self.assertEqual(personas.status_code, status.HTTP_200_OK)
        self.assertEqual(set(personas.data["data"][0]), {"id", "nombre_completo", "estado"})
        self.assertNotIn("rut", str(personas.data["data"]))
        self.assertNotIn("telefono", str(personas.data["data"]))
        self.assertNotIn("email", str(personas.data["data"]))
        self.assertEqual(adultos.status_code, status.HTTP_200_OK)
        self.assertNotIn("certificado_inhabilidades", str(adultos.data["data"]))

    def _get_detail_permissions(self, url_name, pk):
        response = self.client.get(reverse(url_name, kwargs={"pk": pk}))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        permissions = response.data["meta"]["permissions"]
        self.assertTrue(all(isinstance(value, bool) for value in permissions.values()))
        return response, permissions

    def test_staff_recibe_contratos_de_permisos_en_detalles(self):
        self._auth("staff")

        persona_response, persona_permissions = self._get_detail_permissions(
            "v1:personas-detail", self.beneficiario.persona_id
        )
        adulto_response, adulto_permissions = self._get_detail_permissions(
            "v1:adultos-detail", self.user_resp.persona.adulto.id
        )
        beneficiario_response, beneficiario_permissions = self._get_detail_permissions(
            "v1:beneficiarios-detail", self.beneficiario.id
        )
        apoderado_response, apoderado_permissions = self._get_detail_permissions(
            "v1:apoderados-detail", self.rel.apoderado_id
        )
        _, unidad_permissions = self._get_detail_permissions("v1:unidades-detail", self.unidad.id)

        self.assertEqual(persona_permissions, {"can_edit": True, "can_edit_identity": True, "can_edit_contact": True, "can_replace_photo": True, "can_download_photo": True, "can_replace_portada": True, "can_download_portada": True})
        self.assertEqual(
            adulto_permissions,
            {"can_edit": True, "can_edit_persona": True, "can_manage_adult_assignments": True, "can_download_photo": True, "can_replace_photo": True, "can_download_portada": True, "can_replace_portada": True, "can_download_certificate": True, "can_renew_certificate": True, "can_send_invitation": False, "can_deactivate": True, "can_reactivate": False},
        )
        self.assertEqual(
            beneficiario_permissions,
            {"can_edit": True, "can_edit_identity": True, "can_edit_contact": True, "can_edit_profile_data": True, "can_download_photo": True, "can_replace_photo": True, "can_download_portada": True, "can_replace_portada": True, "can_manage_progression": True, "can_view_medical_records": True, "can_reassign_unit": True, "can_add_apoderado": True, "can_deactivate": True, "can_reactivate": False},
        )
        self.assertEqual(
            apoderado_permissions,
            {
                "can_edit": True,
                "can_download_photo": True,
                "can_edit_committee": True,
                "can_edit_relationships": True,
                "can_manage_beneficiaries": True,
            },
        )
        self.assertEqual(
            unidad_permissions,
            {
                "can_edit": True,
                "can_create_subgroup": True,
                "can_manage_memberships": True,
                "can_manage_adult_assignments": True,
                "can_manage_branding": True,
                "can_manage_ciclos": True,
                "can_reactivate": False,
            },
        )
        self.assertTrue(persona_response.data["data"]["foto_disponible"])
        self.assertTrue(adulto_response.data["data"]["certificado_disponible"])
        self.assertTrue(beneficiario_response.data["data"]["persona"]["foto_disponible"])
        self.assertNotIn("foto", persona_response.data["data"])
        self.assertNotIn("certificado_inhabilidades", adulto_response.data["data"])
        self.assertEqual(beneficiario_response.data["data"]["rama_nombre"], self.rama.nombre)
        self.assertEqual(beneficiario_response.data["data"]["unidad_nombre"], self.unidad.nombre)
        self.assertEqual(beneficiario_response.data["data"]["grupo_nombre"], self.grupo.nombre_oficial)

        serialized = str(
            [
                persona_response.data["data"],
                adulto_response.data["data"],
                beneficiario_response.data["data"],
                apoderado_response.data["data"],
            ]
        )
        self.assertNotIn("/media/", serialized)
        self.assertNotIn("personas/fotos/", serialized)
        self.assertNotIn("certificados/", serialized)

    def test_responsable_recibe_permisos_de_su_grupo(self):
        self._auth("resp")

        _, persona_permissions = self._get_detail_permissions("v1:personas-detail", self.beneficiario.persona_id)
        adulto_response, adulto_permissions = self._get_detail_permissions(
            "v1:adultos-detail", self.user_asistente.persona.adulto.id
        )
        _, beneficiario_permissions = self._get_detail_permissions("v1:beneficiarios-detail", self.beneficiario.id)
        _, apoderado_permissions = self._get_detail_permissions("v1:apoderados-detail", self.rel.apoderado_id)
        _, unidad_permissions = self._get_detail_permissions("v1:unidades-detail", self.unidad.id)

        self.assertEqual(persona_permissions, {"can_edit": True, "can_edit_identity": True, "can_edit_contact": True, "can_replace_photo": True, "can_download_photo": True, "can_replace_portada": True, "can_download_portada": True})
        self.assertEqual(
            adulto_permissions,
            {"can_edit": True, "can_edit_persona": True, "can_manage_adult_assignments": True, "can_download_photo": True, "can_replace_photo": True, "can_download_portada": True, "can_replace_portada": True, "can_download_certificate": True, "can_renew_certificate": True, "can_send_invitation": False, "can_deactivate": True, "can_reactivate": False},
        )
        self.assertTrue(adulto_response.data["data"]["certificado_disponible"])
        self.assertEqual(
            beneficiario_permissions,
            {"can_edit": True, "can_edit_identity": True, "can_edit_contact": True, "can_edit_profile_data": True, "can_download_photo": True, "can_replace_photo": True, "can_download_portada": True, "can_replace_portada": True, "can_manage_progression": True, "can_view_medical_records": True, "can_reassign_unit": True, "can_add_apoderado": True, "can_deactivate": True, "can_reactivate": False},
        )
        self.assertEqual(
            apoderado_permissions,
            {
                "can_edit": True,
                "can_download_photo": False,
                "can_edit_committee": False,
                "can_edit_relationships": True,
                "can_manage_beneficiaries": True,
            },
        )
        self.assertEqual(
            unidad_permissions,
            {
                "can_edit": True,
                "can_create_subgroup": True,
                "can_manage_memberships": True,
                "can_manage_adult_assignments": True,
                "can_manage_branding": True,
                "can_manage_ciclos": True,
                "can_reactivate": False,
            },
        )

    def test_asistente_y_colaborador_reciben_permisos_segun_su_rol(self):
        cases = (
            ("asis", {"can_edit": True, "can_edit_identity": True, "can_edit_contact": True, "can_edit_profile_data": True, "can_download_photo": True, "can_replace_photo": True, "can_download_portada": True, "can_replace_portada": True, "can_manage_progression": True, "can_view_medical_records": True, "can_reassign_unit": True, "can_add_apoderado": True, "can_deactivate": True, "can_reactivate": False}),
            ("colab", {"can_edit": False, "can_edit_identity": False, "can_edit_contact": False, "can_edit_profile_data": False, "can_download_photo": False, "can_replace_photo": False, "can_download_portada": False, "can_replace_portada": False, "can_manage_progression": False, "can_view_medical_records": False, "can_reassign_unit": False, "can_add_apoderado": False, "can_deactivate": False, "can_reactivate": False}),
        )

        for username, expected_beneficiario_permissions in cases:
            with self.subTest(username=username):
                self._auth(username)
                persona_response, persona_permissions = self._get_detail_permissions(
                    "v1:personas-detail", self.beneficiario.persona_id
                )
                _, beneficiario_permissions = self._get_detail_permissions("v1:beneficiarios-detail", self.beneficiario.id)
                _, apoderado_permissions = self._get_detail_permissions("v1:apoderados-detail", self.rel.apoderado_id)
                _, unidad_permissions = self._get_detail_permissions("v1:unidades-detail", self.unidad.id)

                expected_persona_edit = username == "asis"
                self.assertEqual(
                    persona_permissions,
                    {
                        "can_edit": expected_persona_edit,
                        "can_edit_identity": False,
                        "can_edit_contact": expected_persona_edit,
                        "can_replace_photo": username == "asis",
                        "can_download_photo": username == "asis",
                        "can_replace_portada": username != "colab",
                        "can_download_portada": username == "asis",
                    },
                )
                self.assertEqual(persona_response.data["data"]["foto_disponible"], username == "asis")
                self.assertEqual(beneficiario_permissions, expected_beneficiario_permissions)
                self.assertEqual(
                    apoderado_permissions,
                    {
                        "can_edit": username == "asis",
                        "can_download_photo": False,
                        "can_edit_committee": False,
                        "can_edit_relationships": username == "asis",
                        "can_manage_beneficiaries": username == "asis",
                    },
                )
                self.assertEqual(
                    unidad_permissions,
                    {
                        "can_edit": False,
                        "can_create_subgroup": username == "asis",
                        "can_manage_memberships": username == "asis",
                        "can_manage_adult_assignments": False,
                        "can_manage_branding": False,
                        "can_manage_ciclos": username == "asis",
                        "can_reactivate": False,
                    },
                )

    def test_apoderado_recibe_permisos_solo_para_su_ficha_y_beneficiario(self):
        self._auth("apo")

        _, persona_permissions = self._get_detail_permissions("v1:personas-detail", self.user_apo.persona.id)
        beneficiario_response, beneficiario_permissions = self._get_detail_permissions(
            "v1:beneficiarios-detail", self.beneficiario.id
        )
        _, apoderado_permissions = self._get_detail_permissions("v1:apoderados-detail", self.rel.apoderado_id)

        self.assertEqual(persona_permissions, {"can_edit": True, "can_edit_identity": True, "can_edit_contact": True, "can_replace_photo": False, "can_download_photo": True, "can_replace_portada": False, "can_download_portada": False})
        self.assertEqual(
            beneficiario_permissions,
            {"can_edit": False, "can_edit_identity": False, "can_edit_contact": False, "can_edit_profile_data": False, "can_download_photo": True, "can_replace_photo": False, "can_download_portada": True, "can_replace_portada": False, "can_manage_progression": False, "can_view_medical_records": False, "can_reassign_unit": False, "can_add_apoderado": False, "can_deactivate": False, "can_reactivate": False},
        )
        self.assertTrue(beneficiario_response.data["data"]["persona"]["foto_disponible"])
        self.assertEqual(
            apoderado_permissions,
            {
                "can_edit": True,
                "can_download_photo": True,
                "can_edit_committee": False,
                "can_edit_relationships": False,
                "can_manage_beneficiaries": False,
            },
        )

    def test_apoderado_no_lista_coapoderados(self):
        persona_coapoderado = Persona.objects.create(
            rut="20.000.012-0",
            nombres="Co",
            apellidos="Apoderado",
            fecha_nacimiento="1982-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="12",
        )
        coapoderado = Apoderado.objects.create(persona=persona_coapoderado)
        ApoderadoBeneficiario.objects.create(
            apoderado=coapoderado,
            beneficiario=self.beneficiario,
            parentesco=Parentesco.PADRE,
        )
        self._auth("apo")

        apoderados = self.client.get(reverse("v1:apoderados-list"))

        self.assertEqual(apoderados.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in apoderados.data["data"]}, {self.rel.apoderado_id})
        self.assertNotIn("Co Apoderado", str(apoderados.data["data"]))

    def test_apoderado_beneficiarios_filtra_por_apoderado_y_expone_gestion_minima(self):
        second_apoderado = Apoderado.objects.create(
            persona=Persona.objects.create(
                rut="20.000.011-7", nombres="Segundo", apellidos="Guardian",
                fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO, direccion="Dir", telefono="7",
            )
        )
        second_relation = ApoderadoBeneficiario.objects.create(
            apoderado=second_apoderado, beneficiario=self.beneficiario,
            parentesco=Parentesco.TUTOR, autoriza_salidas_terreno=False,
        )
        self._auth("staff")

        response = self.client.get(
            reverse("v1:apoderados-beneficiarios-list"),
            {"apoderado_id": second_apoderado.id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data["data"]], [second_relation.id])
        item = response.data["data"][0]
        self.assertEqual(item["beneficiario_persona_nombre"], "Ben Uno")
        self.assertEqual(item["beneficiario_persona_estado"], EstadoPersona.ACTIVO)
        self.assertEqual(item["beneficiario_unidad_nombre"], self.unidad.nombre)
        self.assertEqual(item["beneficiario_rama_nombre"], self.rama.nombre)
        self.assertTrue(item["can_manage"])
        # Both the beneficiary and the guardian must retain another active
        # relationship after this one is removed.
        self.assertFalse(item["can_unlink"])
        serialized = str(response.data["data"])
        self.assertNotIn("20.000.003-k", serialized)
        self.assertNotIn("telefono", serialized)
        self.assertNotIn("direccion", serialized)
        self.assertNotIn("email", serialized)

    def test_apoderado_beneficiario_post_reactiva_relacion_dada_de_baja(self):
        apoderado = Apoderado.objects.create(
            persona=Persona.objects.create(
                rut="20.000.013-3", nombres="Reactivar", apellidos="Apoderado",
                fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO, direccion="Dir", telefono="10",
            )
        )
        relation = ApoderadoBeneficiario.objects.create(
            apoderado=apoderado,
            beneficiario=self.beneficiario,
            parentesco=Parentesco.TUTOR,
            activo=False,
            fecha_baja=timezone.now(),
            motivo_baja="Cambio previo",
        )
        self._auth("staff")

        response = self.client.post(
            reverse("v1:apoderados-beneficiarios-list"),
            {
                "apoderado": apoderado.id,
                "beneficiario": self.beneficiario.id,
                "parentesco": Parentesco.MADRE,
                "autoriza_salidas_terreno": False,
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["data"]["id"], relation.id)
        relation.refresh_from_db()
        self.assertTrue(relation.activo)
        self.assertIsNone(relation.fecha_baja)
        self.assertEqual(relation.motivo_baja, "")
        self.assertIsNone(relation.baja_por)
        self.assertEqual(relation.parentesco, Parentesco.MADRE)

    def test_apoderado_beneficiarios_no_expone_gestion_a_su_propio_guardian(self):
        self._auth("apo")

        response = self.client.get(
            reverse("v1:apoderados-beneficiarios-list"),
            {"apoderado_id": self.rel.apoderado_id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        item = response.data["data"][0]
        self.assertEqual(item["beneficiario_persona_nombre"], "Ben Uno")
        self.assertFalse(item["can_manage"])
        self.assertFalse(item["can_unlink"])

    def test_apoderado_beneficiarios_filtra_por_actor_sin_ampliar_alcance(self):
        other_guardian = Apoderado.objects.create(
            persona=Persona.objects.create(
                rut="20.000.012-0", nombres="Ben", apellidos="Otro",
                fecha_nacimiento="2013-02-01", sexo=SexoPersona.MASCULINO, direccion="Dir", telefono="9",
            )
        )
        other_relation = ApoderadoBeneficiario.objects.create(
            apoderado=other_guardian, beneficiario=self.beneficiario_otro, parentesco=Parentesco.MADRE,
        )

        self._auth("asis")
        response = self.client.get(
            reverse("v1:apoderados-beneficiarios-list"),
            {"apoderado_id": other_guardian.id},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["data"], [])

        self._auth("staff")
        response = self.client.get(
            reverse("v1:apoderados-beneficiarios-list"),
            {"apoderado_id": other_guardian.id},
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data["data"]], [other_relation.id])
        self.assertTrue(response.data["data"][0]["can_manage"])
        self.assertFalse(response.data["data"][0]["can_unlink"])

    def test_apoderado_beneficiarios_lista_paginada(self):
        apoderado = self.rel.apoderado
        for indice in range(21):
            persona = Persona.objects.create(
                rut=f"20.000.20{indice:02d}-7", nombres=f"Ben {indice}", apellidos=f"Uno {indice}",
                fecha_nacimiento="2013-01-01", sexo=SexoPersona.MASCULINO, direccion="Dir", telefono=str(30 + indice),
            )
            beneficiario = Beneficiario.objects.create(
                persona=persona, rama_actual=self.rama, unidad=self.unidad, fecha_ingreso=timezone.localdate(),
            )
            ApoderadoBeneficiario.objects.create(
                apoderado=apoderado, beneficiario=beneficiario, parentesco=Parentesco.MADRE,
            )

        self._auth("staff")
        first_page = self.client.get(reverse("v1:apoderados-beneficiarios-list"), {"page": 1})
        second_page = self.client.get(reverse("v1:apoderados-beneficiarios-list"), {"page": 2})

        self.assertEqual(first_page.status_code, status.HTTP_200_OK)
        self.assertEqual(second_page.status_code, status.HTTP_200_OK)
        self.assertEqual(first_page.data["meta"]["count"], 22)
        self.assertEqual(len(first_page.data["data"]), 20)
        self.assertEqual(len(second_page.data["data"]), 2)

    def test_apoderado_lista_solo_sus_beneficiarios_activos_sin_pii(self):
        self._auth("apo")

        response = self.client.get(
            reverse("v1:apoderados-beneficiarios-list"),
            {"apoderado_id": self.rel.apoderado_id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data["data"]], [self.rel.id])
        item = response.data["data"][0]
        self.assertEqual(item["beneficiario_persona_nombre"], "Ben Uno")
        self.assertEqual(item["beneficiario_unidad_nombre"], self.unidad.nombre)
        self.assertEqual(item["beneficiario_rama_nombre"], self.rama.nombre)
        serialized = str(response.data["data"])
        self.assertNotIn("20.000.003-k", serialized)
        self.assertNotIn("telefono", serialized)
        self.assertNotIn("direccion", serialized)

    def test_usuario_hibrido_suma_alcance_apoderado_y_unidad(self):
        adulto = Adulto.objects.create(
            persona=self.user_apo.persona,
            rol_principal=RolAdulto.APODERADO,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad_otra, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)
        self._auth("apo")

        response = self.client.get(reverse("v1:beneficiarios-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["id"] for item in response.data["data"]}, {self.beneficiario.id, self.beneficiario_otro.id})

    def test_beneficiarios_filtran_sin_ampliar_alcance(self):
        self._auth("colab")

        response = self.client.get(reverse("v1:beneficiarios-list"), {"unidad_id": self.unidad_otra.id})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["data"], [])

    def test_beneficiarios_sin_subgrupo_respeta_scope_y_unidad(self):
        subgrupo = Subgrupo.objects.create(nombre="Patrulla con miembro", unidad=self.unidad)
        SubgrupoMiembro.objects.create(subgrupo=subgrupo, beneficiario=self.beneficiario)

        persona_sin_subgrupo = Persona.objects.create(
            rut="20.000.012-0",
            nombres="Ben",
            apellidos="SinSubgrupo",
            fecha_nacimiento="2013-04-01",
            sexo=SexoPersona.MASCULINO,
            direccion="Dir",
            telefono="12",
        )
        sin_subgrupo = Beneficiario.objects.create(
            persona=persona_sin_subgrupo,
            rama_actual=self.rama,
            unidad=self.unidad,
            fecha_ingreso=timezone.localdate(),
        )

        self._auth("colab")
        response = self.client.get(
            reverse("v1:beneficiarios-list"),
            {"unidad_id": self.unidad.id, "sin_subgrupo": "true"},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item["id"] for item in response.data["data"]], [sin_subgrupo.id])

    def test_beneficiarios_sin_subgrupo_exige_unidad(self):
        self._auth("colab")

        response = self.client.get(reverse("v1:beneficiarios-list"), {"sin_subgrupo": "true"})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("unidad_id", response.data["error"]["details"])

    def test_apoderado_edicion_rechaza_inyeccion_de_fk_sin_escritura(self):
        self._auth("asis")
        url = reverse("v1:apoderados-edicion", kwargs={"pk": self.rel.apoderado_id})
        before = self.rel.parentesco
        response = self.client.patch(
            url,
            {"relaciones": [{"id": self.rel.id, "beneficiario": self.beneficiario_otro.id}]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.rel.refresh_from_db()
        self.assertEqual(self.rel.parentesco, before)

    def test_apoderado_edicion_actualiza_relacion_y_revierte_todo_si_falla(self):
        second_persona = Persona.objects.create(
            rut="20.000.025-0", nombres="Segundo", apellidos="Beneficiario",
            fecha_nacimiento="2013-04-01", sexo=SexoPersona.MASCULINO,
            direccion="Dir", telefono="25",
        )
        second_beneficiario = Beneficiario.objects.create(
            persona=second_persona, rama_actual=self.rama, unidad=self.unidad,
            fecha_ingreso=timezone.localdate(),
        )
        second_relation = ApoderadoBeneficiario.objects.create(
            apoderado=self.rel.apoderado, beneficiario=second_beneficiario,
            parentesco=Parentesco.PADRE, autoriza_salidas_terreno=True,
            fecha_autorizacion=timezone.localdate(),
        )
        self._auth("asis")
        url = reverse("v1:apoderados-edicion", kwargs={"pk": self.rel.apoderado_id})
        response = self.client.patch(
            url,
            {"relaciones": [
                {"id": self.rel.id, "parentesco": Parentesco.TUTOR},
                {"id": second_relation.id, "fecha_autorizacion": None},
            ]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.rel.refresh_from_db()
        second_relation.refresh_from_db()
        self.assertEqual(self.rel.parentesco, Parentesco.MADRE)
        self.assertEqual(second_relation.fecha_autorizacion, timezone.localdate())

        response = self.client.patch(
            url,
            {"relaciones": [{
                "id": self.rel.id, "parentesco": Parentesco.TUTOR,
                "autoriza_salidas_terreno": False, "fecha_autorizacion": None,
            }]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.rel.refresh_from_db()
        self.assertEqual(self.rel.parentesco, Parentesco.TUTOR)
        self.assertFalse(self.rel.autoriza_salidas_terreno)

    def test_apoderado_compartido_con_adulto_fuera_de_scope_no_puede_editar_identidad(self):
        shared = Persona.objects.create(
            rut="20.000.026-9", nombres="Compartido", apellidos="Guardian",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO,
            direccion="Original", telefono="26",
        )
        guardian = Apoderado.objects.create(persona=shared)
        Beneficiario.objects.create(
            persona=shared, rama_actual=self.rama, unidad=self.unidad_otra,
            fecha_ingreso=timezone.localdate(),
        )
        Adulto.objects.create(
            persona=shared, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad_otra, adulto=shared.adulto, rol=RolAdultoUnidad.ASISTENTE,
        )
        relation = ApoderadoBeneficiario.objects.create(
            apoderado=guardian, beneficiario=self.beneficiario, parentesco=Parentesco.MADRE,
        )
        self._auth("asis")
        url = reverse("v1:apoderados-edicion", kwargs={"pk": guardian.pk})
        response = self.client.patch(url, {"persona": {"nombres": "No autorizado"}}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        shared.refresh_from_db()
        relation.refresh_from_db()
        self.assertEqual(shared.nombres, "Compartido")
        self.assertEqual(relation.parentesco, Parentesco.MADRE)

    def test_persona_patch_rechaza_autoedicion_apoderado_beneficiario_hibrido(self):
        persona = self.user_apo.persona
        Beneficiario.objects.create(
            persona=persona, rama_actual=self.rama, unidad=self.unidad,
            fecha_ingreso=timezone.localdate(),
        )
        self._auth("apo")
        url = reverse("v1:personas-detail", kwargs={"pk": persona.pk})
        response = self.client.patch(url, {"direccion": "Actualizada"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        persona.refresh_from_db()
        self.assertEqual(persona.direccion, "Dir")

    def test_patch_legacy_apoderado_rechaza_forma_no_committee(self):
        self._auth("apo")
        url = reverse("v1:apoderados-detail", kwargs={"pk": self.rel.apoderado_id})
        for payload in ({}, {"persona": {"telefono": "No"}}, {"campo_privado": "No"}):
            response = self.client.patch(url, payload, format="json")
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.user_apo.persona.refresh_from_db()
        self.assertEqual(self.user_apo.persona.telefono, "5")
