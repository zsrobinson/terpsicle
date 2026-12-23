import { seasonTermOf } from "../catalog/terms";
import { addDays, formatIsoDate, weekdayOf } from "../ics/dates";
import type {
  CourseCode,
  Day,
  IsoDate,
  TermId,
  TodoFeedState,
  TodoFetchError,
  TodoItem,
} from "../schema";
import { formatShortDate, formatTime } from "../time";
import { easternOffsetMinutes } from "../time/eastern";
import { relativeWords, spanWords } from "../words";
import { isGoneError } from "./cadence";
import { matchFeedCourse, pickFeedCourse } from "./feed";

// How Todo's items read (docs/V3.md §3.9): their days, times and courses,
// and the words for ELMS's last sync. Pure: "now" and "today"
// are arguments, and dates are America/New_York's, like the feed's.

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** The New York wall clock at an instant: its date and minutes after midnight. */
export function newYorkClock(ms: number): { date: IsoDate; minutes: number } {
  for (const offset of [-300, -240]) {
    const local = ms + offset * MINUTE_MS;
    const date = formatIsoDate(local);
    const minutes = Math.floor(
      (((local % DAY_MS) + DAY_MS) % DAY_MS) / MINUTE_MS,
    );
    if (easternOffsetMinutes(date, minutes) === offset)
      return { date, minutes };
  }
  // The repeated hour after daylight time ends: read as standard time.
  const local = ms - 300 * MINUTE_MS;
  return {
    date: formatIsoDate(local),
    minutes: Math.floor((((local % DAY_MS) + DAY_MS) % DAY_MS) / MINUTE_MS),
  };
}

/**
 * "11:59pm" in New York, or "All day" for an item with only a date. With
 * `eastern` (a viewer whose clock isn't New York's), "11:59pm ET", so a
 * student away from campus doesn't read it as their own time.
 */
export function dueTimeLabel(
  item: Pick<TodoItem, "dueAt">,
  { eastern = false }: { eastern?: boolean } = {},
): string {
  if (item.dueAt === null) return "All day";
  const time = formatTime(newYorkClock(Date.parse(item.dueAt)).minutes);
  return eastern ? `${time} ET` : time;
}

const WEEKDAY_NAMES: Record<Day, string> = {
  M: "Monday",
  Tu: "Tuesday",
  W: "Wednesday",
  Th: "Thursday",
  F: "Friday",
  Sa: "Saturday",
  Su: "Sunday",
};

/** "Wednesday". */
export function weekdayName(date: IsoDate): string {
  return WEEKDAY_NAMES[weekdayOf(date)];
}

/** "Today", "Tomorrow", "Yesterday", or "Wednesday, Sep 30". */
export function dayLabel(date: IsoDate, today: IsoDate): string {
  if (date === today) return "Today";
  if (date === addDays(today, 1)) return "Tomorrow";
  if (date === addDays(today, -1)) return "Yesterday";
  return `${WEEKDAY_NAMES[weekdayOf(date)]}, ${formatShortDate(date)}`;
}

/** Words for when an item's due, in a list that isn't by day: "Friday, Oct 2 · 1pm", or "No date". */
export function dueWords(
  item: Pick<TodoItem, "dueAt" | "dueDate">,
  today: IsoDate,
  { eastern = false }: { eastern?: boolean } = {},
): string {
  if (item.dueDate === null) return NO_DATE;
  return `${dayLabel(item.dueDate, today)} · ${dueTimeLabel(item, { eastern })}`;
}

/** Where own tasks without a date go, at the bottom of the list. */
export const NO_DATE = "No date";

/**
 * Soonest first: by date, then time (all-day items first), then title.
 * Items with no date (own tasks) go last.
 */
export function compareItems(a: TodoItem, b: TodoItem): number {
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  const at = a.dueAt === null ? "" : a.dueAt;
  const bt = b.dueAt === null ? "" : b.dueAt;
  if (at !== bt) return at < bt ? -1 : 1;
  return a.title.localeCompare(b.title);
}

