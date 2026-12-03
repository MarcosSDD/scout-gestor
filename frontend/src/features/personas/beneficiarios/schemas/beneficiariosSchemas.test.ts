import { describe, expect, it } from "vitest";

import { asignacionSchema, beneficiarioAltaSchema } from "./beneficiariosSchemas";

describe("esquemas de beneficiarios", () => {
  it("exige dirección y teléfono para beneficiario y apoderado", () => {
    const result = beneficiarioAltaSchema.safeParse({
      beneficiario: {
        rut: "11.111.111-1",
        nombres: "Nina",
        apellidos: "Scout",
        fecha_nacimiento: "2012-01-01",
        sexo: "F",
        fecha_ingreso: "2026-01-01",
        unidad: 4,
        direccion: "",
        telefono: "",
      },
      apoderado: {
        rut: "22.222.222-2",
        nombres: "Ana",
        apellidos: "Scout",
        fecha_nacimiento: "1980-01-01",
        sexo: "F",
        direccion: "",
        telefono: "",
      },
      relacion: { parentesco: "MADRE", autoriza_salidas_terreno: false },
    });
    expect(result.success).toBe(false);
  });

  it("exige una unidad válida en la asignación", () =>
    expect(
      asignacionSchema.safeParse({ rama_actual: 2, unidad: 0 }).success,
    ).toBe(false));
});
