export const asId = (raw?: string) => Number(raw) || 0;

export const summary = (
  errors: Record<string, { message?: string } | undefined>,
  global: string[],
) => [
  ...Object.entries(errors).flatMap(([name, value]) =>
    value?.message ? [{ name, message: value.message }] : [],
  ),
  ...global.map((message) => ({ message })),
];
