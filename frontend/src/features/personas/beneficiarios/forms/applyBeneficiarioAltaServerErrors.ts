import type { UseFormSetError } from "react-hook-form";
import type { BeneficiarioAltaFormValues } from "../schemas/beneficiariosSchemas";

const altaFieldPaths = [
  "beneficiario.rut",
  "beneficiario.nombres",
  "beneficiario.nombre_social",
  "beneficiario.apellidos",
  "beneficiario.fecha_nacimiento",
  "beneficiario.sexo",
  "beneficiario.fecha_ingreso",
  "beneficiario.unidad",
  "beneficiario.direccion",
  "beneficiario.telefono",
  "beneficiario.email",
  "apoderado_existente",
  "apoderado.rut",
  "apoderado.nombres",
  "apoderado.apellidos",
  "apoderado.fecha_nacimiento",
  "apoderado.sexo",
  "apoderado.email",
  "apoderado.telefono",
  "apoderado.direccion",
  "relacion.parentesco",
  "relacion.autoriza_salidas_terreno",
  "relacion.fecha_autorizacion",
  "unidad",
  "parentesco",
  "autoriza_salidas_terreno",
  "fecha_autorizacion",
] as const;

// Kept beside the composed form so server paths and RHF paths cannot drift.
export function applyAltaServerErrors(
  details: unknown,
  setError: UseFormSetError<BeneficiarioAltaFormValues>,
) {
  const flat: Record<string, unknown> = {};
  const walk = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      Object.entries(value).forEach(([key, child]) =>
        walk(child, path ? `${path}.${key}` : key),
      );
    } else flat[path] = value;
  };
  walk(details);
  const global: string[] = [];
  for (const [path, value] of Object.entries(flat)) {
    const message = Array.isArray(value)
      ? value.join(" ")
      : String(value ?? "");
    const fieldPath =
      path === "unidad"
        ? "beneficiario.unidad"
        : path === "apoderado"
          ? "apoderado_existente"
        : path === "parentesco"
          ? "relacion.parentesco"
          : path === "autoriza_salidas_terreno"
            ? "relacion.autoriza_salidas_terreno"
            : path === "fecha_autorizacion"
              ? "relacion.fecha_autorizacion"
              : path;
    if (
      altaFieldPaths.includes(path as (typeof altaFieldPaths)[number]) ||
      altaFieldPaths.includes(fieldPath as (typeof altaFieldPaths)[number])
    )
      setError(fieldPath as never, { type: "server", message });
    else if (message) global.push(message);
  }
  return global;
}
