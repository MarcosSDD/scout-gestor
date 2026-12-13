import threading

from django.db import IntegrityError, close_old_connections, connection
from django.test import TestCase, TransactionTestCase
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.contrib.auth import get_user_model

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Adulto, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, CicloTrabajo, RolAdultoUnidad, Unidad
from api.v1.personas.services import create_adulto_con_asignacion
from unidades.services import ResponsableRelevoConflict, close_ciclo_trabajo, create_ciclo_trabajo, relevar_responsable_unidad, update_adulto_unidad_rol


class CicloTrabajoTests(TestCase):
    def setUp(self):
        self.zona = Zona.objects.create(nombre="Zona ciclo")
        self.distrito = Distrito.objects.create(nombre="Distrito ciclo", zona=self.zona)
        self.rama = Rama.objects.create(nombre="Ciclo", edad_minima=11, edad_maxima=15,
                                        composicion_permitida=ComposicionPermitida.MIXTA,
                                        nomenclatura_subgrupos="Patrullas")
        self.grupo = GrupoScout.objects.create(nombre_oficial="Grupo ciclo", distrito=self.distrito,
                                               zona=self.zona, tipo_grupo=TipoGrupo.PLURICONFESIONAL,
                                               direccion="Dir", comuna="Santiago")
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad ciclo")
        self.user = get_user_model().objects.create_user(username="ciclo-staff", is_staff=True)

    def test_unidad_solo_admite_un_ciclo_activo_y_cierre_es_atomico(self):
        ciclo = create_ciclo_trabajo(user=self.user, data={"unidad": self.unidad, "fecha_inicio": timezone.localdate(), "fecha_termino": timezone.localdate(), "enfasis": "Prueba"})
        with self.assertRaises(ValidationError):
            create_ciclo_trabajo(user=self.user, data={"unidad": self.unidad, "fecha_inicio": timezone.localdate(), "fecha_termino": timezone.localdate(), "enfasis": "Prueba"})
        cerrado = close_ciclo_trabajo(user=self.user, ciclo_id=ciclo.pk, observaciones_salida="Cierre")
        self.assertFalse(cerrado.activo)
        self.assertEqual(cerrado.cerrado_por_id, self.user.pk)

    def test_fechas_ciclo_no_superan_dos_anos(self):
        fecha_fuera_de_rango = timezone.localdate().replace(year=timezone.localdate().year + 3)
        ciclo = CicloTrabajo(
            unidad=self.unidad,
            creado_por=self.user,
            fecha_inicio=fecha_fuera_de_rango,
            fecha_termino=fecha_fuera_de_rango,
        )
        with self.assertRaises(ValidationError):
            ciclo.full_clean()


class AdultoUnidadRolTests(TestCase):
    def setUp(self):
        self.zona = Zona.objects.create(nombre="Zona 1")
        self.distrito = Distrito.objects.create(nombre="Distrito 1", zona=self.zona)
        self.rama = Rama.objects.create(
            nombre="Tropa",
            edad_minima=11,
            edad_maxima=15,
            composicion_permitida=ComposicionPermitida.SOLO_HOMBRES,
            nomenclatura_subgrupos="Patrullas",
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo A",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccin 123",
            comuna="Santiago",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad A")

    def _crear_adulto(self, rut: str, sexo: str):
        persona = Persona.objects.create(
            rut=rut,
            nombres="Adulto",
            apellidos="Test",
            fecha_nacimiento="1990-01-01",
            sexo=sexo,
            direccion="Dir",
            telefono="123",
            email=f"{rut}@gmail.com",
        )
        return Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.GUIA,
            certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
        )

    def test_adultos_no_quedan_restringidos_por_composicion(self):
        # La composicion restringe beneficiadores y lideres juveniles; el equipo
        # adulto puede integrar cualquier sexo en una unidad segregada.
        mujer = self._crear_adulto("11111111-1", SexoPersona.FEMENINO)
        asignacion_mujer = AdultoUnidadRol(unidad=self.unidad, adulto=mujer, rol=RolAdultoUnidad.ASISTENTE)
        asignacion_mujer.full_clean()
        hombre = self._crear_adulto("22222222-2", SexoPersona.MASCULINO)
        asignacion_hombre = AdultoUnidadRol(unidad=self.unidad, adulto=hombre, rol=RolAdultoUnidad.ASISTENTE)
        asignacion_hombre.full_clean()

    def test_unidad_permite_un_solo_responsable(self):
        adulto_1 = self._crear_adulto("22222222-2", SexoPersona.MASCULINO)
        adulto_2 = self._crear_adulto("33333333-3", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto_1, rol=RolAdultoUnidad.RESPONSABLE)
        with self.assertRaises(IntegrityError):
            AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adulto_2, rol=RolAdultoUnidad.RESPONSABLE)

    def test_relevo_atomico_promueve_y_deja_saliente_como_asistente(self):
        actor = get_user_model().objects.create_user(username="staff", is_staff=True)
        saliente = self._crear_adulto("44444444-4", SexoPersona.MASCULINO)
        entrante = self._crear_adulto("55555555-5", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=saliente, rol=RolAdultoUnidad.RESPONSABLE)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=entrante, rol=RolAdultoUnidad.ASISTENTE)

        relevar_responsable_unidad(
            user=actor, unidad=self.unidad, nuevo_adulto=entrante,
            responsable_actual_id=saliente.pk, confirmar=True,
        )
        self.assertEqual(
            AdultoUnidadRol.objects.get(unidad=self.unidad, adulto=saliente).rol,
            RolAdultoUnidad.ASISTENTE,
        )
        self.assertEqual(
            AdultoUnidadRol.objects.get(unidad=self.unidad, adulto=entrante).rol,
            RolAdultoUnidad.RESPONSABLE,
        )

    def test_relevo_exige_confirmacion_y_contexto_vigente(self):
        actor = get_user_model().objects.create_user(username="staff", is_staff=True)
        saliente = self._crear_adulto("66666666-6", SexoPersona.MASCULINO)
        entrante = self._crear_adulto("77777777-7", SexoPersona.MASCULINO)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=saliente, rol=RolAdultoUnidad.RESPONSABLE)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=entrante, rol=RolAdultoUnidad.ASISTENTE)
        with self.assertRaises(ResponsableRelevoConflict):
            relevar_responsable_unidad(user=actor, unidad=self.unidad, nuevo_adulto=entrante, confirmar=False)
        with self.assertRaises(ResponsableRelevoConflict):
            relevar_responsable_unidad(
                user=actor, unidad=self.unidad, nuevo_adulto=entrante,
                responsable_actual_id=999999, confirmar=True,
            )


