import threading
from datetime import date, timedelta
from unittest import skipUnless

from django.contrib.auth import get_user_model
from django.core.exceptions import PermissionDenied
from django.db import close_old_connections, connection, transaction
from django.test import TransactionTestCase
from django.utils import timezone

from api.v1.personas.services import (
    create_beneficiario_con_apoderado_existente,
    edit_apoderado_compuesto,
)
from catalogos.models import Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import (
    Adulto,
    Apoderado,
    ApoderadoBeneficiario,
    Beneficiario,
    Parentesco,
    Persona,
    RolAdulto,
    SexoPersona,
)
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Unidad


@skipUnless(connection.vendor == "postgresql", "requires PostgreSQL row locks")
class SharedGuardianEditPostgresConcurrencyTests(TransactionTestCase):
    """Prove a new cross-group link is seen before the shared edit commits."""

    def setUp(self):
        zona = Zona.objects.create(nombre="Zona concurrencia apoderado")
        distrito = Distrito.objects.create(nombre="Distrito concurrencia apoderado", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama concurrencia apoderado",
            edad_minima=7,
            edad_maxima=17,
            nomenclatura_subgrupos="Patrullas",
        )
        self.group = GrupoScout.objects.create(
            nombre_oficial="Grupo concurrencia autorizado",
            zona=zona,
            distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        other_group = GrupoScout.objects.create(
            nombre_oficial="Grupo concurrencia ajeno",
            zona=zona,
            distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="Direccion",
            comuna="Comuna",
        )
        self.unit = Unidad.objects.create(grupo=self.group, rama=rama, nombre="Unidad autorizada")
        self.other_unit = Unidad.objects.create(grupo=other_group, rama=rama, nombre="Unidad ajena")

        beneficiary_person = Persona.objects.create(
            rut="32165498-8",
            nombres="Beneficiario",
            apellidos="Inicial",
            fecha_nacimiento=date(2012, 1, 1),
            sexo=SexoPersona.FEMENINO,
        )
        beneficiary = Beneficiario.objects.create(
            persona=beneficiary_person,
            unidad=self.unit,
            rama_actual=rama,
            fecha_ingreso=date(2024, 1, 1),
        )
        guardian_person = Persona.objects.create(
            rut="12345678-5",
            nombres="Patricia",
            apellidos="Apoderada",
            fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.FEMENINO,
            direccion="Direccion",
            telefono="1",
        )
        self.guardian = Apoderado.objects.create(persona=guardian_person)
        ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian,
            beneficiario=beneficiary,
            parentesco=Parentesco.MADRE,
        )
        self.editor = self._actor("editor-compartido", "22222222-2", self.unit)
        self.cross_group_creator = self._actor("creador-ajeno", "33333333-3", self.other_unit)

    def _actor(self, username, rut, unit):
        user = get_user_model().objects.create_user(username=username, password="password")
        persona = Persona.objects.create(
            usuario=user,
            rut=rut,
            nombres=username,
            apellidos="Editor",
            fecha_nacimiento=date(1980, 1, 1),
            sexo=SexoPersona.MASCULINO,
        )
        adult = Adulto.objects.create(
            persona=persona,
            rol_principal=RolAdulto.DIRIGENTE,
            certificado_inhabilidades=f"certificados/{username}.pdf",
            certificado_vigencia_hasta=timezone.localdate() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(
            unidad=unit,
            adulto=adult,
            rol=RolAdultoUnidad.ASISTENTE,
        )
        return user

    def test_cross_group_link_committed_while_editor_waits_is_revalidated(self):
        relation_created = threading.Event()
        release_creator = threading.Event()
        outcomes: list[str] = []
        errors: list[Exception] = []

        def create_cross_group_relation():
            close_old_connections()
            try:
                with transaction.atomic():
                    create_beneficiario_con_apoderado_existente(
                        user=self.cross_group_creator,
                        data={
                            "apoderado": self.guardian,
                            "unidad": self.other_unit,
                            "beneficiario": {
                                "rut": "99887766-0",
                                "nombres": "Nuevo",
                                "apellidos": "Otro Grupo",
                                "fecha_nacimiento": date(2013, 1, 1),
                                "sexo": SexoPersona.MASCULINO,
                                "direccion": "Direccion",
                                "telefono": "1",
                                "fecha_ingreso": date(2025, 1, 1),
                            },
                            "parentesco": Parentesco.TUTOR,
                            "autoriza_salidas_terreno": False,
                        },
                    )
                    relation_created.set()
                    self.assertTrue(release_creator.wait(timeout=10))
                outcomes.append("created")
            except Exception as exc:  # surfaced in the parent assertion
                errors.append(exc)
            finally:
                close_old_connections()

        def edit_shared_guardian():
            close_old_connections()
            try:
                self.assertTrue(relation_created.wait(timeout=10))
                edit_apoderado_compuesto(
                    user=self.editor,
                    apoderado_id=self.guardian.pk,
                    data={"persona": {"nombres": "No autorizado"}},
                )
                outcomes.append("edited")
            except PermissionDenied:
                outcomes.append("rejected")
            except Exception as exc:  # surfaced in the parent assertion
                errors.append(exc)
            finally:
                close_old_connections()

        creator = threading.Thread(target=create_cross_group_relation)
        editor = threading.Thread(target=edit_shared_guardian)
        creator.start()
        self.assertTrue(relation_created.wait(timeout=10))
        editor.start()
        release_creator.set()
        creator.join(timeout=15)
        editor.join(timeout=15)

        self.assertFalse(creator.is_alive())
        self.assertFalse(editor.is_alive())
        self.assertEqual(errors, [])
        self.assertEqual(set(outcomes), {"created", "rejected"})
        self.guardian.persona.refresh_from_db()
        self.assertEqual(self.guardian.persona.nombres, "Patricia")
        self.assertEqual(
            ApoderadoBeneficiario.objects.filter(apoderado=self.guardian, activo=True).count(),
            2,
        )
