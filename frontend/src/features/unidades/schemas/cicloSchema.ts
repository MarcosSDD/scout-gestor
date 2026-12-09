import { z } from "zod";

export const cicloSchema = z.object({
  unidad: z.number().int().positive(),
  fecha_inicio: z.string().min(1, "Indica la fecha de inicio."),
  fecha_termino: z.string().min(1, "Indica la fecha de término."),
  enfasis: z.string().trim().min(1, "Indica el énfasis del ciclo.").max(255),
  observaciones_inicio: z.string().trim().max(4000),
}).refine((value) => value.fecha_termino >= value.fecha_inicio, {
  path: ["fecha_termino"], message: "La fecha de término debe ser igual o posterior al inicio.",
});

export type CicloFormValues = z.infer<typeof cicloSchema>;
