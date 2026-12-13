import { z } from "zod";
import { dateInRange, todayInSantiago } from "../../../../shared/forms/dateUtils";

export const calendarDateSchema = z.string().refine(
  (value) => !value || dateInRange(value, undefined, todayInSantiago()),
  "Indica una fecha válida que no sea futura.",
);

export const optionalTextSchema = z.string().trim().max(200).optional();

const photoMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const photoExtension = /\.(?:jpe?g|png|webp)$/i;

export const imagenSchema = z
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
  fecha_nacimiento: calendarDateSchema.optional(),
  sexo: z
    .union([z.literal(""), z.enum(["M", "F", "NB", "OT"])])
    .optional(),
  direccion: optionalTextSchema,
  telefono: optionalTextSchema,
  email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]),
  estado: z.enum(["ACTIVO", "INACTIVO"]).optional(),
  foto: imagenSchema.optional(),
  portada: imagenSchema.optional(),
  restaurar_foto: z.boolean().optional(),
  restaurar_portada: z.boolean().optional(),
});

export const personaEdicionFieldsSchema = z
  .object({
    nombres: z.string().trim().min(1, "Ingresa los nombres.").max(100).optional(),
    nombre_social: z.string().trim().max(120).optional(),
    apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(100).optional(),
    fecha_nacimiento: calendarDateSchema.optional(),
    sexo: z.union([z.literal(""), z.enum(["M", "F", "NB", "OT"])]).optional(),
    direccion: optionalTextSchema,
    telefono: optionalTextSchema,
    email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
  })
  .strict();

export const identitySchema = z.object({
  rut: z.string().trim().min(1, "Ingresa el RUT."),
  nombres: z.string().trim().min(1, "Ingresa los nombres.").max(100),
  apellidos: z.string().trim().min(1, "Ingresa los apellidos.").max(100),
  fecha_nacimiento: calendarDateSchema.min(1, "Indica la fecha de nacimiento."),
  sexo: z.enum(["M", "F", "NB", "OT"], { message: "Selecciona el sexo." }),
  direccion: z.string().trim().min(1, "Ingresa la dirección.").max(200),
  telefono: z.string().trim().min(1, "Ingresa el teléfono.").max(30),
  email: z.union([z.literal(""), z.email("Ingresa un correo válido.")]).optional(),
});

export type PersonaFormValues = z.input<typeof personaSchema>;
