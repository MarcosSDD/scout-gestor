export const idFromParam = (value?: string) =>
  Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;

/** Only same-app destinations are accepted from the query string. */
export const safeReturnTo = (value: string | null) =>
  value && value.startsWith("/app/") ? value : null;

export const errorsForSummary = (
  errors: Record<string, unknown>,
  global: string[],
) => {
  const result: { name?: string; message?: string }[] = [];
  const visit = (value: unknown, path = "") => {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const record = value as Record<string, unknown>;
      if (typeof record.message === "string") {
        result.push({ name: path, message: record.message });
      } else {
        Object.entries(record).forEach(([key, child]) =>
          visit(child, path ? `${path}.${key}` : key),
        );
      }
    }
  };
  visit(errors);
  return [...result, ...global.map((message) => ({ message }))];
};
