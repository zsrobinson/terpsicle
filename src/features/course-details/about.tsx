import type { ReactNode } from "react";
import type { CourseCode } from "~/core/schema";
import { WithTooltip } from "~/ui/tooltip";
import type { DetailsCourse } from "./header";
import { genEdGroupWords, genEdLabel } from "./words";

// "More about this course", opened in place under the header facts: the
// catalog's words, as text. Prerequisites and the like are already above,
// so this is the rest. Shown, never enforced.

export function AboutMore({
  course,
  onOpenCourse,
}: {
  course: DetailsCourse;
  onOpenCourse: (code: CourseCode) => void;
}) {
  const rows: { label: string; value: ReactNode }[] = [];
  for (const note of course.otherNotes ?? [])
    rows.push({ label: note.label, value: note.text });
  if (course.genEds.length > 0)
    rows.push({
      label: "Gen-eds",
      value: course.genEds.map((group, i) => (
        <span key={genEdGroupWords(group)}>
          {i > 0 ? "; " : null}
          <span className="ident text-fg">{genEdGroupWords(group)}</span> ·{" "}
          {group.map((o) => genEdLabel(o.code)).join(" or ")}
        </span>
      )),
    });
  if (course.crossListings.length > 0)
    rows.push({
      label: "Also listed as",
      value: course.crossListings.map((code, i) => (
        <span key={code}>
          {i > 0 ? ", " : null}
          <WithTooltip label={`Open ${code}`}>
            <button
              type="button"
              onClick={() => onOpenCourse(code)}
              className="ident text-fg underline underline-offset-2 hover:text-muted"
            >
              {code}
            </button>
          </WithTooltip>
        </span>
      )),
    });
  if (course.gradingMethods && course.gradingMethods.length > 0)
    rows.push({ label: "Grading", value: course.gradingMethods.join(", ") });

  // The facts' own type: the description is the clamped text above, whole,
  // at the same size, leading, colour and place, and each row is a fact
  // like Prerequisite, its label inline (review round 14).
  return (
    <div className="space-y-1.5">
      {/* Undefined: what's open is the course index's entry, which keeps
          no description, so there's nothing to say about Testudo's. */}
      {course.description === undefined ? null : (
        <p className="text-muted">
          {course.description ?? "Testudo has no description for this course."}
        </p>
      )}
      {rows.map((r) => (
        <Fact key={r.label} label={r.label}>
          {r.value}
        </Fact>
      ))}
    </div>
  );
}

/**
 * "Prerequisite  Minimum grade of C- in …", whole: whether you can register
 * at all can turn on its last words ("…or must be in Engineering:
 * Computer"), so it's never cut short.
 */
export function Fact({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <p>
      <span className="font-medium text-fg">{label}</span>{" "}
      <span className="text-muted">{children}</span>
    </p>
  );
}