class ConcurrentResponsibleAssignmentTests(TransactionTestCase):
    """Verify the first RESPONSABLE write under PostgreSQL row locking."""

    reset_sequences = True

    def setUp(self):
        # The catalog seed migrations use explicit primary keys; use an isolated
        # range so this test does not depend on their sequence state.
        test_id = 910001
        self.zona = Zona.objects.create(pk=test_id, nombre="Zona concurrente")
        self.distrito = Distrito.objects.create(pk=test_id, nombre="Distrito concurrente", zona=self.zona)
        self.rama = Rama.objects.create(
            pk=test_id,
            nombre="Rama concurrente",
            edad_minima=11,
            edad_maxima=15,
            composicion_permitida=ComposicionPermitida.SOLO_HOMBRES,
            nomenclatura_subgrupos="Patrullas",
        )
        self.grupo = GrupoScout.objects.create(
            pk=test_id,
            nombre_oficial="Grupo concurrente",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion concurrente",
            comuna="Santiago",
        )
        self.unidad = Unidad.objects.create(pk=test_id, grupo=self.grupo, rama=self.rama, nombre="Unidad concurrente")
        User = get_user_model()
        self.users = [
            User.objects.create_user(
                pk=test_id + index,
                username=f"concurrente-{index}",
                password="testpass123",
                is_staff=True,
                is_superuser=True,
            )
            for index in (1, 2)
        ]

    def _data(self, index):
        rut = ("22222222-2", "33333333-3")[index - 1]
        return {
            "unidad": self.unidad,
            "rut": rut,
            "nombres": f"Adulto {index}",
            "apellidos": "Concurrente",
            "fecha_nacimiento": "1990-01-01",
            "sexo": SexoPersona.MASCULINO,
            "direccion": "Direccion",
            "telefono": "123",
            "email": f"concurrente-{index}@test.com",
            "rol_principal": RolAdulto.GUIA,
            "certificado_inhabilidades": "certificados/test.pdf",
            "certificado_vigencia_hasta": timezone.localdate() + timezone.timedelta(days=30),
            "rol_unidad": RolAdultoUnidad.RESPONSABLE,
        }

    def test_postgresql_concurrent_first_responsible_creates_one_complete_identity(self):
        if connection.vendor != "postgresql":
            self.skipTest("La carrera de asignacion requiere el bloqueo de filas de PostgreSQL.")

        barrier = threading.Barrier(2)
        results = []
        errors = []

        def attempt(index):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                adulto, asignacion = create_adulto_con_asignacion(
                    user=self.users[index - 1],
                    data=self._data(index),
                )
                results.append((index, adulto.pk, asignacion.pk))
            except ValidationError:
                results.append((index, None, None))
            except Exception as exc:  # Surface unexpected worker failures in the test thread.
                errors.append(exc)
            finally:
                close_old_connections()

        threads = [threading.Thread(target=attempt, args=(index,)) for index in (1, 2)]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=15)

        self.assertTrue(all(not thread.is_alive() for thread in threads), "La carrera no termino a tiempo.")
        self.assertEqual(errors, [])
        self.assertEqual(sum(adulto_id is not None for _, adulto_id, _ in results), 1)
        self.assertEqual(len(results), 2)
        failed_index = next(index for index, adulto_id, _ in results if adulto_id is None)
        failed_rut = self._data(failed_index)["rut"]
        self.assertEqual(AdultoUnidadRol.objects.filter(unidad=self.unidad, rol=RolAdultoUnidad.RESPONSABLE).count(), 1)
        self.assertEqual(Adulto.objects.filter(persona__rut__in=("22222222-2", "33333333-3")).count(), 1)
        self.assertEqual(Persona.objects.filter(rut__in=("22222222-2", "33333333-3")).count(), 1)
        self.assertFalse(Persona.objects.filter(rut=failed_rut).exists())
        self.assertFalse(Adulto.objects.filter(persona__rut=failed_rut).exists())

