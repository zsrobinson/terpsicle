// One-off fixtures: each builder returns a schema-valid object with
// deterministic defaults, shallow-merged with the overrides you pass.
// Defaults echo the mock catalog (CMSC351 in IRB 0324, Spring 2027), so a
// builder's output looks like real data. Use these instead of hand-rolling
// objects in tests (CLAUDE.md).
import {
  type AcademicCalendar,
  type Block,
  type Building,
  type BuildingsFile,
  type CatalogChange,
  type ChangesFile,
  type ChatAuthor,
  type ChatMessage,
  type Connection,
  type ConnectionEnd,
  type Course,
  type CourseGrades,
  type CourseIndexDept,
  type CourseIndexEntry,
  type CourseIndexManifest,
  type CourseSearchFile,
  connectionId,
  courseRoomId,
  DEFAULT_GENERATE_LIMITS,
  DEFAULT_MUST_HAVES,
  DEFAULT_TRAVEL_SETTINGS,
  type DeptChunk,
  type FeedItem,
  type FourYearSyncDoc,
  type GeneratedPlan,
  type GenerateRequest,
  GRADE_KEYS,
  type GradeCounts,
  type GradeKey,
  type GradeRecord,
  type Instructor,
  type Manifest,
  type ManifestDepartment,
  type MeUser,
  type MyReview,
  type PageReview,
  type Plan,
  type PlanCourse,
  type PlanetTerpDept,
  type PlanetTerpIndex,
  type PlanetTerpManifest,
  type PlanetTerpReview,
  type PlanetTerpSource,
  type PlanSyncDoc,
  PROBLEM_SEVERITY,
  type Problem,
  type PublicReview,
  type ReplyPreview,
  type ReviewSubmitInput,
  type ReviewsDept,
  type ReviewsManifest,
  type RouteGeometry,
  type SeatsFile,
  type SeatTuple,
  type SeatWatch,
  type Section,
  type SectionSnapshot,
  type SettingsDoc,
  type SettingsSyncDoc,
  type SharePayload,
  type Term,
  type TermsFile,
  type TimedMeeting,
  type TodoFeedState,
  type TodoItem,
  type TranscriptLine,
  type UntimedMeeting,
} from "~/core/schema";
import type { AccountData } from "~/core/schema/data-export";
import type { FeedbackContext, FeedbackItem } from "~/core/schema/feedback";
import type {
  FourYearCourseEntry,
  FourYearCreditEntry,
  FourYearDoc,
  FourYearTemplate,
  FourYearWildcardEntry,
} from "~/core/schema/four-year";
import type {
  HistoryCourse,
  HistoryDept,
  HistoryManifest,
  HistoryOffered,
  HistoryOffering,
  HistoryTerm,
} from "~/core/schema/history";
import {
  DEFAULT_NOTIFICATION_SETTINGS,
  type InboxItem,
} from "~/core/schema/notifications";
import type { SyncedTables } from "~/core/sync";

/** Term id of the mock catalog's active, default term (Spring 2027). */
export const fixtureTermId = "202701";
/** Term id of the mock catalog's archived term (Summer 2026). */
export const archivedFixtureTermId = "202605";

/** "Now" for fixtures: the recon capture morning. Pass it wherever core needs a time. */
export const FIXTURE_NOW = "2026-09-25T12:00:00.000Z";

/** A content hash that looks real. */
export const FIXTURE_HASH = "0123456789abcdef";

// ---------- catalog ----------

export function aTerm(overrides: Partial<Term> = {}): Term {
  return {
    id: fixtureTermId,
    name: "Spring 2027",
    season: "spring",
    year: 2027,
    status: "active",
    firstSeen: "2026-09-01T00:00:00.000Z",
    lastSeen: FIXTURE_NOW,
    ...overrides,
  };
}

export function aTermsFile(overrides: Partial<TermsFile> = {}): TermsFile {
  return {
    schemaVersion: 1,
    generatedAt: FIXTURE_NOW,
    terms: [aTerm()],
    ...overrides,
  };
}

/** A timed, in-person lecture: MWF 10:00–10:50am in IRB 0324. */
export function aTimedMeeting(
  overrides: Partial<Omit<TimedMeeting, "timed">> = {},
): TimedMeeting {
  return {
    timed: true,
    days: ["M", "W", "F"],
    start: 600,
    end: 650,
    kind: "lecture",
    building: "IRB",
    room: "0324",
    online: false,
    ...overrides,
  };
}

/** The usual meeting; an alias of `aTimedMeeting`. */
export const aMeeting = aTimedMeeting;

/** A meeting with no set time. Defaults to async online ("Class time/details on ELMS"). */
export function anUntimedMeeting(
  overrides: Partial<Omit<UntimedMeeting, "timed">> = {},
): UntimedMeeting {
  return {
    timed: false,
    kind: "lecture",
    building: null,
    room: null,
    online: true,
    ...overrides,
  };
}

/** Days TBA but with a room, as IDEA201 has. */
export function aTbaMeeting(
  overrides: Partial<Omit<UntimedMeeting, "timed">> = {},
): UntimedMeeting {
  return anUntimedMeeting({
    kind: "discussion",
    building: "ESJ",
    room: "2101",
    online: false,
    ...overrides,
  });
}

export function aSection(overrides: Partial<Section> = {}): Section {
  return {
    code: "0101",
    instructors: ["Ada Brandt"],
    delivery: "f2f",
    meetings: [aTimedMeeting()],
    notes: null,
    restriction: null,
    ...overrides,
  };
}

