from datetime import date, timedelta
import threading
from unittest import skipUnless

from django.core.exceptions import ValidationError
from django.db import connection
from django.utils import timezone
from django.test import TestCase
from django.test import TransactionTestCase
from rest_framework.test import APIClient
from django.contrib.auth import get_user_model

from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import ConsejoGrupo, GrupoScout, TipoGrupo
from personas.models import (
    Adulto,
    Apoderado,
    ApoderadoBeneficiario,
    Beneficiario,
    Parentesco,
    Persona,
    SexoPersona,
)
from unidades.models import AdultoUnidadRol, RolAdultoUnidad, Subgrupo, SubgrupoMiembro, Unidad
from api.v1.access import (
    can_deactivate_beneficiario,
    can_reactivate_beneficiario,
    get_beneficiario_deactivation_meta,
)
from api.v1.personas.services import deactivate_beneficiario, reactivate_beneficiario, reassign_beneficiario


class BeneficiarioBajaTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        User = get_user_model()
        self.staff = User.objects.create_user("baja-staff", password="pass", is_staff=True)
        zona = Zona.objects.create(nombre="Zona baja")
        distrito = Distrito.objects.create(nombre="Distrito baja", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama baja", edad_minima=7, edad_maxima=17,
            composicion_permitida=ComposicionPermitida.MIXTA,
            nomenclatura_subgrupos="Patrullas",
        )
        self.grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo baja", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="C",
        )
        self.unidad = Unidad.objects.create(grupo=self.grupo, rama=rama, nombre="Unidad baja")
        self.other_unit_same_group = Unidad.objects.create(
            grupo=self.grupo,
            rama=rama,
            nombre="Otra unidad baja",
        )
        other_group = GrupoScout.objects.create(
            nombre_oficial="Grupo baja ajeno",
            zona=zona,
            distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL,
            direccion="D",
            comuna="C",
        )
        self.other_group_unit = Unidad.objects.create(
            grupo=other_group,
            rama=rama,
            nombre="Unidad baja ajena",
        )
        self.rama = rama

        self.child = self._child("11111111-1", "Objetivo")
        self.other_child = self._child("22222222-2", "Otro")
        self.guardian_shared = self._guardian("33333333-3", "Compartido")
        self.guardian_single = self._guardian("44444444-4", "Unico")
        self.target_relation = ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian_shared, beneficiario=self.child,
            parentesco=Parentesco.MADRE,
        )
        ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian_shared, beneficiario=self.other_child,
            parentesco=Parentesco.MADRE,
        )
        ApoderadoBeneficiario.objects.create(
            apoderado=self.guardian_single, beneficiario=self.child,
            parentesco=Parentesco.TUTOR,
        )
        subgroup = Subgrupo.objects.create(unidad=self.unidad, nombre="Patrulla")
        self.membership = SubgrupoMiembro.objects.create(subgrupo=subgroup, beneficiario=self.child)
        subgroup.lider_juvenil = self.child
        subgroup.save()
        self.subgroup = subgroup

    def _child(self, rut, name, *, unidad=None):
        person = Persona.objects.create(
            rut=rut, nombres=name, apellidos="Beneficiario", fecha_nacimiento="2012-01-01",
            sexo=SexoPersona.FEMENINO, direccion="D", telefono="1",
        )
        return Beneficiario.objects.create(
            persona=person, unidad=unidad or self.unidad, rama_actual=self.rama, fecha_ingreso="2024-01-01"
        )

    def _guardian(self, rut, name):
        person = Persona.objects.create(
            rut=rut, nombres=name, apellidos="Apoderado", fecha_nacimiento="1980-01-01",
            sexo=SexoPersona.FEMENINO, direccion="D", telefono="1",
        )
        return Apoderado.objects.create(persona=person)

    def _actor(self, username, role):
        user = get_user_model().objects.create_user(username, password="pass")
        person = Persona.objects.create(
            rut=f"{len(username)+50}555555-5", nombres=username, apellidos="Actor",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.MASCULINO,
            direccion="D", telefono="1", usuario=user,
        )
        adult = Adulto.objects.create(
            persona=person, rol_principal="DIRIGENTE", certificado_inhabilidades="cert.pdf",
            certificado_vigencia_hasta=date.today() + timedelta(days=30),
        )
        AdultoUnidadRol.objects.create(unidad=self.unidad, adulto=adult, rol=role)
        return user, adult

    def test_exact_role_matrix_and_group_responsible(self):
        responsible, _ = self._actor("responsable", RolAdultoUnidad.RESPONSABLE)
        assistant, _ = self._actor("assistant", RolAdultoUnidad.ASISTENTE)
        collaborator, _ = self._actor("collaborator", RolAdultoUnidad.COLABORADOR)
        group_user, group_adult = self._actor("groupresponsible", RolAdultoUnidad.COLABORADOR)
        ConsejoGrupo.objects.create(grupo=self.grupo, responsable_grupo=group_adult)

        self.assertTrue(can_deactivate_beneficiario(responsible, self.child))
        self.assertTrue(can_deactivate_beneficiario(group_user, self.child))
        self.assertTrue(can_deactivate_beneficiario(assistant, self.child))
        self.assertFalse(can_deactivate_beneficiario(collaborator, self.child))
        self.assertFalse(can_deactivate_beneficiario(get_user_model().objects.create_user("plain"), self.child))

    def test_assistant_can_deactivate_a_beneficiary_in_its_assigned_unit(self):
        assistant, _ = self._actor("assistant-baja", RolAdultoUnidad.ASISTENTE)

        result = deactivate_beneficiario(
            user=assistant,
            beneficiario_id=self.child.pk,
            motivo_baja="Traslado",
        )

        self.assertFalse(result.activo)
        self.assertEqual(result.baja_por_id, assistant.pk)

    def test_assistant_cannot_deactivate_beneficiaries_of_another_unit_or_group(self):
        assistant, _ = self._actor("assistant-scope", RolAdultoUnidad.ASISTENTE)
        same_group_child = self._child("55555555-5", "Otra unidad", unidad=self.other_unit_same_group)
        other_group_child = self._child("66666666-6", "Otro grupo", unidad=self.other_group_unit)

        self.assertFalse(can_deactivate_beneficiario(assistant, same_group_child))
        self.assertFalse(can_deactivate_beneficiario(assistant, other_group_child))

    def test_cascade_preserves_identity_and_history_and_shared_guardian(self):
        result = deactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk, motivo_baja="Cambio")
        self.assertFalse(result.activo)
        self.child.refresh_from_db()
        self.assertTrue(self.child.persona.estado == "ACTIVO")
        self.guardian_single.refresh_from_db()
        self.assertFalse(self.guardian_single.activo)
        self.guardian_shared.refresh_from_db()
        self.assertTrue(self.guardian_shared.activo)
        self.assertEqual(
            ApoderadoBeneficiario.objects.filter(beneficiario=self.child, activo=True).count(), 0
        )
        self.assertFalse(SubgrupoMiembro.objects.filter(pk=self.membership.pk).exists())
        self.subgroup.refresh_from_db()
        self.assertIsNone(self.subgroup.lider_juvenil_id)
        self.assertGreaterEqual(self.child.history.count(), 1)
        self.assertGreaterEqual(self.target_relation.history.count(), 1)
        self.assertGreaterEqual(self.membership.history.count(), 1)
        self.assertGreaterEqual(self.subgroup.history.count(), 2)

    def test_repeat_rejected_without_changing_original_audit(self):
        deactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk, motivo_baja="Original")
        self.child.refresh_from_db()
        timestamp = self.child.fecha_baja
        with self.assertRaisesMessage(ValidationError, "ya está dado de baja"):
            deactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk, motivo_baja="Segundo")
        self.child.refresh_from_db()
        self.assertEqual(self.child.motivo_baja, "Original")
        self.assertEqual(self.child.fecha_baja, timestamp)

    def test_reactivation_restores_only_cascade_relations_and_guardian(self):
        deactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk, motivo_baja="Cambio")

        restored = reactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk)

        self.assertTrue(restored.activo)
        self.assertIsNone(restored.fecha_baja)
        self.assertEqual(restored.motivo_baja, "")
        self.target_relation.refresh_from_db()
        self.assertTrue(self.target_relation.activo)
        self.assertIsNone(self.target_relation.baja_beneficiario_id)
        self.guardian_single.refresh_from_db()
        self.assertTrue(self.guardian_single.activo)
        self.assertIsNone(self.guardian_single.baja_beneficiario_id)
        self.assertFalse(SubgrupoMiembro.objects.filter(pk=self.membership.pk).exists())
        self.subgroup.refresh_from_db()
        self.assertIsNone(self.subgroup.lider_juvenil_id)

    def test_reactivation_does_not_restore_previously_unlinked_guardian(self):
        self.target_relation.activo = False
        self.target_relation.fecha_baja = timezone.now()
        self.target_relation.motivo_baja = "Vínculo anterior"
        self.target_relation.baja_por = self.staff
        self.target_relation.full_clean()
        self.target_relation.save()
        deactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk, motivo_baja="Cambio")

        reactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk)

        self.target_relation.refresh_from_db()
        self.assertFalse(self.target_relation.activo)
        self.guardian_shared.refresh_from_db()
        self.assertTrue(self.guardian_shared.activo)
        self.guardian_single.refresh_from_db()
        self.assertTrue(self.guardian_single.activo)

    def test_reactivation_role_matrix_and_endpoint(self):
        responsable, _ = self._actor("responsable-reactiva", RolAdultoUnidad.RESPONSABLE)
        assistant, _ = self._actor("assistant-reactiva", RolAdultoUnidad.ASISTENTE)
        collaborator, _ = self._actor("collaborator-reactiva", RolAdultoUnidad.COLABORADOR)
        deactivate_beneficiario(user=self.staff, beneficiario_id=self.child.pk, motivo_baja="Cambio")

        self.child.refresh_from_db()
        self.assertTrue(can_reactivate_beneficiario(responsable, self.child))
        self.assertTrue(can_reactivate_beneficiario(assistant, self.child))
        self.assertFalse(can_reactivate_beneficiario(collaborator, self.child))
        self.client.force_authenticate(collaborator)
        self.assertEqual(
            self.client.post(f"/api/v1/personas/beneficiarios/{self.child.pk}/reactivacion/").status_code,
            404,
        )
        self.client.force_authenticate(assistant)
        self.assertEqual(
            self.client.post(f"/api/v1/personas/beneficiarios/{self.child.pk}/reactivacion/").status_code,
            200,
        )

    def test_consequence_metadata_matches_persona_activity(self):
        self.other_child.persona.estado = "INACTIVO"
        self.other_child.persona.save(update_fields=["estado"])
        meta = get_beneficiario_deactivation_meta(self.staff, self.child)
        self.assertEqual(meta["apoderados_que_se_deshabilitaran"], 2)

    def test_missing_endpoint_is_scoped_404(self):
        self.client.force_authenticate(self.staff)
        response = self.client.post("/api/v1/personas/beneficiarios/999999/baja/", {"motivo_baja": "X"})
        self.assertEqual(response.status_code, 404)


