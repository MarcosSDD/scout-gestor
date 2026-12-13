import { z } from "zod";

import { personaEdicionFieldsSchema } from "../../common/schemas/personaSchemas";
import { adultBirthDateMax, dateInRange, todayInSantiago } from "../../../../shared/forms/dateUtils";

const parentescoSchema = z.enum(["PADRE", "MADRE", "TUTOR", "ABUELO", "OTRO"], {
  message: "Selecciona el parentesco.",
});
const apoderadoEdicionRelacionFieldsSchema = z
  .object({
    id: z.number().int().positive(),
    parentesco: parentescoSchema,
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string().refine(
      (date) => !date || dateInRange(date, undefined, todayInSantiago()),
      "La fecha de autorización no puede ser futura.",
    ),
  })
  .strict();
const apoderadoEdicionRelacionSchema = apoderadoEdicionRelacionFieldsSchema
  .superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion) {
      context.addIssue({
        code: "custom",
        path: ["fecha_autorizacion"],
        message: "Indica la fecha de autorización.",
      });
    }
  });

export const apoderadoEdicionSchema = z
  .object({
    persona: personaEdicionFieldsSchema
      .omit({ nombre_social: true })
      .extend({ rut: z.string().trim().min(1, "Ingresa el RUT.").max(12).optional() }),
    relaciones: z.array(apoderadoEdicionRelacionSchema),
  })
  .strict()
  .superRefine((value, context) => {
    const birthDate = value.persona.fecha_nacimiento;
    if (birthDate && !dateInRange(birthDate, undefined, adultBirthDateMax())) {
      context.addIssue({ code: "custom", path: ["persona", "fecha_nacimiento"], message: "La persona debe tener al menos 18 años." });
    }
  });

export const apoderadoEdicionPayloadSchema = z
  .object({
    persona: personaEdicionFieldsSchema
      .omit({ nombre_social: true })
      .partial()
      .extend({ rut: z.string().trim().min(1, "Ingresa el RUT.").max(12).optional() })
      .optional(),
    relaciones: z
      .array(
        apoderadoEdicionRelacionFieldsSchema
          .pick({ id: true })
          .extend({
            parentesco: parentescoSchema.optional(),
            autoriza_salidas_terreno: z.boolean().optional(),
            fecha_autorizacion: z.string().optional(),
          })
          .strict(),
      )
      .optional(),
  })
  .strict();

const altaApoderadoIdentitySchema = z
  .object({
    rut: z.string().trim().min(1, "Ingresa el RUT."),
    nombres: z.string().trim().min(1, "Ingresa los nombres.").max(120),
    apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(120),
    fecha_nacimiento: z.string().min(1, "Indica la fecha de nacimiento.").refine(
      (date) => dateInRange(date, undefined, adultBirthDateMax()),
      "La persona debe tener al menos 18 años.",
    ),
    sexo: z.enum(["M", "F", "NB", "OT"], { message: "Selecciona el sexo." }),
    direccion: z.string().trim().min(1, "Ingresa la dirección.").max(200),
    telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
    email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]),
  })
  .strict();
const altaApoderadoRelacionSchema = z
  .object({
    beneficiario: z.number().int().positive(),
    parentesco: parentescoSchema,
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string().refine(
      (date) => !date || dateInRange(date, undefined, todayInSantiago()),
      "La fecha de autorización no puede ser futura.",
    ),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion) {
      context.addIssue({
        code: "custom",
        path: ["fecha_autorizacion"],
        message: "Indica la fecha de autorización.",
      });
    }
  });

export const apoderadoAltaSchema = z
  .object({
    apoderado: altaApoderadoIdentitySchema,
    relaciones: z
      .array(altaApoderadoRelacionSchema)
      .min(1, "Selecciona al menos un beneficiario."),
  })
  .strict();

export type ApoderadoEdicionFormValues = z.output<typeof apoderadoEdicionSchema>;
export type ApoderadoAltaFormValues = z.output<typeof apoderadoAltaSchema>;
