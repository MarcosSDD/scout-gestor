import json
import math
from datetime import date

from django.core.exceptions import ValidationError
from django.utils import timezone


SCHEMA_VERSION_AGSCH_V1 = "agsch-ficha-medica-v1"
DECLARACION_VERSION_AGSCH_V1 = "agsch-declaracion-v1"
ANSWER_STATES = {"SI", "NO", "SIN_INFORMACION", "NO_APLICA"}
MEDICAL_RECORD_SECTIONS = {
    "datos_personales",
    "contactos_emergencia",
    "datos_previsionales",
    "antecedentes_medicos",
    "enfermedades",
    "salud_mental",
    "historial_clinico",
    "condiciones_recientes",
    "infectocontagiosas_viajes",
    "vacunas",
    "gineco_obstetrica",
    "antecedentes_dentales",
    "necesidades_restricciones",
    "regulacion_emocional",
}
ENFERMEDADES_PERMITIDAS = {
    "DIABETES_MELLITUS",
    "HIPERTENSION_ARTERIAL",
    "PATOLOGIA_CARDIACA",
    "DOLOR_CABEZA",
    "ASMA",
    "TUBERCULOSIS",
    "EPILEPSIA",
    "ENFERMEDAD_RENAL",
    "ALTERACIONES_SANGUINEAS",
    "ENFERMEDAD_AUTOINMUNE",
    "HIPO_HIPERTIROIDISMO",
    "OTRA",
}
BLOCK_FIELDS = {
    "datos_previsionales": {"prevision", "prevision_otro", "seguro_complementario", "institucion_convenio"},
    "antecedentes_medicos": {"grupo_sanguineo_rh", "alergias", "alergias_detalle", "intolerancia_alimentaria", "intolerancia_detalle"},
    "salud_mental": {"diagnostico", "diagnostico_detalle", "tratamiento_actual", "medicamentos_dosis_horarios", "profesional_tratante_contacto"},
    "historial_clinico": {"hospitalizaciones", "hospitalizaciones_motivo", "hospitalizaciones_fecha", "cirugias", "cirugias_cual", "cirugias_fecha"},
    "condiciones_recientes": {"malestares_recientes", "malestares_detalle", "tratamiento_actual", "tratamiento_fecha_inicio", "medicamentos_dosis_horarios"},
    "infectocontagiosas_viajes": {"exposicion_infectocontagiosa", "exposicion_detalle", "viaje_extranjero", "pais_visitado", "fecha_viaje", "vacuna_viaje"},
    "vacunas": {"pni_al_dia", "otra_vacuna", "otra_vacuna_detalle"},
    "gineco_obstetrica": {"menstruaciones", "ciclos", "dismenorrea", "medicamento_colicos", "metodo_anticonceptivo", "embarazo", "semanas_embarazo", "fecha_ultimo_control"},
    "antecedentes_dentales": {"fecha_ultimo_control", "tratamiento_en_curso", "tratamiento_detalle"},
}
MAX_PAYLOAD_BYTES = 64 * 1024


def _error(field, message):
    raise ValidationError({field: message})


def _expect_dict(value, field):
    if not isinstance(value, dict):
        _error(field, "Debe ser un objeto.")
    return value


def _expect_string(value, field, *, max_length=4000, required=False):
    if value is None and not required:
        return
    if not isinstance(value, str):
        _error(field, "Debe ser texto.")
    if required and not value.strip():
        _error(field, "Este campo es obligatorio.")
    if len(value.strip()) > max_length:
        _error(field, f"No puede superar {max_length} caracteres.")


def _expect_answer(value, field, *, allow_not_applicable=True):
    allowed = ANSWER_STATES if allow_not_applicable else ANSWER_STATES - {"NO_APLICA"}
    if not isinstance(value, str) or value not in allowed:
        _error(field, "Debe indicar una respuesta válida.")


def _expect_date(value, field):
    # Optional clinical dates can remain absent in historical records; a date
    # supplied by the client must nevertheless be a real, non-future ISO day.
    if value is None or value == "":
        return
    if not isinstance(value, str) or len(value) != 10:
        _error(field, "Debe indicar una fecha válida con formato AAAA-MM-DD.")
    try:
        parsed = date.fromisoformat(value)
    except ValueError:
        _error(field, "Debe indicar una fecha válida con formato AAAA-MM-DD.")
    if parsed.isoformat() != value or parsed > timezone.localdate():
        _error(field, "La fecha debe ser válida y no futura.")


def _validate_contacts(value):
    if not isinstance(value, list) or len(value) > 2:
        _error("contactos_emergencia", "Debe contener entre cero y dos contactos.")
    for index, contact in enumerate(value):
        contact = _expect_dict(contact, f"contactos_emergencia.{index}")
        if set(contact) != {"nombre", "relacion", "telefono"}:
            _error("contactos_emergencia", "Cada contacto debe contener nombre, relacion y telefono.")
        _expect_string(contact["nombre"], f"contactos_emergencia.{index}.nombre", max_length=160, required=True)
        _expect_string(contact["relacion"], f"contactos_emergencia.{index}.relacion", max_length=80, required=True)
        _expect_string(contact["telefono"], f"contactos_emergencia.{index}.telefono", max_length=30, required=True)


def _validate_answer_block(value, field):
    value = _expect_dict(value, field)
    allowed = {"respuesta", "detalle"}
    if set(value) - allowed or "respuesta" not in value:
        _error(field, "Debe contener respuesta y, opcionalmente, detalle.")
    _expect_answer(value["respuesta"], f"{field}.respuesta")
    _expect_string(value.get("detalle"), f"{field}.detalle")


