import { z } from "zod";

const optionalText = z.string().trim().max(200).optional();
const photoMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const photoExtension = /\.(?:jpe?g|png|webp)$/i;
const imagenSchema = z
  .custom<File>(
    (value): value is File =>
      Boolean(
        value &&
          typeof value === "object" &&
          "name" in value &&
          "size" in value &&
          "type" in value,
      ),
    "Selecciona una imagen válida.",
  )
  .refine(
    (file) => photoMimeTypes.has(file.type) || photoExtension.test(file.name),
    "La imagen debe ser JPG, PNG o WebP.",
  )
  .refine(
    (file) => file.size <= 2 * 1024 * 1024,
    "La imagen no puede superar 2 MB.",
  );
export const personaSchema = z.object({
  rut: z.string().trim().max(12).optional(),
  nombres: z.string().trim().min(1, "Ingresa los nombres.").max(100).optional(),
  apellidos: z
    .string()
    .trim()
    .min(1, "Ingresa los apellidos.")
    .max(100)
    .optional(),
  fecha_nacimiento: z.string().optional(),
  sexo: z
    .union([z.literal(""), z.enum(["M", "F", "NB", "OT"])])
    .optional(),
  direccion: optionalText,
  telefono: optionalText,
  email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]),
  estado: z.enum(["ACTIVO", "INACTIVO"]).optional(),
  foto: imagenSchema.optional(),
  portada: imagenSchema.optional(),
  restaurar_foto: z.boolean().optional(),
  restaurar_portada: z.boolean().optional(),
});
export const beneficiarioEdicionSchema = z
  .object({
    persona: z
      .object({
        nombres: z.string().trim().min(1, "Ingresa los nombres.").max(100).optional(),
        nombre_social: z.string().trim().max(120).optional(),
        apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(100).optional(),
        fecha_nacimiento: z.string().optional(),
        sexo: z.union([z.literal(""), z.enum(["M", "F", "NB", "OT"])]).optional(),
        direccion: optionalText,
        telefono: optionalText,
        email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
      })
      .strict(),
    beneficiario: z
      .object({
        fecha_ingreso: z.string().min(1, "Indica la fecha de ingreso.").optional(),
      })
      .strict(),
    foto: imagenSchema.optional(),
    portada: imagenSchema.optional(),
    restaurar_foto: z.boolean().optional(),
    restaurar_portada: z.boolean().optional(),
  })
  .strict();
export const beneficiarioEdicionPayloadSchema = beneficiarioEdicionSchema.partial().strict();
const parentescoSchema = z.enum(["PADRE", "MADRE", "TUTOR", "ABUELO", "OTRO"], {
  message: "Selecciona el parentesco.",
});
const apoderadoEdicionRelacionFieldsSchema = z
  .object({
    id: z.number().int().positive(),
    parentesco: parentescoSchema,
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string(),
  })
  .strict();
const apoderadoEdicionRelacionSchema = apoderadoEdicionRelacionFieldsSchema
  .superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion)
      context.addIssue({
        code: "custom",
        path: ["fecha_autorizacion"],
        message: "Indica la fecha de autorización.",
      });
  });
export const apoderadoEdicionSchema = z
  .object({
    persona: beneficiarioEdicionSchema.shape.persona.omit({ nombre_social: true }),
    relaciones: z.array(apoderadoEdicionRelacionSchema),
  })
  .strict();