/** The course an item is filed and colored under, re-matched against the person's plans. */
export function itemCourse(
  item: Pick<TodoItem, "courseLabel" | "courseCode">,
  planCourses: ReadonlySet<CourseCode>,
): CourseCode | null {
  const codes = matchFeedCourse(item.courseLabel).map((c) => c.code);
  if (codes.length === 0) return item.courseCode;
  return pickFeedCourse(codes, planCourses);
}

/** Items with no course at all are grouped under this key. */
export const NO_COURSE_KEY = "Other";

/**
 * The course group an item is filed under: its code (re-matched against the
 * person's plans), else the ELMS course name, else "Other". Hiding a course
 * hides this key.
 */
export function courseKey(
  item: Pick<TodoItem, "courseLabel" | "courseCode">,
  planCourses: ReadonlySet<CourseCode>,
): string {
  return itemCourse(item, planCourses) ?? item.courseLabel ?? NO_COURSE_KEY;
}

/** Whether an item is in a course the person hid (`hidingKeys`). */
export function isHiddenItem(
  item: Pick<TodoItem, "courseLabel" | "courseCode">,
  hidden: ReadonlySet<string>,
  planCourses: ReadonlySet<CourseCode>,
): boolean {
  return hidingKeys(item, hidden, planCourses).length > 0;
}

/**
 * What the person hid that hides this item: its group's key, or any course
 * code it carries (a cross-listed item goes with either code, as the
 * server's "Due tomorrow" reads it).
 */
export function hidingKeys(
  item: Pick<TodoItem, "courseLabel" | "courseCode">,
  hidden: ReadonlySet<string>,
  planCourses: ReadonlySet<CourseCode>,
): string[] {
  if (hidden.size === 0) return [];
  const keys = new Set([
    courseKey(item, planCourses),
    ...(item.courseCode === null ? [] : [item.courseCode]),
    ...matchFeedCourse(item.courseLabel).map((c) => c.code),
  ]);
  return [...keys].filter((key) => hidden.has(key));
}

/**
 * How an item due today reads, from `nowMs`: "Due in 3 hours", "Due in 25
 * minutes", "Due now", or "Due 2 hours ago". Null for anything not due
 * today at a time (tomorrow, all day, no date), which keeps its clock time.
 * Both are counted down, never up, so it never says there's more time left
 * than there is. An event that's over keeps its clock time too.
 */
export function relativeDue(
  item: Pick<TodoItem, "kind" | "dueAt" | "dueDate">,
  nowMs: number,
  today: IsoDate,
): string | null {
  if (item.dueAt === null || item.dueDate !== today) return null;
  const diff = Date.parse(item.dueAt) - nowMs;
  if (Math.abs(diff) < MINUTE_MS) return "Due now";
  if (diff < 0 && item.kind === "event") return null;
  const words = spanWords(Math.abs(diff));
  return diff > 0 ? `Due in ${words}` : `Due ${words} ago`;
}

/**
 * Past its due time, or, due any time that day, past the day. Not in the
 * first minute past, which `relativeDue` calls "Due now". Never an event (a
 * lecture, an exam): once it's past, it's over (`isOver`). The caller leaves
 * out what's done.
 */
export function isOverdue(
  item: Pick<TodoItem, "kind" | "dueAt" | "dueDate">,
  nowMs: number,
  today: IsoDate,
): boolean {
  return item.kind !== "event" && isPast(item, nowMs, today);
}

/** An event whose time, or day, has passed: there's nothing left to do. */
export function isOver(
  item: Pick<TodoItem, "kind" | "dueAt" | "dueDate">,
  nowMs: number,
  today: IsoDate,
): boolean {
  return item.kind === "event" && isPast(item, nowMs, today);
}

function isPast(
  item: Pick<TodoItem, "dueAt" | "dueDate">,
  nowMs: number,
  today: IsoDate,
): boolean {
  if (item.dueAt !== null) return nowMs - Date.parse(item.dueAt) >= MINUTE_MS;
  return item.dueDate !== null && item.dueDate < today;
}