export function aCourse(overrides: Partial<Course> = {}): Course {
  return {
    code: "CMSC351",
    title: "Algorithms",
    credits: { min: 3, max: 3 },
    genEds: [],
    gradingMethods: ["Reg"],
    permission: null,
    description:
      "A systematic study of the complexity of some elementary algorithms related to sorting, graphs and trees, and combinatorics.",
    prerequisite: "Minimum grade of C- in CMSC250 and CMSC216.",
    corequisite: null,
    restriction: null,
    otherNotes: [],
    crossListings: [],
    sections: [aSection()],
    ...overrides,
  };
}

export function aDeptChunk(overrides: Partial<DeptChunk> = {}): DeptChunk {
  return {
    schemaVersion: 1,
    termId: fixtureTermId,
    dept: "CMSC",
    courses: [aCourse()],
    ...overrides,
  };
}

/** `[open, total, waitlist, holdfile]`; defaults to 12 of 36 open, waitlist 0, no holdfile. */
export function aSeatTuple(
  overrides: Partial<{
    open: number;
    total: number;
    waitlist: number | null;
    holdfile: number | null;
  }> = {},
): SeatTuple {
  const s = { open: 12, total: 36, waitlist: 0, holdfile: null, ...overrides };
  return [s.open, s.total, s.waitlist, s.holdfile];
}

export function aSeatsFile(overrides: Partial<SeatsFile> = {}): SeatsFile {
  return {
    schemaVersion: 1,
    termId: fixtureTermId,
    // Testudo's "Open Seats as of 09/24/2026 at 10:30 PM" (Eastern).
    asOf: "2026-09-25T02:30:00.000Z",
    seats: { "CMSC351-0101": aSeatTuple() },
    ...overrides,
  };
}

/** The parts of a section a plan snapshots. */
export function snapshotOf(section: Section): SectionSnapshot {
  return {
    instructors: section.instructors,
    delivery: section.delivery,
    meetings: section.meetings,
    ...(section.dates ? { dates: section.dates } : {}),
  };
}

export function aSectionSnapshot(
  overrides: Partial<SectionSnapshot> = {},
): SectionSnapshot {
  return { ...snapshotOf(aSection()), ...overrides };
}

export function aCatalogChange(
  overrides: Partial<Extract<CatalogChange, { kind: "changed" }>> = {},
): CatalogChange {
  return {
    kind: "changed",
    sectionKey: "CMSC351-0101",
    at: FIXTURE_NOW,
    before: aSectionSnapshot({
      meetings: [aTimedMeeting({ start: 540, end: 590 })],
    }),
    after: aSectionSnapshot(),
    ...overrides,
  };
}

export function aChangesFile(
  overrides: Partial<ChangesFile> = {},
): ChangesFile {
  return {
    schemaVersion: 1,
    termId: fixtureTermId,
    since: "2026-08-26T12:00:00.000Z",
    changes: [aCatalogChange()],
    ...overrides,
  };
}

export function aManifestDepartment(
  overrides: Partial<ManifestDepartment> = {},
): ManifestDepartment {
  return {
    code: "CMSC",
    name: "Computer Science",
    hash: FIXTURE_HASH,
    courseCount: 1,
    sectionCount: 1,
    ...overrides,
  };
}

export function aManifest(overrides: Partial<Manifest> = {}): Manifest {
  return {
    schemaVersion: 1,
    termId: fixtureTermId,
    generatedAt: FIXTURE_NOW,
    catalogCrawledAt: FIXTURE_NOW,
    departments: [aManifestDepartment()],
    seats: {
      hash: FIXTURE_HASH,
      asOf: "2026-09-25T02:30:00.000Z",
      fetchedAt: FIXTURE_NOW,
    },
    changes: { hash: FIXTURE_HASH, count: 1, latestAt: FIXTURE_NOW },
    ...overrides,
  };
}

// ---------- course index ----------

/** CMSC351 as the course index has it: listed in both mock terms. */
export function aCourseIndexEntry(
  overrides: Partial<CourseIndexEntry> = {},
): CourseIndexEntry {
  return {
    code: "CMSC351",
    title: "Algorithms",
    credits: { min: 3, max: 3 },
    genEds: [],
    prerequisite: "Minimum grade of C- in CMSC250 and CMSC216.",
    corequisite: null,
    restriction: null,
    crossListings: [],
    prereqs: { groups: [["CMSC250"], ["CMSC216"]], complete: true },
    offered: [fixtureTermId, archivedFixtureTermId],
    ...overrides,
  };
}

export function aCourseIndexDept(
  overrides: Partial<CourseIndexDept> = {},
): CourseIndexDept {
  return {
    schemaVersion: 1,
    dept: "CMSC",
    courses: [aCourseIndexEntry()],
    ...overrides,
  };
}

export function aCourseSearchFile(
  overrides: Partial<CourseSearchFile> = {},
): CourseSearchFile {
  return {
    schemaVersion: 1,
    courses: [["CMSC351", "Algorithms", 3, 3, []]],
    ...overrides,
  };
}

export function aCourseIndexManifest(
  overrides: Partial<CourseIndexManifest> = {},
): CourseIndexManifest {
  return {
    schemaVersion: 1,
    generatedAt: FIXTURE_NOW,
    search: { hash: FIXTURE_HASH },
    departments: [{ code: "CMSC", hash: FIXTURE_HASH }],
    ...overrides,
  };
}

// ---------- instructor history ----------

