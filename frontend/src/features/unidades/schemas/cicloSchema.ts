import { z } from "zod";
import { dateInRange, maxDateTwoYearsFromToday } from "../../../shared/forms/dateUtils";

export const cicloSchema = z.object({
  unidad: z.number().int().positive(),
  fecha_inicio: z.string().min(1, "Indica la fecha de inicio.").refine(
    (date) => dateInRange(date, undefined, maxDateTwoYearsFromToday()),
    "La fecha no puede superar los próximos dos años.",
  ),
  fecha_termino: z.string().min(1, "Indica la fecha de término.").refine(
    (date) => dateInRange(date, undefined, maxDateTwoYearsFromToday()),
    "La fecha no puede superar los próximos dos años.",
  ),
  enfasis: z.string().trim().min(1, "Indica el énfasis del ciclo.").max(255),
  observaciones_inicio: z.string().trim().max(4000),
}).refine((value) => value.fecha_termino >= value.fecha_inicio, {
  path: ["fecha_termino"], message: "La fecha de término debe ser igual o posterior al inicio.",
});

export type CicloFormValues = z.infer<typeof cicloSchema>;
