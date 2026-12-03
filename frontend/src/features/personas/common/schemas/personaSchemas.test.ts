import { describe, expect, it } from "vitest";

import { personaSchema } from "./personaSchemas";

describe("personaSchema", () => {
  it("valida nombres y apellidos solamente si el formulario los incluye", () =>
    expect(
      personaSchema.safeParse({ nombres: "", apellidos: "", email: "" })
        .success,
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
