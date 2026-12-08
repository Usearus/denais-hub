// Days are written "2026-12-07", in the device's own time zone.
const at = (day: string) => new Date(`${day}T12:00`);

export function dayOf(date: Date) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

export function addDays(day: string, count: number) {
  const date = at(day);
  date.setDate(date.getDate() + count);
  return dayOf(date);
}

/** The Monday of that week. */
export const weekStart = (day: string) => addDays(day, -((at(day).getDay() + 6) % 7));

/** The 1st of that month, or of the one `later` months after it. */
export function monthStart(day: string, later = 0) {
  const date = at(day);
  date.setDate(1);
  date.setMonth(date.getMonth() + later);
  return dayOf(date);
}

export const formatDay = (day: string, options: Intl.DateTimeFormatOptions) => at(day).toLocaleDateString("en-US", options);
export const longDay = (day: string) => formatDay(day, { weekday: "long", month: "long", day: "numeric" });
