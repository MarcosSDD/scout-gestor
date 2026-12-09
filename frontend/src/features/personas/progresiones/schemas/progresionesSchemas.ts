import { z } from "zod";

const today = () => new Date().toISOString().slice(0, 10);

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
  confirmar_sin_ciclo: z.boolean().optional(),
});

export type ProgresionFormValues = z.output<typeof progresionSchema>;
