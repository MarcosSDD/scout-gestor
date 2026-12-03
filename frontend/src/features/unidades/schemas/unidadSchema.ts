import { z } from "zod";

import { positiveId } from "./common";

export const unidadSchema = z.object({
  grupo: positiveId,
  rama: positiveId,
  nombre: z.string().trim().min(1, "Indica el nombre.").max(120),
  tipo_composicion: z
    .string()
    .trim()
    .max(20)
    .refine((val) => val !== "", "Selecciona la composición."),
  estado: z.enum(["ACTIVA", "INACTIVA"]),
  cupo_maximo: z.number().int().positive().nullable(),
  logo: z.instanceof(File).optional(),
  portada: z.instanceof(File).optional(),
  restaurar_logo: z.boolean().optional(),
  restaurar_portada: z.boolean().optional(),
});

export type UnidadFormValues = z.output<typeof unidadSchema>;
