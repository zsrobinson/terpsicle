import { PROBLEM_ICON } from "~/components/problem-icons";
import type { FitLabel } from "~/core/schema";
import { TONE_TEXT } from "~/lib/emphasis";
import { fitTone, fitWords } from "./words";

/** What's in the way of a section: nothing to say of one that fits. */
export function isFitProblem(label: FitLabel | null): label is FitLabel {
  return label?.kind === "overlaps" || label?.kind === "not-enough-time";
}

/**
 * What's in the way, as a course's row in Courses and Problems say it: the
 * problem's own icon, in its severity's color, then the words. On a
 * section's row in course details, and a one-section course's in Search.
 */
export function FitProblem({ label }: { label: FitLabel }) {
  const Icon =
    PROBLEM_ICON[
      label.kind === "not-enough-time" ? "not-enough-time" : "overlap"
    ];
  return (
    <span data-fit-problem={label.kind} className={TONE_TEXT[fitTone(label)]}>
      <Icon
        aria-hidden="true"
        className="mr-1 inline-block size-3 align-[-2px]"
      />
      {fitWords(label)}
    </span>
  );
}