/**
 * The term a course's chat room is for: the one its next item is due in
 * (from today on, else the latest), by season, since Todo has no academic
 * calendars. Winter's few weeks count as the spring they lead into: an
 * ELMS course posting work in January is a spring course. A course of own
 * tasks with no dates is in today's term.
 */
export function courseChatTerm(
  items: readonly Pick<TodoItem, "dueDate">[],
  today: IsoDate,
): TermId | null {
  const dates = items
    .flatMap((i) => (i.dueDate === null ? [] : [i.dueDate]))
    .sort();
  const next =
    dates.find((date) => date >= today) ??
    dates.at(-1) ??
    (items.length > 0 ? today : null);
  if (next === null) return null;
  const term = seasonTermOf(next);
  return term.endsWith("12") ? `${Number(term.slice(0, 4)) + 1}01` : term;
}

/**
 * ELMS's last read counts as old after this, even with no failed try: the
 * cron reads a feed in use every 20 minutes, and opening Todo asks again
 * after ten, so two hours means something's stuck.
 */
export const TODO_FEED_OLD_MS = 2 * 60 * MINUTE_MS;

/** How ELMS's sync reads: the bar's line, the Sync popover, the connect page. */
export interface FeedWords {
  /**
   * When ELMS was last read: "ELMS synced 14 minutes ago", or "ELMS last
   * synced 3 hours ago" once that may be out of date; null before the
   * first read.
   */
  synced: string | null;
  /** What went wrong on the last try and what happens next; null when nothing did. */
  problem: string | null;
  /** What's on screen may be out of date: the last try failed, or the last read is old. */
  stale: boolean;
}

const KEEP_TRYING = "We'll keep trying.";

/** Why the last try failed, in words that say what to do (never the link). */
export function fetchProblemWords(code: TodoFetchError): string {
  switch (code) {
    case "timeout":
    case "network":
      return `ELMS didn't answer the last try. ${KEEP_TRYING}`;
    case "not-a-calendar":
    case "bad-redirect":
      return `ELMS didn't send your calendar on the last try. ${KEEP_TRYING} If it keeps happening, paste your link again.`;
    case "too-large":
      return "Your ELMS calendar has grown too big for us to read. Tell us with Feedback and we'll look into it.";
    case "key":
      return "We couldn't open your saved link. Paste it again.";
  }
  const status = Number(code.slice("http-".length));
  if (isGoneError(code))
    return "ELMS didn't recognize your link on the last try. If you reset it in ELMS, paste the new one.";
  if (status === 429) return `ELMS asked us to slow down. ${KEEP_TRYING}`;
  if (status >= 500) return `ELMS had trouble on the last try. ${KEEP_TRYING}`;
  return `ELMS answered with an error on the last try. ${KEEP_TRYING}`;
}

/**
 * When ELMS was last read, and how that went. The time stays in view when
 * a try fails, worded "last synced", so stale data is never silent.
 */
export function feedWords(feed: TodoFeedState | null, now: number): FeedWords {
  if (!feed) return { synced: null, problem: null, stale: false };
  if (feed.status === "broken")
    return {
      synced: null,
      problem: "ELMS stopped sharing your calendar. Paste a new link.",
      stale: true,
    };
  // The last try failed after the last success: the list may be stale.
  const failedLast =
    feed.lastError !== null &&
    feed.lastFetchAt !== null &&
    (feed.lastSuccessAt === null || feed.lastFetchAt > feed.lastSuccessAt);
  const old =
    feed.lastSuccessAt !== null &&
    now - Date.parse(feed.lastSuccessAt) > TODO_FEED_OLD_MS;
  const stale = failedLast || old;
  const synced =
    feed.lastSuccessAt === null
      ? null
      : `ELMS ${stale ? "last synced" : "synced"} ${relativeWords(feed.lastSuccessAt, now)}`;
  return {
    synced,
    problem:
      failedLast && feed.lastError !== null
        ? fetchProblemWords(feed.lastError)
        : null,
    stale,
  };
}

/** Opening `/todo` asks ELMS again when the last read is older than this (V3 §3.5). */
export const TODO_OPEN_REFRESH_MS = 10 * MINUTE_MS;