/** CMSC351 as our own record of a term has it: one section, one instructor. */
export function aHistoryCourse(
  overrides: Partial<HistoryCourse> = {},
): HistoryCourse {
  return {
    code: "CMSC351",
    title: "Algorithms",
    credits: { min: 3, max: 3 },
    source: "terpsicle",
    instructors: ["Ada Brandt"],
    sections: [{ code: "0101", instructors: ["Ada Brandt"] }],
    ...overrides,
  };
}

export function aHistoryTerm(
  overrides: Partial<HistoryTerm> = {},
): HistoryTerm {
  return {
    schemaVersion: 1,
    termId: fixtureTermId,
    courses: [aHistoryCourse()],
    ...overrides,
  };
}

/** One term of CMSC351 in a department file: Ada Brandt's section 0101. */
export function aHistoryOffering(
  overrides: Partial<HistoryOffering> = {},
): HistoryOffering {
  return {
    termId: fixtureTermId,
    source: "terpsicle",
    instructors: ["Ada Brandt"],
    sections: [{ code: "0101", instructors: ["Ada Brandt"] }],
    ...overrides,
  };
}

/** The falls from `from` through `to`, newest first: a fall-only course's offerings. */
export function everyFall(
  from: number,
  to: number,
  overrides: Partial<HistoryOffering> = {},
): HistoryOffering[] {
  const out: HistoryOffering[] = [];
  for (let year = to; year >= from; year--)
    out.push(aHistoryOffering({ termId: `${year}08`, ...overrides }));
  return out;
}

/** The history's CMSC file: CMSC351 in the fixture term. */
export function aHistoryDept(
  overrides: Partial<HistoryDept> = {},
): HistoryDept {
  return {
    schemaVersion: 1,
    dept: "CMSC",
    courses: [
      { code: "CMSC351", title: "Algorithms", offerings: [aHistoryOffering()] },
    ],
    ...overrides,
  };
}

/** Every fall and spring from Fall `from` through the fixture term, newest first. */
export function semestersOnRecord(from: number): string[] {
  const out: string[] = [];
  for (let year = Number(fixtureTermId.slice(0, 4)); year >= from; year--) {
    if (`${year}08` <= fixtureTermId) out.push(`${year}08`);
    if (year > from) out.push(`${year}01`);
  }
  return out;
}

/** The history's manifest: the given terms (newest first) and CMSC, all at FIXTURE_HASH. */
export function aHistoryManifest(
  terms: readonly string[] = [fixtureTermId],
  overrides: Partial<HistoryManifest> = {},
): HistoryManifest {
  return {
    schemaVersion: 1,
    generatedAt: FIXTURE_NOW,
    terms: terms.map((termId) => ({
      termId,
      hash: FIXTURE_HASH,
      courses: { terpsicle: 1, umdio: 0, planetterp: 0 },
    })),
    departments: [{ code: "CMSC", hash: FIXTURE_HASH }],
    ...overrides,
  };
}

/** The offered file: CMSC474 in the fall terms of three on record. */
export function anOfferedFile(
  overrides: Partial<HistoryOffered> = {},
): HistoryOffered {
  return {
    schemaVersion: 1,
    terms: ["202508", "202601", "202608"],
    courses: [["CMSC474", "Computational Game Theory", 3, 3, "5"]],
    ...overrides,
  };
}

// ---------- plans and blocks ----------

export function aPlanCourse(overrides: Partial<PlanCourse> = {}): PlanCourse {
  const sectionCode =
    overrides.sectionCode === undefined ? "0101" : overrides.sectionCode;
  return {
    courseCode: "CMSC351",
    sectionCode,
    snapshot: sectionCode === null ? null : aSectionSnapshot(),
    ...overrides,
  };
}

/** A saved-for-later course: in the plan, not placed. */
export function aSavedCourse(courseCode = "MUSC130"): PlanCourse {
  return { courseCode, sectionCode: null, snapshot: null };
}

export function aPlan(overrides: Partial<Plan> = {}): Plan {
  return {
    id: "plan_fixture_a",
    termId: fixtureTermId,
    name: "Schedule A",
    order: 0,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    courses: [aPlanCourse()],
    ...overrides,
  };
}

export function aBlock(overrides: Partial<Block> = {}): Block {
  return {
    id: "block_fixture_1",
    termId: fixtureTermId,
    label: "Lunch",
    days: ["M", "W", "F"],
    start: 720,
    end: 780,
    ...overrides,
  };
}

/** The settings doc (plan sync): one block, one course color, default travel. */
export function aSettingsDoc(
  overrides: Partial<SettingsDoc> = {},
): SettingsDoc {
  const mainPlans = overrides.mainPlans ?? {};
  return {
    blocks: [aBlock()],
    colors: { CMSC351: "blue" },
    travel: DEFAULT_TRAVEL_SETTINGS,
    mainPlans,
    // As every push writes it (settingsDocOf): the same map, its old name.
    chatPlans: mainPlans,
    prefs: {},
    ...overrides,
  };
}

/**
 * A plan's doc as the server returns it, at rev 1. Its id follows the body's;
 * pass `body: null` and an `id` for a tombstone.
 */
export function aPlanSyncDoc(
  overrides: Partial<PlanSyncDoc> = {},
): PlanSyncDoc {
  const body = overrides.body === undefined ? aPlan() : overrides.body;
  return {
    kind: "plan",
    id: body?.id ?? "plan_fixture_a",
    rev: 1,
    updatedAt: FIXTURE_NOW,
    ...overrides,
    body,
  };
}

