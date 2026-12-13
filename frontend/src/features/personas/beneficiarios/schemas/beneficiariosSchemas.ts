import { z } from "zod";

import {
  identitySchema,
  imagenSchema,
  personaEdicionFieldsSchema,
} from "../../common/schemas/personaSchemas";
import { dateInRange, todayInSantiago } from "../../../../shared/forms/dateUtils";

export const beneficiarioEdicionSchema = z
  .object({
    persona: personaEdicionFieldsSchema.extend({
      rut: z.string().trim().min(1, "Ingresa el RUT.").max(12).optional(),
    }),
    beneficiario: z
      .object({
        fecha_ingreso: z.string().min(1, "Indica la fecha de ingreso.").refine(
          (date) => !date || dateInRange(date, undefined, todayInSantiago()),
          "La fecha de ingreso no puede ser futura.",
        ).optional(),
        unidad: z.number().int().positive("Selecciona una unidad.").optional(),
      })
      .strict(),
    foto: imagenSchema.optional(),
    portada: imagenSchema.optional(),
    restaurar_foto: z.boolean().optional(),
    restaurar_portada: z.boolean().optional(),
  })
  .strict();

export const beneficiarioEdicionPayloadSchema = beneficiarioEdicionSchema
  .partial()
  .strict();

const beneficiarioIdentitySchema = identitySchema.extend({
  nombre_social: z.string().trim().max(120).optional(),
});
const beneficiarioImagenesSchema = {
  foto: imagenSchema.optional(),
  portada: imagenSchema.optional(),
};
const relacionSchema = z
  .object({
    parentesco: z.enum(["PADRE", "MADRE", "TUTOR", "ABUELO", "OTRO"], {
      message: "Selecciona el parentesco.",
    }),
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string().optional().refine(
      (date) => !date || dateInRange(date, undefined, todayInSantiago()),
      "La fecha de autorización no puede ser futura.",
    ),
  })
  .superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion) {
      context.addIssue({
        code: "custom",
        path: ["fecha_autorizacion"],
        message: "Indica la fecha de autorización.",
      });
    }
  });
const beneficiarioAltaFieldsSchema = beneficiarioIdentitySchema.extend({
  fecha_ingreso: z.string().min(1, "Indica la fecha de ingreso.").refine(
    (date) => dateInRange(date, undefined, todayInSantiago()),
    "La fecha de ingreso no puede ser futura.",
  ),
  unidad: z.number().int().positive("Selecciona una unidad."),
  ...beneficiarioImagenesSchema,
});
const apoderadoBorradorSchema = z.object({
  rut: z.string().optional(),
  nombres: z.string().optional(),
  apellidos: z.string().optional(),
  fecha_nacimiento: z.string().optional(),
  sexo: z.string().optional(),
  direccion: z.string().optional(),
  telefono: z.string().optional(),
  email: z.string().optional(),
});

export const beneficiarioAltaSchema = z.object({
  beneficiario: beneficiarioAltaFieldsSchema,
  apoderado: identitySchema.extend({
    email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
    telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
  }),
  relacion: relacionSchema,
});

export const beneficiarioExistenteAltaSchema = z.object({
  beneficiario: beneficiarioAltaFieldsSchema,
  apoderado: z.number().int().positive("Selecciona un apoderado."),
  relacion: relacionSchema,
});

export const beneficiarioAltaUnificadaSchema = z
  .object({
    beneficiario: beneficiarioAltaFieldsSchema,
    modo_apoderado: z.enum(["nuevo", "existente"]),
    apoderado: apoderadoBorradorSchema,
    apoderado_existente: z
      .number()
      .int()
      .positive("Selecciona un apoderado.")
      .optional(),
    relacion: relacionSchema,
  })
  .superRefine((value, context) => {
    if (value.modo_apoderado === "existente") {
      if (!value.apoderado_existente) {
        context.addIssue({
          code: "custom",
          path: ["apoderado_existente"],
          message: "Selecciona un apoderado.",
        });
      }
      return;
    }
    const result = beneficiarioAltaSchema.shape.apoderado.safeParse(value.apoderado);
    if (!result.success) {
      result.error.issues.forEach((issue) =>
        context.addIssue({
          code: "custom",
          path: ["apoderado", ...issue.path],
          message: issue.message,
        }),
      );
    }
  });

export const asignacionSchema = z.object({
  unidad: z.number().int().positive("Selecciona una unidad."),
  rama_actual: z.number().int().positive("Selecciona una rama."),
});

export type BeneficiarioEdicionFormValues = z.output<typeof beneficiarioEdicionSchema>;
export type BeneficiarioAltaFormValues = z.output<typeof beneficiarioAltaSchema>;
export type BeneficiarioExistenteAltaFormValues = z.output<
  typeof beneficiarioExistenteAltaSchema
>;
export type BeneficiarioAltaUnificadaFormValues = z.output<
  typeof beneficiarioAltaUnificadaSchema
>;
export type AsignacionFormValues = z.output<typeof asignacionSchema>;
