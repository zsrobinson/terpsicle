// What Chat reads from the published catalog (R2 `DATA`, through
// ../published): the term, the course (whose rooms `roomsForCourse`
// derives), the academic calendar (for retention) and Chat's term. Rooms are
// never listed from storage (V2.md §8.3).
import {
  chatTerm,
  isFallOrSpring,
  termTagCandidates,
} from "~/core/catalog/term-tag";
import { type RoomTree, roomsForCourse } from "~/core/chat";
import {
  type AcademicCalendar,
  type Course,
  type CourseCode,
  type IsoDate,
  TERMS_KEY,
  type Term,
  type TermId,
  TermsFileSchema,
} from "~/core/schema";
import {
  findCourse,
  findTerm,
  memoJson,
  readCalendar,
  readPublished,
} from "../published";

export interface ChatCourse {
  term: Term;
  course: Course;
  tree: RoomTree;
  /** Null when there's no calendar file for the term yet. */
  calendar: AcademicCalendar | null;
}

/** What retention reads: the term and its academic calendar. */
export async function loadTermDates(
  bucket: R2Bucket,
  termId: TermId,
): Promise<{ term: Term | null; calendar: AcademicCalendar | null }> {
  const [term, calendar] = await Promise.all([
    findTerm(bucket, termId),
    readCalendar(bucket, termId),
  ]);
  return { term, calendar };
}

/** Everything a course's chat needs from the catalog, or null when it has no course. */
export async function loadChatCourse(
  bucket: R2Bucket,
  termId: TermId,
  courseCode: CourseCode,
): Promise<ChatCourse | null> {
  const [{ term, calendar }, course] = await Promise.all([
    loadTermDates(bucket, termId),
    findCourse(bucket, termId, courseCode),
  ]);
  if (!term || !course) return null;
  return { term, course, tree: roomsForCourse(termId, course), calendar };
}

/**
 * Chat's term at `now`, as the chat list works it out: the listed term in
 * session in College Park, or between terms the next to start, a winter or
 * summer only for someone with a class in it. `classesIn` reads that from
 * the person's synced plans, for the listed terms that are a winter or a
 * summer (none are read when there are none). Joining another term's chat
 * is refused (owner, 2026-09-29), and a Chat link, which names no term,
 * means this one.
 */
export async function loadChatTerm(
  bucket: R2Bucket,
  now: Date,
  classesIn: (
    termIds: readonly TermId[],
  ) => Promise<(termId: TermId) => boolean>,
): Promise<TermId | null> {
  const today: IsoDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
  }).format(now);
  const read = memoJson(bucket);
  const terms = await readPublished(read, TERMS_KEY, TermsFileSchema);
  const listed = terms?.terms ?? [];
  const seasonal = listed.map((t) => t.id).filter((id) => !isFallOrSpring(id));
  const [calendars, taking] = await Promise.all([
    Promise.all(
      termTagCandidates(today)
        .filter((id) => listed.some((t) => t.id === id))
        .map((id) => readCalendar(read, id)),
    ),
    seasonal.length > 0 ? classesIn(seasonal) : () => false,
  ]);
  return chatTerm(
    today,
    listed,
    calendars.filter((c) => c !== null),
    taking,
  );
}

/** For a caller with no person: only the fall or spring term counts. */
export const NO_CLASSES =
  async (): Promise<(termId: TermId) => boolean> => () =>
    false;
