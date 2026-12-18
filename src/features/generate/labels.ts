import {
  noMatchesMessage,
  wildcardFromId,
  wildcardLabel,
  wildcardNoun,
} from "~/core/catalog";
import type { SectionDifference } from "~/core/generate/describe";
import type {
  CourseCode,
  Day,
  GeneratedPlan,
  GenerateRequest,
  PlanStats,
  WildcardReport,
} from "~/core/schema";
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

/** "Fewest seats: 3 open", "Fewest seats: full"; null when seats are unknown. */
export function seatsLabel(stats: PlanStats): string | null {
  if (stats.fewestOpenSeats === null) return null;
  return stats.fewestOpenSeats === 0
    ? "Fewest seats: full"
    : `Fewest seats: ${stats.fewestOpenSeats} open`;
}

/**
 * The same, short enough for a result row's stats column beside the mini
 * week: "Seats: full". The row's tooltip carries the long form.
 */
export function seatsShortLabel(stats: PlanStats): string | null {
  if (stats.fewestOpenSeats === null) return null;
  return stats.fewestOpenSeats === 0
    ? "Seats: full"
    : `Seats: ${stats.fewestOpenSeats} open`;
}

/** "16 credits · ★ 4.1 average · 3.21 average GPA · Fewest seats: 3 open" */
export function statsLine(stats: PlanStats): string {
  return statsPhrases(stats).join(" · ");
}

/** `statsLine`'s phrases, for a line that wraps only between them (RULES §12). */
export function statsPhrases(stats: PlanStats): string[] {
  const parts = [countWords(stats.credits, "credit")];
  if (stats.avgRating !== null)
    parts.push(`★ ${stats.avgRating.toFixed(1)} average`);
  if (stats.avgGpa !== null)
    parts.push(`${stats.avgGpa.toFixed(2)} average GPA`);
  const seats = seatsLabel(stats);
  if (seats) parts.push(seats);
  return parts;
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

/**
 * The tooltip on "N ways": what the ways are. N is how many choices of
 * sections give this same week; which ones, the details list behind
 * "Show". One short line: every section number, 26 of them, was a
 * 177×156px blob over the row's own title (review round 19), and a wider
 * line under "N ways" lies over the next row's chevron.
 */
export const EQUIVALENTS_TIP = "Same week with other sections";

/**
 * What was asked for, in one line above the results (UX-REVIEW §4.8), where
 * the chips under it say the rest: "3 courses", "3 courses (1 optional) +
 * 1 of 3 + Any CMSC 400-level ×2".
 */
export function coursesSummary(items: GenerateRequest["items"]): string {
  const courses = items.filter((i) => i.kind === "course");
  const optional = courses.filter((i) => i.kind === "course" && !i.required);
  const parts: string[] = [];
  if (courses.length > 0)
    parts.push(
      countWords(courses.length, "course") +
        (optional.length > 0 ? ` (${optional.length} optional)` : ""),
    );
  for (const item of items)
    if (item.kind === "pick")
      parts.push(`${item.count} of ${item.courses.length}`);
    else if (item.kind === "wildcard")
      parts.push(
        wildcardLabel(item.wildcard) +
          (item.count > 1 ? ` ×${item.count}` : "") +
          (item.required ? "" : " (optional)"),
      );
  return parts.join(" + ");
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

/** "CMSC420 for Any CMSC 400-level", for each course a result took for a wildcard. */
export function filledTip(filled: GeneratedPlan["filled"]): string {
  return filled
    .map((f) => {
      const wildcard = wildcardFromId(f.wildcard);
      return `${f.courseCode} for ${wildcard ? wildcardLabel(wildcard) : f.wildcard}`;
    })
    .join(", ");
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
