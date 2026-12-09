import type { UseFormSetError } from "react-hook-form";
import type { ApoderadoEdicionFormValues } from "../schemas/apoderadosSchemas";

const apoderadoEdicionFieldPaths = [
  "persona.rut",
  "persona.nombres",
  "persona.apellidos",
  "persona.fecha_nacimiento",
  "persona.sexo",
  "persona.direccion",
  "persona.telefono",
  "persona.email",
] as const;

// Relation errors include their array position, so the summary and focus target
// the same RHF field that was submitted.
export function applyApoderadoEdicionServerErrors(
  details: unknown,
  setError: UseFormSetError<ApoderadoEdicionFormValues>,
) {
  const global: string[] = [];
  const walk = (value: unknown, path = "") => {
    if (
      value &&
      typeof value === "object" &&
      (!Array.isArray(value) ||
        value.some((item) => item && typeof item === "object"))
    ) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
      return;
    }
    const message = Array.isArray(value)
      ? value.map(String).join(" ")
      : String(value ?? "");
    const isPersonaField = apoderadoEdicionFieldPaths.includes(path as never);
    const isRelationField =
      /^relaciones\.\d+\.(parentesco|autoriza_salidas_terreno|fecha_autorizacion)$/.test(
        path,
      );
    if (isPersonaField || isRelationField)
      setError(path as never, { type: "server", message });
    else if (message) global.push(message);
  };
  walk(details);
  return global;
}
