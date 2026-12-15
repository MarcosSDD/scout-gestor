from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import IntegrityError, connection
from django.test import TestCase
from django.test.utils import CaptureQueriesContext
from django.urls import reverse
from django.utils import timezone
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework import status
from rest_framework.test import APITestCase
from unittest.mock import patch

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import Adulto, Beneficiario, EstadoPersona, Persona, RolAdulto, SexoPersona
import unidades.services as unidades_services
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad
from unidades.selectors import duplicate_adult_assignments, duplicate_adult_unit_role_pairs, unidad_detail_summary
from unidades.services import (
    create_adulto_unidad_rol, create_subgrupo_miembro, reassign_subgrupo_miembro,
    update_adulto_unidad_rol, update_unidad,
)
from api.v1.access import can_edit_subgrupo, can_edit_unidad
from api.v1.personas.services import reassign_beneficiario


VALID_CERTIFICATE_PDF = (
    b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n"
    b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n"
    b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 10 10] >>\nendobj\n"
    b"xref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n"
    b"0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n184\n%%EOF"
)


class StructuralFixtureMixin:
    def make_persona(self, rut, sexo, nombre="Persona"):
        return Persona.objects.create(
            rut=rut, nombres=nombre, apellidos="Prueba", fecha_nacimiento="1990-01-01",
            sexo=sexo, direccion="Direccion", telefono="123", email=f"{rut}@example.test",
        )

    def make_beneficiario(self, rut, sexo, unidad, nombre="Beneficiario"):
        return Beneficiario.objects.create(
            persona=self.make_persona(rut, sexo, nombre), rama_actual=unidad.rama,
            unidad=unidad, fecha_ingreso="2025-01-01",
        )

    def make_adulto(self, rut, sexo):
        return Adulto.objects.create(
            persona=self.make_persona(rut, sexo, "Adulto"), rol_principal=RolAdulto.GUIA,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )


class StructuralServiceTests(StructuralFixtureMixin, TestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona estructural")
        distrito = Distrito.objects.create(nombre="Distrito estructural", zona=zona)
        self.rama = Rama.objects.create(nombre="Rama estructural", edad_minima=7, edad_maxima=18, nomenclatura_subgrupos="Equipos")
        self.grupo = GrupoScout.objects.create(nombre_oficial="Grupo estructural", zona=zona, distrito=distrito, tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna")
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad origen", cupo_maximo=2)
        self.destino = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad destino", cupo_maximo=2)
        self.user = get_user_model().objects.create_user(username="auditor", is_staff=True)

    def test_cupo_y_composicion_no_admiten_poblacion_existente_incompatible(self):
        self.make_beneficiario("11111111-1", SexoPersona.FEMENINO, self.unidad)
        self.make_beneficiario("22222222-2", SexoPersona.FEMENINO, self.unidad)
        tercero = Beneficiario(persona=self.make_persona("33333333-3", SexoPersona.FEMENINO), rama_actual=self.rama, unidad=self.unidad, fecha_ingreso="2025-01-01")
        with self.assertRaises(ValidationError):
            tercero.full_clean()
        with self.assertRaises(ValidationError):
            update_unidad(user=self.user, unidad=self.unidad, data={"cupo_maximo": 1})
        with self.assertRaises(ValidationError):
            update_unidad(user=self.user, unidad=self.unidad, data={"tipo_composicion": ComposicionPermitida.SOLO_HOMBRES})

    def test_actualizar_composicion_no_restringe_equipo_adulto(self):
        adulto = self.make_adulto("55555555-5", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)
        update_unidad(user=self.user, unidad=self.unidad, data={"tipo_composicion": ComposicionPermitida.SOLO_MUJERES})

    def test_role_is_unique_and_sole_responsible_cannot_be_demoted(self):
        adulto = self.make_adulto("44444444-4", SexoPersona.MASCULINO)
        asignacion = AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.RESPONSABLE)
        duplicate = AdultoUnidadRol(unidad=self.destino, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)
        with self.assertRaises(ValidationError):
            duplicate.full_clean()
        with self.assertRaises(ValidationError):
            update_adulto_unidad_rol(user=self.user, asignacion=asignacion, data={"rol": RolAdultoUnidad.ASISTENTE})

    def test_role_integrity_errors_are_normalized(self):
        adulto = self.make_adulto("16161616-1", SexoPersona.MASCULINO)
        with patch("unidades.services._save", side_effect=IntegrityError):
            with self.assertRaises(ValidationError) as create_error:
                create_adulto_unidad_rol(
                    user=self.user,
                    data={"unidad": self.unidad, "adulto": adulto, "rol": RolAdultoUnidad.ASISTENTE},
                )
        self.assertIn("rol", create_error.exception.message_dict)

        asignacion = AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)
        with patch("unidades.services._save", side_effect=IntegrityError):
            with self.assertRaises(ValidationError) as update_error:
                update_adulto_unidad_rol(user=self.user, asignacion=asignacion, data={"rol": RolAdultoUnidad.RESPONSABLE})
        self.assertIn("rol", update_error.exception.message_dict)

    def test_adult_assignment_preserves_explicit_profile_and_audits_change(self):
        adulta = self.make_adulto("19191919-1", SexoPersona.FEMENINO)
        adulto = self.make_adulto("20202020-2", SexoPersona.MASCULINO)
        adulta.rol_principal = RolAdulto.DIRIGENTE
        adulta.save()
        adulto.rol_principal = RolAdulto.GUIA
        adulto.save()

        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.unidad, "adulto": adulta, "rol": RolAdultoUnidad.ASISTENTE},
        )
        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.destino, "adulto": adulto, "rol": RolAdultoUnidad.ASISTENTE},
        )

        adulta.refresh_from_db()
        adulto.refresh_from_db()
        self.assertEqual(adulta.rol_principal, RolAdulto.DIRIGENTE)
        self.assertEqual(adulto.rol_principal, RolAdulto.GUIA)
        self.assertEqual(adulta.asignaciones_unidad.first().history.first().history_user, self.user)
        self.assertEqual(adulto.asignaciones_unidad.first().history.first().history_user, self.user)

    def test_adult_assignment_preserves_special_and_other_roles(self):
        apoderado = self.make_adulto("21212121-3", SexoPersona.FEMENINO)
        responsable_grupo = self.make_adulto("22222222-4", SexoPersona.MASCULINO)
        colaborador = self.make_adulto("23232323-5", SexoPersona.FEMENINO)
        otro = self.make_adulto("24242424-6", SexoPersona.OTRO)
        apoderado.rol_principal = RolAdulto.APODERADO
        responsable_grupo.rol_principal = RolAdulto.RESP_GRUPO
        colaborador.rol_principal = RolAdulto.COLABORADOR
        apoderado.save()
        responsable_grupo.save()
        colaborador.save()

        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.unidad, "adulto": apoderado, "rol": RolAdultoUnidad.ASISTENTE},
        )
        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.unidad, "adulto": responsable_grupo, "rol": RolAdultoUnidad.COLABORADOR},
        )
        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.destino, "adulto": colaborador, "rol": RolAdultoUnidad.ASISTENTE},
        )
        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.destino, "adulto": otro, "rol": RolAdultoUnidad.ASISTENTE},
        )

        apoderado.refresh_from_db()
        responsable_grupo.refresh_from_db()
        colaborador.refresh_from_db()
        otro.refresh_from_db()
        self.assertEqual(apoderado.rol_principal, RolAdulto.APODERADO)
        self.assertEqual(responsable_grupo.rol_principal, RolAdulto.RESP_GRUPO)
        self.assertEqual(colaborador.rol_principal, RolAdulto.COLABORADOR)
        self.assertEqual(otro.rol_principal, RolAdulto.GUIA)

    def test_adult_assignment_does_not_write_profile(self):
        adulta = self.make_adulto("23232323-5", SexoPersona.FEMENINO)
        create_adulto_unidad_rol(
            user=self.user,
            data={"unidad": self.unidad, "adulto": adulta, "rol": RolAdultoUnidad.ASISTENTE},
        )

        adulta.refresh_from_db()
        self.assertEqual(adulta.rol_principal, RolAdulto.GUIA)
        self.assertTrue(AdultoUnidadRol.objects.filter(adulto=adulta).exists())

    def test_duplicate_role_report_is_empty_for_valid_data(self):
        self.assertEqual(list(duplicate_adult_unit_role_pairs()), [])
        self.assertEqual(list(duplicate_adult_assignments()), [])
        call_command("verificar_roles_adulto_unidad")
        call_command("verificar_asignaciones_adulto")

    def test_nullable_unit_joins_lock_only_beneficiario_on_postgresql(self):
        if connection.vendor != "postgresql":
            self.skipTest("La clausula OF se valida en PostgreSQL.")
        beneficiario = self.make_beneficiario("17171717-1", SexoPersona.MASCULINO, self.unidad)
        origen = Subgrupo.objects.create(nombre="Bloqueo origen", unidad=self.unidad)
        with CaptureQueriesContext(connection) as queries:
            create_subgrupo_miembro(user=self.user, data={"subgrupo": origen, "beneficiario": beneficiario})
        self.assertTrue(any('FOR UPDATE OF "personas_beneficiario"' in query["sql"] for query in queries.captured_queries))

    def test_beneficiario_reassignment_uses_base_table_lock_on_postgresql(self):
        if connection.vendor != "postgresql":
            self.skipTest("La clausula OF se valida en PostgreSQL.")
        beneficiario = self.make_beneficiario("18181818-1", SexoPersona.MASCULINO, self.unidad)
        with CaptureQueriesContext(connection) as queries:
            reassign_beneficiario(
                user=self.user,
                beneficiario=beneficiario,
                data={"unidad": self.destino, "rama_actual": self.rama},
            )
        self.assertTrue(any('FOR UPDATE OF "personas_beneficiario"' in query["sql"] for query in queries.captured_queries))

    def test_leader_must_be_member_and_reassignment_updates_history(self):
        beneficiario = self.make_beneficiario("55555555-5", SexoPersona.MASCULINO, self.unidad)
        origen = Subgrupo.objects.create(nombre="Origen", unidad=self.unidad)
        destino = Subgrupo.objects.create(nombre="Destino", unidad=self.destino)
        origen.lider_juvenil = beneficiario
        with self.assertRaises(ValidationError):
            origen.full_clean()
        miembro = SubgrupoMiembro.objects.create(subgrupo=origen, beneficiario=beneficiario)
        resultado = reassign_subgrupo_miembro(user=self.user, miembro=miembro, subgrupo=destino)
        resultado.refresh_from_db()
        beneficiario.refresh_from_db()
        self.assertEqual(resultado.subgrupo_id, destino.id)
        self.assertEqual(beneficiario.unidad_id, self.destino.id)
        self.assertEqual(resultado.history.first().history_user, self.user)
        self.assertEqual(beneficiario.history.first().history_user, self.user)


