import { termLabel } from "~/core/catalog/terms";
import {
  COURSE_INDEX_MANIFEST_KEY,
  type Course,
  type CourseCode,
  type CourseIndexDept,
  type CourseIndexManifest,
  type CourseSearchFile,
  courseIndexDeptKey,
  courseSearchKey,
  type DeptChunk,
  type DeptCode,
  deptChunkKey,
  type GradeRecord,
  HISTORY_MANIFEST_KEY,
  historyDeptKey,
  type Manifest,
  MOST_REVIEWED_MAX,
  MOST_TAKEN_MAX,
  manifestKey,
  PLANETTERP_MANIFEST_KEY,
  type PlanetTerpDept,
  type PlanetTerpIndex,
  type PlanetTerpManifest,
  planetTerpDeptKey,
  planetTerpIndexKey,
  SCHEMA_VERSIONS,
  TERMS_KEY,
  type TermId,
  type TermsFile,
} from "~/core/schema";
import type { HistoryDept, HistoryManifest } from "~/core/schema/history";
import type { DemoDept, DemoIndex } from "./data/schema";

// The recorded numbers (./data) as the published files they came from, by
// DATA.md key, so the demo's pages load through the loaders the real ones
// use and nothing about them is a second version. Each file is built when
// it's read: a page needs a few of them.

type DemoDeptCode = "CHEM" | "CMSC" | "ECON" | "MATH";

/** The demo's departments, and how to get each one's numbers. */
const DEPTS: Record<DemoDeptCode, () => Promise<{ default: unknown }>> = {
  CHEM: () => import("./data/chem.json"),
  CMSC: () => import("./data/cmsc.json"),
  ECON: () => import("./data/econ.json"),
  MATH: () => import("./data/math.json"),
};

export const DEMO_DEPTS = Object.keys(DEPTS) as DemoDeptCode[];

/** Recorded as `DemoDeptSchema` by the script, and held to it by a test. */
export async function demoDept(code: DemoDeptCode): Promise<DemoDept> {
  return (await DEPTS[code]()).default as DemoDept;
}

async function demoIndex(): Promise<DemoIndex> {
  return (await import("./data/index.json")).default as unknown as DemoIndex;
}

/** One hash for every file: they never change under a reader. */
const HASH = "0000000000000000";

const record = ([counts, semesters, latestTermId]: NonNullable<
  DemoDept["courses"][number]["grades"]
>): GradeRecord => ({ counts, semesters, latestTermId });

const credits = ([min, max]: readonly [number, number]) => ({ min, max });

function planetTerpDept(d: DemoDept): PlanetTerpDept {
  return {
    schemaVersion: SCHEMA_VERSIONS.planetterp,
    dept: d.dept,
    instructors: Object.fromEntries(
      Object.entries(d.instructors).map(
        ([slug, [name, type, rating, reviewCount]]) => [
          slug,
          { slug, name, type, rating, reviewCount, latestReviewAt: null },
        ],
      ),
    ),
    names: d.names,
    courses: Object.fromEntries(
      d.courses.map((c) => [
        c.code,
        {
          all: c.grades ? record(c.grades) : null,
          byInstructor: Object.fromEntries(
            Object.entries(c.byInstructor).map(([slug, g]) => [
              slug,
              record(g),
            ]),
          ),
        },
      ]),
    ),
  };
}

/** The term's catalog: a section for each instructor, which is all Reviews reads. */
function deptChunk(d: DemoDept, termId: TermId): DeptChunk {
  const course = (c: DemoDept["courses"][number]): Course => ({
    code: c.code,
    title: c.title,
    credits: credits(c.credits),
    genEds: [],
    gradingMethods: [],
    permission: null,
    description: null,
    prerequisite: null,
    corequisite: null,
    restriction: null,
    otherNotes: [],
    crossListings: [],
    sections: (c.teaching ?? []).map((name, i) => ({
      code: String(101 + i).padStart(4, "0"),
      instructors: [name],
      delivery: "f2f",
      meetings: [],
      notes: null,
      restriction: null,
    })),
  });
  return {
    schemaVersion: SCHEMA_VERSIONS.catalog,
    termId,
    dept: d.dept,
    courses: d.courses.filter((c) => c.teaching).map(course),
  };
}

function courseIndexDept(d: DemoDept, term: TermId): CourseIndexDept {
  return {
    schemaVersion: SCHEMA_VERSIONS.courses,
    dept: d.dept,
    courses: d.courses.map((c) => ({
      code: c.code,
      title: c.title,
      credits: credits(c.credits),
      genEds: [],
      prerequisite: null,
      corequisite: null,
      restriction: null,
      crossListings: [],
      prereqs: { groups: [], complete: true },
      offered: [term],
    })),
  };
}

function historyDept(d: DemoDept): HistoryDept {
  return {
    schemaVersion: SCHEMA_VERSIONS.history,
    dept: d.dept,
    courses: d.courses.flatMap((c) => {
      const offerings = Object.entries(c.since ?? {})
        .sort(([a], [b]) => b.localeCompare(a))
        .map(([termId, names]) => ({
          termId,
          source: "terpsicle" as const,
          instructors: [...names].sort(),
          sections: [],
        }));
      return offerings.length > 0
        ? [{ code: c.code, title: c.title, offerings }]
        : [];
    }),
  };
}

