import { z } from "zod";

import { positiveId } from "./common";

export const miembroSchema = z.object({
  subgrupo: positiveId,
  beneficiario: positiveId,
});

export const reasignacionSchema = z.object({ subgrupo: positiveId });

export type MiembroFormValues = z.output<typeof miembroSchema>;
export type ReasignacionFormValues = z.output<typeof reasignacionSchema>;
