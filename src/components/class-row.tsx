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
  // One line, so a title that comes late moves nothing.
  return (
    <span className="block truncate">
      <span className="ident font-medium">{course}</span>
      {title ? <span className="text-muted"> {title}</span> : null}
    </span>
  );
}

/**
 * The line under it: when, then the course's title where the main line has
 * a name instead. The title comes last on its line, so when it arrives it
 * moves nothing, and when it's long it's what's cut.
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
  const last = instructor ? title : ask ? "Who taught you?" : null;
  return (
    <span className="block truncate">
      {termLabel(termId)}
      {last ? (
        <>
          {" · "}
          <span>{last}</span>
        </>
      ) : null}
    </span>
  );
}
