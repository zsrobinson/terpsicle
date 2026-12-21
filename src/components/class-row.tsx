import { termLabel } from "~/core/catalog/terms";
import type { CourseCode, TermId } from "~/core/schema";

// A class you took, as a row says it: Home's "To review", Reviews' "Review
// your classes" and its thin page's "Your classes" are one design. Both lines
// go in the kit's `ListRow`: `ClassName` as its main line, `ClassFacts` as
// its `secondary`.

export interface TakenClass {
  course: CourseCode;
  termId: TermId;
  /** Who taught it; null where your plans don't say. */
  instructor: string | null;
  /** The course's title; null while it loads, or where the index has none. */
  title: string | null;
}

/**
 * A class's main line: who taught you and the course, whole (a long name
 * wraps, so the code is never cut); or the course and its title, where your
 * plans don't say who.
 */
export function ClassName({
  course,
  instructor,
  title,
}: Omit<TakenClass, "termId">) {
  if (instructor)
    return (
      <>
        <span data-private="" className="font-medium">
          {instructor}
        </span>{" "}
        <span className="text-muted">in</span>{" "}
        <span className="ident">{course}</span>
      </>
    );
  // One line, so a title that comes late moves nothing; set as every course
  // with its title is on Reviews (its search's results, "Most taken").
  return (
    <span className="flex min-w-0 items-baseline gap-2">
      <span className="ident shrink-0 font-medium">{course}</span>
      {title ? (
        <>
          {" "}
          <span className="truncate text-muted">{title}</span>
        </>
      ) : null}
    </span>
  );
}

/**
 * The line under it: when, then the course's title where the main line has
 * a name instead. The title comes last on its line, so when it arrives it
 * moves nothing, and when it's long it's what's cut. It shows only where the
 * line is wide enough for a useful amount of it (13.5rem: the term, then 16 or
 * so characters); cut to a word it says nothing, so there the line is the
 * term alone (Home's rows on a phone, beside "Review" and Dismiss).
 */
export function ClassFacts({
  termId,
  instructor,
  title,
  ask = false,
}: Omit<TakenClass, "course"> & {
  /** Asks who taught you, where your plans don't say. */
  ask?: boolean;
}) {
  return (
    <span className="@container block truncate">
      {termLabel(termId)}
      {!instructor && ask ? " · Who taught you?" : null}
      {instructor && title ? (
        <span className="@min-[13.5rem]:inline hidden"> · {title}</span>
      ) : null}
    </span>
  );
}
