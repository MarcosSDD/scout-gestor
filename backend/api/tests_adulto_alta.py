from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase
from pypdf import PdfWriter

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Adulto, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


@override_settings(
    REST_FRAMEWORK={
        **settings.REST_FRAMEWORK,
        "DEFAULT_THROTTLE_RATES": {
            **settings.REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],
            "file_upload": "1000/hour",
        },
    },
)
class AltaAdultoApiTests(APITestCase):
    """Contract tests for the composed VS-06 adult alta."""

    def setUp(self):
        cache.clear()
        self._payload_email_counter = 0
        self.media = self.settings()
        self.zona = Zona.objects.create(nombre="Zona VS06")
        self.distrito = Distrito.objects.create(nombre="Distrito VS06", zona=self.zona)
        self.rama = Rama.objects.create(
            nombre="Rama VS06", edad_minima=11, edad_maxima=15,
            nomenclatura_subgrupos="Patrullas",
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo VS06", zona=self.zona, distrito=self.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna",
        )
        self.otro_grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo VS06 Otro", zona=self.zona, distrito=self.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad VS06")
        self.unidad_2 = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad VS06 2")
        self.unidad_ajena = Unidad.objects.create(grupo=self.otro_grupo, rama=self.rama, nombre="Unidad ajena")

    def settings(self, **kwargs):
        # A per-test media root keeps certificate cleanup assertions isolated.
        from tempfile import TemporaryDirectory
        self._media_dir = TemporaryDirectory()
        override = override_settings(MEDIA_ROOT=self._media_dir.name, **kwargs)
        override.enable()
        self.addCleanup(override.disable)
        self.addCleanup(self._media_dir.cleanup)
        return override

    @staticmethod
    def rut(number):
        digits = str(number)
        total = sum(int(digit) * (2 + index % 6) for index, digit in enumerate(reversed(digits)))
        remainder = 11 - total % 11
        verifier = "0" if remainder == 11 else "K" if remainder == 10 else str(remainder)
        return f"{digits}-{verifier}"

    def certificate(self, name="certificate.pdf"):
        stream = BytesIO()
        writer = PdfWriter()
        writer.add_blank_page(width=72, height=72)
        writer.write(stream)
        return SimpleUploadedFile(name, stream.getvalue(), content_type="application/pdf")

    def actor(self, name, *, staff=False, unit=None, role=None, representative=False):
        user = get_user_model().objects.create_user(
            username=name, email=f"{name}@example.test", password="password123", is_staff=staff,
        )
        persona = Persona.objects.create(
            usuario=user, rut=self.rut(10000000 + user.pk), nombres=name, apellidos="Actor",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
            direccion="Direccion", telefono="123", email=f"{name}@example.test",
        )
        adulto = Adulto.objects.create(
            persona=persona, rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/actor.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        if unit is not None:
            AdultoUnidadRol.objects.create(unidad=unit, adulto=adulto, rol=role)
        if representative:
            ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=adulto)
        return user

    def payload(self, unit=None, **overrides):
        self._payload_email_counter += 1
        data = {
            "unidad": (unit or self.unidad).pk,
            "rol_unidad": RolAdultoUnidad.ASISTENTE,
            "rut": self.rut(20000000 + Persona.objects.count()),
            "nombres": "Nueva",
            "apellidos": "Dirigencia",
            "fecha_nacimiento": "1985-01-01",
            "sexo": SexoPersona.FEMENINO,
            "direccion": "Direccion nueva",
            "telefono": "999",
            "email": f"nuevo-{self._payload_email_counter}@example.test",
            "certificado_inhabilidades": self.certificate(),
            "certificado_vigencia_hasta": str(timezone.localdate() + timedelta(days=30)),
        }
        data.update(overrides)
        return data

    def post_as(self, user, data):
        self.client.force_authenticate(user)
        return self.client.post("/api/v1/personas/altas/adulto/", data, format="multipart")

    def test_staff_puede_crear_en_cualquier_unidad_activa_y_responsable_vacante(self):
        user = self.actor("staff", staff=True)
        response = self.post_as(user, self.payload(unit=self.unidad_ajena, rol_unidad=RolAdultoUnidad.RESPONSABLE))
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(response.data["success"])
        self.assertEqual(response.data["data"]["asignacion"]["unidad"], self.unidad_ajena.pk)

    def test_alta_adulto_de_cualquier_sexo_en_unidad_restringida(self):
        user = self.actor("staff-segregada", staff=True)
        unidad_mujeres = Unidad.objects.create(
            grupo=self.grupo, rama=self.rama, nombre="Unidad Mujeres", tipo_composicion=ComposicionPermitida.SOLO_MUJERES,
        )
        response = self.post_as(user, self.payload(unit=unidad_mujeres, sexo=SexoPersona.MASCULINO))

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["data"]["asignacion"]["unidad"], unidad_mujeres.pk)

    def test_staff_puede_crear_responsable_con_certificado_pendiente(self):
        user = self.actor("staff-pendiente", staff=True)
        payload = self.payload(rol_unidad=RolAdultoUnidad.RESPONSABLE)
        payload.pop("certificado_inhabilidades")
        payload.pop("certificado_vigencia_hasta")

        response = self.post_as(user, payload)

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        adulto = Adulto.objects.get(pk=response.data["data"]["adulto"]["id"])
        self.assertFalse(adulto.certificado_inhabilidades)
        self.assertIsNone(adulto.certificado_vigencia_hasta)
        self.assertFalse(adulto.certificado_vigente)
        self.assertEqual(
            AdultoUnidadRol.objects.get(pk=response.data["data"]["asignacion"]["id"]).rol,
            RolAdultoUnidad.RESPONSABLE,
        )

    def test_certificado_pendiente_no_concede_alcance_operativo(self):
        user = self.actor(
            "pendiente-sin-scope",
            unit=self.unidad,
            role=RolAdultoUnidad.ASISTENTE,
        )
        Adulto.objects.filter(persona__usuario=user).update(
            certificado_inhabilidades=None,
            certificado_vigencia_hasta=None,
        )

        response = self.post_as(user, self.payload())

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_certificado_parcial_no_crea_registros(self):
        user = self.actor("certificado-parcial", staff=True)
        before = (Persona.objects.count(), Adulto.objects.count(), AdultoUnidadRol.objects.count())
        payload = self.payload()
        payload.pop("certificado_inhabilidades")

        response = self.post_as(user, payload)

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            (Persona.objects.count(), Adulto.objects.count(), AdultoUnidadRol.objects.count()),
            before,
        )

    def test_sexo_masculino_deriva_dirigente_y_femenino_guiadora(self):
        user = self.actor("sexo-derivacion", staff=True)

        masculino = self.post_as(user, self.payload(sexo=SexoPersona.MASCULINO))
        femenino = self.post_as(
            user,
            self.payload(sexo=SexoPersona.FEMENINO, rut=self.rut(20000099)),
        )

        self.assertEqual(masculino.status_code, status.HTTP_201_CREATED)
        self.assertEqual(femenino.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            Adulto.objects.get(pk=masculino.data["data"]["adulto"]["id"]).rol_principal,
            RolAdulto.DIRIGENTE,
        )
        self.assertEqual(
            Adulto.objects.get(pk=femenino.data["data"]["adulto"]["id"]).rol_principal,
            RolAdulto.GUIA,
        )

    def test_rol_principal_no_es_aceptado_y_no_crea_registros(self):
        user = self.actor("rol-no-aceptado", staff=True)
        before = (Persona.objects.count(), Adulto.objects.count(), AdultoUnidadRol.objects.count())

        response = self.post_as(user, self.payload(rol_principal=RolAdulto.DIRIGENTE))

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            (Persona.objects.count(), Adulto.objects.count(), AdultoUnidadRol.objects.count()),
            before,
        )

    def test_sexo_nb_y_otro_son_rechazados_sin_efectos_parciales(self):
        user = self.actor("sexo-restringido", staff=True)
        before = (Persona.objects.count(), Adulto.objects.count(), AdultoUnidadRol.objects.count())

        for index, sexo in enumerate((SexoPersona.NO_BINARIO, SexoPersona.OTRO)):
            response = self.post_as(
                user,
                self.payload(sexo=sexo, rut=self.rut(20100000 + index)),
            )
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(
            (Persona.objects.count(), Adulto.objects.count(), AdultoUnidadRol.objects.count()),
            before,
        )

    def test_representante_tiene_scope_de_grupo_y_los_tres_cargos(self):
        user = self.actor("representante", representative=True)
        for index, role in enumerate(RolAdultoUnidad.values):
            response = self.post_as(user, self.payload(rol_unidad=role, rut=self.rut(21000000 + index)))
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        denied = self.post_as(user, self.payload(unit=self.unidad_ajena, rut=self.rut(21000020)))
        self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(denied.data["success"])

    def test_responsable_y_asistente_solo_crean_asistente_o_colaborador_en_su_unidad(self):
        for index, role in enumerate((RolAdultoUnidad.RESPONSABLE, RolAdultoUnidad.ASISTENTE)):
            user = self.actor(f"unidad-{index}", unit=self.unidad, role=role)
            for target_role in (RolAdultoUnidad.ASISTENTE, RolAdultoUnidad.COLABORADOR):
                response = self.post_as(user, self.payload(rol_unidad=target_role, rut=self.rut(22000000 + index * 10 + len(target_role))))
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
            denied = self.post_as(user, self.payload(rol_unidad=RolAdultoUnidad.RESPONSABLE, rut=self.rut(22000030 + index)))
            self.assertEqual(denied.status_code, status.HTTP_403_FORBIDDEN)
            denied_scope = self.post_as(user, self.payload(unit=self.unidad_2, rut=self.rut(22000040 + index)))
            self.assertEqual(denied_scope.status_code, status.HTTP_403_FORBIDDEN)

    def test_colaborador_no_puede_hacer_alta(self):
        user = self.actor("colaborador", unit=self.unidad, role=RolAdultoUnidad.COLABORADOR)
        response = self.post_as(user, self.payload())
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(response.data["success"])

    def test_responsable_ocupado_es_rechazado_sin_crear_identidad(self):
        user = self.actor("representante-ocupado", representative=True)
        existing = self.actor("responsable-existente", unit=self.unidad, role=RolAdultoUnidad.RESPONSABLE)
        before = Persona.objects.count()
        response = self.post_as(user, self.payload(rol_unidad=RolAdultoUnidad.RESPONSABLE))
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("success", response.data)
        self.assertEqual(Persona.objects.count(), before)
        self.assertTrue(AdultoUnidadRol.objects.filter(adulto__persona__usuario=existing).exists())

    def test_payload_invalido_y_rut_duplicado_no_filtran_identidad(self):
        user = self.actor("staff-errors", staff=True)
        invalid = self.post_as(user, self.payload(rut="no-es-rut"))
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn("Privada", str(invalid.data))
        existing = Persona.objects.create(
            rut=self.rut(23000000), nombres="Privada", apellidos="Existente",
            fecha_nacimiento=date(1980, 1, 1), sexo=SexoPersona.MASCULINO,
            direccion="x", telefono="x", email="private@example.test",
        )
        duplicate = self.post_as(user, self.payload(rut=existing.rut))
        self.assertEqual(duplicate.status_code, status.HTTP_409_CONFLICT)
        self.assertNotIn("Privada", str(duplicate.data))
        self.assertNotIn(str(existing.pk), str(duplicate.data))

    def test_falla_intermedia_hace_rollback_de_persona_y_limpia_archivo(self):
        user = self.actor("rollback", staff=True)
        before = Persona.objects.count()
        with patch("api.v1.personas.services.Adulto.save", side_effect=RuntimeError("fallo simulado")):
            with self.assertRaises(RuntimeError):
                # Exercise the service directly: the HTTP layer deliberately does not
                # translate unexpected failures into a public internal exception.
                from api.v1.personas.services import create_adulto_con_asignacion
                serializer_data = self.payload()
                from api.v1.personas.serializers import AltaAdultoSerializer
                serializer = AltaAdultoSerializer(data=serializer_data)
                self.assertTrue(serializer.is_valid(), serializer.errors)
                create_adulto_con_asignacion(user=user, data=serializer.validated_data)
        self.assertEqual(Persona.objects.count(), before)
        self.assertEqual(Adulto.objects.filter(persona__nombres="Nueva").count(), 0)

    def test_falla_al_asignar_rollback_de_identidad_asignacion_y_archivo(self):
        user = self.actor("rollback-asignacion", staff=True)
        before_personas = Persona.objects.count()
        before_adultos = Adulto.objects.count()
        before_asignaciones = AdultoUnidadRol.objects.count()

        from api.v1.personas.serializers import AltaAdultoSerializer
        from api.v1.personas.services import create_adulto_con_asignacion

        serializer = AltaAdultoSerializer(data=self.payload())
        self.assertTrue(serializer.is_valid(), serializer.errors)

        # The Adulto save has already written the uploaded multipart file when
        # the assignment save fails.  The service must remove that file too.
        with patch(
            "api.v1.personas.services.AdultoUnidadRol.save",
            side_effect=RuntimeError("fallo al guardar asignacion"),
        ):
            with self.assertRaises(RuntimeError):
                create_adulto_con_asignacion(user=user, data=serializer.validated_data)

        self.assertEqual(Persona.objects.count(), before_personas)
        self.assertEqual(Adulto.objects.count(), before_adultos)
        self.assertEqual(AdultoUnidadRol.objects.count(), before_asignaciones)
        self.assertFalse(Persona.objects.filter(nombres="Nueva").exists())
        self.assertFalse(
            any(path.is_file() for path in Path(self._media_dir.name).rglob("*"))
        )
