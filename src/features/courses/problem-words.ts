import { timesChanged } from "~/core/problems";
import type {
  CourseCode,
  Message,
  MessagePart,
  Problem,
  Severity,
  Subject,
} from "~/core/schema";
import { parseSectionKey, SEVERITY_ORDER } from "~/core/schema";
import { shortOnTime } from "~/core/travel/walk-words";
import type { Tone } from "~/lib/emphasis";

// A problem in a few words, from one course's point of view, for its row in the
// Courses tab: "Tight connection to ECON200", "Overlaps Lunch". Full and
// few-seat problems get no words: the row's seat words already say "Open 0" or
// "Open 3", in color.

const courseOf = (s: Subject | undefined): CourseCode | null => {
  if (!s) return null;
  if (s.kind === "course") return s.courseCode;
  if (s.kind === "section")
    return parseSectionKey(s.sectionKey)?.courseCode ?? null;
  return null;
};

const text = (t: string): MessagePart => ({ kind: "text", text: t });
const course = (courseCode: CourseCode): MessagePart => ({
  kind: "course",
  courseCode,
});

const short = (direction: "before" | "after", code: CourseCode): Message => {
  const [words, courseCode] = shortOnTime(direction, code);
  return [text(words), course(courseCode)];
};

export interface RowPhrase {
  words: Message;
  severity: Severity;
  kind: Problem["kind"];
}

/**
 * What a course's row says about its problems, each thing once: two walks of
 * different lengths to the same class are two problems, and only Problems
 * tells them apart. A full section says nothing here: its seat words do.
 */
export function rowPhrases(
  problems: readonly Problem[],
  courseCode: CourseCode,
): RowPhrase[] {
  const said = new Map<string, RowPhrase>();
  for (const problem of problems) {
    const words = problemWords(problem, courseCode);
    const key = JSON.stringify(words);
    if (words && !said.has(key))
      said.set(key, {
        words,
        severity: problem.severity,
        kind: problem.kind,
      });
  }
  return [...said.values()];
}

/** The words for `problem` on `courseCode`'s row, or null for none. */
export function problemWords(
  problem: Problem,
  courseCode: CourseCode,
): Message | null {
  const [first, second, third] = problem.subjects;
  switch (problem.kind) {
    case "not-enough-time":
    case "tight-connection": {
      // Subjects: the connection, then the section it goes to, then from.
      const to = courseOf(second);
      const from = courseOf(third);
      const tight = problem.kind === "tight-connection";
      if (from === courseCode && to && to !== courseCode)
        return tight
          ? [text("Tight connection to "), course(to)]
          : short("before", to);
      if (to === courseCode && from && from !== courseCode)
        return tight
          ? [text("Tight connection from "), course(from)]
          : short("after", from);
      return [text(tight ? "Tight connection" : "Not enough time")];
    }
    case "overlap": {
      const other = [first, second].find(
        (s) => s !== undefined && courseOf(s) !== courseCode,
      );
      if (other?.kind === "block") {
        const block = problem.title.find(
          (p) => p.kind === "block" && p.blockId === other.blockId,
        );
        return [text("Overlaps "), block ?? text("a block")];
      }
      const otherCourse = courseOf(other);
      return otherCourse
        ? [text("Overlaps "), course(otherCourse)]
        : [text("Overlaps another class")];
    }
    case "restricted":
      return [text("Restricted")];
    case "cancelled":
      return [text("Cancelled")];
    case "changed":
      return [text(timesChanged(problem) ? "Times changed" : "Changed")];
    case "full":
    case "few-seats":
    case "no-set-times":
    case "instructor-tba":
    case "watching":
      return null;
  }
}

/**
 * A problem's words take its severity's color, as the top bar and Problems
 * do: "Not enough time after ENGL393" is an error, so red, not amber.
 */
export function severityTone(severity: Severity): Tone {
  return severity === "error"
    ? "error"
    : severity === "warning"
      ? "warn"
      : "muted";
}

/** The most severe of a row's problems, for the line that holds their words. */
export function mostSevere(
  problems: readonly Pick<Problem, "severity">[],
): Severity | null {
  return (
    SEVERITY_ORDER.find((s) => problems.some((p) => p.severity === s)) ?? null
  );
}
