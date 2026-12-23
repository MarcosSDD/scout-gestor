/** The AGSCh v1 keys are the server's versioned contract, not display-only labels. */
export const answers = [
  { value: "SI", label: "Sí" }, { value: "NO", label: "No" },
  { value: "SIN_INFORMACION", label: "Sin información" }, { value: "NO_APLICA", label: "No aplica" },
] as const;

export const diseases = [
  ["DIABETES_MELLITUS", "Diabetes mellitus"], ["HIPERTENSION_ARTERIAL", "Hipertensión arterial"],
  ["PATOLOGIA_CARDIACA", "Patología cardiaca"], ["DOLOR_CABEZA", "Dolor de cabeza"],
  ["ASMA", "Asma"], ["TUBERCULOSIS", "Tuberculosis"], ["EPILEPSIA", "Epilepsia"],
  ["ENFERMEDAD_RENAL", "Enfermedad renal"], ["ALTERACIONES_SANGUINEAS", "Alteraciones sanguíneas"],
  ["ENFERMEDAD_AUTOINMUNE", "Enfermedad autoinmune"], ["HIPO_HIPERTIROIDISMO", "Hipo/hipertiroidismo"],
  ["OTRA", "Otra"],
] as const;

type VisibilityCondition =
  | { field: string; values: readonly string[] }
  | { diseasesSelected: true };

export type MedicalField = {
  key: string;
  label: string;
  kind?: "answer" | "date" | "number" | "textarea" | "select";
  options?: ReadonlyArray<{ value: string; label: string }>;
  visibleWhen?: VisibilityCondition;
  requiredWhenVisible?: boolean;
};
type Section = { key: string; title: string; icon: "identity" | "emergency" | "health" | "mind" | "document"; fields: readonly Field[] };
type Field = MedicalField;
const answer = (key: string, label: string): Field => ({ key, label, kind: "answer" });
const text = (key: string, label: string): Field => ({ key, label });
const long = (key: string, label: string): Field => ({ key, label, kind: "textarea" });
const date = (key: string, label: string): Field => ({ key, label, kind: "date" });
const when = (field: Field, visibleWhen: VisibilityCondition, requiredWhenVisible = true): Field => ({
  ...field,
  visibleWhen,
  requiredWhenVisible,
});

function medicalFieldKey(section: string, key: string) {
  return `${section}__${key.replaceAll(".", "__")}`;
}

export function isMedicalFieldVisible(
  section: string,
  field: MedicalField,
  values: Readonly<Record<string, string | undefined>>,
  selectedDiseases: readonly string[],
) {
  if (!field.visibleWhen) return true;
  if ("diseasesSelected" in field.visibleWhen) return selectedDiseases.length > 0;
  return field.visibleWhen.values.includes(values[medicalFieldKey(section, field.visibleWhen.field)] ?? "");
}

