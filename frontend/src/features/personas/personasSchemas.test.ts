import { describe, expect, it } from "vitest";
import {
  asignacionAdultoSchema,
  asignacionSchema,
  adultoEdicionSchema,
  beneficiarioAltaSchema,
  personaSchema,
  progresionSchema,
} from "./personasSchemas";

describe("esquemas de personas", () => {
  it("exige dirección y teléfono para ambas personas del alta", () => {
    const result = beneficiarioAltaSchema.safeParse({
      beneficiario: { rut: "11.111.111-1", nombres: "Nina", apellidos: "Scout", fecha_nacimiento: "2012-01-01", sexo: "F", fecha_ingreso: "2026-01-01", unidad: 4, direccion: "", telefono: "" },
      apoderado: { rut: "22.222.222-2", nombres: "Ana", apellidos: "Scout", fecha_nacimiento: "1980-01-01", sexo: "F", direccion: "", telefono: "" },
      relacion: { parentesco: "MADRE", autoriza_salidas_terreno: false },
    });
    expect(result.success).toBe(false);
  });
  it("valida nombres y apellidos solamente si el formulario los incluye", () =>
    expect(
      personaSchema.safeParse({ nombres: "", apellidos: "", email: "" })
        .success,
    ).toBe(false));
  it("exige una unidad válida en la asignación", () =>
    expect(
      asignacionSchema.safeParse({ rama_actual: 2, unidad: 0 }).success,
    ).toBe(false));
  it("limita la edición adulta a perfiles de cargo conocidos", () => {
    expect(adultoEdicionSchema.safeParse({ rol_principal: "GUIADORA" }).success).toBe(true);
    expect(adultoEdicionSchema.safeParse({ rol_principal: "ADMIN" }).success).toBe(false);
  });
  it("valida la nueva asignación de adulto sin aceptar claves ajenas", () => {
    expect(
      asignacionAdultoSchema.safeParse({ unidad: 2, rol: "ASISTENTE" }).success,
    ).toBe(true);
    expect(
      asignacionAdultoSchema.safeParse({ unidad: 0, rol: "ASISTENTE" }).success,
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
  it("requiere texto y al menos un área de progresión", () =>
    expect(
      progresionSchema.safeParse({
        beneficiario: 3,
        fecha: "2025-01-01",
        tipo: "DURANTE_CICLO",
        texto: "",
        areas: [],
      }).success,
    ).toBe(false));
  it("rechaza fechas futuras de progresión", () =>
    expect(
      progresionSchema.safeParse({
        beneficiario: 3,
        fecha: "2999-01-01",
        tipo: "DURANTE_CICLO",
        texto: "Participó activamente.",
        areas: [1],
      }).success,
    ).toBe(false));
  it("acepta fotos JPG, PNG y WebP de hasta 2 MB", () => {
    expect(
      personaSchema.safeParse({
        email: "",
        foto: { name: "perfil.webp", type: "image/webp", size: 4 } as File,
      }).success,
    ).toBe(true);
    expect(
      personaSchema.safeParse({
        email: "",
        foto: {
          name: "perfil.jpg",
          type: "application/octet-stream",
          size: 4,
        } as File,
      }).success,
    ).toBe(true);
  });
  it("rechaza fotos con formato o tamaño inválido", () => {
    expect(
      personaSchema.safeParse({
        email: "",
        foto: { name: "perfil.gif", type: "image/gif", size: 4 } as File,
      }).success,
    ).toBe(false);
    expect(
      personaSchema.safeParse({
        email: "",
        foto: {
          name: "perfil.png",
          type: "image/png",
          size: 2 * 1024 * 1024 + 1,
        } as File,
      }).success,
    ).toBe(false);
  });
});