/**
 * A four-year doc as the server returns it, at rev 1, its body already a
 * whole `FourYearDoc` (as the device reads it). Its id follows the body's;
 * pass `body: null` and an `id` for a tombstone.
 */
export function aFourYearSyncDoc(
  overrides: Partial<Omit<FourYearSyncDoc, "body">> & {
    body?: FourYearDoc | null;
  } = {},
): Omit<FourYearSyncDoc, "body"> & { body: FourYearDoc | null } {
  const body = overrides.body === undefined ? aFourYear() : overrides.body;
  return {
    kind: "four-year",
    id: body?.id ?? "fouryear_fixture_a",
    rev: 1,
    updatedAt: FIXTURE_NOW,
    ...overrides,
    body,
  };
}

/** The settings doc as the server returns it, at rev 1. */
export function aSettingsSyncDoc(
  overrides: Partial<SettingsSyncDoc> = {},
): SettingsSyncDoc {
  return {
    kind: "settings",
    id: "settings",
    rev: 1,
    updatedAt: FIXTURE_NOW,
    body: aSettingsDoc(),
    ...overrides,
  };
}

export function aSharePayload(
  overrides: Partial<SharePayload> = {},
): SharePayload {
  return {
    v: 1,
    termId: fixtureTermId,
    name: "Schedule A",
    sections: ["CMSC351-0101"],
    ...overrides,
  };
}

// ---------- PlanetTerp ----------

export function anInstructor(overrides: Partial<Instructor> = {}): Instructor {
  return {
    slug: "brandt",
    name: "Ada Brandt",
    type: "professor",
    rating: 4.2,
    reviewCount: 61,
    latestReviewAt: "2026-04-29T15:02:11.000Z",
    ...overrides,
  };
}

/** A typical upper-level distribution (about 64% A or B), in `GRADE_KEYS` order. */
const TYPICAL_GRADES: Record<GradeKey, number> = {
  "A+": 12,
  A: 38,
  "A-": 21,
  "B+": 17,
  B: 22,
  "B-": 11,
  "C+": 8,
  C: 10,
  "C-": 5,
  "D+": 2,
  D: 3,
  "D-": 1,
  F: 6,
  W: 7,
  Other: 2,
};

/** 15 counts in `GRADE_KEYS` order as the tuple type (missing values are 0). */
export function gradeCountsFrom(values: readonly number[]): GradeCounts {
  const [a, b, c, d, e, f, g, h, i, j, k, l, m, n, o] = values;
  return [
    a ?? 0,
    b ?? 0,
    c ?? 0,
    d ?? 0,
    e ?? 0,
    f ?? 0,
    g ?? 0,
    h ?? 0,
    i ?? 0,
    j ?? 0,
    k ?? 0,
    l ?? 0,
    m ?? 0,
    n ?? 0,
    o ?? 0,
  ];
}

/** Grade counts keyed by letter; unspecified letters take typical values. */
export function someGrades(
  overrides: Partial<Record<GradeKey, number>> = {},
): GradeCounts {
  const all = { ...TYPICAL_GRADES, ...overrides };
  return gradeCountsFrom(GRADE_KEYS.map((key) => all[key]));
}

export function aGradeRecord(
  overrides: Partial<GradeRecord> = {},
): GradeRecord {
  return {
    counts: someGrades(),
    semesters: 6,
    latestTermId: "202501",
    ...overrides,
  };
}

export function someCourseGrades(
  overrides: Partial<CourseGrades> = {},
): CourseGrades {
  return {
    all: aGradeRecord(),
    byInstructor: { brandt: aGradeRecord() },
    ...overrides,
  };
}

export function aPlanetTerpDept(
  overrides: Partial<PlanetTerpDept> = {},
): PlanetTerpDept {
  return {
    schemaVersion: 1,
    dept: "CMSC",
    instructors: { brandt: anInstructor() },
    names: { "ada brandt": "brandt" },
    courses: { CMSC351: someCourseGrades() },
    ...overrides,
  };
}

/** PlanetTerp's index: Ada Brandt in CMSC, and CMSC351 most taken. */
export function aPlanetTerpIndex(
  overrides: Partial<PlanetTerpIndex> = {},
): PlanetTerpIndex {
  return {
    schemaVersion: 1,
    instructors: { brandt: ["Ada Brandt", ["CMSC"]] },
    mostTaken: [["CMSC351", "Algorithms", 13592]],
    mostReviewed: [["brandt", "Ada Brandt", 61, 4.2]],
    ...overrides,
  };
}

/** PlanetTerp's manifest, listing CMSC at FIXTURE_HASH. */
export function aPlanetTerpManifest(
  overrides: Partial<PlanetTerpManifest> = {},
): PlanetTerpManifest {
  return {
    schemaVersion: 1,
    generatedAt: FIXTURE_NOW,
    gradesThrough: "202501",
    departments: [{ code: "CMSC", hash: FIXTURE_HASH }],
    source: aPlanetTerpSource(),
    ...overrides,
  };
}

export function aPlanetTerpSource(
  overrides: Partial<PlanetTerpSource> = {},
): PlanetTerpSource {
  return {
    status: "ok",
    lastSuccessAt: FIXTURE_NOW,
    gradesThrough: "202501",
    latestReviewAt: "2026-04-29T15:02:11.000Z",
    ...overrides,
  };
}

// ---------- Terpsicle reviews' numbers ----------

export function aReviewsDept(
  overrides: Partial<ReviewsDept> = {},
): ReviewsDept {
  return {
    schemaVersion: 1,
    dept: "CMSC",
    instructors: {
      brandt: { rating: 4.6, reviewCount: 13, latestReviewMonth: "2026-09" },
    },
    names: {},
    ...overrides,
  };
}

