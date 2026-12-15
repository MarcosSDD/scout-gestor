from types import SimpleNamespace

from django.contrib import admin
from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.test import TestCase
from django.test.client import RequestFactory
from django.utils import timezone

from catalogos.models import Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Adulto, EstadoPersona, Persona, RolAdulto, SexoPersona
from unidades.admin import UnidadAdmin
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


class UnidadAdminInvariantTests(TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona admin unidad")
        distrito = Distrito.objects.create(nombre="Distrito admin unidad", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama admin unidad",
            edad_minima=7,
            edad_maxima=18,
            nomenclatura_subgrupos="Patrullas",
        )
        grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo admin unidad",
            zona=zona,
            distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="x",
            comuna="x",
        )
        self.unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad admin")
        self.administrador = get_user_model().objects.create_user(
            username="admin-unidad", password="test-password", is_staff=True
        )
        persona = Persona.objects.create(
            rut="22123456-7",
            nombres="Adulto",
            apellidos="Asignado",
            fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.MASCULINO,
            direccion="x",
            telefono="1",
            email="adulto-admin@example.test",
            estado=EstadoPersona.ACTIVO,
        )
        adulto = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades="certificados/admin.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=10),
        )
        AdultoUnidadRol.objects.create(
            unidad=self.unidad,
            adulto=adulto,
            rol=RolAdultoUnidad.ASISTENTE,
        )
        self.request = RequestFactory().post("/admin/unidades/unidad/1/change/")
        self.request.user = self.administrador

    def test_admin_cannot_deactivate_unit_with_existing_assignment(self):
        obj = Unidad.objects.get(pk=self.unidad.pk)
        obj.estado = "INACTIVA"
        form = SimpleNamespace(changed_data=["estado"])
        model_admin = UnidadAdmin(Unidad, admin.site)

        with self.assertRaises(ValidationError) as context:
            model_admin.save_model(self.request, obj, form, change=True)

        # Admin shares the API contract: state transitions only happen through
        # the guarded baja/reactivación commands, never a generic save.
        self.assertIn("operación específica de baja o reactivación", str(context.exception))
        self.unidad.refresh_from_db()
        self.assertEqual(self.unidad.estado, "ACTIVA")
