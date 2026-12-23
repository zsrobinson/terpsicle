import type {
  Course,
  Delivery,
  FitLabel,
  GenEdGroup,
  Meeting,
  Minutes,
} from "~/core/schema";
import { GEN_ED_LABELS } from "~/core/schema";
import { formatDays, formatTime } from "~/core/time";
import { shortOnTime } from "~/core/travel/walk-words";
import type { Tone } from "~/lib/emphasis";

// Words for course details (SPEC §3.4): fit labels, meetings, delivery and
// gen-eds. Pure, so they're tested on their own.

/** Fits · Overlaps ENGL393 · Not enough time after CMSC330 · In your schedule · No set times. */
export function fitWords(label: FitLabel): string {
  switch (label.kind) {
    case "fits":
      return "Fits";
    case "in-plan":
      return "In your schedule";
    case "no-set-times":
      return "No set times";
    case "overlaps":
      return `Overlaps ${label.with.kind === "course" ? label.with.courseCode : label.with.label}`;
    case "not-enough-time":
      return shortOnTime(label.direction, label.courseCode).join("");
  }
}

/** The tone Problems gives the same fact: an overlap is a warning, not enough time an error. */
export function fitTone(label: FitLabel): Tone {
  switch (label.kind) {
    case "fits":
      return "ok";
    case "overlaps":
      return "warn";
    case "not-enough-time":
      return "error";
    case "in-plan":
      return "plain";
    case "no-set-times":
      return "muted";
  }
}

const KIND: Partial<Record<Meeting["kind"], string>> = {
  discussion: "discussion",
  lab: "lab",
};

/** "9–9:50am", "11:30am–12:20pm": the start's am/pm goes when the end has the same. */
export function compactTimeRange(start: Minutes, end: Minutes): string {
  const from = formatTime(start);
  const to = formatTime(end);
  const suffix = from.slice(-2);
  return suffix === to.slice(-2)
    ? `${from.slice(0, -2)}–${to}`
    : `${from}–${to}`;
}

export interface MeetingWordsOptions {
  /** Say "discussion" or "lab" (off under a shared-lecture line, where it's implied). */
  kind?: boolean;
  /** Say the building and room (off in one-line rows). */
  place?: boolean;
  /** Say "ET" after the time (`useEasternLabel`). */
  eastern?: boolean;
}

/** "MWF 10–10:50am IRB 0324", "Tu 2–2:50pm ESJ 2101 discussion", "Online, no set times". */
export function meetingWords(
  meeting: Meeting,
  {
    kind: sayKind = true,
    place: sayPlace = true,
    eastern = false,
  }: MeetingWordsOptions = {},
): string {
  const place = !sayPlace
    ? ""
    : meeting.online
      ? "online"
      : [meeting.building, meeting.room].filter(Boolean).join(" ");
  const kind = sayKind ? KIND[meeting.kind] : undefined;
  if (!meeting.timed)
    return meeting.online
      ? `Online, no set times${kind ? ` (${kind})` : ""}`
      : `Times TBA${place ? ` ${place}` : ""}${kind ? ` (${kind})` : ""}`;
  return [
    formatDays(meeting.days),
    compactTimeRange(meeting.start, meeting.end),
    eastern ? "ET" : "",
    place,
    kind,
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * A meeting's kind as the app says it: the whole word ("Discussion"), never a
 * piece of one. Where a row has no room for it, the row leaves it out.
 */
export function meetingKindWords(kind: Meeting["kind"]): { long: string } {
  switch (kind) {
    case "lecture":
      return { long: "Lecture" };
    case "discussion":
      return { long: "Discussion" };
    case "lab":
      return { long: "Lab" };
    case "other":
      return { long: "Meeting" };
  }
}

/** A chip next to the section code, or null for in-person sections. */
export function deliveryWords(delivery: Delivery): string | null {
  switch (delivery) {
    case "f2f":
      return null;
    case "blended":
      return "Blended";
    case "online-sync":
      return "Online";
    case "online-async":
      return "Online, async";
  }
}

/** "DSNL (if taken with GEOL110) or DSNS": one gen-ed group, in words. */
export function genEdGroupWords(group: GenEdGroup): string {
  return group
    .map((o) => (o.condition ? `${o.code} (${o.condition})` : o.code))
    .join(" or ");
}

export function genEdLabel(code: string): string {
  return GEN_ED_LABELS[code] ?? code;
}

/**
 * Testudo's permission flag in plain words (SPEC §3.13), read after the
 * "Permission" label. "Perm Req" is the only flag in the catalog today;
 * anything new shows as Testudo wrote it.
 */
const PERMISSION_WORDS: Record<string, string> = {
  "perm req": "Required from the department",
};

export function permissionWords(permission: string): string {
  return PERMISSION_WORDS[permission.trim().toLowerCase()] ?? permission;
}

/**
 * Whether a course's rows say each meeting's kind: only when it has more
 * than lectures. "Lec" on every row of CMSC351 or ENGL101 told nothing.
 */
export function saysMeetingKinds(course: Course): boolean {
  return course.sections.some((s) =>
    s.meetings.some((m) => m.kind !== "lecture"),
  );
}

/**
 * Testudo's text a sentence at a time: only between an end mark and a capital
 * or "(", so every word is kept as Testudo wrote it, parentheses and all.
 */
const SENTENCES = /(?<=[.!?)])\s+(?=[A-Z(])/;

/** A sentence that only points at a link, which the catalog doesn't have. */
const POINTS_AT_LINK = /\bclick here\b/i;

/**
 * A course's description without its "Click here for more course information.",
 * which would be words to press that do nothing. `more` says to offer Testudo's
 * page, where the link is.
 */
export function descriptionParts(description: string | null | undefined): {
  text: string | null;
  more: boolean;
} {
  if (!description) return { text: null, more: false };
  const sentences = description
    // "…see http://ter.ps/aie Click here for more": an address has no end mark.
    .split(/\s+(?=Click here\b)/)
    .flatMap((part) => part.split(SENTENCES));
  const kept = sentences.filter((s) => !POINTS_AT_LINK.test(s));
  if (kept.length === sentences.length)
    return { text: description, more: false };
  return { text: kept.join(" ").trim() || null, more: true };
}

/**
 * A section's notes as Testudo shows them, in two parts: the sentences that
 * limit who can register (`restriction`, the catalog's own split) and the rest.
 * A sentence that only points at a link ("please click here") is dropped, since
 * the link isn't in the catalog; `more` says to offer Testudo's page, where it
 * is.
 */
export function sectionNoteParts(
  notes: string | null,
  restriction: string | null,
): { restriction: string | null; other: string | null; more: boolean } {
  if (!notes) return { restriction, other: null, more: false };
  const restricting = new Set(restriction ? restriction.split(SENTENCES) : []);
  let more = false;
  const other = notes
    .split(SENTENCES)
    .map((s) => s.trim())
    .filter((s) => {
      if (!s) return false;
      if (POINTS_AT_LINK.test(s)) {
        more = true;
        return false;
      }
      return (
        !restricting.has(s) &&
        !restricting.has(s.replace(/^Restriction:\s*/i, ""))
      );
    })
    .join(" ");
  return { restriction, other: other || null, more };
}