def _validate_known_block(value, field, allowed_fields):
    value = _expect_dict(value, field)
    unknown = set(value) - allowed_fields
    if unknown:
        _error(field, f"Contiene campos no admitidos: {', '.join(sorted(unknown))}.")
    for name, item in value.items():
        if name in {"prevision", "ciclos"}:
            _expect_string(item, f"{field}.{name}", max_length=80)
        elif name in {"semanas_embarazo"}:
            if item is not None and (not isinstance(item, int) or isinstance(item, bool) or not 0 <= item <= 45):
                _error(f"{field}.{name}", "Debe ser un número entero entre 0 y 45.")
        elif name.startswith("fecha_") or name.endswith("_fecha"):
            _expect_date(item, f"{field}.{name}")
        elif name in {"alergias", "intolerancia_alimentaria", "diagnostico", "tratamiento_actual", "hospitalizaciones", "cirugias", "malestares_recientes", "exposicion_infectocontagiosa", "viaje_extranjero", "pni_al_dia", "otra_vacuna", "menstruaciones", "dismenorrea", "embarazo", "tratamiento_en_curso", "seguro_complementario"}:
            _expect_answer(item, f"{field}.{name}")
        else:
            _expect_string(item, f"{field}.{name}")


def validate_ficha_medica_data(*, schema_version, datos):
    """Validate the versioned, confidential AGSCh payload without coercion."""
    if schema_version != SCHEMA_VERSION_AGSCH_V1:
        _error("schema_version", "Versión de ficha médica no admitida.")
    try:
        size = len(json.dumps(datos, ensure_ascii=False, separators=(",", ":")).encode())
    except (TypeError, ValueError) as exc:
        _error("datos", "Debe contener datos JSON válidos.")
    if size > MAX_PAYLOAD_BYTES:
        _error("datos", "No puede superar 64 KB.")
    datos = _expect_dict(datos, "datos")
    unknown = set(datos) - MEDICAL_RECORD_SECTIONS
    missing = MEDICAL_RECORD_SECTIONS - set(datos)
    if unknown:
        _error("datos", f"Contiene secciones no admitidas: {', '.join(sorted(unknown))}.")
    if missing:
        _error("datos", f"Faltan secciones obligatorias: {', '.join(sorted(missing))}.")

    personal = _expect_dict(datos["datos_personales"], "datos_personales")
    if set(personal) - {"nacionalidad", "genero_declarado", "estatura_m", "peso_kg"}:
        _error("datos_personales", "Contiene campos no admitidos.")
    _expect_string(personal.get("nacionalidad"), "datos_personales.nacionalidad", max_length=80)
    _expect_string(personal.get("genero_declarado"), "datos_personales.genero_declarado", max_length=80)
    for name in ("estatura_m", "peso_kg"):
        number = personal.get(name)
        maximum = 3 if name == "estatura_m" else 500
        if (
            number is not None
            and (not isinstance(number, (int, float)) or isinstance(number, bool) or not math.isfinite(number)
                 or number <= 0 or number > maximum or round(number, 2) != number)
        ):
            _error(f"datos_personales.{name}", "Debe ser un número finito, positivo y válido.")

    _validate_contacts(datos["contactos_emergencia"])
    for name, fields in BLOCK_FIELDS.items():
        _validate_known_block(datos[name], name, fields)
    enfermedades = _expect_dict(datos["enfermedades"], "enfermedades")
    selected = enfermedades.get("seleccionadas", [])
    if not isinstance(selected, list) or not all(isinstance(item, str) for item in selected):
        _error("enfermedades.seleccionadas", "Debe ser una lista de opciones.")
    if len(selected) != len(set(selected)) or not set(selected).issubset(ENFERMEDADES_PERMITIDAS):
        _error("enfermedades.seleccionadas", "Contiene enfermedades no admitidas o repetidas.")
    _expect_string(enfermedades.get("especificacion"), "enfermedades.especificacion")
    _expect_string(enfermedades.get("medicamentos_dosis_horarios"), "enfermedades.medicamentos_dosis_horarios")

    restricciones = _expect_dict(datos["necesidades_restricciones"], "necesidades_restricciones")
    _expect_string(restricciones.get("detalle"), "necesidades_restricciones.detalle")
    regulacion = _expect_dict(datos["regulacion_emocional"], "regulacion_emocional")
    required_regulation = {
        "diagnostico_caracteristicas", "intereses_disfrute", "detonantes_senales",
        "necesidades_especificas", "estrategias_calma", "observaciones_adicionales",
    }
    if set(regulacion) != required_regulation:
        _error("regulacion_emocional", "Debe incluir todas las preguntas de regulación emocional.")
    _validate_answer_block(regulacion["diagnostico_caracteristicas"], "regulacion_emocional.diagnostico_caracteristicas")
    for name in ("intereses_disfrute", "detonantes_senales", "estrategias_calma", "observaciones_adicionales"):
        _expect_string(regulacion[name], f"regulacion_emocional.{name}")
    needs = _expect_dict(regulacion["necesidades_especificas"], "regulacion_emocional.necesidades_especificas")
    allowed_needs = {"apoyo_comunicacion", "dificultades_sensoriales", "organizacion_planificacion", "otras"}
    if set(needs) - allowed_needs:
        _error("regulacion_emocional.necesidades_especificas", "Contiene necesidades no admitidas.")
    for name, detail in needs.items():
        _expect_string(detail, f"regulacion_emocional.necesidades_especificas.{name}")
