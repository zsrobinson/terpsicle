import { weekdayOf } from "../ics/dates";
import type { Day, IsoDate, Minutes } from "../schema";

// "Today" for the person looking: their date and time on their own clock.
// Home's today and the scheduler's (the phone's day agenda) both read it,
// so they never disagree (review r10: a browser on UTC at Fri 00:45 had
// Home on Thursday, New York's date, and the agenda on Friday, the
// device's). Time comes in as an argument (core takes no `Date.now()`).

export interface UserClock {
  date: IsoDate;
  /** Minutes after midnight. */
  minutes: Minutes;
  weekday: Day;
}

const formats = new Map<string, Intl.DateTimeFormat>();

function formatIn(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? "";
  let format = formats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formats.set(key, format);
  }
  return format;
}

/**
 * The wall clock at `ms` in `timeZone`; without one, this device's own
 * zone, the person's local time.
 */
export function userClock(ms: number, timeZone?: string): UserClock {
  const parts: Record<string, string> = {};
  for (const p of formatIn(timeZone).formatToParts(ms)) parts[p.type] = p.value;
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const minutes = Number(parts.hour) * 60 + Number(parts.minute);
  return { date, minutes, weekday: weekdayOf(date) };
}
