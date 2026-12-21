import type { Day, IsoDate, Minutes } from "../schema";

// "Today" for the person looking: their date and time on their own clock.
// Home's today and the scheduler's (the phone's day agenda) both read it,
// so they never disagree (review r10: a browser on UTC at Fri 00:45 had
// Home on Thursday, New York's date, and the agenda on Friday, the
// device's). Time comes in as an argument (core takes no `Date.now()`).

// Its own, not the .ics helpers': they load with Register, and the
// scheduler reads this from its first paint (scripts/check-bundle.ts).
const WEEKDAYS: readonly Day[] = ["Su", "M", "Tu", "W", "Th", "F", "Sa"];

/** 0 for Sunday: `date`'s day of the week, on no clock but its own. */
function weekdayIndex(date: IsoDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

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
  return { date, minutes, weekday: WEEKDAYS[weekdayIndex(date)] ?? "M" };
}

// Testudo's class times are all on campus's clock.
const CAMPUS_ZONE = "America/New_York";

const DAY_MS = 86_400_000;

/**
 * Campus's clock at `ms`, as minutes after `date`'s midnight: what a class's
 * start and end on `date` are compared with. Away from Eastern time the
 * person's date isn't always campus's, so this is under 0 while campus is
 * still on the day before and over 1440 once it's on the next: a phone in
 * Los Angeles at 9am has a 10am class two hours gone, not an hour off.
 */
export function campusMinutesOn(date: IsoDate, ms: number): Minutes {
  const campus = userClock(ms, CAMPUS_ZONE);
  const days =
    (Date.parse(`${campus.date}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) /
    DAY_MS;
  return Math.round(days) * 1440 + campus.minutes;
}