export function aReviewsManifest(
  overrides: Partial<ReviewsManifest> = {},
): ReviewsManifest {
  return {
    schemaVersion: 1,
    generatedAt: FIXTURE_NOW,
    departments: [{ code: "CMSC", hash: FIXTURE_HASH }],
    ...overrides,
  };
}

// ---------- geo and travel ----------

export function aBuilding(overrides: Partial<Building> = {}): Building {
  return {
    code: "IRB",
    number: "432",
    name: "Brendan Iribe Center for Computer Science and Engineering",
    lat: 38.989206,
    lng: -76.936248,
    ...overrides,
  };
}

export function aBuildingsFile(
  overrides: Partial<BuildingsFile> = {},
): BuildingsFile {
  return {
    schemaVersion: 1,
    buildings: [aBuilding()],
    offCampus: [],
    ...overrides,
  };
}

export function aRouteGeometry(
  overrides: Partial<RouteGeometry> = {},
): RouteGeometry {
  return {
    schemaVersion: 1,
    from: "IRB",
    to: "CSI",
    mode: "standard",
    lengthFeet: 197,
    coordinates: [
      [-76.936134, 38.98898],
      [-76.936057, 38.988965],
      [-76.935939, 38.989311],
    ],
    source: "umd-gis",
    fetchedAt: "2026-09-25T07:45:00.000Z",
    ...overrides,
  };
}

function aConnectionEnd(overrides: Partial<ConnectionEnd>): ConnectionEnd {
  return {
    sectionKey: "CMSC351-0101",
    meetingIndex: 0,
    building: "IRB",
    room: "0324",
    time: 650,
    ...overrides,
  };
}

/** STAT400 in ESJ at 10:50 to CMSC351 in CSI at 11:00: 1,999 ft, 8 min at typical pace, tight. */
export function aConnection(overrides: Partial<Connection> = {}): Connection {
  const from = aConnectionEnd({
    sectionKey: "STAT400-0101",
    building: "ESJ",
    room: "0202",
    time: 650,
  });
  const to = aConnectionEnd({
    sectionKey: "CMSC351-0301",
    building: "CSI",
    room: "1115",
    time: 660,
  });
  return {
    id: connectionId("M", from, to),
    day: "M",
    from,
    to,
    gapMinutes: 10,
    distanceFeet: 1999,
    walkMinutes: 8,
    verdict: "tight",
    mode: "standard",
    ...overrides,
  };
}

// ---------- calendar ----------

/** Spring 2027 from provost.umd.edu/calendar.md (captured 2026-09-25). */
export function aPublishedCalendar(
  overrides: Partial<Extract<AcademicCalendar, { status: "published" }>> = {},
): AcademicCalendar {
  return {
    status: "published",
    schemaVersion: 1,
    termId: fixtureTermId,
    source: "https://provost.umd.edu/calendar.md",
    fetchedAt: FIXTURE_NOW,
    classesStart: "2027-01-27",
    classesEnd: "2027-05-11",
    noClasses: [
      { name: "Spring Break", start: "2027-03-14", end: "2027-03-21" },
    ],
    ...overrides,
  };
}

export function anUnpublishedCalendar(
  overrides: Partial<
    Extract<AcademicCalendar, { status: "not-published" }>
  > = {},
): AcademicCalendar {
  return {
    status: "not-published",
    schemaVersion: 1,
    termId: archivedFixtureTermId,
    source: "https://provost.umd.edu/calendar.md",
    fetchedAt: FIXTURE_NOW,
    ...overrides,
  };
}

// ---------- todo ----------

/** An ELMS assignment as `parseIcs` reads it: CMSC216's Project 2, due 11:59pm on Sep 29. */
export function aFeedItem(overrides: Partial<FeedItem> = {}): FeedItem {
  return {
    uid: "event-assignment-4410001",
    source: "elms",
    title: "Project 2",
    courseLabel: "CMSC216-0103: Introduction to Computer Systems",
    courseCodes: ["CMSC216"],
    sectionCode: "0103",
    kind: "assignment",
    kindFrom: "uid",
    dueAt: "2026-09-30T03:59:00.000Z",
    dueDate: "2026-09-29",
    endAt: null,
    link: "https://elms.umd.edu/courses/1300001/assignments/4410001",
    ...overrides,
  };
}

/** The same assignment as the app gets it from `todo/list`. */
export function aTodoItem(overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    uid: "event-assignment-4410001",
    source: "elms",
    title: "Project 2",
    courseLabel: "CMSC216-0103: Introduction to Computer Systems",
    courseCode: "CMSC216",
    sectionCode: "0103",
    kind: "assignment",
    dueAt: "2026-09-30T03:59:00.000Z",
    dueDate: "2026-09-29",
    link: "https://elms.umd.edu/courses/1300001/assignments/4410001",
    ...overrides,
  };
}

/** An own task as the app gets it from `todo/list`: no date, no course. */
export function anOwnTask(overrides: Partial<TodoItem> = {}): TodoItem {
  return {
    uid: "own-5b0c2a4e-7d1f-4c1a-9f0e-2b7c3d4e5f60",
    source: "own",
    title: "Email Dr. Kim about the lab",
    courseLabel: null,
    courseCode: null,
    sectionCode: null,
    kind: "assignment",
    dueAt: null,
    dueDate: null,
    link: null,
    ...overrides,
  };
}

