import { addDays, weekdayOf } from "../ics/dates";
import type { CourseCode, Day, IsoDate, TodoItem } from "../schema";
import { formatShortDate } from "../time";

// Todo's week (docs/V3.md §3.9): its dates, and the weeks before and after,
// starting Monday, so a Sunday-night deadline ends its week. Home's week takes
// the start as an argument. Pure: dates are New York's.

/** The day a week starts on. Todo's weeks start on Monday. */
export type WeekStart = "monday" | "sunday";

export const DEFAULT_WEEK_START: WeekStart = "monday";

const ORDER: Record<WeekStart, readonly Day[]> = {
  monday: ["M", "Tu", "W", "Th", "F", "Sa", "Su"],
  sunday: ["Su", "M", "Tu", "W", "Th", "F", "Sa"],
};

const SHORT: Record<Day, string> = {
  M: "Mon",
  Tu: "Tue",
  W: "Wed",
  Th: "Thu",
  F: "Fri",
  Sa: "Sat",
  Su: "Sun",
};

/** The first day of the week `date` is in: its Monday, unless asked. */
export function weekStartOf(
  date: IsoDate,
  start: WeekStart = DEFAULT_WEEK_START,
): IsoDate {
  return addDays(date, -ORDER[start].indexOf(weekdayOf(date)));
}

/** Seven dates from a week's first day. */
export function weekDates(first: IsoDate): IsoDate[] {
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/**
 * The month `date` is in as a picker draws it: six whole weeks from the
 * Monday on or before the 1st, so every month is the same height.
 */
export function monthDates(date: IsoDate): IsoDate[] {
  const first = weekStartOf(`${date.slice(0, 7)}-01`);
  return Array.from({ length: 42 }, (_, i) => addDays(first, i));
}

/** The same day `by` months on, or that month's last: Jan 31 goes to Feb 28. */
export function shiftMonth(date: IsoDate, by: number): IsoDate {
  const year = Number(date.slice(0, 4));
  const month = Number(date.slice(5, 7)) - 1 + by;
  const last = new Date(Date.UTC(year, month + 1, 0));
  const day = Math.min(Number(date.slice(8)), last.getUTCDate());
  return `${last.toISOString().slice(0, 8)}${String(day).padStart(2, "0")}`;
}

/** "Mon". */
export function weekdayShort(date: IsoDate): string {
  return SHORT[weekdayOf(date)];
}

/** Where Back and Ahead go: the Monday a week before or after. */
export function shiftWeek(anchor: IsoDate, by: -1 | 1): IsoDate {
  return addDays(weekStartOf(anchor), by * 7);
}

/** Whether `anchor` is in today's week, where Today has nothing to do. */
export function isThisWeek(anchor: IsoDate, today: IsoDate): boolean {
  return weekStartOf(anchor) === weekStartOf(today);
}

/**
 * The first date whose missed work still shows as overdue: this week's, or on
 * its first day the day before, so Sunday night's isn't gone at midnight. Not
 * further back: someone who never checks things off would see little else.
 */
export function lateSince(
  today: IsoDate,
  start: WeekStart = DEFAULT_WEEK_START,
): IsoDate {
  const first = weekStartOf(today, start);
  return first === today ? addDays(today, -1) : first;
}

/** "Sep 28 – Oct 4", with the year when it isn't this one's. */
export function weekTitle(first: IsoDate, today: IsoDate): string {
  const last = addDays(first, 6);
  const span = `${formatShortDate(first)} – ${formatShortDate(last)}`;
  return last.slice(0, 4) === today.slice(0, 4)
    ? span
    : `${span}, ${last.slice(0, 4)}`;
}

/**
 * The week's dates in fewer letters, for a phone's bar where the whole range
 * doesn't fit beside Back, Today and Ahead: "Dec 14–20", "Nov 30–Dec 6" across
 * a month, the year as `weekTitle` adds it. Never cut with "…" instead.
 */
export function weekTitleShort(first: IsoDate, today: IsoDate): string {
  const last = addDays(first, 6);
  const day = (date: IsoDate) => Number(date.slice(8, 10));
  const span =
    first.slice(0, 7) === last.slice(0, 7)
      ? `${formatShortDate(first)}\u2013${day(last)}`
      : `${formatShortDate(first)}\u2013${formatShortDate(last)}`;
  return last.slice(0, 4) === today.slice(0, 4)
    ? span
    : `${span}, ${last.slice(0, 4)}`;
}

/** "Mon, Sep 28". */
export function shortDayLabel(date: IsoDate): string {
  return `${SHORT[weekdayOf(date)]}, ${formatShortDate(date)}`;
}

/** Done and all, of what's due in a run of days. */
export interface Progress {
  done: number;
  total: number;
}

/** One course's week: what's due in it, and how much of that is done. */
export interface CourseWeek extends Progress {
  /** The course code, the ELMS course name, or "Other". */
  key: string;
  code: CourseCode | null;
  /** The ELMS course name, when the feed gave one. */
  label: string | null;
}

/**
 * Each course's week from `first` (a Monday) to the Sunday after: what's
 * due and how much of it is done. Courses with anything due that week, by
 * code; items with no course last. Todo's sidebar draws a bar for each.
 */
export function courseWeek(
  items: readonly TodoItem[],
  done: ReadonlySet<string>,
  first: IsoDate,
  course: (item: TodoItem) => {
    key: string;
    code: CourseCode | null;
    label: string | null;
  },
): CourseWeek[] {
  const last = addDays(first, 6);
  const out = new Map<string, CourseWeek>();
  for (const item of items) {
    if (item.dueDate === null) continue;
    if (item.dueDate < first || item.dueDate > last) continue;
    const { key, code, label } = course(item);
    let row = out.get(key);
    if (!row) {
      row = { key, code, label, done: 0, total: 0 };
      out.set(key, row);
    }
    row.total += 1;
    if (done.has(item.uid)) row.done += 1;
  }
  const rank = (r: CourseWeek) => (r.code !== null ? 0 : r.label ? 1 : 2);
  return [...out.values()].sort(
    (a, b) => rank(a) - rank(b) || a.key.localeCompare(b.key),
  );
}

/**
 * Whether checking `item` off finishes its course's week from `first` (a
 * Monday): it's due that week, it isn't done, and it's the last of its
 * course's `row` that isn't. Todo ticks on that tap, as the course's bar
 * fills. A hidden course has no row, so nothing in it finishes.
 */
export function finishesCourseWeek(
  item: TodoItem,
  done: ReadonlySet<string>,
  first: IsoDate,
  row: Progress | undefined,
): boolean {
  if (row === undefined || done.has(item.uid) || item.dueDate === null)
    return false;
  if (item.dueDate < first || item.dueDate > addDays(first, 6)) return false;
  return row.total - row.done === 1;
}

/** The week's done and due across the courses given. */
export function totalOf(rows: readonly Progress[]): Progress {
  let done = 0;
  let total = 0;
  for (const row of rows) {
    done += row.done;
    total += row.total;
  }
  return { done, total };
}
