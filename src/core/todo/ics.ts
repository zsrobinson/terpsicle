import type { FeedItem, FeedSource, IcsParse, IsoDate } from "../schema";
import {
  NEW_YORK,
  newYorkDateOf,
  resolveZone,
  zonedToUtc,
} from "../time/zones";
import { feedItemKind, matchFeedCourse, splitFeedTitle } from "./feed";
import { isElmsUrl } from "./link";

// A small RFC 5545 reader for ELMS (Canvas) calendar feeds and the .ics files
// people drop in (docs/V3.md §3.6, §3.7). No library: we need VEVENT's UID,
// SUMMARY, DTSTART, DTEND, URL and DESCRIPTION, line unfolding and text
// unescaping, and nothing unreadable may stop the rest.

const MAX_UID = 200;
const MAX_TITLE = 300;

/** One content line: `NAME;PARAM=value:value`, with the name and parameter names upper-cased. */
export interface ContentLine {
  name: string;
  params: Readonly<Record<string, string>>;
  value: string;
}

/**
 * Physical lines joined back into content lines (RFC 5545 §3.1): a line that
 * starts with a space or tab continues the one before, minus that one
 * character. CRLF is the standard; LF and CR alone are read too.
 */
export function unfoldLines(text: string): string[] {
  const lines: string[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r\n|\n|\r/)) {
    const last = lines.length - 1;
    if ((line.startsWith(" ") || line.startsWith("\t")) && last >= 0)
      lines[last] += line.slice(1);
    else lines.push(line);
  }
  return lines;
}

/** Parses one content line; null when it isn't one. Quoted parameter values may hold `:`, `;` and `,`. */
export function parseContentLine(line: string): ContentLine | null {
  const name = /^[A-Za-z0-9-]+/.exec(line)?.[0];
  if (!name) return null;
  const params: Record<string, string> = {};
  let at = name.length;
  while (line[at] === ";") {
    const paramName = /^[A-Za-z0-9-]+/.exec(line.slice(at + 1))?.[0];
    if (!paramName || line[at + 1 + paramName.length] !== "=") return null;
    at += 2 + paramName.length;
    const values: string[] = [];
    for (;;) {
      if (line[at] === '"') {
        const close = line.indexOf('"', at + 1);
        if (close < 0) return null;
        values.push(line.slice(at + 1, close));
        at = close + 1;
      } else {
        const value = /^[^";:,]*/.exec(line.slice(at))?.[0] ?? "";
        values.push(value);
        at += value.length;
      }
      if (line[at] !== ",") break;
      at++;
    }
    params[paramName.toUpperCase()] = values.join(",");
  }
  if (line[at] !== ":") return null;
  return { name: name.toUpperCase(), params, value: line.slice(at + 1) };
}

/** A TEXT value's escapes undone: `\\`, `\;`, `\,`, and `\n` or `\N` for a newline. */
export function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, ch: string) =>
    ch === "n" || ch === "N" ? "\n" : ch,
  );
}

type When = { kind: "date"; date: IsoDate } | { kind: "instant"; ms: number };

function validDate(y: number, m: number, d: number): number | null {
  const ms = Date.UTC(y, m - 1, d);
  const back = new Date(ms);
  return back.getUTCFullYear() === y &&
    back.getUTCMonth() === m - 1 &&
    back.getUTCDate() === d
    ? ms
    : null;
}

/**
 * A DTSTART or DTEND: a `DATE` (all day), a UTC `DATE-TIME` (`…Z`), or a
 * local one in its `TZID`. A local time with no TZID ("floating") is read in
 * New York, where every ELMS course is. Null when it's unreadable or its zone
 * is unknown.
 */
export function readWhen(line: ContentLine): When | null {
  const value = line.value.trim();
  const date = /^(\d{4})(\d{2})(\d{2})$/.exec(value);
  if (date) {
    const ms = validDate(Number(date[1]), Number(date[2]), Number(date[3]));
    return ms === null
      ? null
      : { kind: "date", date: new Date(ms).toISOString().slice(0, 10) };
  }
  const time = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(value);
  if (!time) return null;
  const day = validDate(Number(time[1]), Number(time[2]), Number(time[3]));
  const [hour, minute, second] = [time[4], time[5], time[6]].map(Number);
  if (
    day === null ||
    hour === undefined ||
    minute === undefined ||
    second === undefined ||
    hour > 23 ||
    minute > 59 ||
    second > 60
  )
    return null;
  // A leap second (:60) reads as :59.
  const local = day + ((hour * 60 + minute) * 60 + Math.min(second, 59)) * 1000;
  if (time[7] === "Z") return { kind: "instant", ms: local };
  const tzid = line.params.TZID;
  const zone = tzid === undefined ? NEW_YORK : resolveZone(tzid);
  const ms = zone === null ? null : zonedToUtc(local, zone);
  return ms === null ? null : { kind: "instant", ms };
}

interface EventLines {
  byName: Map<string, ContentLine>;
}