/** A healthy ELMS feed, read a few minutes before `FIXTURE_NOW`. */
export function aTodoFeedState(
  overrides: Partial<TodoFeedState> = {},
): TodoFeedState {
  return {
    source: "elms",
    status: "active",
    lastSuccessAt: "2026-09-25T11:46:00.000Z",
    lastFetchAt: "2026-09-25T11:46:00.000Z",
    lastError: null,
    itemCount: 6,
    ...overrides,
  };
}

// ---------- computed contracts ----------

export function aGenerateRequest(
  overrides: Partial<GenerateRequest> = {},
): GenerateRequest {
  return {
    termId: fixtureTermId,
    items: [
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "CMSC330", required: true },
      {
        kind: "pick",
        id: "pick-humanities",
        count: 1,
        courses: [{ courseCode: "MUSC130" }, { courseCode: "PHIL140" }],
      },
    ],
    mustHaves: DEFAULT_MUST_HAVES,
    rankBy: { preset: "compact" },
    blocks: [],
    travel: DEFAULT_TRAVEL_SETTINGS,
    limits: DEFAULT_GENERATE_LIMITS,
    ...overrides,
  };
}

/**
 * One of Generate's results: CMSC351 and CMSC330, three days, a 10am start.
 * `stats` and `breakdown` merge over the defaults, so a test sets only the
 * number it's about.
 */
export function aGeneratedPlan(
  overrides: Omit<Partial<GeneratedPlan>, "stats" | "breakdown"> & {
    stats?: Partial<GeneratedPlan["stats"]>;
    breakdown?: Partial<GeneratedPlan["breakdown"]>;
  } = {},
): GeneratedPlan {
  const { stats, breakdown, ...rest } = overrides;
  return {
    id: "CMSC330-0101,CMSC351-0101",
    sections: ["CMSC330-0101", "CMSC351-0101"],
    skipped: [],
    filled: [],
    score: 0.5,
    breakdown: {
      compact: 1,
      "fewer-days": 0.5,
      "later-starts": 0.5,
      "best-rated": 0.5,
      "higher-gpa": 0.5,
      "safest-seats": 0.5,
      ...breakdown,
    },
    stats: {
      credits: 6,
      daysOnCampus: 3,
      firstClass: 600,
      lastClass: 900,
      avgRating: null,
      avgGpa: null,
      fewestOpenSeats: null,
      ...stats,
    },
    equivalents: { count: 1, byCourse: [] },
    ...rest,
  };
}

/** Defaults to a "full" warning on CMSC351 0101 with a switch fix. */
export function aProblem(overrides: Partial<Problem> = {}): Problem {
  const kind = overrides.kind ?? "full";
  return {
    id: `${kind}:CMSC351-0101`,
    severity: PROBLEM_SEVERITY[kind],
    kind,
    subjects: [{ kind: "section", sectionKey: "CMSC351-0101" }],
    title: [
      { kind: "section", sectionKey: "CMSC351-0101" },
      { kind: "text", text: " is full" },
    ],
    detail: [{ kind: "text", text: "14 on the waitlist" }],
    fix: {
      kind: "switch",
      sectionKey: "CMSC351-0201",
      label: "Switch to 0201",
      change: [
        { kind: "days", days: ["Tu", "Th"] },
        { kind: "text", text: " " },
        { kind: "time", minutes: 930 },
        { kind: "text", text: " · Open 12" },
      ],
    },
    ...overrides,
  };
}

/** tstudent, signed in (what POST /api/me answers). */
export function aMeUser(overrides: Partial<MeUser> = {}): MeUser {
  return {
    id: "tstudent",
    name: "Test Student",
    email: "tstudent@terpmail.umd.edu",
    isAdmin: false,
    createdAt: "2026-09-01T00:00:00.000Z",
    ...overrides,
  };
}

/** An unread mention in CMSC351's course room, as `notifications/inbox` lists it. */
export function anInboxItem(overrides: Partial<InboxItem> = {}): InboxItem {
  return {
    id: "n_mention_1",
    type: "chat-mention",
    product: "chat",
    title: "Maya in CMSC351",
    body: "are we meeting at McKeldin at 7? I booked 2nd floor",
    url: "/chat/CMSC351/everyone",
    count: 1,
    createdAt: "2026-09-27T22:28:00.000Z",
    readAt: null,
    ...overrides,
  };
}

/** A watch on CMSC351 0101 (full in the mock seats), with no alert yet. */
export function aSeatWatch(overrides: Partial<SeatWatch> = {}): SeatWatch {
  return {
    termId: fixtureTermId,
    sectionKey: "CMSC351-0101",
    createdAt: "2026-09-24T14:00:00.000Z",
    lastNotifiedAt: null,
    ...overrides,
  };
}

// ---------- Terpsicle Reviews ----------

/** A clean review of Ada Brandt (the PlanetTerp fixture's "brandt") in CMSC351. */
export function aReviewSubmitInput(
  overrides: Partial<ReviewSubmitInput> = {},
): ReviewSubmitInput {
  return {
    instructorId: null,
    reviewedName: "Ada Brandt",
    dept: "CMSC",
    course: "CMSC351",
    termId: "202601",
    rating: 4,
    grade: "A-",
    body: "Lectures were clear and the problem sets matched the exams. Office hours were worth it.",
    ...overrides,
  };
}

/** A published review as readers get it from reviews/list: no author, month only. */
export function aPublicReview(
  overrides: Partial<PublicReview> = {},
): PublicReview {
  return {
    id: "rvPublicReview00000001",
    course: "CMSC351",
    termId: "202601",
    rating: 4,
    grade: "A-",
    body: "Lectures were clear and the problem sets matched the exams. Office hours were worth it.",
    createdMonth: "2026-10",
    edited: false,
    ...overrides,
  };
}