class StructuralApiTests(StructuralFixtureMixin, APITestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona API estructural")
        distrito = Distrito.objects.create(nombre="Distrito API estructural", zona=zona)
        rama = Rama.objects.create(nombre="Rama API estructural", edad_minima=7, edad_maxima=18, nomenclatura_subgrupos="Equipos")
        grupo = GrupoScout.objects.create(nombre_oficial="Grupo API estructural", zona=zona, distrito=distrito, tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna")
        self.unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad API")
        self.subgrupo = Subgrupo.objects.create(nombre="Equipo API", unidad=self.unidad)
        self.miembro = SubgrupoMiembro.objects.create(subgrupo=self.subgrupo, beneficiario=self.make_beneficiario("66666666-6", SexoPersona.MASCULINO, self.unidad))
        self.user = get_user_model().objects.create_user(username="staff", is_staff=True)
        self.client.force_authenticate(self.user)

    def test_generic_membership_write_and_delete_are_not_exposed(self):
        detail = reverse("v1:subgrupos-miembros-detail", args=[self.miembro.id])
        self.assertEqual(self.client.patch(detail, {"subgrupo": self.subgrupo.id}, format="json").status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertEqual(self.client.delete(detail).status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_reassignment_accepts_only_destination_subgroup(self):
        url = reverse("v1:subgrupos-miembros-reasignacion", args=[self.miembro.id])
        response = self.client.patch(url, {"subgrupo": self.subgrupo.id, "beneficiario": self.miembro.beneficiario_id}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(response.data["success"])

    def test_adult_assignment_api_preserves_explicit_profile(self):
        adulta = self.make_adulto("24242424-6", SexoPersona.FEMENINO)
        adulto = self.make_adulto("25252525-7", SexoPersona.MASCULINO)
        adulta.rol_principal = RolAdulto.DIRIGENTE
        adulta.save()
        adulto.rol_principal = RolAdulto.GUIA
        adulto.save()

        female_response = self.client.post(
            reverse("v1:unidades-adultos-roles-list"),
            {"unidad": self.unidad.id, "adulto": adulta.id, "rol": RolAdultoUnidad.ASISTENTE},
            format="json",
        )
        male_response = self.client.post(
            reverse("v1:unidades-adultos-roles-list"),
            {"unidad": self.unidad.id, "adulto": adulto.id, "rol": RolAdultoUnidad.COLABORADOR},
            format="json",
        )

        adulta.refresh_from_db()
        adulto.refresh_from_db()
        self.assertEqual(female_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(male_response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(adulta.rol_principal, RolAdulto.DIRIGENTE)
        self.assertEqual(adulto.rol_principal, RolAdulto.GUIA)


class StructuralAuthorizationTests(StructuralFixtureMixin, APITestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona permisos")
        distrito = Distrito.objects.create(nombre="Distrito permisos", zona=zona)
        rama = Rama.objects.create(nombre="Rama permisos", edad_minima=7, edad_maxima=18, nomenclatura_subgrupos="Equipos")
        self.grupo = GrupoScout.objects.create(nombre_oficial="Grupo permisos", zona=zona, distrito=distrito, tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna")
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=rama, nombre="Unidad permisos")
        self.destino_unidad = Unidad.objects.create(grupo=self.grupo, rama=rama, nombre="Unidad destino permisos")
        self.subgrupo = Subgrupo.objects.create(nombre="Equipo permisos", unidad=self.unidad)
        self.destino = Subgrupo.objects.create(nombre="Equipo destino permisos", unidad=self.destino_unidad)
        self.miembro = SubgrupoMiembro.objects.create(subgrupo=self.subgrupo, beneficiario=self.make_beneficiario("77777777-7", SexoPersona.MASCULINO, self.unidad))
        self.miembro_destino = SubgrupoMiembro.objects.create(subgrupo=self.destino, beneficiario=self.make_beneficiario("76767676-7", SexoPersona.MASCULINO, self.destino_unidad))
        self.disponible = self.make_beneficiario("88888888-8", SexoPersona.MASCULINO, self.unidad)
        self.disponible_colaborador = self.make_beneficiario("15151515-1", SexoPersona.MASCULINO, self.unidad)

        self.manager = self._user_with_adult("manager", "99999999-9")
        ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=self.manager.persona.adulto)
        self.asistente = self._user_with_adult("asistente", "10101010-1")
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=self.asistente.persona.adulto, rol=RolAdultoUnidad.ASISTENTE)
        self.responsable = self._user_with_adult("responsable", "11111111-1")
        AdultoUnidadRol.objects.create(unidad=self.destino_unidad, adulto=self.responsable.persona.adulto, rol=RolAdultoUnidad.RESPONSABLE)
        self.colaborador = self._user_with_adult("colaborador", "12121212-1")
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=self.colaborador.persona.adulto, rol=RolAdultoUnidad.COLABORADOR)
        self.prelinked = self.make_adulto("13131313-1", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=self.destino_unidad, adulto=self.prelinked, rol=RolAdultoUnidad.COLABORADOR)
        self.unlinked = self.make_adulto("14141414-1", SexoPersona.MASCULINO)

        otro_grupo = GrupoScout.objects.create(nombre_oficial="Grupo ajeno", zona=zona, distrito=distrito, tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna")
        self.unidad_ajena = Unidad.objects.create(grupo=otro_grupo, rama=rama, nombre="Unidad ajena")
        self.subgrupo_ajeno = Subgrupo.objects.create(nombre="Equipo ajeno", unidad=self.unidad_ajena)
        self.miembro_ajeno = SubgrupoMiembro.objects.create(
            subgrupo=self.subgrupo_ajeno,
            beneficiario=self.make_beneficiario("16161616-1", SexoPersona.MASCULINO, self.unidad_ajena),
        )
        self.adulto_ajeno = self.make_adulto("17171717-1", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=self.unidad_ajena, adulto=self.adulto_ajeno, rol=RolAdultoUnidad.RESPONSABLE)

    def _user_with_adult(self, username, rut):
        user = get_user_model().objects.create_user(username=username)
        adulto = self.make_adulto(rut, SexoPersona.MASCULINO)
        adulto.persona.usuario = user
        adulto.persona.save(update_fields=["usuario"])
        return user

    def _auth(self, user):
        self.client.force_authenticate(user)

    def test_structural_writes_allow_subgroup_creation_for_unit_managers_only(self):
        self._auth(self.asistente)
        self.assertEqual(self.client.patch(reverse("v1:unidades-detail", args=[self.unidad.id]), {"nombre": "No"}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        created = self.client.post(reverse("v1:subgrupos-list"), {"nombre": "Creado por asistente", "unidad": self.unidad.id}, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertTrue(Subgrupo.objects.filter(nombre="Creado por asistente", unidad=self.unidad).exists())
        self.assertEqual(self.client.post(reverse("v1:subgrupos-list"), {"nombre": "Otra unidad", "unidad": self.destino_unidad.id}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(reverse("v1:unidades-adultos-roles-list"), {"unidad": self.unidad.id, "adulto": self.prelinked.id, "rol": RolAdultoUnidad.COLABORADOR}, format="json").status_code, status.HTTP_400_BAD_REQUEST)

        self._auth(self.responsable)
        created = self.client.post(reverse("v1:subgrupos-list"), {"nombre": "Creado por responsable", "unidad": self.destino_unidad.id}, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(self.client.post(reverse("v1:subgrupos-list"), {"nombre": "Unidad ajena", "unidad": self.unidad.id}, format="json").status_code, status.HTTP_403_FORBIDDEN)

        self._auth(self.asistente)
        self.assertEqual(self.client.post(reverse("v1:subgrupos-miembros-list"), {"subgrupo": self.subgrupo.id, "beneficiario": self.disponible.id}, format="json").status_code, status.HTTP_201_CREATED)

        self._auth(self.colaborador)
        self.assertEqual(self.client.post(reverse("v1:subgrupos-list"), {"nombre": "No autorizado", "unidad": self.unidad.id}, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.post(reverse("v1:subgrupos-miembros-list"), {"subgrupo": self.subgrupo.id, "beneficiario": self.disponible_colaborador.id}, format="json").status_code, status.HTTP_403_FORBIDDEN)

    def test_detail_capabilities_and_option_scopes_are_exact(self):
        self._auth(self.asistente)
        unit = self.client.get(reverse("v1:unidades-detail", args=[self.unidad.id]))
        self.assertEqual(unit.data["meta"]["permissions"], {
            "can_edit": False,
            "can_create_subgroup": True,
            "can_manage_memberships": True,
            "can_manage_adult_assignments": False,
            "can_manage_branding": False,
            "can_manage_ciclos": True,
            "can_reactivate": False,
        })
        self.assertEqual(unit.data["meta"]["summary"], {"beneficiarios_activos": 3, "subgrupos": 1, "adultos_asignados": 2})
        self.assertEqual(self.client.get(reverse("v1:unidades-opciones-grupos")).data["data"], [])
        membership_options = self.client.get(reverse("v1:unidades-opciones-beneficiarios"), {"unidad_id": self.unidad.id})
        self.assertEqual({item["id"] for item in membership_options.data["data"]}, {self.disponible.id, self.disponible_colaborador.id})
        subgroup = self.client.get(reverse("v1:subgrupos-detail", args=[self.subgrupo.id]))
        self.assertEqual(subgroup.data["meta"]["permissions"], {
            "can_edit": True,
            "can_manage_memberships": True,
            "can_assign_leader": True,
        })
        leader_options = self.client.get(
            reverse("v1:unidades-opciones-beneficiarios"),
            {"subgrupo_id": self.subgrupo.id},
        )
        self.assertEqual({item["id"] for item in leader_options.data["data"]}, {self.miembro.beneficiario_id})
        self.assertEqual(self.client.get(reverse("v1:unidades-opciones-adultos"), {"unidad_id": self.unidad.id}).status_code, status.HTTP_403_FORBIDDEN)

        self._auth(self.manager)
        leader_options = self.client.get(reverse("v1:unidades-opciones-beneficiarios"), {"subgrupo_id": self.subgrupo.id})
        self.assertEqual({item["id"] for item in leader_options.data["data"]}, {self.miembro.beneficiario_id})
        adult_options = self.client.get(reverse("v1:unidades-opciones-adultos"), {"unidad_id": self.unidad.id})
        adult_ids = {item["id"] for item in adult_options.data["data"]}
        self.assertNotIn(self.prelinked.id, adult_ids)
        self.assertNotIn(self.unlinked.id, adult_ids)
        destinations = self.client.get(reverse("v1:unidades-opciones-destinos-membresia"), {"miembro_id": self.miembro.id})
        self.assertTrue(destinations.data["data"])
        self.assertEqual(set(destinations.data["data"][0]), {"id", "nombre", "unidad", "unidad_nombre"})

    def test_beneficiario_options_exclude_inactive_records(self):
        inactive_available = self.make_beneficiario("29292929-9", SexoPersona.MASCULINO, self.unidad)
        inactive_available.activo = False
        inactive_available.save(update_fields=["activo"])
        inactive_member = self.make_beneficiario("30303030-0", SexoPersona.MASCULINO, self.unidad)
        inactive_member.activo = False
        inactive_member.save(update_fields=["activo"])
        SubgrupoMiembro.objects.create(subgrupo=self.subgrupo, beneficiario=inactive_member)

        self._auth(self.asistente)
        membership_options = self.client.get(
            reverse("v1:unidades-opciones-beneficiarios"), {"unidad_id": self.unidad.id}
        )
        leader_options = self.client.get(
            reverse("v1:unidades-opciones-beneficiarios"), {"subgrupo_id": self.subgrupo.id}
        )

        self.assertEqual(membership_options.status_code, status.HTTP_200_OK)
        self.assertEqual(leader_options.status_code, status.HTTP_200_OK)
        self.assertNotIn(inactive_available.id, {item["id"] for item in membership_options.data["data"]})
        self.assertNotIn(inactive_member.id, {item["id"] for item in leader_options.data["data"]})

    def test_all_unit_roles_can_read_only_their_group_structure(self):
        for user in (self.manager, self.responsable, self.asistente, self.colaborador):
            with self.subTest(user=user.username):
                self._auth(user)
                unidades = self.client.get(reverse("v1:unidades-list"))
                self.assertEqual(unidades.status_code, status.HTTP_200_OK)
                self.assertTrue({self.unidad.id, self.destino_unidad.id}.issubset({item["id"] for item in unidades.data["data"]}))
                self.assertNotIn(self.unidad_ajena.id, {item["id"] for item in unidades.data["data"]})

                self.assertEqual(self.client.get(reverse("v1:unidades-detail", args=[self.destino_unidad.id])).status_code, status.HTTP_200_OK)
                self.assertEqual(self.client.get(reverse("v1:unidades-detail", args=[self.unidad_ajena.id])).status_code, status.HTTP_404_NOT_FOUND)

                subgrupos = self.client.get(reverse("v1:subgrupos-list"), {"unidad_id": self.destino_unidad.id})
                self.assertEqual(subgrupos.status_code, status.HTTP_200_OK)
                self.assertEqual({item["id"] for item in subgrupos.data["data"]}, {self.destino.id})
                self.assertEqual(self.client.get(reverse("v1:subgrupos-detail", args=[self.destino.id])).status_code, status.HTTP_200_OK)
                self.assertEqual(self.client.get(reverse("v1:subgrupos-detail", args=[self.subgrupo_ajeno.id])).status_code, status.HTTP_404_NOT_FOUND)

                miembros = self.client.get(reverse("v1:subgrupos-miembros-list"), {"subgrupo_id": self.destino.id})
                self.assertEqual(miembros.status_code, status.HTTP_200_OK)
                self.assertEqual({item["id"] for item in miembros.data["data"]}, {self.miembro_destino.id})
                self.assertEqual(self.client.get(reverse("v1:subgrupos-miembros-detail", args=[self.miembro_destino.id])).status_code, status.HTTP_200_OK)
                self.assertEqual(self.client.get(reverse("v1:subgrupos-miembros-detail", args=[self.miembro_ajeno.id])).status_code, status.HTTP_404_NOT_FOUND)

                adultos = self.client.get(reverse("v1:unidades-adultos-roles-list"), {"unidad_id": self.destino_unidad.id})
                self.assertEqual(adultos.status_code, status.HTTP_200_OK)
                self.assertTrue({self.responsable.persona.adulto.id, self.prelinked.id}.issubset({item["adulto"] for item in adultos.data["data"]}))
                self.assertNotIn(self.adulto_ajeno.id, {item["adulto"] for item in adultos.data["data"]})

        self._auth(self.colaborador)
        beneficiarios = self.client.get(reverse("v1:beneficiarios-list"))
        self.assertNotIn(self.miembro_destino.beneficiario_id, {item["id"] for item in beneficiarios.data["data"]})
        self.assertEqual(
            self.client.patch(
                reverse("v1:unidades-detail", args=[self.destino_unidad.id]),
                {"nombre": "No autorizado"},
                format="json",
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )
        self.assertEqual(
            self.client.post(
                reverse("v1:subgrupos-list"),
                {"nombre": "No autorizado", "unidad": self.destino_unidad.id},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )
        self.assertEqual(
            self.client.get(
                reverse("v1:unidades-opciones-beneficiarios"), {"unidad_id": self.destino_unidad.id}
            ).status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_responsable_y_asistente_edit_their_subgroups_but_not_other_units(self):
        for user, subgroup, member in (
            (self.asistente, self.subgrupo, self.miembro),
            (self.responsable, self.destino, self.miembro_destino),
        ):
            self._auth(user)
            self.assertTrue(can_edit_subgrupo(user, subgroup), user.username)
            detail = self.client.get(reverse("v1:subgrupos-detail", args=[subgroup.id]))
            self.assertTrue(detail.data["meta"]["permissions"]["can_edit"], detail.data)
            response = self.client.patch(
                reverse("v1:subgrupos-detail", args=[subgroup.id]),
                {"nombre": f"Equipo editado por {user.username}", "lider_juvenil": member.beneficiario_id},
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_200_OK, f"{user.username}: {response.data}")
            subgroup.refresh_from_db()
            self.assertEqual(subgroup.nombre, f"Equipo editado por {user.username}")
            self.assertEqual(subgroup.lider_juvenil_id, member.beneficiario_id)

        self._auth(self.asistente)
        forbidden = self.client.patch(
            reverse("v1:subgrupos-detail", args=[self.destino.id]),
            {"nombre": "No autorizado"},
            format="json",
        )
        self.assertEqual(forbidden.status_code, status.HTTP_404_NOT_FOUND)

        self._auth(self.colaborador)
        response = self.client.patch(
            reverse("v1:subgrupos-detail", args=[self.subgrupo.id]),
            {"nombre": "No autorizado"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unit_detail_summary_is_isolated_and_excludes_inactive_beneficiaries(self):
        other = Unidad.objects.create(grupo=self.grupo, rama=self.unidad.rama, nombre="Unidad aislada")
        Subgrupo.objects.create(nombre="Otro equipo", unidad=other)
        other_beneficiario = self.make_beneficiario("26262626-8", SexoPersona.MASCULINO, other)
        inactive = self.make_beneficiario("27272727-9", SexoPersona.MASCULINO, self.unidad)
        inactive.persona.estado = EstadoPersona.INACTIVO
        inactive.persona.save(update_fields=["estado"])
        adulto = self.make_adulto("28282828-0", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=other, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE)

        self._auth(self.manager)
        response = self.client.get(reverse("v1:unidades-detail", args=[self.unidad.id]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["success"])
        self.assertEqual(set(response.data), {"success", "message", "data", "meta"})
        self.assertEqual(response.data["meta"]["summary"], {
            "beneficiarios_activos": 3,
            "subgrupos": 1,
            "adultos_asignados": 2,
        })
        self.assertNotEqual(other_beneficiario.unidad_id, self.unidad.id)
        with CaptureQueriesContext(connection) as queries:
            self.assertEqual(unidad_detail_summary(self.unidad.id), response.data["meta"]["summary"])
        # All three counters are calculated by one correlated aggregate query.
        self.assertEqual(len(queries), 1)

    def test_detail_permission_flags_match_edit_authority(self):
        self._auth(self.colaborador)
        response = self.client.get(reverse("v1:unidades-detail", args=[self.unidad.id]))
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["meta"]["permissions"], {
            "can_edit": False,
            "can_create_subgroup": False,
            "can_manage_memberships": False,
            "can_manage_adult_assignments": False,
            "can_manage_branding": False,
            "can_manage_ciclos": False,
            "can_reactivate": False,
        })
        self.assertEqual(
            response.data["meta"]["permissions"]["can_edit"],
            can_edit_unidad(self.colaborador, self.unidad),
        )

    def test_unidades_list_permissions_are_page_scoped_and_match_detail(self):
        external_group = GrupoScout.objects.create(
            nombre_oficial="Grupo fuera de alcance",
            zona=self.grupo.zona,
            distrito=self.grupo.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        external = Unidad.objects.create(grupo=external_group, rama=self.unidad.rama, nombre="Unidad externa")
        for index in range(19):
            Unidad.objects.create(grupo=self.grupo, rama=self.unidad.rama, nombre=f"Unidad pagina {index:02d}")

        self._auth(self.manager)
        response = self.client.get(reverse("v1:unidades-list"), {"page": 2})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(set(response.data["meta"]), {"count", "next", "previous", "permissions"})
        returned_ids = {str(item["id"]) for item in response.data["data"]}
        self.assertEqual(set(response.data["meta"]["permissions"]), returned_ids)
        self.assertNotIn(str(external.id), response.data["meta"]["permissions"])
        self.assertTrue(all(item["can_edit"] for item in response.data["meta"]["permissions"].values()))

        for unit_id in returned_ids:
            detail = self.client.get(reverse("v1:unidades-detail", args=[unit_id]))
            self.assertEqual(
                response.data["meta"]["permissions"][unit_id],
                {"can_edit": detail.data["meta"]["permissions"]["can_edit"]},
            )

    def test_unidades_list_permissions_for_reader_are_false_and_scoped(self):
        external_group = GrupoScout.objects.create(
            nombre_oficial="Grupo lector externo",
            zona=self.grupo.zona,
            distrito=self.grupo.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        external = Unidad.objects.create(grupo=external_group, rama=self.unidad.rama, nombre="Unidad lector externa")

        self._auth(self.colaborador)
        response = self.client.get(reverse("v1:unidades-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn(str(external.id), response.data["meta"]["permissions"])
        self.assertTrue(response.data["meta"]["permissions"])
        self.assertTrue(all(not item["can_edit"] for item in response.data["meta"]["permissions"].values()))

    def test_unidades_list_permissions_for_staff_are_true(self):
        staff = get_user_model().objects.create_user(username="staff-list", is_staff=True)
        self._auth(staff)

        response = self.client.get(reverse("v1:unidades-list"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["meta"]["permissions"])
        self.assertTrue(all(item["can_edit"] for item in response.data["meta"]["permissions"].values()))

    def _adult_detail_fixture(self):
        target = self.make_adulto("29292929-1", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=target, rol=RolAdultoUnidad.COLABORADOR
        )
        return target

    def test_adulto_detail_flag_and_patch_are_scoped_to_group_representative(self):
        target = self._adult_detail_fixture()
        self._auth(self.manager)

        detail = self.client.get(reverse("v1:adultos-detail", args=[target.id]))
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertTrue(detail.data["meta"]["permissions"]["can_edit"])

        response = self.client.patch(
            reverse("v1:adultos-detail", args=[target.id]),
            {"rol_principal": RolAdulto.DIRIGENTE},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        target.refresh_from_db()
        self.assertEqual(target.rol_principal, RolAdulto.DIRIGENTE)

        external_group = GrupoScout.objects.create(
            nombre_oficial="Grupo ajeno adultos",
            zona=self.grupo.zona,
            distrito=self.grupo.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        external_unit = Unidad.objects.create(
            grupo=external_group, rama=self.unidad.rama, nombre="Unidad ajena adultos"
        )
        external_target = self.make_adulto("30303030-2", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(
            unidad=external_unit, adulto=external_target, rol=RolAdultoUnidad.COLABORADOR
        )
        denied = self.client.get(reverse("v1:adultos-detail", args=[external_target.id]))
        self.assertEqual(denied.status_code, status.HTTP_404_NOT_FOUND)

    def test_adulto_no_puede_tener_asignaciones_en_multiples_unidades(self):
        target = self._adult_detail_fixture()
        self._auth(self.manager)
        response = self.client.post(
            reverse("v1:unidades-adultos-roles-list"),
            {"unidad": self.destino_unidad.id, "adulto": target.id, "rol": RolAdultoUnidad.COLABORADOR},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unit_responsible_and_assistant_cannot_patch_adult_profile(self):
        target = self._adult_detail_fixture()
        for username, rut, role in (
            ("profile-responsible", "31313131-3", RolAdultoUnidad.RESPONSABLE),
            ("profile-assistant", "32323232-4", RolAdultoUnidad.ASISTENTE),
        ):
            user = self._user_with_adult(username, rut)
            AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=user.persona.adulto, rol=role)
            self._auth(user)
            response = self.client.patch(
                reverse("v1:adultos-detail", args=[target.id]),
                {"rol_principal": RolAdulto.DIRIGENTE},
                format="json",
            )
            self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_adulto_profile_patch_is_strict_and_role_choices_are_enforced(self):
        target = self._adult_detail_fixture()
        self._auth(self.manager)
        url = reverse("v1:adultos-detail", args=[target.id])
        valid_until = (timezone.localdate() + timezone.timedelta(days=30)).isoformat()
        self.assertEqual(
            self.client.patch(url, {"certificado_vigencia_hasta": valid_until}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(url, {"rol_principal": "rol-invalido"}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_certificate_renewal_is_scoped_and_protected(self):
        target = self._adult_detail_fixture()
        renewed_until = timezone.localdate() + timezone.timedelta(days=90)
        self._auth(self.manager)
        response = self.client.patch(
            reverse("v1:adultos-certificado", args=[target.id]),
            {
                "certificado_vigencia_hasta": renewed_until.isoformat(),
                "certificado_inhabilidades": SimpleUploadedFile("renovado.pdf", VALID_CERTIFICATE_PDF, content_type="application/pdf"),
            },
            format="multipart",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        target.refresh_from_db()
        self.assertEqual(target.certificado_vigencia_hasta, renewed_until)

        assistant = self._user_with_adult("certificate-assistant", "33333333-5")
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=assistant.persona.adulto, rol=RolAdultoUnidad.ASISTENTE
        )
        self._auth(assistant)
        protected = self.client.patch(
            reverse("v1:adultos-certificado", args=[target.id]),
            {
                "certificado_vigencia_hasta": renewed_until.isoformat(),
                "certificado_inhabilidades": SimpleUploadedFile("protegido.pdf", VALID_CERTIFICATE_PDF, content_type="application/pdf"),
            },
            format="multipart",
        )
        self.assertEqual(protected.status_code, status.HTTP_403_FORBIDDEN)

        external_group = GrupoScout.objects.create(
            nombre_oficial="Grupo ajeno certificado",
            zona=self.grupo.zona,
            distrito=self.grupo.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        external_unit = Unidad.objects.create(
            grupo=external_group, rama=self.unidad.rama, nombre="Unidad ajena certificado"
        )
        external_target = self.make_adulto("34343434-6", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(
            unidad=external_unit, adulto=external_target, rol=RolAdultoUnidad.COLABORADOR
        )
        self._auth(self.manager)
        self.assertEqual(
            self.client.patch(
                reverse("v1:adultos-certificado", args=[external_target.id]),
                {
                    "certificado_vigencia_hasta": renewed_until.isoformat(),
                    "certificado_inhabilidades": SimpleUploadedFile("externo.pdf", VALID_CERTIFICATE_PDF, content_type="application/pdf"),
                },
                format="multipart",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

    def test_certificate_renewal_rejects_expired_and_over_limit_without_persisting(self):
        target = self._adult_detail_fixture()
        original_until = target.certificado_vigencia_hasta
        self._auth(self.manager)
        url = reverse("v1:adultos-certificado", args=[target.id])
        today = timezone.localdate()
        try:
            exact_limit = today.replace(year=today.year + 2)
        except ValueError:  # 29 de febrero: el límite cae en el 28.
            exact_limit = today.replace(year=today.year + 2, day=28)
        cases = (
            ("vencido", today - timezone.timedelta(days=1), "vencido"),
            ("limite", exact_limit + timezone.timedelta(days=1), "dos anos"),
        )
        for label, expiry, message in cases:
            with self.subTest(case=label):
                response = self.client.patch(
                    url,
                    {
                        "certificado_vigencia_hasta": expiry.isoformat(),
                        "certificado_inhabilidades": SimpleUploadedFile(
                            f"{label}.pdf", VALID_CERTIFICATE_PDF, content_type="application/pdf"
                        ),
                    },
                    format="multipart",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(message, str(response.data["error"]["details"]))
        target.refresh_from_db()
        self.assertEqual(target.certificado_vigencia_hasta, original_until)

    def test_adult_assignment_patch_cannot_change_identity_or_be_deleted(self):
        target = self._adult_detail_fixture()
        assignment = target.asignaciones_unidad.get(unidad=self.unidad)
        self._auth(self.manager)
        url = reverse("v1:unidades-adultos-roles-detail", args=[assignment.id])
        self.assertEqual(
            self.client.patch(url, {"adulto": self.manager.persona.adulto.id}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(
            self.client.patch(url, {"unidad": self.destino_unidad.id}, format="json").status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_405_METHOD_NOT_ALLOWED)

    def test_sole_responsible_cannot_be_demoted_through_assignment_api(self):
        target = self._adult_detail_fixture()
        assignment = target.asignaciones_unidad.get(unidad=self.unidad)
        assignment.rol = RolAdultoUnidad.RESPONSABLE
        assignment.save()
        self._auth(self.manager)
        response = self.client.patch(
            reverse("v1:unidades-adultos-roles-detail", args=[assignment.id]),
            {"rol": RolAdultoUnidad.ASISTENTE},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_adulto_detail_meta_exposes_editable_roles_and_capabilities(self):
        target = self._adult_detail_fixture()
        self._auth(self.manager)
        response = self.client.get(reverse("v1:adultos-detail", args=[target.id]))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response.data["meta"]["roles_editables"],
            [RolAdulto.DIRIGENTE, RolAdulto.GUIA, RolAdulto.COLABORADOR],
        )
        self.assertTrue(response.data["meta"]["permissions"]["can_edit"])
        self.assertTrue(response.data["meta"]["permissions"]["can_edit_persona"])
        self.assertTrue(response.data["meta"]["permissions"]["can_manage_adult_assignments"])

        staff = get_user_model().objects.create_user(
            username="adult-meta-staff", is_staff=True
        )
        self._auth(staff)
        staff_response = self.client.get(reverse("v1:adultos-detail", args=[target.id]))
        self.assertEqual(
            set(staff_response.data["meta"]["roles_editables"]), set(RolAdulto.values)
        )
        self.assertEqual(
            staff_response.data["meta"]["permissions"],
            {
                "can_edit": True,
                "can_edit_persona": True,
                "can_manage_adult_assignments": True,
                "can_download_photo": True,
                "can_replace_photo": True,
                "can_replace_portada": True,
                "can_download_portada": True,
                "can_download_certificate": True,
                "can_renew_certificate": True,
                # Invitation requires a pending linked account; lifecycle
                # capabilities depend on the current active state, so staff does
                # not get an unconditional "all true" map.
                "can_send_invitation": False,
                "can_deactivate": True,
                "can_reactivate": False,
            },
        )

    def test_adulto_profile_patch_reserves_privileged_roles_for_staff(self):
        target = self._adult_detail_fixture()
        url = reverse("v1:adultos-detail", args=[target.id])
        self._auth(self.manager)
        for role in (RolAdulto.RESP_GRUPO, RolAdulto.APODERADO):
            with self.subTest(role=role):
                self.assertEqual(
                    self.client.patch(url, {"rol_principal": role}, format="json").status_code,
                    status.HTTP_403_FORBIDDEN,
                )
        for role in (RolAdulto.DIRIGENTE, RolAdulto.GUIA, RolAdulto.COLABORADOR):
            with self.subTest(role=role):
                self.assertEqual(
                    self.client.patch(url, {"rol_principal": role}, format="json").status_code,
                    status.HTTP_200_OK,
                )

        staff = get_user_model().objects.create_user(
            username="adult-role-staff", is_staff=True
        )
        self._auth(staff)
        for role in (RolAdulto.RESP_GRUPO, RolAdulto.APODERADO):
            with self.subTest(staff_role=role):
                target.rol_principal = RolAdulto.GUIA
                target.save(update_fields=["rol_principal"])
                self.assertEqual(
                    self.client.patch(url, {"rol_principal": role}, format="json").status_code,
                    status.HTTP_200_OK,
                )

    def test_adult_assignment_options_are_scoped_and_hide_taken_destinations(self):
        target = self.make_adulto("35353535-7", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(
            unidad=self.destino_unidad, adulto=target, rol=RolAdultoUnidad.COLABORADOR
        )
        external_group = GrupoScout.objects.create(
            nombre_oficial="Grupo ajeno opciones",
            zona=self.grupo.zona,
            distrito=self.grupo.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        external_unit = Unidad.objects.create(
            grupo=external_group, rama=self.unidad.rama, nombre="Unidad ajena opciones"
        )
        self._auth(self.manager)
        url = reverse("v1:unidades-opciones-asignaciones-adulto")
        response = self.client.get(url, {"adulto_id": target.id})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = {item["id"] for item in response.data["data"]}
        self.assertIn(self.unidad.id, ids)
        self.assertNotIn(self.destino_unidad.id, ids)
        self.assertNotIn(external_unit.id, ids)
        option = next(item for item in response.data["data"] if item["id"] == self.unidad.id)
        self.assertIn(RolAdultoUnidad.RESPONSABLE, option["roles_permitidos"])

        occupant = self.make_adulto("36363636-8", SexoPersona.FEMENINO)
        AdultoUnidadRol.objects.create(
            unidad=self.unidad, adulto=occupant, rol=RolAdultoUnidad.RESPONSABLE
        )
        response = self.client.get(url, {"adulto_id": target.id})
        option = next(item for item in response.data["data"] if item["id"] == self.unidad.id)
        self.assertNotIn(RolAdultoUnidad.RESPONSABLE, option["roles_permitidos"])

        self._auth(self.asistente)
        self.assertEqual(
            self.client.get(url, {"adulto_id": target.id}).status_code,
            status.HTTP_404_NOT_FOUND,
        )

        staff = get_user_model().objects.create_user(
            username="adult-options-staff", is_staff=True
        )
        self._auth(staff)
        staff_response = self.client.get(url, {"adulto_id": target.id})
        staff_ids = {item["id"] for item in staff_response.data["data"]}
        self.assertIn(external_unit.id, staff_ids)
        self.assertNotIn(self.destino_unidad.id, staff_ids)

    def test_adult_assignment_create_requires_group_scope_and_prior_link(self):
        target = self._adult_detail_fixture()
        self._auth(self.manager)
        created = self.client.post(
            reverse("v1:unidades-adultos-roles-list"),
            {"unidad": self.destino_unidad.id, "adulto": target.id, "rol": RolAdultoUnidad.ASISTENTE},
            format="json",
        )
        self.assertEqual(created.status_code, status.HTTP_400_BAD_REQUEST)

        self.assertEqual(
            self.client.post(
                reverse("v1:unidades-adultos-roles-list"),
                {"unidad": self.destino_unidad.id, "adulto": self.unlinked.id, "rol": RolAdultoUnidad.ASISTENTE},
                format="json",
            ).status_code,
            status.HTTP_403_FORBIDDEN,
        )

        external_group = GrupoScout.objects.create(
            nombre_oficial="Grupo ajeno creacion",
            zona=self.grupo.zona,
            distrito=self.grupo.distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        external_unit = Unidad.objects.create(
            grupo=external_group, rama=self.unidad.rama, nombre="Unidad ajena creacion"
        )
        self.assertEqual(
            self.client.post(
                reverse("v1:unidades-adultos-roles-list"),
                {"unidad": external_unit.id, "adulto": target.id, "rol": RolAdultoUnidad.ASISTENTE},
                format="json",
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )

    def test_adult_assignment_list_filters_by_adulto(self):
        target = self._adult_detail_fixture()
        other = self.make_adulto("37373737-9", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(
            unidad=self.destino_unidad, adulto=other, rol=RolAdultoUnidad.ASISTENTE
        )
        self._auth(self.manager)
        response = self.client.get(
            reverse("v1:unidades-adultos-roles-list"), {"adulto_id": target.id}
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({item["adulto"] for item in response.data["data"]}, {target.id})
        self.assertEqual(
            self.client.get(
                reverse("v1:unidades-adultos-roles-list"), {"adulto_id": "no-entero"}
            ).status_code,
            status.HTTP_400_BAD_REQUEST,
        )