/** Canvas's UID for an assignment: `event-assignment-<id>`. */
const CANVAS_ASSIGNMENT_UID = /^event-assignment-\d+$/i;
/**
 * Canvas's UID for an assignment's override (a section's own date, or one
 * student's extension): `event-assignment-override-<override id>`.
 */
const CANVAS_OVERRIDE_UID = /^event-assignment-override-\d+$/i;
/** The assignment an ELMS item's URL points at: `…#assignment_<id>`. */
const CANVAS_ASSIGNMENT_FRAGMENT = /#assignment_(\d+)$/;

/**
 * One assignment, one UID. When an assignment's date is overridden for the
 * person (a section's own date, or an extension), Canvas gives the item the
 * override's UID instead of the assignment's and adds the override's name to
 * its title ("Project 2 (1 student)"). Read as the assignment, the item keeps
 * its UID, and its done mark, whichever date applies, and the name (which is
 * for the instructor) goes. Null when it isn't an override we can place.
 */
export function canvasOverride(
  uid: string,
  url: string | null,
): { uid: string } | null {
  if (!CANVAS_OVERRIDE_UID.test(uid) || url === null) return null;
  const id = CANVAS_ASSIGNMENT_FRAGMENT.exec(url)?.[1];
  return id ? { uid: `event-assignment-${id}` } : null;
}

/** "Project 2 (1 student)" without the override's name; never empty. */
function withoutOverrideName(title: string): string {
  const bare = title.replace(/\s*\([^()]*\)$/, "").trim();
  return bare === "" ? title : bare;
}

/**
 * When an all-day ELMS assignment is due: 11:59pm in New York. Canvas writes
 * an assignment due at 23:59 (the time it fills in when an instructor gives
 * only a date) as an all-day event, and only then (`all_day_interpretation`
 * in canvas-lms's abstract_assignment.rb), so the date alone undersells it.
 */
export const CANVAS_ALL_DAY_DUE_MINUTES = 23 * 60 + 59;

function canvasAllDayDue(date: IsoDate): number | null {
  const [y, m, d] = date.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) return null;
  return zonedToUtc(
    Date.UTC(y, m - 1, d) + CANVAS_ALL_DAY_DUE_MINUTES * 60_000,
    NEW_YORK,
  );
}

/** One reading of a UID: events that share one compete, and `beats` says which stays. */
interface EventRead {
  uid: string;
  /** Null for a cancelled event: it takes the place of what it cancels, and shows nothing. */
  item: FeedItem | null;
  sequence: number;
  /** One date of a recurring event, moved or changed on its own (RECURRENCE-ID). */
  instance: boolean;
  override: boolean;
}

/** Whether `next` takes the place of `kept`, which came before it. */
function beats(next: EventRead, kept: EventRead): boolean {
  if (next.instance !== kept.instance) return !next.instance;
  if (next.override !== kept.override) return next.override;
  return next.sequence >= kept.sequence;
}

/** Null for an event we can't read; "ignored" for a cancelled one that cancels nothing here. */
function readEvent(
  event: EventLines,
  source: FeedSource,
): EventRead | "ignored" | null {
  const get = (name: string) => event.byName.get(name);
  const rawUid = unescapeText(get("UID")?.value ?? "").trim();
  const rawSequence = Number.parseInt(get("SEQUENCE")?.value ?? "", 10);
  const sequence = Number.isFinite(rawSequence) ? rawSequence : 0;
  const instance = get("RECURRENCE-ID") !== undefined;
  if (get("STATUS")?.value.trim().toUpperCase() === "CANCELLED")
    // One date off leaves the rest of the series, and an override that's
    // gone leaves its assignment.
    return rawUid === "" || instance || CANVAS_OVERRIDE_UID.test(rawUid)
      ? "ignored"
      : { uid: rawUid, item: null, sequence, instance, override: false };

  const summary = unescapeText(get("SUMMARY")?.value ?? "").trim();
  const startLine = get("DTSTART");
  const when = startLine ? readWhen(startLine) : null;
  if (rawUid === "" || rawUid.length > MAX_UID || summary === "" || !when)
    return null;
  const endLine = get("DTEND");
  const end = endLine ? readWhen(endLine) : null;

  const url = get("URL")?.value.trim() || null;
  const override = canvasOverride(rawUid, url);
  const uid = override?.uid ?? rawUid;
  const split = splitFeedTitle(summary);
  const title = override ? withoutOverrideName(split.title) : split.title;
  const { courseLabel } = split;
  const courses = matchFeedCourse(courseLabel);
  const kind = feedItemKind(uid, title);
  // An all-day Canvas assignment is due at 11:59pm (see CANVAS_ALL_DAY_DUE_MINUTES).
  const allDayDue =
    when.kind === "date" && CANVAS_ASSIGNMENT_UID.test(uid)
      ? canvasAllDayDue(when.date)
      : null;
  const start: When =
    allDayDue === null ? when : { kind: "instant", ms: allDayDue };

  return {
    uid,
    sequence,
    instance,
    override: override !== null,
    item: {
      uid,
      source,
      title: title.slice(0, MAX_TITLE),
      courseLabel: courseLabel?.slice(0, MAX_TITLE) ?? null,
      courseCodes: courses.map((c) => c.code),
      sectionCode: courses[0]?.sectionCode ?? null,
      kind: kind.kind,
      kindFrom: kind.from,
      dueAt: start.kind === "instant" ? new Date(start.ms).toISOString() : null,
      dueDate: start.kind === "instant" ? newYorkDateOf(start.ms) : start.date,
      endAt:
        start.kind === "instant" && end?.kind === "instant" && end.ms > start.ms
          ? new Date(end.ms).toISOString()
          : null,
      link: url !== null && isElmsUrl(url) ? new URL(url).href : null,
    },
  };
}

