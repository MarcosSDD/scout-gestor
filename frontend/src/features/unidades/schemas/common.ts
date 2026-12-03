import { z } from "zod";

export const positiveId = z
  .number()
  .int()
  .positive("Selecciona una opción válida.");
