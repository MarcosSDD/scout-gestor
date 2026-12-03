import { z } from "zod";

import { positiveId } from "./common";

export const subgrupoSchema = z.object({
  unidad: positiveId,
  nombre: z.string().trim().min(1, "Indica el nombre.").max(100),
  lider_juvenil: z.number().int().positive().nullable(),
});

export type SubgrupoFormValues = z.output<typeof subgrupoSchema>;
