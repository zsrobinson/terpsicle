import type { Day, IsoDate } from "../schema";
import { easternOffsetMinutes } from "../time/eastern";

// Calendar-date arithmetic for .ics export, on UTC-midnight timestamps so
// daylight saving never shifts a date.

const DAY_MS = 86_400_000;

export function parseIsoDate(date: IsoDate): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1);
}

export function formatIsoDate(ms: number): IsoDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return formatIsoDate(parseIsoDate(date) + days * DAY_MS);
}

const WEEKDAY: readonly Day[] = ["Su", "M", "Tu", "W", "Th", "F", "Sa"];

export function weekdayOf(date: IsoDate): Day {
  return WEEKDAY[new Date(parseIsoDate(date)).getUTCDay()] ?? "M";
}

/** Every date from `start` to `end`, inclusive. */
export function eachDate(start: IsoDate, end: IsoDate): IsoDate[] {
  const out: IsoDate[] = [];
  for (
    let t = parseIsoDate(start), last = parseIsoDate(end);
    t <= last;
    t += DAY_MS
  )
    out.push(formatIsoDate(t));
  return out;
}

/** A local America/New_York date and time as a UTC epoch millisecond. */
export function easternToUtc(date: IsoDate, minutes: number): number {
  return (
    parseIsoDate(date) +
    (minutes - easternOffsetMinutes(date, minutes)) * 60_000
  );
}
