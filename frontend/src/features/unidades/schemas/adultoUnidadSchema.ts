import { z } from "zod";

import { positiveId } from "./common";

export const adultoUnidadSchema = z.object({
  unidad: positiveId,
  adulto: positiveId,
  rol: z.enum(["RESPONSABLE", "ASISTENTE", "COLABORADOR"]),
});

export type AdultoUnidadFormValues = z.output<typeof adultoUnidadSchema>;