export const medicalSections: readonly Section[] = [
  { key: "datos_personales", title: "Datos personales adicionales", icon: "identity", fields: [text("nacionalidad", "Nacionalidad"), text("genero_declarado", "Género declarado"), { key: "estatura_m", label: "Estatura (m)", kind: "number" }, { key: "peso_kg", label: "Peso (kg)", kind: "number" }] },
  { key: "datos_previsionales", title: "Previsión y seguros", icon: "document", fields: [
    { key: "prevision", label: "Previsión", kind: "select", options: [{ value: "", label: "Selecciona" }, { value: "Fonasa", label: "Fonasa" }, { value: "Isapre", label: "Isapre" }, { value: "Otro", label: "Otro" }, { value: "Sin información", label: "Sin información" }, { value: "No aplica", label: "No aplica" }] },
    when(text("prevision_otro", "Especifique otra previsión"), { field: "prevision", values: ["Isapre", "Otro"] }),
    answer("seguro_complementario", "¿Tiene seguro complementario de salud o escolar?"),
    when(text("institucion_convenio", "Institución / convenio"), { field: "seguro_complementario", values: ["SI"] }),
  ] },
  { key: "antecedentes_medicos", title: "Antecedentes médicos", icon: "health", fields: [
    text("grupo_sanguineo_rh", "Grupo sanguíneo y factor Rh"),
    answer("alergias", "¿Tiene alergias?"),
    when(long("alergias_detalle", "Alergias: medicamentos, alimentos, picaduras, plantas, látex, yodo, anestésicos…"), { field: "alergias", values: ["SI"] }),
    answer("intolerancia_alimentaria", "¿Tiene intolerancia alimentaria?"),
    when(long("intolerancia_detalle", "Especifique intolerancia"), { field: "intolerancia_alimentaria", values: ["SI"] }),
  ] },
  { key: "enfermedades", title: "Enfermedades crónicas o importantes", icon: "health", fields: [
    when(long("especificacion", "Especifique enfermedades señaladas y otras"), { diseasesSelected: true }),
    when(long("medicamentos_dosis_horarios", "Medicamentos, dosis y horarios"), { diseasesSelected: true }),
  ] },
  { key: "salud_mental", title: "Salud mental", icon: "mind", fields: [
    answer("diagnostico", "¿Diagnóstico de salud mental?"),
    when(long("diagnostico_detalle", "Especifique diagnóstico"), { field: "diagnostico", values: ["SI"] }),
    answer("tratamiento_actual", "¿Está en tratamiento actualmente?"),
    when(long("medicamentos_dosis_horarios", "Medicamentos, dosis y horarios"), { field: "tratamiento_actual", values: ["SI"] }),
    when(long("profesional_tratante_contacto", "Profesional tratante y contacto"), { field: "tratamiento_actual", values: ["SI"] }),
  ] },
  { key: "historial_clinico", title: "Historial clínico", icon: "health", fields: [
    answer("hospitalizaciones", "¿Hospitalizaciones previas?"),
    when(long("hospitalizaciones_motivo", "Motivo de hospitalización"), { field: "hospitalizaciones", values: ["SI"] }),
    when(date("hospitalizaciones_fecha", "Fecha de hospitalización"), { field: "hospitalizaciones", values: ["SI"] }),
    answer("cirugias", "¿Cirugías previas?"),
    when(long("cirugias_cual", "¿Cuál cirugía?"), { field: "cirugias", values: ["SI"] }),
    when(date("cirugias_fecha", "Fecha de cirugía"), { field: "cirugias", values: ["SI"] }),
  ] },
  { key: "condiciones_recientes", title: "Condiciones recientes", icon: "health", fields: [
    answer("malestares_recientes", "¿Malestares en las últimas dos semanas?"),
    when(long("malestares_detalle", "Especifique malestares"), { field: "malestares_recientes", values: ["SI"] }),
    answer("tratamiento_actual", "¿Está en tratamiento actualmente?"),
    when(date("tratamiento_fecha_inicio", "Fecha de inicio"), { field: "tratamiento_actual", values: ["SI"] }),
    when(long("medicamentos_dosis_horarios", "Medicamentos, dosis y horarios"), { field: "tratamiento_actual", values: ["SI"] }),
  ] },
  { key: "infectocontagiosas_viajes", title: "Exposición y viajes", icon: "health", fields: [
    answer("exposicion_infectocontagiosa", "¿Exposición reciente a enfermedades infectocontagiosas?"),
    when(long("exposicion_detalle", "Especifique exposición"), { field: "exposicion_infectocontagiosa", values: ["SI"] }),
    answer("viaje_extranjero", "¿Viajó al extranjero durante el último año?"),
    when(text("pais_visitado", "País visitado"), { field: "viaje_extranjero", values: ["SI"] }),
    when(date("fecha_viaje", "Fecha del viaje"), { field: "viaje_extranjero", values: ["SI"] }),
    when(text("vacuna_viaje", "Vacuna administrada para el viaje"), { field: "viaje_extranjero", values: ["SI"] }),
  ] },
  { key: "vacunas", title: "Vacunas", icon: "health", fields: [
    answer("pni_al_dia", "¿Vacunas del Plan Nacional de Inmunización al día?"),
    answer("otra_vacuna", "¿Recibió otra vacuna?"),
    when(long("otra_vacuna_detalle", "Especifique otras vacunas (antitetánica, antirrábica, fiebre amarilla…)"), { field: "otra_vacuna", values: ["SI"] }),
  ] },
  { key: "gineco_obstetrica", title: "Información gineco-obstétrica (si aplica)", icon: "health", fields: [
    answer("menstruaciones", "¿Tiene menstruaciones?"),
    when({ key: "ciclos", label: "Ciclos menstruales", kind: "select", options: [{ value: "", label: "Selecciona" }, { value: "Regulares", label: "Regulares" }, { value: "Irregulares", label: "Irregulares" }, { value: "No aplica", label: "No aplica" }, { value: "Sin información", label: "Sin información" }] }, { field: "menstruaciones", values: ["SI"] }, false),
    when(answer("dismenorrea", "¿Dismenorrea (cólicos/dolores)?"), { field: "menstruaciones", values: ["SI"] }, false),
    when(text("medicamento_colicos", "Medicamento para cólicos"), { field: "menstruaciones", values: ["SI"] }, false),
    when(text("metodo_anticonceptivo", "Método anticonceptivo (nombre)"), { field: "menstruaciones", values: ["SI"] }, false),
    answer("embarazo", "¿Está cursando un embarazo?"),
    when({ key: "semanas_embarazo", label: "Semanas de embarazo", kind: "number" }, { field: "embarazo", values: ["SI"] }),
    when(date("fecha_ultimo_control", "Fecha del último control"), { field: "embarazo", values: ["SI"] }),
  ] },
  { key: "antecedentes_dentales", title: "Antecedentes dentales", icon: "health", fields: [
    date("fecha_ultimo_control", "Último control dental"),
    answer("tratamiento_en_curso", "¿Tratamiento dental en curso?"),
    when(long("tratamiento_detalle", "Especifique tratamiento dental"), { field: "tratamiento_en_curso", values: ["SI"] }),
  ] },
  { key: "necesidades_restricciones", title: "Necesidades y restricciones especiales", icon: "health", fields: [long("detalle", "Incluye aspectos médicos, alimentarios, neurodivergencias, religiosos, ayudas técnicas, etc.")] },
  { key: "regulacion_emocional", title: "Regulación emocional", icon: "mind", fields: [answer("diagnostico_caracteristicas.respuesta", "1. ¿Diagnóstico o características relevantes?"), when(long("diagnostico_caracteristicas.detalle", "¿Cuáles?"), { field: "diagnostico_caracteristicas.respuesta", values: ["SI"] }), long("intereses_disfrute", "2. Intereses y experiencias que generan disfrute"), long("detonantes_senales", "3. Estrés, detonantes y señales previas de desregulación"), long("necesidades_especificas.apoyo_comunicacion", "4. Apoyo en comunicación (lenguaje no verbal, pictogramas)"), long("necesidades_especificas.dificultades_sensoriales", "Dificultades sensoriales (luces, ruidos, texturas)"), long("necesidades_especificas.organizacion_planificacion", "Organización / planificación (rutinas, recordatorios)"), long("necesidades_especificas.otras", "Otras necesidades"), long("estrategias_calma", "5. Estrategias de calma en casa o colegio"), long("observaciones_adicionales", "6. Observaciones adicionales") ] },
];
