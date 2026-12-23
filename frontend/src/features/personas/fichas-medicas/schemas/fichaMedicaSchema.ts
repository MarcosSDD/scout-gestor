import { z } from "zod";
import type { FichaMedica, FichaMedicaPayload } from "../../../../api/saludApi";
import { dateInRange, todayInSantiago } from "../../../../shared/forms/dateUtils";
import { diseases, isMedicalFieldVisible, medicalSections } from "../medicalFields";

const contact = z.object({ nombre: z.string().trim().max(160), relacion: z.string().trim().max(80), telefono: z.string().trim().max(30) });

export const fichaMedicaSchema = z.object({
  fecha_llenado: z.string().refine((value) => dateInRange(value, undefined, todayInSantiago()), "Indica una fecha válida, no futura."),
  fields: z.record(z.string(), z.string()),
  contactos: z.array(contact).length(2),
  enfermedades: z.array(z.enum(diseases.map(([code]) => code) as [typeof diseases[number][0], ...typeof diseases[number][0][]])),
  declarante_nombre: z.string().trim().min(1, "Indica quién declara la información.").max(160),
  declarante_relacion: z.string().trim().min(1, "Indica su relación con el beneficiario.").max(80),
  declarante_telefono: z.string().trim().min(1, "Indica un teléfono de contacto.").max(30),
  responsable_unidad_nombre: z.string().trim().min(1, "Indica la persona responsable.").max(160),
  declaracion_aceptada: z.boolean().refine(Boolean, "Confirma la declaración antes de guardar."),
}).superRefine((value, ctx) => {
  for (const section of medicalSections) {
    for (const field of section.fields) {
      const key = `${section.key}__${field.key.replaceAll(".", "__")}`;
      const input = value.fields[key] ?? "";
      const visible = isMedicalFieldVisible(section.key, field, value.fields, value.enfermedades);
      if (!visible) continue;
      if (field.requiredWhenVisible && !input.trim()) {
        ctx.addIssue({ code: "custom", path: ["fields", key], message: "Este campo es obligatorio." });
        continue;
      }
      if (field.kind === "answer" && !["SI", "NO", "SIN_INFORMACION", "NO_APLICA"].includes(input)) {
        ctx.addIssue({ code: "custom", path: ["fields", key], message: "Indica Sí, No, Sin información o No aplica." });
      }
      if (field.kind === "date" && input && !dateInRange(input, undefined, todayInSantiago())) {
        ctx.addIssue({ code: "custom", path: ["fields", key], message: "Indica una fecha válida, no futura." });
      }
      if (field.kind === "number" && input && (
        !Number.isFinite(Number(input)) ||
        (field.key === "semanas_embarazo"
          ? !Number.isInteger(Number(input)) || Number(input) < 0 || Number(input) > 45
          : Number(input) <= 0 || Number(input) > (field.key === "estatura_m" ? 3 : 500) || Math.round(Number(input) * 100) / 100 !== Number(input))
      )) {
        ctx.addIssue({ code: "custom", path: ["fields", key], message: "Indica un número dentro del rango permitido." });
      }
      if (input.length > (field.kind === "textarea" ? 4000 : 80)) {
        ctx.addIssue({ code: "custom", path: ["fields", key], message: "El texto es demasiado largo." });
      }
    }
  }
  value.contactos.forEach((c, index) => {
    if ([c.nombre, c.relacion, c.telefono].some(Boolean) && ![c.nombre, c.relacion, c.telefono].every(Boolean)) {
      ctx.addIssue({ code: "custom", path: ["contactos", index, "nombre"], message: "Completa nombre, relación y teléfono del contacto." });
    }
  });
});

export type FichaMedicaFormValues = z.output<typeof fichaMedicaSchema>;

export function fieldKey(section: string, key: string) {
  return `${section}__${key.replaceAll(".", "__")}`;
}

export function initialFichaMedicaValues(): FichaMedicaFormValues {
  return {
    fecha_llenado: todayInSantiago(),
    fields: Object.fromEntries(medicalSections.flatMap((section) => section.fields.map((field) => [fieldKey(section.key, field.key), field.kind === "answer" ? "SIN_INFORMACION" : ""]))),
    contactos: [{ nombre: "", relacion: "", telefono: "" }, { nombre: "", relacion: "", telefono: "" }],
    enfermedades: [], declarante_nombre: "", declarante_relacion: "", declarante_telefono: "", responsable_unidad_nombre: "", declaracion_aceptada: false,
  };
}

export function valuesFromFichaMedica(ficha: FichaMedica): FichaMedicaFormValues {
  const defaults = initialFichaMedicaValues();
  for (const section of medicalSections) {
    for (const field of section.fields) {
      const path = field.key.split(".");
      let value: unknown = ficha.datos[section.key];
      for (const key of path) value = value && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
      defaults.fields[fieldKey(section.key, field.key)] = value == null ? (field.kind === "answer" ? "SIN_INFORMACION" : "") : String(value);
    }
  }
  const contacts = ficha.datos.contactos_emergencia;
  if (Array.isArray(contacts)) {
    contacts.slice(0, 2).forEach((contact, index) => {
      if (contact && typeof contact === "object") defaults.contactos[index] = contact as FichaMedicaFormValues["contactos"][number];
    });
  }
  const illnesses = ficha.datos.enfermedades;
  if (illnesses && typeof illnesses === "object") {
    const selected = (illnesses as Record<string, unknown>).seleccionadas;
    if (Array.isArray(selected)) defaults.enfermedades = selected.filter((code): code is FichaMedicaFormValues["enfermedades"][number] => diseases.some(([disease]) => disease === code));
  }
  return { ...defaults, fecha_llenado: ficha.fecha_llenado, declarante_nombre: ficha.declarante_nombre, declarante_relacion: ficha.declarante_relacion, declarante_telefono: ficha.declarante_telefono, responsable_unidad_nombre: ficha.responsable_unidad_nombre, declaracion_aceptada: false };
}

export function payloadFromValues(values: FichaMedicaFormValues): FichaMedicaPayload {
  const data: Record<string, unknown> = {};
  for (const section of medicalSections) {
    const block: Record<string, unknown> = {};
    for (const field of section.fields) {
      const visible = isMedicalFieldVisible(section.key, field, values.fields, values.enfermedades);
      const text = visible
        ? values.fields[fieldKey(section.key, field.key)] ?? ""
        : field.kind === "answer" ? "NO_APLICA" : "";
      const result = field.kind === "number" ? (text ? Number(text) : null) : text;
      const path = field.key.split(".");
      if (path.length === 2) {
        const nested = (block[path[0]] ?? {}) as Record<string, unknown>;
        nested[path[1]] = result;
        block[path[0]] = nested;
      } else block[field.key] = result;
    }
    if (section.key === "enfermedades") block.seleccionadas = values.enfermedades;
    data[section.key] = block;
  }
  data.contactos_emergencia = values.contactos.filter((contact) => contact.nombre || contact.relacion || contact.telefono);
  return {
    schema_version: "agsch-ficha-medica-v1", fecha_llenado: values.fecha_llenado, datos: data,
    declaracion_version: "agsch-declaracion-v1", declaracion_aceptada: values.declaracion_aceptada,
    declarante_nombre: values.declarante_nombre, declarante_relacion: values.declarante_relacion,
    declarante_telefono: values.declarante_telefono, responsable_unidad_nombre: values.responsable_unidad_nombre,
  };
}
