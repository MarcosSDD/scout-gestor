import io
import json
import sqlite3
import tempfile
from copy import deepcopy
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

from django.core.management.base import CommandError
from django.core.management import call_command
from django.db import DatabaseError, connection, transaction
from django.db.backends.sqlite3.base import DatabaseWrapper
from django.test import TransactionTestCase
from django.test.utils import CaptureQueriesContext
from django.utils import timezone

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from common.management.commands.audit_domain_integrity import _read_only_database_connection
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Adulto, Apoderado, ApoderadoBeneficiario, Beneficiario, EstadoPersona, Persona, RolAdulto, SexoPersona
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad


class DomainIntegrityAuditTests(TransactionTestCase):
    # Fixtures deliberately bypass full_clean to represent invalid legacy rows.
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona auditoria")
        distrito = Distrito.objects.create(nombre="Distrito auditoria", zona=zona)
        self.rama = Rama.objects.create(
            nombre="Rama auditoria", edad_minima=7, edad_maxima=18,
            nomenclatura_subgrupos="Equipos", composicion_permitida=ComposicionPermitida.MIXTA,
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo auditoria", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="Direccion", comuna="Comuna",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Unidad", cupo_maximo=1)
        self.otro_unidad = Unidad.objects.create(grupo=self.grupo, rama=self.rama, nombre="Otra unidad")

    def persona(self, number, sexo=SexoPersona.MASCULINO, estado=EstadoPersona.ACTIVO):
        return Persona.objects.create(
            rut=f"{number:08d}-{number % 10}", nombres="Prueba", apellidos="Auditoria",
            fecha_nacimiento="2000-01-01", sexo=sexo, direccion="Direccion", telefono="1", estado=estado,
        )

    def beneficiario(self, number, unidad=None, rama=None, sexo=SexoPersona.MASCULINO):
        return Beneficiario.objects.create(
            persona=self.persona(number, sexo), unidad=unidad, rama_actual=rama, fecha_ingreso="2025-01-01"
        )

    def adulto(self, number, sexo=SexoPersona.MASCULINO, expires_in_days=30):
        return Adulto.objects.create(
            persona=self.persona(number, sexo), rol_principal=RolAdulto.GUIA, certificado_inhabilidades="certificados/test.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=expires_in_days),
        )

    def audit(self):
        output = io.StringIO()
        call_command("audit_domain_integrity", stdout=output)
        return json.loads(output.getvalue())["counts"]

    def test_reports_zero_for_consistent_rows(self):
        beneficiary = self.beneficiario(1, self.unidad, self.rama)
        guardian = Apoderado.objects.create(persona=self.persona(2))
        ApoderadoBeneficiario.objects.create(apoderado=guardian, beneficiario=beneficiary, parentesco="MADRE")
        subgroup = Subgrupo.objects.create(nombre="Equipo", unidad=self.unidad, lider_juvenil=beneficiary)
        SubgrupoMiembro.objects.create(subgrupo=subgroup, beneficiario=beneficiary)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=self.adulto(3), rol=RolAdultoUnidad.ASISTENTE)

        self.assertEqual(sum(self.audit()["coherencia_rama_unidad"].values()), 0)
        self.assertTrue(all(value == 0 for key, value in self.audit().items() if key != "coherencia_rama_unidad"))

    def test_reports_deliberately_invalid_legacy_rows_as_counts_only(self):
        self.unidad.tipo_composicion = ComposicionPermitida.SOLO_HOMBRES
        self.unidad.save(update_fields=["tipo_composicion"])
        invalid = self.beneficiario(10, self.otro_unidad, self.rama, SexoPersona.FEMENINO)
        invalid.unidad = self.unidad
        invalid.rama_actual = None
        invalid.save(update_fields=["unidad", "rama_actual"])
        no_unit = self.beneficiario(11, None, self.rama)
        both_null = self.beneficiario(12)
        mismatch = self.beneficiario(13, self.unidad, self.rama)
        other_rama = Rama.objects.create(nombre="Otra rama", edad_minima=7, edad_maxima=18, nomenclatura_subgrupos="Otros")
        mismatch.rama_actual = other_rama
        mismatch.save(update_fields=["rama_actual"])
        subgroup = Subgrupo.objects.create(nombre="Equipo", unidad=self.unidad, lider_juvenil=both_null)
        SubgrupoMiembro.objects.create(subgrupo=subgroup, beneficiario=no_unit)
        other_subgroup = Subgrupo.objects.create(nombre="Otro equipo", unidad=self.unidad)
        SubgrupoMiembro.objects.create(subgrupo=other_subgroup, beneficiario=no_unit)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=self.adulto(14, SexoPersona.FEMENINO, -1), rol=RolAdultoUnidad.ASISTENTE)

        counts = self.audit()
        self.assertEqual(counts["rn06_beneficiarios_activos_sin_apoderado_activo"], 4)
        self.assertEqual(counts["coherencia_rama_unidad"], {
            "ambas_nulas": 1, "rama_nula_con_unidad": 1, "unidad_nula_con_rama": 1, "rama_distinta_de_unidad": 1,
        })
        self.assertEqual(counts["membresias_unidad_distinta"], 2)
        self.assertEqual(counts["beneficiarios_en_multiples_subgrupos_de_una_unidad"], 1)
        self.assertEqual(counts["liderazgos_unidad_distinta"], 1)
        self.assertEqual(counts["liderazgos_sin_membresia"], 1)
        self.assertEqual(counts["unidades_sobre_cupo_activo"], 1)
        self.assertEqual(counts["asignaciones_adulto_certificado_vencido"], 1)
        self.assertEqual(counts["beneficiarios_composicion_incompatible"], 1)
        self.assertNotIn("asignaciones_adulto_composicion_incompatible", counts)
        self.assertNotIn("Prueba", json.dumps(counts))

    def test_adultos_no_quedan_sospechosos_por_sexo_frente_a_composicion(self):
        self.unidad.tipo_composicion = ComposicionPermitida.SOLO_HOMBRES
        self.unidad.save(update_fields=["tipo_composicion"])
        mujer = self.adulto(50, SexoPersona.FEMENINO, -1)
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=mujer, rol=RolAdultoUnidad.ASISTENTE)

        counts = self.audit()
        self.assertNotIn("asignaciones_adulto_composicion_incompatible", counts)
        self.assertEqual(counts["beneficiarios_composicion_incompatible"], 0)

    def test_inactive_guardian_does_not_satisfy_rn06_and_inactive_beneficiary_is_excluded(self):
        beneficiary = self.beneficiario(20, self.unidad, self.rama)
        guardian = Apoderado.objects.create(persona=self.persona(21, estado=EstadoPersona.INACTIVO))
        ApoderadoBeneficiario.objects.create(apoderado=guardian, beneficiario=beneficiary, parentesco="MADRE")
        inactive = self.beneficiario(22, self.otro_unidad, self.rama)
        Persona.objects.filter(pk=inactive.persona_id).update(estado=EstadoPersona.INACTIVO)
        self.assertEqual(self.audit()["rn06_beneficiarios_activos_sin_apoderado_activo"], 1)

    def test_unit_composition_overrides_branch_composition(self):
        self.rama.composicion_permitida = ComposicionPermitida.SOLO_HOMBRES
        self.rama.save(update_fields=["composicion_permitida"])
        self.unidad.tipo_composicion = ComposicionPermitida.MIXTA
        self.unidad.save(update_fields=["tipo_composicion"])
        self.beneficiario(30, self.unidad, self.rama, SexoPersona.FEMENINO)
        self.beneficiario(31, self.otro_unidad, self.rama, SexoPersona.FEMENINO)
        self.assertEqual(self.audit()["beneficiarios_composicion_incompatible"], 1)

    def test_audit_emits_only_numeric_counts_without_domain_write_queries(self):
        self.beneficiario(40, self.unidad, self.rama)
        output = io.StringIO()
        with CaptureQueriesContext(connection) as queries:
            call_command("audit_domain_integrity", stdout=output)
        report = json.loads(output.getvalue())
        self.assertEqual(set(report), {"counts", "totals"})
        self.assertEqual(report["totals"]["beneficiarios_activos"], 1)

        def assert_numeric_values(value):
            if isinstance(value, dict):
                for child in value.values():
                    assert_numeric_values(child)
            else:
                self.assertIs(type(value), int)

        assert_numeric_values(report)
        self.assertTrue(all(
            not entry["sql"].lstrip().upper().startswith(("INSERT", "UPDATE", "DELETE", "CREATE", "ALTER", "DROP"))
            for entry in queries
        ))

    def test_read_only_guard_rejects_writes_and_restores_connection_after_exit(self):
        with _read_only_database_connection():
            with self.assertRaises(DatabaseError):
                with transaction.atomic():
                    Zona.objects.create(nombre="Escritura prohibida")
        self.assertFalse(Zona.objects.filter(nombre="Escritura prohibida").exists())
        Zona.objects.create(nombre="Escritura posterior permitida")

    def test_errors_do_not_expose_database_or_personal_details(self):
        output = io.StringIO()
        with patch.object(Beneficiario.objects, "filter", side_effect=RuntimeError("SECRET database/path/person")):
            with self.assertRaisesMessage(CommandError, "No fue posible ejecutar la auditoría de integridad.") as raised:
                call_command("audit_domain_integrity", stdout=output)
        self.assertNotIn("SECRET", str(raised.exception))
        self.assertEqual(output.getvalue(), "")

    def test_sqlite_file_guard_refuses_missing_file_and_prevents_writes(self):
        with tempfile.TemporaryDirectory() as directory:
            database_file = Path(directory) / "probe.sqlite3"
            settings = deepcopy(connection.settings_dict)
            settings.update(ENGINE="django.db.backends.sqlite3", NAME=str(database_file), OPTIONS={})
            probe = DatabaseWrapper(settings, alias="read_only_probe")
            target = "common.management.commands.audit_domain_integrity.connection"
            with patch(target, probe):
                with self.assertRaises(DatabaseError):
                    with _read_only_database_connection():
                        pass
            self.assertFalse(database_file.exists())
            with sqlite3.connect(database_file) as raw:
                raw.execute("CREATE TABLE probe (id INTEGER)")
            original = database_file.read_bytes()
            with patch(target, probe):
                with _read_only_database_connection():
                    with probe.cursor() as cursor:
                        self.assertEqual(cursor.execute("SELECT COUNT(*) FROM probe").fetchone()[0], 0)
                        with self.assertRaises(DatabaseError):
                            cursor.execute("INSERT INTO probe VALUES (1)")
            self.assertEqual(database_file.read_bytes(), original)
            self.assertEqual(probe.settings_dict["NAME"], str(database_file))

    def test_unsupported_backend_fails_closed(self):
        with patch.object(connection, "vendor", "unsupported"):
            with self.assertRaises(CommandError):
                with _read_only_database_connection():
                    self.fail("No debe permitir una auditoría sin protección de lectura")

    def test_postgresql_refuses_a_caller_transaction_without_changing_its_write_mode(self):
        if connection.vendor != "postgresql":
            self.skipTest("El límite de transacción externa se valida en PostgreSQL.")
        output = io.StringIO()
        with transaction.atomic():
            with self.assertRaisesMessage(CommandError, "No fue posible ejecutar la auditoría de integridad."):
                call_command("audit_domain_integrity", stdout=output)
            Zona.objects.create(nombre="La transacción llamadora sigue escribible")
        self.assertEqual(output.getvalue(), "")
