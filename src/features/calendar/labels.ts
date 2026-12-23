import { type Connection, type DateSpan, parseSectionKey } from "~/core/schema";
import { DAY_LONG_NAMES, formatShortDate, spokenTimeRange } from "~/core/time";
import { VERDICT_WORDS } from "~/core/travel";
import {
  type BlockEntry,
  type ClassEntry,
  codeSpan,
  type GhostEntry,
  type MoreEntry,
} from "./layout";

// Accessible names for what's on the calendar. A screen reader moving through
// the grid hears each item whole, day included, since it can't see the
// column: "CMSC351 0301, Monday 11am to 11:50am, CSI 1115".

function when(entry: { day: ClassEntry["day"]; start: number; end: number }) {
  return `${DAY_LONG_NAMES[entry.day]} ${spokenTimeRange(entry.start, entry.end)}`;
}

/** Summer sessions (and some sections) meet for part of the term. */
function meetsWords(dates: DateSpan): string {
  return `meets ${formatShortDate(dates.start)} to ${formatShortDate(dates.end)}`;
}

export function classLabel(entry: ClassEntry): string {
  const kind =
    entry.meetingKind === "discussion" || entry.meetingKind === "lab"
      ? ` ${entry.meetingKind}`
      : "";
  const place = entry.online
    ? "online"
    : [entry.building, entry.room].filter(Boolean).join(" ");
  const dates = entry.dates ? `, ${meetsWords(entry.dates)}` : "";
  return `${entry.courseCode} ${entry.sectionCode}${kind}, ${when(entry)}${place ? `, ${place}` : ""}${dates}`;
}

export function blockLabel(entry: BlockEntry): string {
  return `${entry.label}, ${when(entry)}`;
}

/**
 * A folded block: "CMSC351 +1, Friday 10am to 10:50am: STAT400". It starts
 * with the words it shows, for voice control (WCAG 2.5.3). With no class in
 * it, it shows none: "2 at this time, …".
 */
export function moreLabel(entry: MoreEntry): string {
  const { items } = entry;
  const first = items.find((e) => e.kind === "class");
  const names = items
    .filter((e) => e !== first)
    .map((e) => (e.kind === "class" ? e.courseCode : e.label));
  const lead = !first
    ? `${items.length} at this time`
    : items.length > 1
      ? `${first.courseCode} +${items.length - 1}`
      : first.courseCode;
  return `${lead}, ${when(entry)}${names.length > 0 ? `: ${names.join(", ")}` : ""}`;
}

/** What picking a ghost does: "Switch to 0201", or "Add 0201" for a course the plan has no section of. */
export function ghostAction(entry: GhostEntry, sectionCode: string): string {
  return `${entry.switches ? "Switch to" : "Add"} ${sectionCode}`;
}

/**
 * Ghosts are options, not classes in the plan, and say so. Each name starts
 * with the section code the ghost shows, so a voice user can say what they
 * see (WCAG 2.5.3).
 */
export function ghostName(
  entry: GhostEntry,
  courseCode: string,
  { readOnly = false }: { readOnly?: boolean } = {},
): string {
  const facts: string[] = [];
  if (entry.dates) facts.push(meetsWords(entry.dates));
  if (entry.sectionCodes.length <= 1)
    facts.push(entry.instructors || "instructor TBA");
  if (entry.full)
    facts.push(entry.sectionCodes.length > 1 ? "all full" : "full");
  if (entry.overlaps)
    facts.push(`overlaps ${entry.overlapsWith ?? "another class"}`);
  const code = entry.previewCode ?? entry.sectionCodes[0] ?? "";
  const about = [when(entry), ...facts].join(", ");
  if (entry.sectionCodes.length > 1) {
    const n = entry.sectionCodes.length;
    const choose = readOnly ? "Save a copy to change sections." : "Pick one.";
    return `${codeSpan(entry.sectionCodes)}, ${n} sections of ${courseCode} to choose from: ${about}. ${choose}`;
  }
  const which = `${entry.switches ? "another" : "a"} section of ${courseCode}`;
  if (readOnly)
    return `${code}, ${which}: ${about}. Save a copy to change sections.`;
  return `${ghostAction(entry, code)}, ${which}: ${about}`;
}

/**
 * "8 min walk, tight. ESJ to CSI, 10 minutes between classes." It starts
 * with the pill's own words ("8 min"), for voice control (WCAG 2.5.3).
 */
export function pillLabel(c: Connection): string {
  const route = `${c.from.building} to ${c.to.building}`;
  if (
    c.walkMinutes === null ||
    c.verdict === "unknown" ||
    c.verdict === "no-route"
  )
    return `${VERDICT_WORDS[c.verdict]}. ${route}.`;
  const verdict = VERDICT_WORDS[c.verdict].toLowerCase();
  return `${c.walkMinutes} min walk, ${verdict}. ${route}, ${c.gapMinutes} minutes between classes.`;
}

/** A walk badge's lead words, by verdict: "Tight walk", "Not enough time to walk". */
const BADGE_WORDS = {
  tight: "Tight walk",
  insufficient: "Not enough time to walk",
} as const;

/**
 * A walk badge's name: each walk into its class, worst first. "Tight walk:
 * 9 of 10 min from CMSC330, IRB to ESJ"; several
 * are joined with semicolons.
 */
export function badgeLabel(walks: readonly Connection[]): string {
  return walks
    .map((c) => {
      const lead =
        c.verdict === "insufficient"
          ? BADGE_WORDS.insufficient
          : BADGE_WORDS.tight;
      const from = parseSectionKey(c.from.sectionKey)?.courseCode ?? "";
      const minutes =
        c.walkMinutes === null
          ? `${c.gapMinutes} min`
          : `${c.walkMinutes} of ${c.gapMinutes} min`;
      return `${lead}: ${minutes} from ${from}, ${c.from.building} to ${c.to.building}`;
    })
    .join("; ");
}
