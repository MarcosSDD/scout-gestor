import { z } from "zod";
import { dateInRange, todayInSantiago } from "../../../../shared/forms/dateUtils";

export const progresionSchema = z.object({
  beneficiario: z.number().int().positive(),
  fecha: z
    .string()
    .min(1, "Indica la fecha.")
    .refine((date) => dateInRange(date, undefined, todayInSantiago()), "La fecha no puede ser futura."),
  tipo: z.enum(["INICIO_CICLO", "DURANTE_CICLO", "FINAL_CICLO"]),
  texto: z.string().trim().min(1, "Describe el avance observado.").max(4000),
  areas: z
    .array(z.number().int().positive())
    .min(1, "Selecciona al menos un área."),
  confirmar_sin_ciclo: z.boolean().optional(),
});

export type ProgresionFormValues = z.output<typeof progresionSchema>;
