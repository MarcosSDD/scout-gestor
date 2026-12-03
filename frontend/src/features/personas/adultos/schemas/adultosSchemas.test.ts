import { describe, expect, it } from "vitest";

import { asignacionAdultoSchema, adultoEdicionSchema } from "./adultosSchemas";

describe("esquemas de adultos", () => {
  it("limita la edición adulta a perfiles de cargo conocidos", () => {
    expect(
      adultoEdicionSchema.safeParse({ rol_principal: "GUIADORA" }).success,
    ).toBe(true);
    expect(
      adultoEdicionSchema.safeParse({ rol_principal: "ADMIN" }).success,
    ).toBe(false);
  });

  it("valida la nueva asignación sin aceptar claves ajenas", () => {
    expect(
      asignacionAdultoSchema.safeParse({ unidad: 2, rol: "ASISTENTE" })
        .success,
    ).toBe(true);
    expect(
      asignacionAdultoSchema.safeParse({ unidad: 0, rol: "ASISTENTE" })
        .success,
    ).toBe(false);
    expect(
      asignacionAdultoSchema.safeParse({ unidad: 2, rol: "ADMIN" }).success,
    ).toBe(false);
    expect(
      asignacionAdultoSchema.safeParse({
        unidad: 2,
        rol: "ASISTENTE",
        adulto: 7,
      }).success,
    ).toBe(false);
  });
});
