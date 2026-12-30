/** ISO date (YYYY-MM-DD) in the visitor's own time zone. */
export function isoDate(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${String(date.getDate()).padStart(2, "0")}`;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Parse YYYY-MM-DD as a local date. Returns null for anything that is not a real day. */
export function parseIsoDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return isoDate(date) === value ? date : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-01-19" as "19 Jan 2027". Anything that is not a real day stays as it is. */
export function shortDate(value: string): string {
  const date = parseIsoDate(value);
  return date ? `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}` : value;
}

/** "2026-02" as "Feb 2026". */
export function shortMonth(value: string): string {
  return shortDate(`${value}-01`).replace(/^1 /, "");
}

/** "2026-02" as "February". */
export function monthName(value: string): string {
  return parseIsoDate(`${value}-01`)?.toLocaleDateString("en-GB", { month: "long" }) ?? value;
}

/** 4090 as "4,090". */
export function grouped(value: number): string {
  return value.toLocaleString("en-US");
}

export function longDate(value: string): string {
  const date = parseIsoDate(value);
  return date
    ? date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric" })
    : value;
}