/** One of ours on a Reviews page, with who it's about. */
export function aPageReview(overrides: Partial<PageReview> = {}): PageReview {
  return { ...aPublicReview(), instructorId: "brandt", ...overrides };
}

/** A PlanetTerp review as a Reviews page shows it. */
export function aPlanetTerpReview(
  overrides: Partial<PlanetTerpReview> = {},
): PlanetTerpReview {
  return {
    id: "0123456789abcdef",
    instructorId: "brandt",
    course: "CMSC351",
    rating: 5,
    expectedGrade: "A",
    body: "Hard but fair. Go to every lecture and start the homework early.",
    createdMonth: "2025-12",
    createdDate: `${overrides.createdMonth ?? "2025-12"}-14`,
    ...overrides,
  };
}

/** One of your own reviews as reviews/mine returns it: posted, nothing waiting. */
export function aMyReview(overrides: Partial<MyReview> = {}): MyReview {
  return {
    id: "rvPublicReview00000001",
    instructorId: "brandt",
    instructorName: "Ada Brandt",
    reviewedName: "Ada Brandt",
    course: "CMSC351",
    termId: "202601",
    rating: 4,
    grade: "A-",
    body: "Lectures were clear and the problem sets matched the exams. Office hours were worth it.",
    status: "published",
    reason: null,
    pendingEdit: null,
    createdAt: "2026-10-02T14:00:00.000Z",
    publishedAt: "2026-10-02T14:00:04.000Z",
    editedAt: null,
    ...overrides,
  };
}

// ---------- chat ----------

export function aChatAuthor(overrides: Partial<ChatAuthor> = {}): ChatAuthor {
  return {
    directoryId: "noorh",
    name: "Noor Haddad",
    ...overrides,
  };
}

/** The quote of a message a reply answers: Noor's, in one line. */
export function aReplyPreview(
  overrides: Partial<ReplyPreview> = {},
): ReplyPreview {
  return {
    id: "msg_fixture_00",
    authorName: "Noor Haddad",
    text: "is the midterm cumulative?",
    deleted: false,
    ...overrides,
  };
}

/**
 * A visible message in CMSC351's course room, with no reactions. With
 * `replyTo`, a reply, quoting `aReplyPreview` unless `replyPreview` says
 * otherwise.
 */
export function aChatMessage(
  overrides: Partial<ChatMessage> = {},
): ChatMessage {
  const replyTo = overrides.replyTo ?? null;
  return {
    id: "msg_fixture_01",
    room: courseRoomId(fixtureTermId, "CMSC351"),
    author: aChatAuthor(),
    text: "review and a worksheet. bring a laptop",
    createdAt: FIXTURE_NOW,
    editedAt: null,
    replyTo,
    replyPreview: replyTo === null ? null : aReplyPreview({ id: replyTo }),
    reactions: {},
    moderation: { state: "visible" },
    deleted: false,
    ...overrides,
  };
}

// ---------- four-year plan ----------

/** A finished UMD course as `parseTranscript` reads it: CMSC131 in the fall before the fixture term. */
export function aTranscriptLine(
  overrides: Partial<TranscriptLine> = {},
): TranscriptLine {
  return {
    term: "202608",
    code: "CMSC131",
    title: "OBJECT-ORIENTED PROG I",
    grade: "A",
    credits: 4,
    earned: 4,
    qualityPoints: 16,
    genEds: [],
    via: "umd",
    equivalentOf: null,
    equivalentPattern: null,
    sectionCode: null,
    inProgress: false,
    ...overrides,
  };
}

/** Terpsicle Plan's four-year doc: an empty "My plan" from Fall 2026, the fall before the fixture term. */
export function aFourYear(overrides: Partial<FourYearDoc> = {}): FourYearDoc {
  return {
    id: "fouryear_fixture_a",
    name: "My plan",
    firstTermId: "202608",
    entries: [],
    grades: {},
    template: null,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    ...overrides,
  };
}

/** A typed course block: CMSC351 in the fixture term. */
export function aFourYearEntry(
  overrides: Partial<FourYearCourseEntry> = {},
): FourYearCourseEntry {
  return {
    kind: "course",
    id: "entry_fixture_1",
    term: fixtureTermId,
    code: "CMSC351",
    credits: null,
    genEdChoices: {},
    source: "typed",
    transcript: null,
    ...overrides,
  };
}

/** A placeholder block: CMSC4XX, 3 credits, in the fixture term. */
export function aFourYearWildcardEntry(
  overrides: Partial<FourYearWildcardEntry> = {},
): FourYearWildcardEntry {
  return {
    kind: "wildcard",
    id: "entry_fixture_w",
    term: fixtureTermId,
    wildcard: { kind: "pattern", pattern: "CMSC4XX" },
    credits: 3,
    source: "typed",
    ...overrides,
  };
}

/** Transfer credit with no UMD course: "CHEM 1XX, 4 credits", before UMD. */
export function aFourYearCreditEntry(
  overrides: Partial<FourYearCreditEntry> = {},
): FourYearCreditEntry {
  return {
    kind: "credit",
    id: "entry_fixture_c",
    term: "before",
    title: "GENERAL CHEMISTRY",
    credits: 4,
    genEds: [],
    source: "transcript",
    ...overrides,
  };
}

/**
 * A two-semester sample plan: CMSC131 then CMSC132, with a DSHS
 * placeholder, from the fixture's courses.
 */