/**
 * Reads an ELMS calendar feed, or a dropped file with `source: "file"`.
 * Never throws: an event we can't read is skipped and counted, a cancelled
 * one is left out with the earlier copies it cancels, and text without
 * `BEGIN:VCALENDAR` isn't recognized.
 * `complete` says the calendar's `END:VCALENDAR` came too: a body cut off on
 * the way is recognized but not complete, and a feed's isn't trusted.
 * Events that share a UID become one item: an assignment's override over
 * the assignment (it's the date that applies), then the higher SEQUENCE,
 * else the later one. A recurring event is read as its first occurrence,
 * whichever of its other dates moved.
 */
export function parseIcs(text: string, source: FeedSource = "elms"): IcsParse {
  const byUid = new Map<string, EventRead>();
  let recognized = false;
  let complete = false;
  let skipped = 0;
  // Components nest (VALARM inside VEVENT); only VEVENT's own lines count.
  const stack: string[] = [];
  let event: EventLines | null = null;

  for (const raw of unfoldLines(text)) {
    const line = parseContentLine(raw);
    if (!line) continue;
    const value = line.value.trim().toUpperCase();
    if (line.name === "BEGIN") {
      stack.push(value);
      if (value === "VCALENDAR") recognized = true;
      if (value === "VEVENT" && stack.length >= 2)
        event = { byName: new Map() };
      continue;
    }
    if (line.name === "END") {
      if (stack.at(-1) !== value) continue;
      stack.pop();
      if (value === "VCALENDAR" && stack.length === 0) complete = true;
      if (value === "VEVENT" && event) {
        const read = readEvent(event, source);
        event = null;
        if (read === null) skipped++;
        else if (read !== "ignored") {
          const kept = byUid.get(read.uid);
          if (!kept || beats(read, kept)) byUid.set(read.uid, read);
        }
      }
      continue;
    }
    if (event && stack.at(-1) === "VEVENT" && !event.byName.has(line.name))
      event.byName.set(line.name, line);
  }

  return {
    recognized,
    complete: recognized && complete,
    items: [...byUid.values()].flatMap((r) => r.item ?? []),
    skipped,
  };
}

/**
 * The properties `parseIcs` reads, and the component lines that nest them.
 * A feed is read through `IcsSlimmer`, which keeps only these: an ELMS
 * item's description is its whole assignment page in HTML (about 7 KB
 * each), which we never read and needn't hold.
 */
export const ICS_READ_PROPERTIES: ReadonlySet<string> = new Set([
  "BEGIN",
  "END",
  "UID",
  "SUMMARY",
  "DTSTART",
  "DTEND",
  "URL",
  "SEQUENCE",
  "STATUS",
  "RECURRENCE-ID",
]);

/**
 * Keeps only the content lines `parseIcs` reads from text that arrives in
 * pieces, so a feed's size is what we keep, not what ELMS sends. Lines are
 * joined with CRLF; a folded line (one that starts with a space or tab)
 * follows the line it continues. `size` counts what's kept, in UTF-16 units.
 */
export class IcsSlimmer {
  private readonly lines: string[] = [];
  private partial = "";
  private keeping = false;
  size = 0;

  /** Adds the next piece of text. */
  push(text: string): void {
    let buffer = this.partial + text;
    // A CR at the very end may be half of a CRLF split between pieces: hold
    // it, or the LF would read as an empty line and cut a folded line short.
    const held = buffer.endsWith("\r") ? "\r" : "";
    if (held) buffer = buffer.slice(0, -1);
    const parts = buffer.split(/\r\n|\n|\r/);
    this.partial = (parts.pop() ?? "") + held;
    for (const line of parts) this.line(line);
  }

  /** The kept text, once the last piece is in. */
  end(): string {
    const rest = this.partial.replace(/\r$/, "");
    if (rest !== "") this.line(rest);
    this.partial = "";
    return this.lines.join("\r\n");
  }

  private line(line: string): void {
    const folded = line.startsWith(" ") || line.startsWith("\t");
    if (!folded) {
      const name = /^[A-Za-z0-9-]+/
        .exec(line.replace(/^﻿/, ""))?.[0]
        ?.toUpperCase();
      this.keeping = name !== undefined && ICS_READ_PROPERTIES.has(name);
    }
    if (!this.keeping) return;
    this.lines.push(line);
    this.size += line.length + 2;
  }
}
