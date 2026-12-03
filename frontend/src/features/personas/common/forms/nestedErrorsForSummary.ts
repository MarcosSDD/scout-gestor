

export function nestedErrorsForSummary(
  errors: unknown,
  prefix = "",
): Array<{ name: string; message?: string }> {
  if (!errors || typeof errors !== "object")
    return [] as Array<{ name: string; message?: string }>;
  const value = errors as Record<string, unknown>;
  if (typeof value.message === "string")
    return [{ name: prefix, message: value.message }];
  return Object.entries(value).flatMap(([key, child]) =>
    nestedErrorsForSummary(child, prefix ? `${prefix}.${key}` : key),
  );
}
