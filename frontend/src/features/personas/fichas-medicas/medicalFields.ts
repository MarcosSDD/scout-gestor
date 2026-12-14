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

type Field = { key: string; label: string; kind?: "answer" | "date" | "number" | "textarea" | "select"; options?: ReadonlyArray<{ value: string; label: string }> };
type Section = { key: string; title: string; icon: "identity" | "emergency" | "health" | "mind" | "document"; fields: readonly Field[] };
const answer = (key: string, label: string): Field => ({ key, label, kind: "answer" });
const text = (key: string, label: string): Field => ({ key, label });
const long = (key: string, label: string): Field => ({ key, label, kind: "textarea" });
const date = (key: string, label: string): Field => ({ key, label, kind: "date" });

export const medicalSections: readonly Section[] = [
  { key: "datos_personales", title: "Datos personales adicionales", icon: "identity", fields: [text("nacionalidad", "Nacionalidad"), text("genero_declarado", "Género declarado"), { key: "estatura_m", label: "Estatura (m)", kind: "number" }, { key: "peso_kg", label: "Peso (kg)", kind: "number" }] },
  { key: "datos_previsionales", title: "Previsión y seguros", icon: "document", fields: [
    { key: "prevision", label: "Previsión", kind: "select", options: [{ value: "", label: "Selecciona" }, { value: "Fonasa", label: "Fonasa" }, { value: "Isapre", label: "Isapre" }, { value: "Otro", label: "Otro" }, { value: "Sin información", label: "Sin información" }, { value: "No aplica", label: "No aplica" }] },
    text("prevision_otro", "Especifique otra previsión"), answer("seguro_complementario", "¿Tiene seguro complementario de salud o escolar?"), text("institucion_convenio", "Institución / convenio"),
  ] },
  { key: "antecedentes_medicos", title: "Antecedentes médicos", icon: "health", fields: [text("grupo_sanguineo_rh", "Grupo sanguíneo y factor Rh"), answer("alergias", "¿Tiene alergias?"), long("alergias_detalle", "Alergias: medicamentos, alimentos, picaduras, plantas, látex, yodo, anestésicos…"), answer("intolerancia_alimentaria", "¿Tiene intolerancia alimentaria?"), long("intolerancia_detalle", "Especifique intolerancia")] },
  { key: "enfermedades", title: "Enfermedades crónicas o importantes", icon: "health", fields: [long("especificacion", "Especifique enfermedades señaladas y otras"), long("medicamentos_dosis_horarios", "Medicamentos, dosis y horarios")] },
  { key: "salud_mental", title: "Salud mental", icon: "mind", fields: [answer("diagnostico", "¿Diagnóstico de salud mental?"), long("diagnostico_detalle", "Especifique diagnóstico"), answer("tratamiento_actual", "¿Está en tratamiento actualmente?"), long("medicamentos_dosis_horarios", "Medicamentos, dosis y horarios"), long("profesional_tratante_contacto", "Profesional tratante y contacto")] },
  { key: "historial_clinico", title: "Historial clínico", icon: "health", fields: [answer("hospitalizaciones", "¿Hospitalizaciones previas?"), long("hospitalizaciones_motivo", "Motivo de hospitalización"), date("hospitalizaciones_fecha", "Fecha de hospitalización"), answer("cirugias", "¿Cirugías previas?"), long("cirugias_cual", "¿Cuál cirugía?"), date("cirugias_fecha", "Fecha de cirugía")] },
  { key: "condiciones_recientes", title: "Condiciones recientes", icon: "health", fields: [answer("malestares_recientes", "¿Malestares en las últimas dos semanas?"), long("malestares_detalle", "Especifique malestares"), answer("tratamiento_actual", "¿Está en tratamiento actualmente?"), date("tratamiento_fecha_inicio", "Fecha de inicio"), long("medicamentos_dosis_horarios", "Medicamentos, dosis y horarios")] },
  { key: "infectocontagiosas_viajes", title: "Exposición y viajes", icon: "health", fields: [answer("exposicion_infectocontagiosa", "¿Exposición reciente a enfermedades infectocontagiosas?"), long("exposicion_detalle", "Especifique exposición"), answer("viaje_extranjero", "¿Viajó al extranjero durante el último año?"), text("pais_visitado", "País visitado"), date("fecha_viaje", "Fecha del viaje"), text("vacuna_viaje", "Vacuna administrada para el viaje")] },
  { key: "vacunas", title: "Vacunas", icon: "health", fields: [answer("pni_al_dia", "¿Vacunas del Plan Nacional de Inmunización al día?"), answer("otra_vacuna", "¿Recibió otra vacuna?"), long("otra_vacuna_detalle", "Especifique otras vacunas (antitetánica, antirrábica, fiebre amarilla…)")] },
  { key: "gineco_obstetrica", title: "Información gineco-obstétrica (si aplica)", icon: "health", fields: [answer("menstruaciones", "¿Tiene menstruaciones?"), { key: "ciclos", label: "Ciclos menstruales", kind: "select", options: [{ value: "", label: "Selecciona" }, { value: "Regulares", label: "Regulares" }, { value: "Irregulares", label: "Irregulares" }, { value: "No aplica", label: "No aplica" }, { value: "Sin información", label: "Sin información" }] }, answer("dismenorrea", "¿Dismenorrea (cólicos/dolores)?"), text("medicamento_colicos", "Medicamento para cólicos"), text("metodo_anticonceptivo", "Método anticonceptivo (nombre)"), answer("embarazo", "¿Está cursando un embarazo?"), { key: "semanas_embarazo", label: "Semanas de embarazo", kind: "number" }, date("fecha_ultimo_control", "Fecha del último control") ] },
  { key: "antecedentes_dentales", title: "Antecedentes dentales", icon: "health", fields: [date("fecha_ultimo_control", "Último control dental"), answer("tratamiento_en_curso", "¿Tratamiento dental en curso?"), long("tratamiento_detalle", "Especifique tratamiento dental")] },
  { key: "necesidades_restricciones", title: "Necesidades y restricciones especiales", icon: "health", fields: [long("detalle", "Incluye aspectos médicos, alimentarios, neurodivergencias, religiosos, ayudas técnicas, etc.")] },
  { key: "regulacion_emocional", title: "Regulación emocional", icon: "mind", fields: [answer("diagnostico_caracteristicas.respuesta", "1. ¿Diagnóstico o características relevantes?"), long("diagnostico_caracteristicas.detalle", "¿Cuáles?"), long("intereses_disfrute", "2. Intereses y experiencias que generan disfrute"), long("detonantes_senales", "3. Estrés, detonantes y señales previas de desregulación"), long("necesidades_especificas.apoyo_comunicacion", "4. Apoyo en comunicación (lenguaje no verbal, pictogramas)"), long("necesidades_especificas.dificultades_sensoriales", "Dificultades sensoriales (luces, ruidos, texturas)"), long("necesidades_especificas.organizacion_planificacion", "Organización / planificación (rutinas, recordatorios)"), long("necesidades_especificas.otras", "Otras necesidades"), long("estrategias_calma", "5. Estrategias de calma en casa o colegio"), long("observaciones_adicionales", "6. Observaciones adicionales") ] },
];
