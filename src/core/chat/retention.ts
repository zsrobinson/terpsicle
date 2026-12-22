import { addDays, easternToUtc } from "../ics/dates";
import type { AcademicCalendar, IsoDate, Term } from "../schema";

// How long a course's chat lives (V2.md §8.4): rooms turn read-only 10 days
// after the term's last day of classes, and everything is deleted 60 days
// after that. There's no export at launch.

/** Days after the last day of classes that rooms stay writable. */
export const CHAT_WRITABLE_DAYS_AFTER_CLASSES = 10;
/** Days a read-only course's chat is kept before it's deleted. */
export const CHAT_READABLE_DAYS = 60;

const DAY_MS = 86_400_000;

export type ChatRetention = {
  /** Epoch ms when rooms turn read-only. */
  readonly readOnlyAt: number;
  /** Epoch ms when the object's storage and the course's D1 rows are deleted. */
  readonly deleteAt: number;
};

/**
 * The day rooms turn read-only, at midnight starting it in College Park:
 * the 11th after the last day of classes, from the published calendar.
 */
function readOnlyDay(calendar: AcademicCalendar | null): IsoDate | null {
  return calendar?.status === "published"
    ? addDays(calendar.classesEnd, CHAT_WRITABLE_DAYS_AFTER_CLASSES + 1)
    : null;
}

/**
 * When a course's chat turns read-only and is deleted: from the published
 * calendar (midnight in College Park after the 10th day past the last day
 * of classes), or, when the calendar isn't published, from `now` once
 * Testudo has dropped the term (archived). Null while neither is known yet;
 * the object asks again later.
 */
export function chatRetention(
  calendar: AcademicCalendar | null,
  term: Term | null,
  now: number,
): ChatRetention | null {
  const day = readOnlyDay(calendar);
  let readOnlyAt: number | null = null;
  if (day !== null) readOnlyAt = easternToUtc(day, 0);
  else if (term?.status === "archived") readOnlyAt = now;
  if (readOnlyAt === null) return null;
  return { readOnlyAt, deleteAt: readOnlyAt + CHAT_READABLE_DAYS * DAY_MS };
}

/**
 * Whether a term's rooms still take messages on `today`, College Park's
 * date: the same rule as `chatRetention`, by the day, so Chat's term
 * (`chatTerm`) moves on the moment the object turns its rooms read-only.
 */
export function chatWritableOn(
  today: IsoDate,
  calendar: AcademicCalendar | null,
  term: Pick<Term, "status"> | null,
): boolean {
  const day = readOnlyDay(calendar);
  if (day !== null) return today < day;
  return term?.status !== "archived";
}
