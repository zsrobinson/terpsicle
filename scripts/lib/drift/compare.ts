import type {
  Course,
  DeptChunk,
  Meeting,
  SeatsFile,
  Section,
} from "~/core/schema";
import {
  clean,
  type TestudoCourse,
  type TestudoCourseSections,
  type TestudoRow,
  type TestudoSection,
} from "./testudo";

// Testudo's page (read by testudo.ts) against Terpsicle's published files,
// field by field (docs/ACCURACY.md). Both sides are turned into the same plain
// strings, the way a student would read them, so a mismatch line shows the
// two values side by side. The Testudo side follows DATA.md §3.2's rules,
// written again here rather than imported from src/ingest.

export const DRIFT_FIELDS = [
  "course",
  "title",
  "credits",
  "gen_eds",
  "prerequisite",
  "corequisite",
  "restriction",
  "contact_department",
  "grading",
  "permission",
  "description",
  "section",
  "instructors",
  "delivery",
  "meetings",
  "dates",
  "notes",
  "seats",
  "waitlist",
  "holdfile",
] as const;
export type DriftField = (typeof DRIFT_FIELDS)[number];

/** Fields that the seats job refreshes every few minutes (the rest wait for the catalog crawl). */
export const SECTION_FIELDS: ReadonlySet<DriftField> = new Set([
  "section",
  "instructors",
  "delivery",
  "meetings",
  "dates",
  "notes",
  "seats",
  "waitlist",
  "holdfile",
]);

export interface Mismatch {
  term: string;
  dept: string;
  course: string;
  /** "" for a course-level field. */
  section: string;
  field: DriftField;
  terpsicle: string;
  testudo: string;
}

const NONE = "(none)";

// ---------- Testudo's values as plain strings ----------

const DAY_ORDER = ["M", "Tu", "W", "Th", "F", "Sa", "Su"];

/** "MWF" → "M W F"; "TuTh" → "Tu Th". Unreadable text stays as it is. */
function daysText(days: string): string {
  const tokens = days.match(/Tu|Th|Sa|Su|M|W|F/g);
  if (!tokens || tokens.join("") !== days) return days;
  return DAY_ORDER.filter((d) => tokens.includes(d)).join(" ");
}

/** "1:00pm" → "13:00"; anything else stays as it is. */
function clock(text: string): string {
  const m = /^(\d{1,2}):(\d{2})\s*([ap])m$/i.exec(text);
  if (!m) return text;
  let hour = Number(m[1]) % 12;
  if (m[3]?.toLowerCase() === "p") hour += 12;
  return `${String(hour).padStart(2, "0")}:${m[2]}`;
}

