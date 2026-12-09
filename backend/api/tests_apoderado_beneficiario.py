from django.contrib.auth import get_user_model
from django.test import TestCase
from catalogos.models import ComposicionPermitida, Distrito, Rama, Zona
from organizacion.models import GrupoScout, TipoGrupo
from personas.models import Apoderado, ApoderadoBeneficiario, Beneficiario, Parentesco, Persona, SexoPersona
from unidades.models import Unidad
from api.v1.personas.services import (
    create_apoderado_beneficiario,
    deactivate_apoderado_beneficiario,
    deactivate_apoderado_in_unit,
)
from django.core.exceptions import ValidationError


class ApoderadoBeneficiarioServiceTests(TestCase):
    def setUp(self):
        user = get_user_model().objects.create_user("staff-rel", password="pass", is_staff=True)
        self.user = user
        zona = Zona.objects.create(nombre="Zona relaciones")
        distrito = Distrito.objects.create(nombre="Distrito relaciones", zona=zona)
        rama = Rama.objects.create(nombre="Rama relaciones", edad_minima=7, edad_maxima=17,
                                   composicion_permitida=ComposicionPermitida.MIXTA,
                                   nomenclatura_subgrupos="Patrullas")
        grupo = GrupoScout.objects.create(nombre_oficial="Grupo relaciones", zona=zona, distrito=distrito,
                                          tipo_grupo=TipoGrupo.PLURICONFESIONAL, direccion="D", comuna="S")
        unidad = Unidad.objects.create(grupo=grupo, rama=rama, nombre="Unidad relaciones")
        child_person = Persona.objects.create(rut="32165498-8", nombres="Nina", apellidos="Scout",
            fecha_nacimiento="2012-01-01", sexo=SexoPersona.FEMENINO, direccion="D", telefono="1")
        child = Beneficiario.objects.create(persona=child_person, unidad=unidad, rama_actual=rama,
                                            fecha_ingreso="2024-01-01")
        self.child = child
        other_child_person = Persona.objects.create(
            rut="65432198-7", nombres="Otro", apellidos="Scout",
            fecha_nacimiento="2013-01-01", sexo=SexoPersona.MASCULINO,
            direccion="D", telefono="1",
        )
        self.other_child = Beneficiario.objects.create(
            persona=other_child_person, unidad=unidad, rama_actual=rama,
            fecha_ingreso="2024-01-01",
        )
        self.guardians = []
        for rut, name in (("87654321-2", "Uno"), ("76543210-5", "Dos")):
            person = Persona.objects.create(rut=rut, nombres=name, apellidos="Apoderado",
                fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO, direccion="D", telefono="1")
            self.guardians.append(Apoderado.objects.create(persona=person))
        for guardian in self.guardians:
            ApoderadoBeneficiario.objects.create(apoderado=guardian, beneficiario=child,
                                                 parentesco=Parentesco.MADRE)
        ApoderadoBeneficiario.objects.create(
            apoderado=self.guardians[0], beneficiario=self.other_child,
            parentesco=Parentesco.MADRE,
        )

    def test_deactivation_is_logical_and_preserves_last_active_relation(self):
        relation = ApoderadoBeneficiario.objects.first()
        deactivate_apoderado_beneficiario(user=self.user, relation_id=relation.pk, motivo_baja="Cambio familiar")
        relation.refresh_from_db()
        self.assertFalse(relation.activo)
        self.assertIsNotNone(relation.fecha_baja)
        self.assertEqual(relation.baja_por_id, self.user.pk)
        remaining = ApoderadoBeneficiario.objects.filter(beneficiario=self.child, activo=True).first()
        with self.assertRaises(ValidationError):
            deactivate_apoderado_beneficiario(user=self.user, relation_id=remaining.pk, motivo_baja="Ultimo")

    def test_deactivation_rejects_guardian_without_another_beneficiary(self):
        relation = self.guardians[1].relaciones_beneficiarios.get()
        with self.assertRaisesMessage(ValidationError, "ultimo beneficiario activo del apoderado"):
            deactivate_apoderado_beneficiario(
                user=self.user, relation_id=relation.pk, motivo_baja="Cambio familiar"
            )

    def test_deactivation_rejects_whitespace_reason(self):
        relation = self.guardians[0].relaciones_beneficiarios.first()
        with self.assertRaisesMessage(ValidationError, "motivo_baja"):
            deactivate_apoderado_beneficiario(
                user=self.user, relation_id=relation.pk, motivo_baja=" \t\n "
            )

    def test_existing_guardian_can_be_associated_and_a_retired_link_reactivated(self):
        other_person = Persona.objects.create(
            rut="66666666-6", nombres="Tres", apellidos="Apoderado",
            fecha_nacimiento="1980-01-01", sexo=SexoPersona.FEMENINO, direccion="D", telefono="1",
        )
        other_guardian = Apoderado.objects.create(persona=other_person)
        ApoderadoBeneficiario.objects.create(
            apoderado=other_guardian, beneficiario=self.other_child,
            parentesco=Parentesco.TUTOR,
        )
        payload = {
            "apoderado": other_guardian,
            "beneficiario": self.child,
            "parentesco": Parentesco.TUTOR,
            "autoriza_salidas_terreno": False,
        }
        relation = create_apoderado_beneficiario(user=self.user, data=payload)
        self.assertTrue(relation.activo)
        deactivate_apoderado_beneficiario(user=self.user, relation_id=relation.pk, motivo_baja="Actualizacion")
        restored = create_apoderado_beneficiario(user=self.user, data=payload)
        self.assertEqual(restored.pk, relation.pk)
        self.assertTrue(restored.activo)

    def test_unit_guardian_deactivation_preserves_beneficiary_with_another_guardian(self):
        guardian, affected, deactivated = deactivate_apoderado_in_unit(
            user=self.user,
            apoderado_id=self.guardians[1].pk,
            unidad_id=self.child.unidad_id,
            motivo_baja="Cambio de responsable",
        )
        self.assertEqual(affected, [self.child.pk])
        self.assertEqual(deactivated, [])
        self.child.refresh_from_db()
        self.assertTrue(self.child.activo)
        self.assertFalse(guardian.activo)
        self.assertFalse(ApoderadoBeneficiario.objects.get(
            apoderado=self.guardians[1], beneficiario=self.child
        ).activo)

    def test_unit_guardian_deactivation_retires_unprotected_beneficiary(self):
        guardian, affected, deactivated = deactivate_apoderado_in_unit(
            user=self.user,
            apoderado_id=self.guardians[0].pk,
            unidad_id=self.child.unidad_id,
            motivo_baja="Cambio de responsable",
        )
        self.assertEqual(affected, [self.child.pk, self.other_child.pk])
        self.assertNotIn(self.child.pk, deactivated)
        self.assertIn(self.other_child.pk, deactivated)
        self.other_child.refresh_from_db()
        self.assertFalse(self.other_child.activo)
