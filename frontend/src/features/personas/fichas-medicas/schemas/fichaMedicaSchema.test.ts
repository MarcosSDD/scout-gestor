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