export const apoderadoEdicionPayloadSchema = z
  .object({
    persona: beneficiarioEdicionSchema.shape.persona.partial().optional(),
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
const identitySchema = z.object({
  rut: z.string().trim().min(1, "Ingresa el RUT."),
  nombres: z.string().trim().min(1, "Ingresa los nombres.").max(100),
  apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(100),
  fecha_nacimiento: z.string().min(1, "Indica la fecha de nacimiento."),
  sexo: z.enum(["M", "F", "NB", "OT"], { message: "Selecciona el sexo." }),
  direccion: z.string().trim().min(1, "Ingresa la dirección.").max(200),
  telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
  email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
});
const beneficiarioIdentitySchema = identitySchema.extend({
  nombre_social: z.string().trim().max(120).optional(),
});
const beneficiarioImagenesSchema = {
  foto: imagenSchema.optional(),
  portada: imagenSchema.optional(),
};
// The unified beneficiary form preserves this draft while an existing guardian
// is selected. Strict identity validation is applied only in the "nuevo" mode.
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
  beneficiario: beneficiarioIdentitySchema.extend({
    fecha_ingreso: z.string().min(1, "Indica la fecha de ingreso."),
    unidad: z.number().int().positive("Selecciona una unidad."),
    ...beneficiarioImagenesSchema,
  }),
  apoderado: identitySchema.extend({
    email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
    telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
  }),
  relacion: z.object({
    parentesco: z.enum(["PADRE", "MADRE", "TUTOR", "ABUELO", "OTRO"], {
      message: "Selecciona el parentesco.",
    }),
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string().optional(),
  }).superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion)
      context.addIssue({ code: "custom", path: ["fecha_autorizacion"], message: "Indica la fecha de autorización." });
  }),
});
export const beneficiarioExistenteAltaSchema = z.object({
  beneficiario: beneficiarioIdentitySchema.extend({
    fecha_ingreso: z.string().min(1, "Indica la fecha de ingreso."),
    unidad: z.number().int().positive("Selecciona una unidad."),
    ...beneficiarioImagenesSchema,
  }),
  apoderado: z.number().int().positive("Selecciona un apoderado."),
  relacion: z.object({
    parentesco: z.enum(["PADRE", "MADRE", "TUTOR", "ABUELO", "OTRO"], {
      message: "Selecciona el parentesco.",
    }),
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string().optional(),
  }).superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion)
      context.addIssue({ code: "custom", path: ["fecha_autorizacion"], message: "Indica la fecha de autorización." });
  }),
});
/**
 * One client-side form for both beneficiary creation flows. The server keeps
 * separate commands because their authorization and payloads are distinct.
 */
export const beneficiarioAltaUnificadaSchema = z
  .object({
    beneficiario: beneficiarioIdentitySchema.extend({
      fecha_ingreso: z.string().min(1, "Indica la fecha de ingreso."),
      unidad: z.number().int().positive("Selecciona una unidad."),
      ...beneficiarioImagenesSchema,
    }),
    modo_apoderado: z.enum(["nuevo", "existente"]),
    apoderado: apoderadoBorradorSchema,
    apoderado_existente: z.number().int().positive("Selecciona un apoderado.").optional(),
    relacion: beneficiarioAltaSchema.shape.relacion,
  })
  .superRefine((value, context) => {
    if (value.modo_apoderado === "existente") {
      if (!value.apoderado_existente)
        context.addIssue({
          code: "custom",
          path: ["apoderado_existente"],
          message: "Selecciona un apoderado.",
        });
      return;
    }
    const result = beneficiarioAltaSchema.shape.apoderado.safeParse(value.apoderado);
    if (!result.success)
      result.error.issues.forEach((issue) =>
        context.addIssue({
          code: "custom",
          path: ["apoderado", ...issue.path],
          message: issue.message,
        }),
      );
  });
const altaApoderadoIdentitySchema = z
  .object({
    rut: z.string().trim().min(1, "Ingresa el RUT."),
    nombres: z.string().trim().min(1, "Ingresa los nombres.").max(120),
    apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(120),
    fecha_nacimiento: z.string().min(1, "Indica la fecha de nacimiento."),
    sexo: z.enum(["M", "F", "NB", "OT"], { message: "Selecciona el sexo." }),
    direccion: z.string().trim().min(1, "Ingresa la dirección.").max(200),
    telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
    email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]),
  })
  .strict();
const altaApoderadoRelacionSchema = z
  .object({
    beneficiario: z.number().int().positive(),
    parentesco: z.enum(["PADRE", "MADRE", "TUTOR", "ABUELO", "OTRO"], {
      message: "Selecciona el parentesco.",
    }),
    autoriza_salidas_terreno: z.boolean(),
    fecha_autorizacion: z.string(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.autoriza_salidas_terreno && !value.fecha_autorizacion)
      context.addIssue({ code: "custom", path: ["fecha_autorizacion"], message: "Indica la fecha de autorización." });
  });
