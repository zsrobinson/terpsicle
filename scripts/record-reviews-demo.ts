// Records the numbers behind Reviews' demo page (/reviews/demo) into
// src/features/reviews/demo/data/course.json: one course's ratings, grades by
// term and instructor, and who taught it. The ratings, everyone's course
// totals and the history are our own published files; PlanetTerp's grades
// API is asked once, here, since the published files don't keep grades by
// term. Reviews' text is never read into the file.
//
//   pnpm tsx scripts/record-reviews-demo.ts
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { addGradeCounts } from "../src/core/grades";
import { ReviewsDemoCourseSchema } from "../src/core/reviews/demo-course";
import {
  GRADE_KEYS,
  type GradeCounts,
  HISTORY_MANIFEST_KEY,
  historyDeptKey,
  instructorNameKey,
  PLANETTERP_MANIFEST_KEY,
  PlanetTerpDeptSchema,
  PlanetTerpManifestSchema,
  planetTerpDeptKey,
} from "../src/core/schema";
import {
  HistoryDeptSchema,
  HistoryManifestSchema,
} from "../src/core/schema/history";
import { isMain, ROOT } from "./lib/source-files";

const CODE = "CMSC351";
const TITLE = "Algorithms";
const CREDITS = 3;
const DEPT = CODE.slice(0, 4);
const DATA = "https://terpsicle.com/data";
const PLANETTERP_API = "https://planetterp.com/api/v1";
const OUT = path.join(ROOT, "src/features/reviews/demo/data/course.json");

async function read<T>(url: string, schema: z.ZodType<T>): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return schema.parse(await response.json());
}

const count = z.number().int().min(0);
const GradeRowSchema = z.object({
  professor: z.string().nullable(),
  semester: z.string(),
  ...(Object.fromEntries(GRADE_KEYS.map((k) => [k, count])) as Record<
    (typeof GRADE_KEYS)[number],
    typeof count
  >),
});

async function main() {
  const manifest = await read(
    `${DATA}/${PLANETTERP_MANIFEST_KEY}`,
    PlanetTerpManifestSchema,
  );
  const history = await read(
    `${DATA}/${HISTORY_MANIFEST_KEY}`,
    HistoryManifestSchema,
  );
  const hashOf = (list: readonly { code: string; hash: string }[]) => {
    const entry = list.find((d) => d.code === DEPT);
    if (!entry) throw new Error(`No ${DEPT} file is published`);
    return entry.hash;
  };
  const dept = await read(
    `${DATA}/${planetTerpDeptKey(DEPT, hashOf(manifest.departments))}`,
    PlanetTerpDeptSchema,
  );
  const taught = await read(
    `${DATA}/${historyDeptKey(DEPT, hashOf(history.departments))}`,
    HistoryDeptSchema,
  );
  const rows = await read(
    `${PLANETTERP_API}/grades?course=${CODE}`,
    z.array(GradeRowSchema),
  );
  const course = await read(
    `${PLANETTERP_API}/course?name=${CODE}&reviews=true`,
    // Only each review's number: the words stay on PlanetTerp.
    z.object({ reviews: z.array(z.object({ rating: z.number() })) }),
  );

  const grades = new Map<
    string,
    { termId: string; instructor: string; counts: GradeCounts }
  >();
  for (const row of rows) {
    const slug = row.professor && dept.names[instructorNameKey(row.professor)];
    if (!slug) throw new Error(`Nobody is named ${row.professor}`);
    const key = `${row.semester}|${slug}`;
    const counts = GRADE_KEYS.map((k) => row[k]) as unknown as GradeCounts;
    const had = grades.get(key);
    grades.set(key, {
      termId: row.semester,
      instructor: slug,
      counts: had ? addGradeCounts([had.counts, counts]) : counts,
    });
  }

  const lastTaught = new Map<string, string>();
  const saw = (slug: string | undefined, termId: string) => {
    if (slug && termId > (lastTaught.get(slug) ?? ""))
      lastTaught.set(slug, termId);
  };
  for (const g of grades.values()) saw(g.instructor, g.termId);
  for (const term of taught.courses.find((c) => c.code === CODE)?.offerings ??
    [])
    for (const name of term.instructors)
      saw(dept.names[instructorNameKey(name)], term.termId);

  const instructors = [...lastTaught].flatMap(([slug, last]) => {
    const who = dept.instructors[slug];
    if (!who) return [];
    const courses = Object.entries(dept.courses)
      .flatMap(([code, c]) => {
        const record = c.byInstructor[slug];
        return record ? [{ code, counts: record.counts }] : [];
      })
      .sort((a, b) => a.code.localeCompare(b.code));
    return [
      {
        slug,
        name: who.name,
        rating: who.rating,
        reviewCount: who.reviewCount,
        lastTaught: last,
        courses,
      },
    ];
  });

  const ratings = course.reviews.map((r) => r.rating);
  const file = ReviewsDemoCourseSchema.parse({
    code: CODE,
    title: TITLE,
    credits: CREDITS,
    gradesThrough: manifest.gradesThrough,
    rating:
      Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 1000) /
      1000,
    reviewCount: ratings.length,
    instructors: instructors.sort(
      (a, b) =>
        b.lastTaught.localeCompare(a.lastTaught) ||
        a.name.localeCompare(b.name),
    ),
    grades: [...grades.values()].sort(
      (a, b) =>
        b.termId.localeCompare(a.termId) ||
        a.instructor.localeCompare(b.instructor),
    ),
  });
  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, `${JSON.stringify(file)}\n`);
  console.log(
    `Wrote ${path.relative(ROOT, OUT)}: ${file.instructors.length} instructors, ${file.grades.length} terms and instructors.`,
  );
}

if (isMain(import.meta.url)) await main();
