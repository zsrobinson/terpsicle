import { noMatchesMessage, wildcardFromId, wildcardNoun } from "~/core/catalog";
import type { SectionDifference } from "~/core/generate/describe";
import type { CourseCode, Day, PlanStats, WildcardReport } from "~/core/schema";
import { DAY_SHORT_NAMES, formatTime } from "~/core/time";
import { countWords } from "~/core/words";

// Plain-words summaries of a generated plan (SPEC §3.13).

export { optionLabel } from "~/state/generate-run-store";

/** "Fri off", "Tue, Thu off", or "5 days" when no weekday is free. */
export function freeDaysLabel(free: readonly Day[], stats: PlanStats): string {
  if (free.length === 0) return countWords(stats.daysOnCampus, "day");
  return `${free.map((d) => DAY_SHORT_NAMES[d]).join(", ")} off`;
}

/** "9am–3:15pm", the week's earliest start to its latest end. */
export function spanLabel(stats: PlanStats): string {
  if (stats.firstClass === null || stats.lastClass === null)
    return "No set times";
  return `${formatTime(stats.firstClass)}–${formatTime(stats.lastClass)}`;
}

/** "ENGL101 9020 MF 11am", "ENGL101 9009 Tu 12:30pm, Th online" */
export function differenceLabel(d: SectionDifference): string {
  return `${d.courseCode} ${d.sectionCode} ${differenceWhen(d)}`;
}

/** The when of a difference, set apart from its codes: "Tu 12:30pm, Th online". */
export function differenceWhen(d: SectionDifference): string {
  const at = d.start === null ? "" : ` ${formatTime(d.start)}`;
  return d.start === null
    ? "online"
    : d.days && d.onlineDays
      ? `${d.days}${at}, ${d.onlineDays} online`
      : d.onlineDays
        ? `${d.onlineDays}${at} online`
        : `${d.days}${at}`;
}

/** A difference as a row leads with it: no section number, which says nothing. */
export type LeadDifference = { courseCode: string; when: string };

/**
 * The difference a row leads with when an earlier row (`like`) has the same
 * days and hours: one course and when it meets now, and where an earlier row
 * has led with those same words, two courses and their start times. `used`
 * is what the rows before it led with, and takes this one's words.
 */
export function leadDifferences(
  differences: readonly SectionDifference[],
  like: readonly SectionDifference[],
  used: Set<string>,
): LeadDifference[] {
  const before = new Map(like.map((d) => [d.courseCode, differenceWhen(d)]));
  const moved = differences
    // Another section at the same time isn't what sets the week apart.
    .filter((d) => before.get(d.courseCode) !== differenceWhen(d))
    // One with a time says more than one online.
    .sort((a, b) => Number(a.start === null) - Number(b.start === null));
  const one = moved.map((d) => [
    { courseCode: d.courseCode, when: differenceWhen(d) },
  ]);
  const two = moved.flatMap((a, i) =>
    moved.slice(i + 1).map((b) =>
      [a, b].map((d) => ({
        courseCode: d.courseCode,
        when: d.start === null ? "online" : formatTime(d.start),
      })),
    ),
  );
  const pick =
    [...one, ...two].find((lead) => !used.has(leadWords(lead))) ?? one[0] ?? [];
  used.add(leadWords(pick));
  return pick;
}

/** "ENGL101 Tu 12:30pm", "ENGL101 12:30pm · CMSC330 3:30pm". */
export function leadWords(lead: readonly LeadDifference[]): string {
  return lead.map((d) => `${d.courseCode} ${d.when}`).join(" · ");
}

/**
 * What a wildcard had to choose from, when that needs saying: nothing
 * matched, nothing fit, or the cap left some out. null when it's plain.
 */
export function wildcardNote(
  report: WildcardReport,
  termName: string,
): string | null {
  const wildcard = wildcardFromId(report.wildcard);
  if (!wildcard) return null;
  if (report.matched === 0) return noMatchesMessage(wildcard, termName);
  if (report.fit === 0)
    return report.matched === 1
      ? `The one ${wildcardNoun(wildcard, 1)} doesn't fit your filters and required courses.`
      : `None of the ${report.matched} ${wildcardNoun(wildcard)} fits your filters and required courses.`;
  if (report.tried < report.fit)
    return `Tried the ${report.tried} most promising of ${report.fit} ${wildcardNoun(wildcard)}. Add filters to narrow them down.`;
  return null;
}

/** An optional wildcard no plan could include: "No CMSC 400-level course fits with the rest of your courses." */
export function unfitWildcardNote(report: WildcardReport): string | null {
  const wildcard = wildcardFromId(report.wildcard);
  return wildcard
    ? `No ${wildcardNoun(wildcard, 1)} fits with the rest of your courses.`
    : null;
}

const SMALL_NUMBERS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
];

/**
 * The first words when nothing fits (PRODUCT-MODEL, "Empty results"), from
 * how many courses every plan had to hold: "No plan fits all five."
 */
export function nothingFitsTitle(required: number): string {
  if (required <= 0) return "No schedule fits.";
  if (required === 1) return "No schedule fits that course.";
  if (required === 2) return "No schedule fits both.";
  return `No schedule fits all ${SMALL_NUMBERS[required] ?? required.toLocaleString("en-US")}.`;
}

/** "CMSC351 and MATH240 always overlap." */
export function overlapSentence(
  pair: readonly [CourseCode, CourseCode],
): string {
  return `${pair[0]} and ${pair[1]} always overlap.`;
}