@skipUnless(connection.vendor == "postgresql", "requires PostgreSQL row/advisory locks")
class BeneficiarioBajaPostgresConcurrencyTests(TransactionTestCase):
    def setUp(self):
        zona = Zona.objects.create(nombre="Zona baja concurrente")
        distrito = Distrito.objects.create(nombre="Distrito baja concurrente", zona=zona)
        rama = Rama.objects.create(
            nombre="Rama baja concurrente", edad_minima=7, edad_maxima=17,
            composicion_permitida=ComposicionPermitida.MIXTA,
            nomenclatura_subgrupos="Patrullas",
        )
        grupo = GrupoScout.objects.create(
            nombre_oficial="Grupo baja concurrente", zona=zona, distrito=distrito,
            tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="C",
        )
        unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad baja concurrente")
        self.destination = Unidad.objects.create(
            grupo=grupo, rama=rama, nombre="Unidad destino concurrente"
        )
        self.users = [
            get_user_model().objects.create_user("concurrente-1", password="pass", is_staff=True),
            get_user_model().objects.create_user("concurrente-2", password="pass", is_staff=True),
        ]
        children = []
        for index, rut in enumerate(("55555555-5", "66666666-6"), start=1):
            person = Persona.objects.create(
                rut=rut, nombres=f"Nina {index}", apellidos="Concurrente",
                fecha_nacimiento="2012-01-01", sexo=SexoPersona.FEMENINO,
                direccion="D", telefono="1",
            )
            children.append(Beneficiario.objects.create(
                persona=person, unidad=unidad, rama_actual=rama, fecha_ingreso="2024-01-01"
            ))
        guardian_person = Persona.objects.create(
            rut="77777777-7", nombres="Guardian", apellidos="Concurrente",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO,
            direccion="D", telefono="1",
        )
        guardian = Apoderado.objects.create(persona=guardian_person)
        for child in children:
            ApoderadoBeneficiario.objects.create(
                apoderado=guardian, beneficiario=child, parentesco=Parentesco.MADRE
            )
        self.children = children

    def test_distinct_shared_guardian_commands_do_not_deadlock(self):
        barrier = threading.Barrier(2)
        errors = []

        def run(user, child):
            try:
                barrier.wait(timeout=10)
                deactivate_beneficiario(
                    user=user, beneficiario_id=child.pk, motivo_baja="Concurrente"
                )
            except Exception as exc:  # assertions happen in the parent thread
                errors.append(exc)
            finally:
                connection.close()

        threads = [
            threading.Thread(target=run, args=(user, child), daemon=True)
            for user, child in zip(self.users, self.children)
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=20)
        self.assertTrue(all(not thread.is_alive() for thread in threads), "possible lock deadlock")
        self.assertEqual(errors, [])
        self.assertEqual(Beneficiario.objects.filter(activo=True).count(), 0)

    def test_reassignment_and_deactivation_are_serialized(self):
        barrier = threading.Barrier(2)
        errors = []

        def deactivate():
            try:
                barrier.wait(timeout=10)
                deactivate_beneficiario(
                    user=self.users[0], beneficiario_id=self.children[0].pk,
                    motivo_baja="Concurrente",
                )
            except Exception as exc:
                errors.append(exc)
            finally:
                connection.close()

        def reassign():
            try:
                barrier.wait(timeout=10)
                reassign_beneficiario(
                    user=self.users[1], beneficiario=self.children[0],
                    data={"unidad": self.destination, "rama_actual": self.destination.rama},
                )
            except ValidationError:
                # The valid serialized outcome is rejection after the baja.
                pass
            except Exception as exc:
                errors.append(exc)
            finally:
                connection.close()

        threads = [
            threading.Thread(target=deactivate, daemon=True),
            threading.Thread(target=reassign, daemon=True),
        ]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(timeout=20)
        self.assertTrue(all(not thread.is_alive() for thread in threads), "possible lock deadlock")
        self.assertEqual(errors, [])
        self.children[0].refresh_from_db()
        self.assertFalse(self.children[0].activo)
