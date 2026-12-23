import type {
  ChatUnreadRoom,
  CourseCode,
  DeptCode,
  Plan,
  RoomId,
  SeatWatch,
  TermId,
} from "../schema";
import { sectionKey } from "../schema";
import type { FourYearDoc } from "../schema/four-year";
import { type SeatsMap, seatCounts } from "../seats/seats";
import { campusDate } from "../time/format";
import { campusTimeWords, relativeWords } from "../words/relative";

const DAY_MS = 86_400_000;

// The small facts Home shows from each product (docs/V3.md §1.5), one
// line or a few rows each. Pure: the page reads the data and the clock.

/** One course's unread messages across your rooms in it. */
export type UnreadCourse = {
  readonly courseCode: CourseCode;
  readonly unread: number;
  /** The room to open: the one with the newest message. */
  readonly room: RoomId;
  readonly lastMessageAt: string;
};

/**
 * Your rooms with unread messages, a course at a time, newest message
 * first. Muted rooms don't count: muting says you'll look when you want to.
 */
export function unreadByCourse(
  rooms: readonly ChatUnreadRoom[],
): UnreadCourse[] {
  const byCourse = new Map<CourseCode, UnreadCourse>();
  for (const r of rooms) {
    if (r.muted || r.unread <= 0) continue;
    const had = byCourse.get(r.courseCode);
    const newer = !had || r.lastMessageAt > had.lastMessageAt;
    byCourse.set(r.courseCode, {
      courseCode: r.courseCode,
      unread: (had?.unread ?? 0) + r.unread,
      room: newer ? r.room : (had?.room ?? r.room),
      lastMessageAt: newer ? r.lastMessageAt : (had?.lastMessageAt ?? ""),
    });
  }
  return [...byCourse.values()].sort(
    (a, b) =>
      b.lastMessageAt.localeCompare(a.lastMessageAt) ||
      a.courseCode.localeCompare(b.courseCode),
  );
}

/** A watched section with seats open now. */
export type OpenWatch = {
  readonly termId: TermId;
  readonly courseCode: CourseCode;
  readonly sectionCode: string;
  readonly open: number;
};

/** Your seat watches in `termId` whose sections have a seat open in `seats`. */
export function openWatches(
  watches: readonly SeatWatch[],
  termId: TermId,
  seats: SeatsMap | null,
): OpenWatch[] {
  const out: OpenWatch[] = [];
  for (const w of watches) {
    if (w.termId !== termId) continue;
    const open = seatCounts(seats, w.sectionKey)?.open ?? 0;
    if (open <= 0) continue;
    const at = w.sectionKey.indexOf("-");
    out.push({
      termId,
      courseCode: w.sectionKey.slice(0, at),
      sectionCode: w.sectionKey.slice(at + 1),
      open,
    });
  }
  return out.sort(
    (a, b) =>
      a.courseCode.localeCompare(b.courseCode) ||
      a.sectionCode.localeCompare(b.sectionCode),
  );
}

/** "1 seat open", "3 seats open". */
export function seatsOpenWords(open: number): string {
  return `${open} ${open === 1 ? "seat" : "seats"} open`;
}

/**
 * How much is on a plan: "4 courses", "2 bookmarked" with nothing but
 * bookmarks, or "No courses yet". The courses are the ones its credits count:
 * with the bookmarked ones in, two schedules of five read as 7 and 5.
 */
export function courseCountWords(plan: Pick<Plan, "courses">): string {
  const n = plan.courses.filter((c) => c.sectionCode !== null).length;
  if (n > 0) return `${n} ${n === 1 ? "course" : "courses"}`;
  return plan.courses.length > 0
    ? `${plan.courses.length} bookmarked`
    : "No courses yet";
}

/**
 * A plan in a few words: "4 courses · 15 credits · 2 registered", or only
 * `courseCountWords` with no course placed. The credits are the scheduler's (`creditsLabel`), once the catalog says them;
 * registered counts the sections you ticked in Register.
 */
export function planLine(
  plan: Pick<Plan, "courses" | "registered">,
  credits: string | null = null,
): string {
  const words = courseCountWords(plan);
  if (!plan.courses.some((c) => c.sectionCode !== null)) return words;
  const parts = [words];
  if (credits) parts.push(credits);
  // A mark for a section you've since switched away from is still in the plan
  // (docs/DATA.md §5), and isn't one of its sections.
  const placed = new Set(
    plan.courses.map(
      (c) => c.sectionCode && sectionKey(c.courseCode, c.sectionCode),
    ),
  );
  const registered = plan.registered?.filter((k) => placed.has(k)).length ?? 0;
  if (registered > 0) parts.push(`${registered} registered`);
  return parts.join(" · ");
}

/** Sorted and without repeats: one list, one query key. */
function deptsOf(codes: Iterable<CourseCode | null | undefined>): DeptCode[] {
  const depts = new Set<DeptCode>();
  for (const code of codes) if (code) depts.add(code.slice(0, 4));
  return [...depts].sort();
}

/** The catalog departments a plan's courses come from: what its problems read. */
export function planDepts(plan: Pick<Plan, "courses">): DeptCode[] {
  return deptsOf(plan.courses.map((c) => c.courseCode));
}

/**
 * The course index departments a four-year plan's credits and GenEds
 * read: its courses', and what each course or credit counts as.
 */
export function fourYearDepts(doc: Pick<FourYearDoc, "entries">): DeptCode[] {
  return deptsOf(
    doc.entries.flatMap((entry) =>
      entry.kind === "course"
        ? [entry.code, entry.details?.countsAs]
        : entry.kind === "credit"
          ? [entry.countsAs]
          : [],
    ),
  );
}

/**
 * When a fact last came, offline: "as of 2:30 PM" today, then only its day,
 * "as of yesterday" or "as of 3 days ago". Short, so it fits beside what it
 * dates on a phone.
 */
export function asOfWords(then: string | number, now: number): string {
  const at = new Date(then);
  const today = campusDate(new Date(now).toISOString());
  if (campusDate(at.toISOString()) === today)
    return `as of ${campusTimeWords(at, now)}`;
  // Last night is "yesterday", not "14 hours ago".
  return now - at.getTime() < DAY_MS
    ? "as of yesterday"
    : `as of ${relativeWords(at, now)}`;
}
