// Records the numbers behind Reviews' demo (/reviews/demo) into
// src/features/reviews/demo/data: a few departments' courses, with who
// teaches and taught them, their grades and ratings. All of it is Terpsicle's
// own published files; nothing is asked of PlanetTerp. Two things those files
// don't have, a course's own rating and its grades by term, were recorded for
// CMSC351 when the demo was one page: cmsc351.json, which this leaves alone.
// (`reviews/page` answers with a course's rating too, but over the newest few
// reviews of each instructor while our pages are off, so it isn't one.)
//
//   pnpm tsx scripts/record-reviews-demo.ts
import { writeFileSync } from "node:fs";
import path from "node:path";
import type { z } from "zod";
import { pickTerm } from "../src/core/catalog/terms";
import {
  COURSE_INDEX_MANIFEST_KEY,
  CourseIndexDeptSchema,
  CourseIndexManifestSchema,
  courseIndexDeptKey,
  DeptChunkSchema,
  deptChunkKey,
  HISTORY_MANIFEST_KEY,
  historyDeptKey,
  instructorNameKey,
  ManifestSchema,
  manifestKey,
  PLANETTERP_MANIFEST_KEY,
  PlanetTerpDeptSchema,
  PlanetTerpIndexSchema,
  PlanetTerpManifestSchema,
  planetTerpDeptKey,
  planetTerpIndexKey,
  TERMS_KEY,
  TermsFileSchema,
} from "../src/core/schema";
import {
  HistoryDeptSchema,
  HistoryManifestSchema,
} from "../src/core/schema/history";
import {
  type DemoDept,
  DemoDeptSchema,
  type DemoIndex,
  DemoIndexSchema,
} from "../src/features/reviews/demo/data/schema";
import { isMain, ROOT } from "./lib/source-files";

const DEPTS = ["CHEM", "CMSC", "ECON", "MATH"];
/** Graduate courses stay out: the demo is what an undergraduate looks up. */
const isUndergraduate = (code: string) => Number(code.slice(4, 7)) < 500;
const DATA = "https://terpsicle.com/data";
const OUT = path.join(ROOT, "src/features/reviews/demo/data");

async function read<T>(key: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(`${DATA}/${key}`);
  if (!response.ok) throw new Error(`${key} answered ${response.status}`);
  return schema.parse(await response.json());
}

const write = (name: string, value: unknown) =>
  writeFileSync(path.join(OUT, name), `${JSON.stringify(value)}\n`);

async function main() {
  const [terms, planetTerp, history, courses] = await Promise.all([
    read(TERMS_KEY, TermsFileSchema),
    read(PLANETTERP_MANIFEST_KEY, PlanetTerpManifestSchema),
    read(HISTORY_MANIFEST_KEY, HistoryManifestSchema),
    read(COURSE_INDEX_MANIFEST_KEY, CourseIndexManifestSchema),
  ]);
  const term = pickTerm(terms.terms, null);
  const { gradesThrough, index: indexFile, source } = planetTerp;
  if (!term || !gradesThrough || !indexFile)
    throw new Error("The published files aren't whole");
  const [catalog, index] = await Promise.all([
    read(manifestKey(term.id), ManifestSchema),
    read(planetTerpIndexKey(indexFile.hash), PlanetTerpIndexSchema),
  ]);
  if (!index.totals) throw new Error("The index has no totals");
  const recorded: DemoIndex = DemoIndexSchema.parse({
    recordedAt: new Date().toISOString(),
    term: term.id,
    gradesThrough,
    latestReviewAt: source?.latestReviewAt ?? null,
    totals: index.totals,
  });
  write("index.json", recorded);

  for (const dept of DEPTS) {
    const hash = (list: readonly { code: string; hash: string }[]) => {
      const found = list.find((d) => d.code === dept);
      if (!found) throw new Error(`No ${dept}`);
      return found.hash;
    };
    const [pt, past, listed, now] = await Promise.all([
      read(
        planetTerpDeptKey(dept, hash(planetTerp.departments)),
        PlanetTerpDeptSchema,
      ),
      read(historyDeptKey(dept, hash(history.departments)), HistoryDeptSchema),
      read(
        courseIndexDeptKey(dept, hash(courses.departments)),
        CourseIndexDeptSchema,
      ),
      read(
        deptChunkKey(term.id, dept, hash(catalog.departments)),
        DeptChunkSchema,
      ),
    ]);
    const kept: DemoDept["courses"] = [];
    for (const entry of listed.courses) {
      const { code } = entry;
      const grades = pt.courses[code];
      const current = now.courses.find((c) => c.code === code);
      if (!isUndergraduate(code) || (!grades?.all && !current)) continue;
      const since = Object.fromEntries(
        (past.courses.find((c) => c.code === code)?.offerings ?? [])
          .filter((o) => o.termId > gradesThrough && o.termId < term.id)
          .map((o) => [o.termId, o.instructors] as const)
          .filter(([, names]) => names.length > 0),
      );
      kept.push({
        code,
        title: entry.title,
        credits: [entry.credits.min, entry.credits.max],
        ...(current
          ? {
              teaching: [
                ...new Set(current.sections.flatMap((s) => s.instructors)),
              ],
            }
          : {}),
        ...(Object.keys(since).length > 0 ? { since } : {}),
        grades: grades?.all
          ? [grades.all.counts, grades.all.semesters, grades.all.latestTermId]
          : null,
        byInstructor: Object.fromEntries(
          Object.entries(grades?.byInstructor ?? {}).map(([slug, r]) => [
            slug,
            [r.counts, r.semesters, r.latestTermId],
          ]),
        ),
      });
    }
    // Only the names and people these courses mention.
    const named = new Set(
      kept.flatMap((c) =>
        [...(c.teaching ?? []), ...Object.values(c.since ?? {}).flat()].map(
          instructorNameKey,
        ),
      ),
    );
    const names = Object.fromEntries(
      Object.entries(pt.names).filter(([key]) => named.has(key)),
    );
    const people = new Set([
      ...Object.values(names),
      ...kept.flatMap((c) => Object.keys(c.byInstructor)),
    ]);
    const file = DemoDeptSchema.parse({
      dept,
      instructors: Object.fromEntries(
        Object.entries(pt.instructors)
          .filter(([slug]) => people.has(slug))
          .map(([slug, i]) => [
            slug,
            [i.name, i.type, i.rating, i.reviewCount],
          ]),
      ),
      names,
      courses: kept,
    } satisfies DemoDept);
    write(`${dept.toLowerCase()}.json`, file);
    console.log(`${dept}: ${kept.length} courses, ${people.size} instructors`);
  }
}

if (isMain(import.meta.url))
  main().catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  });
