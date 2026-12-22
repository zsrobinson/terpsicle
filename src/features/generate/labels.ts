import { noMatchesMessage, wildcardFromId, wildcardNoun } from "~/core/catalog";
import type { ClassTime } from "~/core/generate/describe";
import type {
  CourseCode,
  Day,
  PlanStats,
  Problem,
  WildcardReport,
} from "~/core/schema";
import { DAY_SHORT_NAMES, formatTime } from "~/core/time";
import { countWords } from "~/core/words";

// Plain-words summaries of a generated plan (SPEC §3.13).

export { optionLabel } from "~/state/generate-run-store";

/** A full section counts toward the total. Clean results need no extra line. */
export function optionWarnings(
  problems: readonly Pick<Problem, "severity" | "kind">[],
): string[] {
  const count = problems.filter((p) => p.severity !== "info").length;
  const full = problems.filter((p) => p.kind === "full").length;
  return [
    ...(full ? [`${full} full`] : []),
    ...(count ? [countWords(count, "problem")] : []),
  ];
}

/** "Fri off", "Tue, Thu off", or "5 days" when no weekday is free. */
export function freeDaysLabel(free: readonly Day[], stats: PlanStats): string {
  if (free.length === 0) return countWords(stats.daysOnCampus, "day");
  return `${free.map((d) => DAY_SHORT_NAMES[d]).join(", ")} off`;
}

/** "ET" after a time, for a reader on another clock (`useEasternLabel`). */
const zone = (eastern: boolean) => (eastern ? "\u00a0ET" : "");

/** "9am–3:15pm", the week's earliest start to its latest end. */
export function spanLabel(stats: PlanStats, eastern = false): string {
  if (stats.firstClass === null || stats.lastClass === null)
    return "No set times";
  return `${formatTime(stats.firstClass)}–${formatTime(stats.lastClass)}${zone(eastern)}`;
}

/**
 * When a class meets, after its code: "Tu 12:30pm", "Th 5pm online"; with its
 * section's number first where the time alone doesn't tell it apart.
 */
export function classWhen(t: ClassTime, eastern = false): string {
  const when = meetsWhen(t, eastern);
  return t.numbered ? `${t.sectionCode} ${when}` : when;
}

function meetsWhen(t: ClassTime, eastern: boolean): string {
  if (t.start === null) return "online";
  // A hybrid's online day is in the result's details.
  const at = `${formatTime(t.start)}${zone(eastern)}`;
  return t.days ? `${t.days} ${at}` : `${t.onlineDays} ${at} online`;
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
