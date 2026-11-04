"""Read-only diagnostics for domain invariants that legacy rows may violate."""

import json
from contextlib import contextmanager
from copy import deepcopy
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.db.models import Count, Exists, F, OuterRef, Q
from django.utils import timezone


@contextmanager
def _read_only_database_connection():
    """Make the connection read-only without exposing connection details."""
    if connection.vendor == "postgresql":
        if connection.in_atomic_block:
            raise CommandError("La auditoría requiere una transacción independiente.")
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute("SET TRANSACTION READ ONLY")
            yield
        return

    if connection.vendor != "sqlite":
        raise CommandError("La base de datos no admite esta auditoría de solo lectura.")

    original_name = connection.settings_dict["NAME"]
    original_options = deepcopy(connection.settings_dict.get("OPTIONS", {}))
    name = str(original_name)
    uses_memory_database = name == ":memory:" or "mode=memory" in name

    if not uses_memory_database:
        try:
            read_only_uri = f"{Path(name).resolve().as_uri()}?mode=ro"
            connection.close()
            connection.settings_dict["NAME"] = read_only_uri
            connection.settings_dict["OPTIONS"] = {**original_options, "uri": True}
            with connection.cursor():
                yield
            return
        finally:
            connection.close()
            connection.settings_dict["NAME"] = original_name
            connection.settings_dict["OPTIONS"] = original_options

    with connection.cursor() as cursor:
        previous_query_only = cursor.execute("PRAGMA query_only").fetchone()[0]
        cursor.execute("PRAGMA query_only = ON")
    try:
        yield
    finally:
        with connection.cursor() as cursor:
            cursor.execute(f"PRAGMA query_only = {int(previous_query_only)}")


def _effective_composition(row):
    return row["composicion_unidad"] or row["composicion_rama"]


def _incompatible_composition_count(queryset, *, sexo_field, unit_prefix):
    incompatible = 0
    for row in queryset.values(
        **{
            "sexo": F(sexo_field),
            "composicion_unidad": F(f"{unit_prefix}__tipo_composicion"),
            "composicion_rama": F(f"{unit_prefix}__rama__composicion_permitida"),
        }
    ).iterator(chunk_size=2000):
        composition = _effective_composition(row)
        if composition == "SOLO_HOMBRES" and row["sexo"] != "M":
            incompatible += 1
        elif composition == "SOLO_MUJERES" and row["sexo"] != "F":
            incompatible += 1
    return incompatible


class Command(BaseCommand):
    help = "Audita invariantes de dominio en modo de solo lectura y emite solo conteos JSON."
    requires_system_checks = []

    def handle(self, *args, **options):
        from personas.models import (
            Apoderado,
            ApoderadoBeneficiario,
            Beneficiario,
            EstadoPersona,
        )
        from unidades.models import AdultoUnidadRol, Subgrupo, SubgrupoMiembro, Unidad

        try:
            with _read_only_database_connection():
                active_guardian_relation = ApoderadoBeneficiario.objects.filter(
                    beneficiario_id=OuterRef("pk"),
                    apoderado__persona__estado=EstadoPersona.ACTIVO,
                )
                active_beneficiaries = Beneficiario.objects.filter(persona__estado=EstadoPersona.ACTIVO)
                membership_unit_mismatch = SubgrupoMiembro.objects.filter(
                    Q(beneficiario__unidad__isnull=True)
                    | ~Q(beneficiario__unidad_id=F("subgrupo__unidad_id"))
                )
                leadership_membership = SubgrupoMiembro.objects.filter(
                    subgrupo_id=OuterRef("pk"),
                    beneficiario_id=OuterRef("lider_juvenil_id"),
                )

                counts = {
                    "rn06_beneficiarios_activos_sin_apoderado_activo": active_beneficiaries.annotate(
                        has_active_guardian=Exists(active_guardian_relation)
                    ).filter(has_active_guardian=False).count(),
                    "coherencia_rama_unidad": {
                        "ambas_nulas": Beneficiario.objects.filter(rama_actual__isnull=True, unidad__isnull=True).count(),
                        "rama_nula_con_unidad": Beneficiario.objects.filter(rama_actual__isnull=True, unidad__isnull=False).count(),
                        "unidad_nula_con_rama": Beneficiario.objects.filter(rama_actual__isnull=False, unidad__isnull=True).count(),
                        "rama_distinta_de_unidad": Beneficiario.objects.filter(
                            rama_actual__isnull=False, unidad__isnull=False
                        ).exclude(rama_actual_id=F("unidad__rama_id")).count(),
                    },
                    "membresias_unidad_distinta": membership_unit_mismatch.count(),
                    "beneficiarios_en_multiples_subgrupos_de_una_unidad": SubgrupoMiembro.objects.values(
                        "beneficiario_id", "subgrupo__unidad_id"
                    ).annotate(total=Count("pk")).filter(total__gt=1).count(),
                    "liderazgos_unidad_distinta": Subgrupo.objects.filter(lider_juvenil__isnull=False).exclude(
                        Q(lider_juvenil__unidad__isnull=False)
                        & Q(lider_juvenil__unidad_id=F("unidad_id"))
                    ).count(),
                    "liderazgos_sin_membresia": Subgrupo.objects.filter(lider_juvenil__isnull=False).annotate(
                        is_member=Exists(leadership_membership)
                    ).filter(is_member=False).count(),
                    "unidades_sobre_cupo_activo": Unidad.objects.filter(cupo_maximo__isnull=False).annotate(
                        activos=Count("beneficiarios", filter=Q(beneficiarios__persona__estado=EstadoPersona.ACTIVO))
                    ).filter(activos__gt=F("cupo_maximo")).count(),
                    "asignaciones_adulto_certificado_vencido": AdultoUnidadRol.objects.filter(
                        adulto__certificado_vigencia_hasta__lt=timezone.localdate()
                    ).count(),
                    "beneficiarios_composicion_incompatible": _incompatible_composition_count(
                        Beneficiario.objects.filter(unidad__isnull=False),
                        sexo_field="persona__sexo",
                        unit_prefix="unidad",
                    ),
                    "asignaciones_adulto_composicion_incompatible": _incompatible_composition_count(
                        AdultoUnidadRol.objects.all(),
                        sexo_field="adulto__persona__sexo",
                        unit_prefix="unidad",
                    ),
                }
                totals = {
                    "beneficiarios": Beneficiario.objects.count(),
                    "beneficiarios_activos": active_beneficiaries.count(),
                    "apoderados": Apoderado.objects.count(),
                    "unidades": Unidad.objects.count(),
                    "subgrupos": Subgrupo.objects.count(),
                    "membresias": SubgrupoMiembro.objects.count(),
                    "asignaciones_adulto": AdultoUnidadRol.objects.count(),
                }
        except Exception:
            raise CommandError("No fue posible ejecutar la auditoría de integridad.") from None

        self.stdout.write(json.dumps({"counts": counts, "totals": totals}, sort_keys=True))