const students = (c: DemoDept["courses"][number]) =>
  c.grades?.[0].reduce((sum, n) => sum + n, 0) ?? 0;

/** The index over the demo's departments: its lists only name pages it has. */
async function planetTerpIndex(): Promise<PlanetTerpIndex> {
  const [depts, { totals }] = await Promise.all([
    Promise.all(DEMO_DEPTS.map(demoDept)),
    demoIndex(),
  ]);
  const people = new Map<
    string,
    { name: string; depts: DeptCode[]; reviews: number; rating: number | null }
  >();
  for (const d of depts)
    for (const [slug, [name, , rating, reviews]] of Object.entries(
      d.instructors,
    )) {
      const known = people.get(slug);
      if (known) known.depts.push(d.dept);
      else people.set(slug, { name, depts: [d.dept], reviews, rating });
    }
  return {
    schemaVersion: SCHEMA_VERSIONS.planetterp,
    instructors: Object.fromEntries(
      [...people].map(([slug, p]) => [slug, [p.name, p.depts, p.reviews]]),
    ),
    mostTaken: depts
      .flatMap((d) => d.courses)
      .filter((c) => c.teaching)
      .sort((a, b) => students(b) - students(a))
      .slice(0, MOST_TAKEN_MAX)
      .map((c): [CourseCode, string, number] => [c.code, c.title, students(c)]),
    mostReviewed: [...people]
      .sort(([, a], [, b]) => b.reviews - a.reviews)
      .slice(0, MOST_REVIEWED_MAX)
      .map(([slug, p]) => [slug, p.name, p.reviews, p.rating]),
    totals,
  };
}

async function courseSearch(): Promise<CourseSearchFile> {
  const depts = await Promise.all(DEMO_DEPTS.map(demoDept));
  return {
    schemaVersion: SCHEMA_VERSIONS.courses,
    courses: depts.flatMap((d) =>
      d.courses.map((c): CourseSearchFile["courses"][number] => [
        c.code,
        c.title,
        c.credits[0],
        c.credits[1],
        [],
      ]),
    ),
  };
}

const listed = DEMO_DEPTS.map((code) => ({ code, hash: HASH }));

/** What's at `key`; undefined where a published file would be missing. */
export async function demoFile(key: string): Promise<unknown> {
  const index = await demoIndex();
  const { recordedAt, term } = index;
  const fixed: Record<string, () => unknown> = {
    [TERMS_KEY]: (): TermsFile => ({
      schemaVersion: SCHEMA_VERSIONS.catalog,
      generatedAt: recordedAt,
      terms: [
        {
          id: term,
          name: termLabel(term),
          season: term.endsWith("08") ? "fall" : "spring",
          year: Number(term.slice(0, 4)),
          status: "active",
          firstSeen: recordedAt,
          lastSeen: recordedAt,
        },
      ],
    }),
    [manifestKey(term)]: (): Manifest => ({
      schemaVersion: SCHEMA_VERSIONS.catalog,
      termId: term,
      generatedAt: recordedAt,
      catalogCrawledAt: recordedAt,
      departments: listed.map((d) => ({
        ...d,
        name: d.code,
        courseCount: 0,
        sectionCount: 0,
      })),
      seats: null,
      changes: null,
    }),
    [COURSE_INDEX_MANIFEST_KEY]: (): CourseIndexManifest => ({
      schemaVersion: SCHEMA_VERSIONS.courses,
      generatedAt: recordedAt,
      search: { hash: HASH },
      departments: listed,
    }),
    [courseSearchKey(HASH)]: courseSearch,
    [PLANETTERP_MANIFEST_KEY]: (): PlanetTerpManifest => ({
      schemaVersion: SCHEMA_VERSIONS.planetterp,
      generatedAt: recordedAt,
      gradesThrough: index.gradesThrough,
      departments: listed,
      source: {
        status: "ok",
        lastSuccessAt: recordedAt,
        gradesThrough: index.gradesThrough,
        latestReviewAt: index.latestReviewAt,
      },
      index: { hash: HASH },
    }),
    [planetTerpIndexKey(HASH)]: planetTerpIndex,
    [HISTORY_MANIFEST_KEY]: (): HistoryManifest => ({
      schemaVersion: SCHEMA_VERSIONS.history,
      generatedAt: recordedAt,
      terms: [],
      departments: listed,
    }),
  };
  const build = fixed[key];
  if (build) return build();
  for (const code of DEMO_DEPTS) {
    if (key === planetTerpDeptKey(code, HASH))
      return planetTerpDept(await demoDept(code));
    if (key === courseIndexDeptKey(code, HASH))
      return courseIndexDept(await demoDept(code), term);
    if (key === historyDeptKey(code, HASH))
      return historyDept(await demoDept(code));
    if (key === deptChunkKey(term, code, HASH))
      return deptChunk(await demoDept(code), term);
  }
  return undefined;
}