export const apoderadoAltaSchema = z
  .object({
    apoderado: altaApoderadoIdentitySchema,
    relaciones: z.array(altaApoderadoRelacionSchema).min(1, "Selecciona al menos un beneficiario."),
  })
  .strict();
export const asignacionSchema = z.object({
  unidad: z.number().int().positive("Selecciona una unidad."),
  rama_actual: z.number().int().positive("Selecciona una rama."),
});
/** Flat contract for adding an assignment to an already-known adult. */
export const asignacionAdultoSchema = z
  .object({
    unidad: z.number().int().positive("Selecciona una unidad."),
    rol: z.enum(["RESPONSABLE", "ASISTENTE", "COLABORADOR"], {
      message: "Selecciona un cargo.",
    }),
  })
  .strict();
export const certificadoSchema = z.object({
  certificado_vigencia_hasta: z.string().min(1, "Indica la vigencia."),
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
    rol_principal: z.enum(["DIRIGENTE", "GUIADORA", "RESP_GRUPO", "APODERADO", "COLABORADOR"]),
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
    persona: beneficiarioEdicionSchema.shape.persona.extend({
      rut: z.string().trim().min(1, "Ingresa el RUT.").max(12).optional(),
    }),
    adulto: z
      .object({
        rol_principal: z
          .enum(["DIRIGENTE", "GUIADORA", "RESP_GRUPO", "APODERADO", "COLABORADOR"])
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
    if (values.cambiar_unidad && !values.asignacion)
      context.addIssue({
        code: "custom",
        path: ["asignacion"],
        message: "Selecciona una unidad y un cargo.",
      });
  });
const today = () => new Date().toISOString().slice(0, 10);
/** Strict flat contract for the composed adult alta (VS-06). The API derives the profile from sex. */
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
    fecha_nacimiento: z.string().min(1, "Indica la fecha de nacimiento."),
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
      .refine((date) => !date || date >= today(), "La vigencia no puede estar vencida.")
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
    context.addIssue({ code: "custom", path: ["certificado_inhabilidades"], message });
    context.addIssue({ code: "custom", path: ["certificado_vigencia_hasta"], message });
  })
  .strict();
export const progresionSchema = z.object({
  beneficiario: z.number().int().positive(),
  fecha: z
    .string()
    .min(1, "Indica la fecha.")
    .refine((date) => date <= today(), "La fecha no puede ser futura."),
  tipo: z.enum(["INICIO_CICLO", "DURANTE_CICLO", "FINAL_CICLO"]),
  texto: z.string().trim().min(1, "Describe el avance observado.").max(4000),
  areas: z
    .array(z.number().int().positive())
    .min(1, "Selecciona al menos un área."),
});

export type PersonaFormValues = z.input<typeof personaSchema>;
export type BeneficiarioEdicionFormValues = z.output<typeof beneficiarioEdicionSchema>;
export type ApoderadoEdicionFormValues = z.output<typeof apoderadoEdicionSchema>;
export type BeneficiarioAltaFormValues = z.output<typeof beneficiarioAltaSchema>;
export type BeneficiarioExistenteAltaFormValues = z.output<typeof beneficiarioExistenteAltaSchema>;
export type BeneficiarioAltaUnificadaFormValues = z.output<typeof beneficiarioAltaUnificadaSchema>;
export type ApoderadoAltaFormValues = z.output<typeof apoderadoAltaSchema>;
export type AsignacionFormValues = z.output<typeof asignacionSchema>;
export type AsignacionAdultoFormValues = z.output<typeof asignacionAdultoSchema>;
export type CertificadoFormValues = z.output<typeof certificadoSchema>;
export type AdultoEdicionFormValues = z.output<typeof adultoEdicionSchema>;
export type AdultoEdicionCompuestaFormValues = z.output<
  typeof adultoEdicionCompuestaSchema
>;
export type AdultoAltaFormValues = z.output<typeof adultoAltaSchema>;
export type ProgresionFormValues = z.output<typeof progresionSchema>;
