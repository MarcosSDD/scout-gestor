import { useState } from "react";
import type { UseFormReturn } from "react-hook-form";

import { toApiError } from "../../../api/errors";
import { applyDrfErrors } from "../../../shared/forms/applyDrfErrors";

export function useServerErrors<T extends Record<string, unknown>>(
  form: UseFormReturn<T>,
  fields: readonly (keyof T & string)[],
) {
  const [errors, setErrors] = useState<string[]>([]);
  return {
    errors,
    handle(error: unknown) {
      const api = toApiError(error);
      setErrors(
        applyDrfErrors(api.error.details, form.setError, fields as never),
      );
    },
  };
}
