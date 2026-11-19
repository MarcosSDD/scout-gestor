import {
  formatComposicion,
  formatCupo,
  formatEstado,
  formatRolUnidad,
  getEstadoTone,
} from "./unitLabels";

describe("unitLabels", () => {
  it("maps composition codes to sentence case labels", () => {
    expect(formatComposicion("MIXTA")).toBe("Mixta");
    expect(formatComposicion("SOLO_HOMBRES")).toBe("Solo hombres");
    expect(formatComposicion("SOLO_MUJERES")).toBe("Solo mujeres");
  });

  it("falls back to a readable label for unknown or empty codes", () => {
    expect(formatComposicion("SOLO_OTROS")).toBe("Solo otros");
    expect(formatComposicion("")).toBe("Según rama");
    expect(formatComposicion(null)).toBe("Según rama");
  });

  it("maps unit status codes and never exposes raw values", () => {
    expect(formatEstado("ACTIVA")).toBe("Activa");
    expect(formatEstado("INACTIVA")).toBe("Inactiva");
    expect(formatEstado("DESCONOCIDA")).toBe("Desconocida");
    expect(formatEstado("")).toBe("Sin estado");
    expect(formatEstado("INACTIVA")).not.toMatch(/_/);
  });

  it("formats capacity with an explicit unlimited value", () => {
    expect(formatCupo(30)).toBe("30 personas");
    expect(formatCupo(1)).toBe("1 persona");
    expect(formatCupo(0)).toBe("0 personas");
    expect(formatCupo(null)).toBe("Sin límite");
    expect(formatCupo(undefined)).toBe("Sin límite");
  });

  it("maps unit role codes to readable labels", () => {
    expect(formatRolUnidad("RESPONSABLE")).toBe("Responsable de unidad");
    expect(formatRolUnidad("ASISTENTE")).toBe("Asistente");
    expect(formatRolUnidad("COLABORADOR")).toBe("Colaborador");
    expect(formatRolUnidad("OTRO_ROL")).toBe("Otro rol");
    expect(formatRolUnidad("")).toBe("Sin rol");
    expect(formatRolUnidad(null)).toBe("Sin rol");
    expect(formatRolUnidad("ASISTENTE")).not.toMatch(/_/);
  });

  it("derives the status tone for the badge", () => {
    expect(getEstadoTone("ACTIVA")).toBe("activa");
    expect(getEstadoTone("inactiva")).toBe("inactiva");
    expect(getEstadoTone("")).toBe("neutral");
    expect(getEstadoTone(undefined)).toBe("neutral");
  });
});