export function aFourYearTemplate(
  overrides: Partial<FourYearTemplate> = {},
): FourYearTemplate {
  return {
    id: "test-2026",
    name: "Computer Science",
    department: "Department of Computer Science",
    college: "College of Computer, Mathematical, and Natural Sciences",
    year: "2026–27",
    summary: "The first year of the major.",
    credit: "A sample from the Department of Computer Science.",
    sourceUrl: "https://undergrad.cs.umd.edu/degree-requirements-cs-major",
    semesters: [
      {
        index: 0,
        credits: 7,
        entries: [
          { kind: "course", code: "CMSC131" },
          {
            kind: "wildcard",
            wildcard: { kind: "gen-ed", code: "DSHS" },
            credits: 3,
          },
        ],
      },
      { index: 1, credits: 4, entries: [{ kind: "course", code: "CMSC132" }] },
    ],
    ...overrides,
  };
}

/** "What I was doing" for a bug on the scheduler: Chrome, dark, one error. */
export function aFeedbackContext(
  overrides: Partial<FeedbackContext> = {},
): FeedbackContext {
  return {
    version: "abc1234",
    browser: "Chrome 141 · macOS",
    screen: { width: 1512, height: 982, dpr: 2 },
    viewport: { width: 1280, height: 800 },
    online: true,
    theme: "dark",
    route: "/schedule?tab=travel",
    actions: [
      {
        type: "nav",
        at: Date.parse(FIXTURE_NOW) - 60_000,
        route: "/schedule?tab=travel",
      },
      {
        type: "event",
        at: Date.parse(FIXTURE_NOW) - 30_000,
        name: "route_map_shown",
        props: { mode: "walk", hasGeometry: true },
      },
      {
        type: "error",
        at: Date.parse(FIXTURE_NOW) - 20_000,
        name: "TypeError",
        message: "Cannot read properties of undefined (reading 'getCanvas')",
        stack:
          "TypeError: …\n    at f (https://terpsicle.com/assets/map-B3kd92Jd.js:1:2)",
      },
    ],
    plan: {
      termId: fixtureTermId,
      name: "Schedule A",
      sections: ["CMSC351 0101"],
      bookmarks: ["MUSC130"],
      blocks: [{ label: "Lunch", days: "MWF", start: "12:00", end: "13:00" }],
    },
    settings: { sidebarOpen: true, termId: fixtureTermId },
    ...overrides,
  };
}

/** A new bug on the scheduler from the inbox (`admin/feedback/list`), with a screenshot. */
export function aFeedback(overrides: Partial<FeedbackItem> = {}): FeedbackItem {
  return {
    id: "FBAAAAAAAAAAAAAAAAAAAA",
    kind: "bug",
    product: "schedule",
    path: "/schedule?tab=travel",
    text: "The route map stays blank after I pick a section.",
    expected: "A walking route between my classes.",
    hasScreenshot: true,
    hasElementShot: false,
    context: aFeedbackContext(),
    element: null,
    host: "terpsicle.com",
    reply: false,
    status: "new",
    groupId: null,
    note: null,
    createdAt: FIXTURE_NOW,
    updatedAt: FIXTURE_NOW,
    closedAt: null,
    ...overrides,
  };
}

// ---------- your data (the data file) ----------

/** What a device syncs (`SyncedTables`): Plan A, the fixture block and color, no four-year plan. */
export function aSyncedTables(
  overrides: Partial<SyncedTables> = {},
): SyncedTables {
  return {
    plans: [aPlan()],
    blocks: [aBlock()],
    colors: { CMSC351: "blue" },
    travel: DEFAULT_TRAVEL_SETTINGS,
    mainPlans: {},
    fourYear: [],
    prefs: {},
    ...overrides,
  };
}

/** What `account/export` answers for the test student: two own tasks, a watch, a room, a message. */
export function anAccountData(
  overrides: Partial<AccountData> = {},
): AccountData {
  return {
    profile: {
      id: "tstudent",
      name: "Test Student",
      email: "tstudent@terpmail.umd.edu",
      createdAt: FIXTURE_NOW,
    },
    todo: {
      tasks: [
        {
          uid: "own-reading-group-0001",
          title: "Read chapter 4 with the study group",
          courseCode: "CMSC351",
          dueDate: "2026-10-07",
          dueTime: null,
          done: false,
        },
        {
          uid: "own-problem-set-0002",
          title: "Problem set 3",
          courseCode: null,
          dueDate: "2026-10-09",
          dueTime: 23 * 60 + 59,
          done: true,
        },
      ],
      hiddenCourses: [],
    },
    seatWatches: [
      {
        termId: fixtureTermId,
        sectionKey: "CMSC351-0101",
        createdAt: FIXTURE_NOW,
      },
    ],
    notificationSettings: DEFAULT_NOTIFICATION_SETTINGS,
    chat: {
      rooms: [
        { termId: fixtureTermId, courseCode: "CMSC351", sectionCode: "0101" },
      ],
      follows: [],
      muted: [],
      messages: [
        {
          termId: fixtureTermId,
          courseCode: "CMSC351",
          roomId: courseRoomId(fixtureTermId, "CMSC351"),
          id: "01JAAAAAAAAAAAAAAAAAAAAAA1",
          body: "Is anyone else doing the problem set tonight?",
          replyTo: null,
          status: "visible",
          createdAt: FIXTURE_NOW,
          editedAt: null,
        },
      ],
    },
    reviews: [],
    ...overrides,
  };
}