class ConcurrentResponsiblePromotionTests(TransactionTestCase):
    """Two simultaneous promotions must leave a single unit responsible."""

    reset_sequences = True

    def setUp(self):
        test_id = 920001
        self.zona = Zona.objects.create(pk=test_id, nombre="Zona promocion")
        self.distrito = Distrito.objects.create(pk=test_id, nombre="Distrito promocion", zona=self.zona)
        self.rama = Rama.objects.create(
            pk=test_id,
            nombre="Rama promocion",
            edad_minima=11,
            edad_maxima=15,
            composicion_permitida=ComposicionPermitida.SOLO_HOMBRES,
            nomenclatura_subgrupos="Patrullas",
        )
        self.grupo = GrupoScout.objects.create(
            pk=test_id,
            nombre_oficial="Grupo promocion",
            distrito=self.distrito,
            zona=self.zona,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion promocion",
            comuna="Santiago",
        )
        self.unidad = Unidad.objects.create(
            pk=test_id, grupo=self.grupo, rama=self.rama, nombre="Unidad promocion"
        )
        User = get_user_model()
        self.user = User.objects.create_user(
            pk=test_id + 1, username="promocion-staff", is_staff=True, is_superuser=True
        )
        self.asignaciones = []
        for index, rut in enumerate(("44444444-4", "55555555-5")):
            persona = Persona.objects.create(
                rut=rut,
                nombres=f"Promocion {index}",
                apellidos="Concurrente",
                fecha_nacimiento="1990-01-01",
                sexo=SexoPersona.MASCULINO,
                direccion="Direccion",
                telefono="123",
                email=f"promocion-{index}@test.com",
            )
            adulto = Adulto.objects.create(
                persona=persona,
                rol_principal=RolAdulto.GUIA,
                certificado_inhabilidades="certificados/test.pdf",
                certificado_vigencia_hasta=timezone.localdate() + timezone.timedelta(days=30),
            )
            self.asignaciones.append(
                AdultoUnidadRol.objects.create(
                    unidad=self.unidad, adulto=adulto, rol=RolAdultoUnidad.ASISTENTE
                )
            )

    def test_postgresql_concurrent_promotion_keeps_one_responsible(self):
        if connection.vendor != "postgresql":
            self.skipTest("La carrera de asignacion requiere el bloqueo de filas de PostgreSQL.")

        barrier = threading.Barrier(2)
        results = []
        errors = []

        def attempt(asignacion):
            close_old_connections()
            try:
                barrier.wait(timeout=10)
                update_adulto_unidad_rol(
                    user=self.user,
                    asignacion=asignacion,
                    data={"rol": RolAdultoUnidad.RESPONSABLE},
                )
                results.append("ok")
            except ValidationError:
                results.append("rejected")
            except Exception as exc:  # Surface unexpected worker failures.
                errors.append(exc)
            finally:
                close_old_connections()

        threads = [
            threading.Thread(target=attempt, args=(asignacion,))
            for asignacion in self.asignaciones
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=15)

        self.assertTrue(all(not thread.is_alive() for thread in threads), "La carrera no termino a tiempo.")
        self.assertEqual(errors, [])
        self.assertEqual(sorted(results), ["ok", "rejected"])
        self.assertEqual(
            AdultoUnidadRol.objects.filter(
                unidad=self.unidad, rol=RolAdultoUnidad.RESPONSABLE
            ).count(),
            1,
        )


# Create your tests here.
