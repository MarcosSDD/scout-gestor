import type { UseFormSetError } from "react-hook-form";
import type { BeneficiarioEdicionFormValues } from "../schemas/beneficiariosSchemas";

const beneficiarioEdicionFieldPaths = [
  "persona.rut",
  "persona.nombres",
  "persona.apellidos",
  "persona.fecha_nacimiento",
  "persona.sexo",
  "persona.direccion",
  "persona.telefono",
  "persona.email",
  "beneficiario.fecha_ingreso",
  "beneficiario.unidad",
] as const;

// Kept with the composed form so API and RHF nested paths cannot drift.
export function applyBeneficiarioEdicionServerErrors(
  details: unknown,
  setError: UseFormSetError<BeneficiarioEdicionFormValues>,
) {
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = Array.isArray(value)
      ? value.map(String).join(" ")
      : String(value ?? "");
    if (beneficiarioEdicionFieldPaths.includes(path as never))
      setError(path as never, { type: "server", message });
    else if (message) global.push(message);
  };
  walk(details);
  return global;
}
