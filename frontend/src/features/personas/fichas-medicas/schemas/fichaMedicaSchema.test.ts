import { describe, expect, it } from "vitest";
import type { FichaMedica } from "../../../../api/saludApi";
import { fichaMedicaSchema, initialFichaMedicaValues, payloadFromValues, valuesFromFichaMedica } from "./fichaMedicaSchema";

function values() {
  return { ...initialFichaMedicaValues(), declaracion_aceptada: true, declarante_nombre: "Madre", declarante_relacion: "Apoderada", declarante_telefono: "123456", responsable_unidad_nombre: "Dirigente" };
}

describe("ficha médica AGSCh", () => {
  it("serializes every section and all six emotional regulation prompts without sending identity", () => {
    const parsed = fichaMedicaSchema.parse(values());
    const payload = payloadFromValues(parsed);
    expect(Object.keys(payload.datos)).toHaveLength(14);
    expect(payload.datos).not.toHaveProperty("persona");
    expect(payload.datos.regulacion_emocional).toMatchObject({
      diagnostico_caracteristicas: { respuesta: "SIN_INFORMACION", detalle: "" },
      intereses_disfrute: "", detonantes_senales: "", estrategias_calma: "", observaciones_adicionales: "",
      necesidades_especificas: { apoyo_comunicacion: "", dificultades_sensoriales: "", organizacion_planificacion: "", otras: "" },
    });
    expect((payload.datos.datos_personales as Record<string, unknown>).estatura_m).toBeNull();
  });

  it("requires renewed declaration, valid dates and complete emergency contacts", () => {
    const input = values();
    input.declaracion_aceptada = false;
    input.fecha_llenado = "2099-01-01";
    input.contactos[0].nombre = "Contacto";
    const result = fichaMedicaSchema.safeParse(input);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues.map((issue) => issue.path.join("."))).toEqual(expect.arrayContaining(["declaracion_aceptada", "fecha_llenado", "contactos.0.nombre"]));
  });

  it("requires every active conditional detail", () => {
    const cases = [
      ["datos_previsionales__prevision", "Isapre", ["datos_previsionales__prevision_otro"]],
      ["datos_previsionales__seguro_complementario", "SI", ["datos_previsionales__institucion_convenio"]],
      ["antecedentes_medicos__alergias", "SI", ["antecedentes_medicos__alergias_detalle"]],
      ["antecedentes_medicos__intolerancia_alimentaria", "SI", ["antecedentes_medicos__intolerancia_detalle"]],
      ["salud_mental__diagnostico", "SI", ["salud_mental__diagnostico_detalle"]],
      ["salud_mental__tratamiento_actual", "SI", ["salud_mental__medicamentos_dosis_horarios", "salud_mental__profesional_tratante_contacto"]],
      ["historial_clinico__hospitalizaciones", "SI", ["historial_clinico__hospitalizaciones_motivo", "historial_clinico__hospitalizaciones_fecha"]],
      ["historial_clinico__cirugias", "SI", ["historial_clinico__cirugias_cual", "historial_clinico__cirugias_fecha"]],
      ["condiciones_recientes__malestares_recientes", "SI", ["condiciones_recientes__malestares_detalle"]],
      ["condiciones_recientes__tratamiento_actual", "SI", ["condiciones_recientes__tratamiento_fecha_inicio", "condiciones_recientes__medicamentos_dosis_horarios"]],
      ["infectocontagiosas_viajes__exposicion_infectocontagiosa", "SI", ["infectocontagiosas_viajes__exposicion_detalle"]],
      ["infectocontagiosas_viajes__viaje_extranjero", "SI", ["infectocontagiosas_viajes__pais_visitado", "infectocontagiosas_viajes__fecha_viaje", "infectocontagiosas_viajes__vacuna_viaje"]],
      ["vacunas__otra_vacuna", "SI", ["vacunas__otra_vacuna_detalle"]],
      ["gineco_obstetrica__embarazo", "SI", ["gineco_obstetrica__semanas_embarazo", "gineco_obstetrica__fecha_ultimo_control"]],
      ["antecedentes_dentales__tratamiento_en_curso", "SI", ["antecedentes_dentales__tratamiento_detalle"]],
      ["regulacion_emocional__diagnostico_caracteristicas__respuesta", "SI", ["regulacion_emocional__diagnostico_caracteristicas__detalle"]],
    ] as const;

    for (const [trigger, answer, requiredFields] of cases) {
      const input = values();
      input.fields[trigger] = answer;
      const result = fichaMedicaSchema.safeParse(input);
      expect(result.success, trigger).toBe(false);
      if (!result.success) {
        const paths = result.error.issues.map((issue) => issue.path.join("."));
        for (const field of requiredFields) expect(paths).toContain(`fields.${field}`);
      }
    }

    const illness = values();
    illness.enfermedades = ["ASMA"];
    const illnessResult = fichaMedicaSchema.safeParse(illness);
    expect(illnessResult.success).toBe(false);
    if (!illnessResult.success) expect(illnessResult.error.issues.map((issue) => issue.path.join("."))).toEqual(expect.arrayContaining([
      "fields.enfermedades__especificacion",
      "fields.enfermedades__medicamentos_dosis_horarios",
    ]));
  });

  it("keeps menstrual details optional and removes inactive details from the payload", () => {
    const input = values();
    input.fields.gineco_obstetrica__menstruaciones = "SI";
    expect(fichaMedicaSchema.safeParse(input).success).toBe(true);

    input.fields.gineco_obstetrica__menstruaciones = "NO";
    input.fields.gineco_obstetrica__dismenorrea = "SI";
    input.fields.antecedentes_medicos__alergias = "NO";
    input.fields.antecedentes_medicos__alergias_detalle = "Dato anterior";
    const payload = payloadFromValues(input);
    expect(payload.datos).toMatchObject({
      antecedentes_medicos: { alergias_detalle: "" },
      gineco_obstetrica: { dismenorrea: "NO_APLICA" },
    });
  });

  it("loads existing responses but resets acceptance and never sends snapshot or historical date in update", () => {
    const payload = payloadFromValues(values());
    const record = {
      ...payload, id: 5, updated_at: "2026-12-14T13:00:00Z", created_at: "2026-12-14T13:00:00Z",
      snapshot: { beneficiario_id: 2, persona: { id: 7, rut: "12345678-5", nombres: "Ana", apellidos: "Scout", nombre_social: null, fecha_nacimiento: "2013-01-01", edad: 13 }, organizacion: { unidad_nombre: "Manada", rama_nombre: "Lobatos", grupo_nombre: "Grupo", zona: "Zona", distrito: "Distrito" } },
    } satisfies FichaMedica;
    const loaded = valuesFromFichaMedica(record);
    expect(loaded.fields["regulacion_emocional__diagnostico_caracteristicas__respuesta"]).toBe("SIN_INFORMACION");
    expect(loaded.declaracion_aceptada).toBe(false);
    expect(payloadFromValues({ ...loaded, declaracion_aceptada: true })).not.toHaveProperty("snapshot");
  });
});