function minutesText(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

function kindOf(type: string): string {
  const t = type.toLowerCase();
  if (t === "" || t === "lecture") return "lecture";
  if (t === "discussion" || t === "lab") return t;
  return "other";
}

/** One Testudo row as a student reads it, or null for a row that's only a message. */
export function testudoMeeting(row: TestudoRow): string | null {
  const kind = kindOf(row.type);
  if (row.elms) return `async online [${kind}]`;
  const room = row.room.toUpperCase();
  const building = row.building.toUpperCase();
  let place: string;
  if (room === "ONLINE") place = "ONLINE";
  else if (!building || building === "TBA") place = "TBA";
  else place = room ? `${building} ${row.room}` : building;
  const hasTime = row.days && row.start && row.end && row.days !== "TBA";
  if (!hasTime && !row.days && !row.start && !building && !room) return null;
  const when = hasTime
    ? `${daysText(row.days)} ${clock(row.start)}-${clock(row.end)}`
    : "no set time";
  return `${when} @ ${place} [${kind}]`;
}

/** A published meeting in the same words as testudoMeeting. */
export function terpsicleMeeting(m: Meeting): string {
  if (!m.timed && m.online && m.building === null && m.room === null) {
    // ELMS rows and "TBA ONLINE" rows read the same once published.
    return `async online [${m.kind}]`;
  }
  const place = m.online
    ? "ONLINE"
    : m.building === null
      ? "TBA"
      : m.room
        ? `${m.building} ${m.room}`
        : m.building;
  const when = m.timed
    ? `${m.days.join(" ")} ${minutesText(m.start)}-${minutesText(m.end)}`
    : "no set time";
  return `${when} @ ${place} [${m.kind}]`;
}

/** Testudo's "no set time ONLINE" rows are the published async row. */
function canonicalMeeting(text: string): string {
  return text.replace(/^no set time @ ONLINE /, "async online ");
}

function deliveryText(raw: string, meetings: readonly string[]): string {
  if (raw === "blended") return "blended";
  if (raw === "online") {
    return meetings.some((m) => /\d\d:\d\d-\d\d:\d\d/.test(m))
      ? "online-sync"
      : "online-async";
  }
  return "f2f";
}

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** "January 4, 2027" → "2027-01-04"; anything else stays as it is. */
function isoDate(text: string): string {
  const m = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(text);
  const month = m ? MONTHS.indexOf((m[1] ?? "").toLowerCase()) : -1;
  if (!m || month < 0) return text;
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`;
}

function creditsText(min: string, max: string): string {
  const lo = Number.parseFloat(min);
  const hi = max ? Number.parseFloat(max) : lo;
  if (!Number.isFinite(lo)) return min || NONE;
  return hi > lo ? `${lo}-${hi}` : `${lo}`;
}

/** Testudo's labeled text for one field, joined in page order. */
function labeled(course: TestudoCourse, labels: readonly string[]): string {
  return clean(
    course.approved
      .filter((p) => labels.includes(p.label.toLowerCase()))
      .map((p) => p.text)
      .join(" "),
  );
}

const TEXT_FIELDS = {
  prerequisite: ["prerequisite", "prerequisites"],
  corequisite: ["corequisite", "corequisites"],
  restriction: ["restriction", "restrictions"],
} as const;

// ---------- Terpsicle's values as plain strings ----------

function genEdText(course: Course): string {
  return course.genEds
    .map((group) =>
      group
        .map((o) => (o.condition ? `${o.code} (${o.condition})` : o.code))
        .join(" or "),
    )
    .join(", ");
}

/** Testudo's GenEd line, with the spacing around commas and parentheses evened out. */
function normalGenEds(text: string): string {
  return clean(
    text
      .replace(/\s*,\s*/g, ", ")
      .replace(/\(\s*/g, "(")
      .replace(/\s*\)/g, ")"),
  );
}

/** "Reg,  P-F,Aud" → "Reg, P-F, Aud". */
function normalList(text: string): string {
  return [
    ...new Set(
      text
        .split(",")
        .map((t) => clean(t))
        .filter(Boolean),
    ),
  ].join(", ");
}

function countText(n: number | null): string {
  return n === null ? NONE : String(n);
}

// ---------- the comparison ----------

export interface DeptComparison {
  mismatches: Mismatch[];
  /** Testudo ids that aren't course codes ("GEOL110`"), skipped by both sides. */
  quirks: string[];
  courses: number;
  sections: number;
}

export interface CompareInput {
  term: string;
  dept: string;
  testudoCourses: readonly TestudoCourse[];
  testudoSections: readonly TestudoCourseSections[];
  /** The published chunk; null when Terpsicle has no such department. */
  chunk: DeptChunk | null;
  seats: SeatsFile | null;
}

export function compareDepartment(input: CompareInput): DeptComparison {
  const { term, dept } = input;
  const mismatches: Mismatch[] = [];
  const push = (
    course: string,
    section: string,
    field: DriftField,
    terpsicle: string,
    testudo: string,
  ) => {
    if (terpsicle !== testudo) {
      mismatches.push({
        term,
        dept,
        course,
        section,
        field,
        terpsicle,
        testudo,
      });
    }
  };

  const published = new Map(
    (input.chunk?.courses ?? []).map((c) => [c.code, c]),
  );
  const sectionsByCourse = new Map(
    input.testudoSections.map((s) => [s.course.toUpperCase(), s]),
  );
  const seen = new Set<string>();
  const quirks: string[] = [];
  let sections = 0;

  for (const tc of input.testudoCourses) {
    const code = tc.code.toUpperCase();
    if (!/^[A-Z]{4}\d{3}[A-Z]?$/.test(code)) {
      quirks.push(tc.code);
      continue;
    }
    if (seen.has(code)) continue;
    seen.add(code);
    const pc = published.get(code);
    if (!pc) {
      push(code, "", "course", NONE, "listed");
      continue;
    }
    push(code, "", "title", pc.title, tc.title || code);
    push(
      code,
      "",
      "credits",
      creditsText(String(pc.credits.min), String(pc.credits.max)),
      creditsText(tc.minCredits, tc.maxCredits),
    );
    push(code, "", "gen_eds", genEdText(pc), normalGenEds(tc.genEds));
    for (const [field, labels] of Object.entries(TEXT_FIELDS) as [
      keyof typeof TEXT_FIELDS,
      readonly string[],
    ][]) {
      const want = labeled(tc, labels);
      const have = pc[field] ?? "";
      if (want) push(code, "", field, have || NONE, want);
      else if (have) {
        // The label can sit inline, in free-text notes (`.course-text`) or
        // an approved paragraph without <strong>: the published text must
        // at least be in them.
        const free = clean(
          [
            ...tc.courseTexts,
            ...tc.approved.filter((p) => !p.label).map((p) => p.text),
          ].join(" "),
        );
        if (!free.includes(have)) push(code, "", field, have, NONE);
      }
    }
    push(
      code,
      "",
      "grading",
      pc.gradingMethods.join(", ") || NONE,
      normalList(tc.grading) || NONE,
    );
    push(code, "", "permission", pc.permission ?? NONE, tc.permission || NONE);
    if (tc.courseTexts.length === 0) {
      // Testudo's unlabeled approved paragraphs are the description; with
      // free-text notes beside them, the split is the ingest's to make.
      const description = clean(
        tc.approved
          .filter((p) => !p.label)
          .map((p) => p.text)
          .join(" "),
      );
      if (description && !/\b[A-Z][a-z]+( [a-z]+)*:\s/.test(description))
        push(code, "", "description", pc.description ?? NONE, description);
    }
    push(
      code,
      "",
      "contact_department",
      String(pc.contactDepartment === true),
      String(tc.contactDepartment),
    );

    const ts = sectionsByCourse.get(code);
    const testudoSections = new Map<string, TestudoSection>();
    for (const s of ts?.sections ?? []) {
      const sc = s.code.toUpperCase();
      if (!testudoSections.has(sc)) testudoSections.set(sc, s);
    }
    const publishedSections = new Map(pc.sections.map((s) => [s.code, s]));
    for (const [sc, s] of testudoSections) {
      sections++;
      const ps = publishedSections.get(sc);
      if (!ps) {
        push(code, sc, "section", NONE, "listed");
        continue;
      }
      compareSection(
        (field, a, b) => push(code, sc, field, a, b),
        ps,
        s,
        ts?.footnote ?? "",
        input.seats?.seats[`${code}-${sc}`] ?? null,
      );
    }
    for (const sc of publishedSections.keys()) {
      if (!testudoSections.has(sc)) push(code, sc, "section", "listed", NONE);
    }
  }
  for (const code of published.keys()) {
    if (!seen.has(code)) push(code, "", "course", "listed", NONE);
  }
  return { mismatches, quirks, courses: seen.size, sections };
}

function compareSection(
  push: (field: DriftField, terpsicle: string, testudo: string) => void,
  ps: Section,
  ts: TestudoSection,
  footnote: string,
  seats: SeatsFile["seats"][string] | null,
): void {
  const names = (list: readonly string[]) =>
    [...new Set(list.filter((n) => !/^(instructor:\s*)?tba$/i.test(n)))]
      .sort()
      .join("; ") || "TBA";
  push("instructors", names(ps.instructors), names(ts.instructors));

  const testudoMeetings = ts.rows
    .map(testudoMeeting)
    .filter((m): m is string => m !== null)
    .map(canonicalMeeting);
  const publishedMeetings = ps.meetings.map(terpsicleMeeting);
  push(
    "meetings",
    publishedMeetings.join(" | ") || NONE,
    testudoMeetings.join(" | ") || NONE,
  );
  push("delivery", ps.delivery, deliveryText(ts.delivery, testudoMeetings));

  const testudoDates =
    ts.startDate && ts.endDate
      ? `${isoDate(ts.startDate)} to ${isoDate(ts.endDate)}`
      : NONE;
  push(
    "dates",
    ps.dates ? `${ps.dates.start} to ${ps.dates.end}` : NONE,
    testudoDates,
  );

  const notes = clean(
    [...ts.texts, ...(ts.footnote && footnote ? [footnote] : [])].join(" "),
  );
  push("notes", ps.notes ?? NONE, notes || NONE);

  const hasCounts = ts.open !== null && ts.total !== null;
  const [open, total, waitlist, holdfile] = seats ?? [null, null, null, null];
  push(
    "seats",
    seats ? `${open}/${total}` : NONE,
    hasCounts
      ? `${Math.max(0, ts.open ?? 0)}/${Math.max(0, ts.total ?? 0)}`
      : NONE,
  );
  if (seats && hasCounts) {
    const clamp = (n: number | null) => (n === null ? null : Math.max(0, n));
    push("waitlist", countText(waitlist), countText(clamp(ts.waitlist)));
    push("holdfile", countText(holdfile), countText(clamp(ts.holdfile)));
  }
}
