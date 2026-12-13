import { z } from "zod";

import {
  imagenSchema,
  personaEdicionFieldsSchema,
} from "../../common/schemas/personaSchemas";
import { adultBirthDateMax, dateInRange, maxDateTwoYearsFromToday, todayInSantiago } from "../../../../shared/forms/dateUtils";

export const asignacionAdultoSchema = z
  .object({
    unidad: z.number().int().positive("Selecciona una unidad."),
    rol: z.enum(["RESPONSABLE", "ASISTENTE", "COLABORADOR"], {
      message: "Selecciona un cargo.",
    }),
  })
  .strict();

export const certificadoSchema = z.object({
  certificado_vigencia_hasta: z.string().min(1, "Indica la vigencia.").refine(
    (date) => dateInRange(date, todayInSantiago(), maxDateTwoYearsFromToday()),
    "La vigencia debe estar entre hoy y los próximos dos años.",
  ),
  certificado_inhabilidades: z
    .instanceof(File, { message: "Adjunta el certificado en PDF." })
    .refine(
      (file) => file.type === "application/pdf",
      "El certificado debe ser un PDF.",
    )
    .refine(
      (file) => file.size <= 5 * 1024 * 1024,
      "El certificado no puede superar 5 MB.",
    ),
});

export const adultoEdicionSchema = z
  .object({
    rol_principal: z.enum([
      "DIRIGENTE",
      "GUIADORA",
      "RESP_GRUPO",
      "APODERADO",
      "COLABORADOR",
    ]),
  })
  .strict();
const asignacionExistenteAdultoSchema = z
  .object({
    id: z.number().int().positive(),
    rol: z.enum(["RESPONSABLE", "ASISTENTE", "COLABORADOR"], {
      message: "Selecciona un cargo.",
    }),
  })
  .strict();
export const adultoEdicionCompuestaSchema = z
  .object({
    persona: personaEdicionFieldsSchema.extend({
      rut: z.string().trim().min(1, "Ingresa el RUT.").max(12).optional(),
    }),
    adulto: z
      .object({
        rol_principal: z
          .enum([
            "DIRIGENTE",
            "GUIADORA",
            "RESP_GRUPO",
            "APODERADO",
            "COLABORADOR",
          ])
          .optional(),
      })
      .strict(),
    cambiar_unidad: z.boolean(),
    asignacion: asignacionAdultoSchema.optional(),
    asignaciones: z.array(asignacionExistenteAdultoSchema),
    foto: imagenSchema.optional(),
    portada: imagenSchema.optional(),
    restaurar_foto: z.boolean().optional(),
    restaurar_portada: z.boolean().optional(),
  })
  .strict()
  .superRefine((values, context) => {
    const birthDate = values.persona.fecha_nacimiento;
    if (birthDate && !dateInRange(birthDate, undefined, adultBirthDateMax())) {
      context.addIssue({ code: "custom", path: ["persona", "fecha_nacimiento"], message: "La persona debe tener al menos 18 años." });
    }
    if (values.cambiar_unidad && !values.asignacion) {
      context.addIssue({
        code: "custom",
        path: ["asignacion"],
        message: "Selecciona una unidad y un cargo.",
      });
    }
  });

export const adultoAltaSchema = z
  .object({
    unidad: z.number().int().positive("Selecciona una unidad."),
    rol_unidad: z.enum(["RESPONSABLE", "ASISTENTE", "COLABORADOR"], {
      message: "Selecciona el cargo.",
    }),
    rut: z.string().trim().min(1, "Ingresa el RUT.").max(12),
    nombres: z.string().trim().min(1, "Ingresa los nombres.").max(120),
    nombre_social: z.string().trim().max(120).optional(),
    apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(120),
    fecha_nacimiento: z.string().min(1, "Indica la fecha de nacimiento.").refine(
      (date) => dateInRange(date, undefined, adultBirthDateMax()),
      "La persona debe tener al menos 18 años.",
    ),
    sexo: z.enum(["M", "F"], { message: "Selecciona el sexo." }),
    direccion: z.string().trim().min(1, "Ingresa la dirección.").max(200),
    telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
    email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
    certificado_inhabilidades: z
      .instanceof(File, { message: "Adjunta el certificado en PDF." })
      .refine(
        (file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name),
        "El certificado debe ser un PDF.",
      )
      .refine(
        (file) => file.size <= 5 * 1024 * 1024,
        "El certificado no puede superar 5 MB.",
      )
      .optional(),
    certificado_vigencia_hasta: z
      .string()
      .refine(
        (date) => !date || dateInRange(date, todayInSantiago(), maxDateTwoYearsFromToday()),
        "La vigencia debe estar entre hoy y los próximos dos años.",
      )
      .optional(),
    enviar_invitacion: z.boolean().optional(),
    foto: imagenSchema.optional(),
    portada: imagenSchema.optional(),
  })
  .superRefine((values, context) => {
    const hasCertificate = values.certificado_inhabilidades instanceof File;
    const hasExpiry = Boolean(values.certificado_vigencia_hasta);
    if (hasCertificate === hasExpiry) return;
    const message = "El certificado y su fecha deben informarse juntos.";
    context.addIssue({
      code: "custom",
      path: ["certificado_inhabilidades"],
      message,
    });
    context.addIssue({
      code: "custom",
      path: ["certificado_vigencia_hasta"],
      message,
    });
  })
  .strict();

export type AsignacionAdultoFormValues = z.output<typeof asignacionAdultoSchema>;
export type CertificadoFormValues = z.output<typeof certificadoSchema>;
export type AdultoEdicionFormValues = z.output<typeof adultoEdicionSchema>;
export type AdultoEdicionCompuestaFormValues = z.output<
  typeof adultoEdicionCompuestaSchema
>;
export type AdultoAltaFormValues = z.output<typeof adultoAltaSchema>;
