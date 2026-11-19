const composicionLabels: Record<string, string> = {
  MIXTA: "Mixta",
  SOLO_HOMBRES: "Solo hombres",
  SOLO_MUJERES: "Solo mujeres",
};

const estadoLabels: Record<string, string> = {
  ACTIVA: "Activa",
  INACTIVA: "Inactiva",
};

const rolUnidadLabels: Record<string, string> = {
  RESPONSABLE: "Responsable de unidad",
  ASISTENTE: "Asistente",
  COLABORADOR: "Colaborador",
};

/** Converts an API enum code into sentence case, never exposing raw codes. */
function sentenceCase(raw: string): string {
  const clean = raw.replace(/_+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  if (!clean) return "";
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

function labelFor(value: string | null | undefined, labels: Record<string, string>): string {
  const raw = (value ?? "").trim();
  if (!raw) return "";
  return labels[raw.toUpperCase()] ?? sentenceCase(raw);
}

export function formatComposicion(value?: string | null): string {
  return labelFor(value, composicionLabels) || "Según rama";
}

export function formatEstado(value?: string | null): string {
  return labelFor(value, estadoLabels) || "Sin estado";
}

export function formatRolUnidad(value?: string | null): string {
  return labelFor(value, rolUnidadLabels) || "Sin rol";
}

export function formatCupo(cupo?: number | null): string {
  if (cupo === null || cupo === undefined) return "Sin límite";
  return `${cupo} ${cupo === 1 ? "persona" : "personas"}`;
}

export type EstadoTone = "activa" | "inactiva" | "neutral";

export function getEstadoTone(value?: string | null): EstadoTone {
  const code = (value ?? "").trim().toUpperCase();
  if (code === "ACTIVA") return "activa";
  if (code === "INACTIVA") return "inactiva";
  return "neutral";
}
