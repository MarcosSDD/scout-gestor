const SANTIAGO_TIME_ZONE = "America/Santiago";

function partsInSantiago(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: SANTIAGO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(
    parts.filter(({ type }) => type !== "literal").map(({ type, value }) => [type, value]),
  ) as Record<"year" | "month" | "day", string>;
}

/** ISO calendar date for the application's authoritative timezone. */
export function todayInSantiago() {
  const { year, month, day } = partsInSantiago();
  return `${year}-${month}-${day}`;
}

export function addCalendarYears(date: string, years: number) {
  const [year, month, day] = date.split("-").map(Number);
  const result = new Date(Date.UTC(year + years, month - 1, day));
  // Feb 29 naturally becomes Mar 1 with Date. The date picker needs the
  // equivalent calendar anniversary instead: Feb 28 in a non-leap year.
  if (result.getUTCMonth() !== month - 1) result.setUTCDate(0);
  return result.toISOString().slice(0, 10);
}

export const maxDateTwoYearsFromToday = () =>
  addCalendarYears(todayInSantiago(), 2);

export const adultBirthDateMax = () => addCalendarYears(todayInSantiago(), -18);

export function isIsoCalendarDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function dateInRange(value: string, min?: string, max?: string) {
  return isIsoCalendarDate(value) && (!min || value >= min) && (!max || value <= max);
}
