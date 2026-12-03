import { describe, expect, it } from "vitest";

import { progresionSchema } from "./progresionesSchemas";

describe("progresionSchema", () => {
  it("requiere texto y al menos un área", () =>
    expect(
      progresionSchema.safeParse({
        beneficiario: 3,
        fecha: "2025-01-01",
        tipo: "DURANTE_CICLO",
        texto: "",
        areas: [],
      }).success,
    ).toBe(false));

  it("rechaza fechas futuras", () =>
    expect(
      progresionSchema.safeParse({
        beneficiario: 3,
        fecha: "2999-01-01",
        tipo: "DURANTE_CICLO",
        texto: "Participó activamente.",
        areas: [1],
      }).success,
    ).toBe(false));
});
