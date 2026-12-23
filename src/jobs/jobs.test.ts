import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AcademicCalendarSchema,
  BuildingsFileSchema,
  buildingsKey,
  ChangesFileSchema,
  COURSE_INDEX_MANIFEST_KEY,
  CourseIndexDeptSchema,
  CourseIndexManifestSchema,
  CourseSearchFileSchema,
  calendarKey,
  changesKey,
  courseIndexDeptKey,
  courseSearchKey,
  DeptChunkSchema,
  deptChunkKey,
  GEO_MANIFEST_KEY,
  GeoManifestSchema,
  HISTORY_MANIFEST_KEY,
  historyDeptKey,
  ManifestSchema,
  manifestKey,
  OFFERED_MANIFEST_KEY,
  offeredKey,
  PLANETTERP_MANIFEST_KEY,
  PlanetTerpDeptSchema,
  PlanetTerpIndexSchema,
  PlanetTerpManifestSchema,
  PREVIEW_REVIEWS,
  planetTerpDeptKey,
  planetTerpIndexKey,
  SeatsFileSchema,
  seatsKey,
  TERMS_KEY,
  TermsFileSchema,
} from "~/core/schema";
import {
  HistoryDeptSchema,
  HistoryManifestSchema,
  HistoryOfferedManifestSchema,
  HistoryOfferedSchema,
} from "~/core/schema/history";
import buildingAllSearch from "~/ingest/__fixtures__/buildings/building-all-search.json?raw";
import planetterpGrades from "~/ingest/__fixtures__/planetterp/grades-CMSC351.json?raw";
import planetterpCourseNotFound from "~/ingest/__fixtures__/planetterp/grades-course-not-found.json?raw";
import planetterpKruskal from "~/ingest/__fixtures__/planetterp/professor-kruskal-reviews.json?raw";
import planetterpPage from "~/ingest/__fixtures__/planetterp/professors-reviews-limit10-offset3000.json?raw";
import calendarMd from "~/ingest/__fixtures__/provost/calendar.md?raw";
import calendarArchived from "~/ingest/__fixtures__/provost/calendar-archived.html?raw";
import soc202605Dept from "~/ingest/__fixtures__/soc/202605/dept/CMSC.html?raw";
import soc202605Sections from "~/ingest/__fixtures__/soc/202605/sections/CMSC.html?raw";
import soc202608Dept from "~/ingest/__fixtures__/soc/202608/dept/HESI.html?raw";
import soc202608Sections from "~/ingest/__fixtures__/soc/202608/sections/HESI.html?raw";
import soc202612Dept from "~/ingest/__fixtures__/soc/202612/dept/CMSC.html?raw";
import soc202612Sections from "~/ingest/__fixtures__/soc/202612/sections/CMSC.html?raw";
import agnrDept from "~/ingest/__fixtures__/soc/202701/dept/AGNR.html?raw";
import cmscDept from "~/ingest/__fixtures__/soc/202701/dept/CMSC.html?raw";
import agnrSections from "~/ingest/__fixtures__/soc/202701/sections/AGNR.html?raw";
import cmscSections from "~/ingest/__fixtures__/soc/202701/sections/CMSC.html?raw";
import buildingPopup from "~/ingest/__fixtures__/soc/buildings/SHM-2102.html?raw";
import socIndex from "~/ingest/__fixtures__/soc/index.html?raw";
import { createHttpClient } from "~/ingest/http";
import { runPlanetTerp } from "~/ingest/planetterp/planetterp";
import { silentLogger } from "~/ingest/publish";
import { planetTerpReviews } from "~/server/reviews/planetterp";
import { runCalendarBuildingsJob } from "./calendar-buildings";
import { runCatalogJob } from "./catalog";
import { runHistoryJob } from "./history";
import { runPlanetTerpJob } from "./planetterp";
import { createR2BlobStore } from "./r2-blob-store";
import { runSeatsJob } from "./seats";

// Cron handlers against a fake internet built from the saved pages in
// src/ingest/__fixtures__, writing to the test pool's local R2.

const SOC = "https://app.testudo.umd.edu/soc";

/** Department list pages with only the departments we have saved pages for. */
const deptList = (depts: Record<string, string>) =>
  `<div>${Object.entries(depts)
    .map(
      ([code, name]) =>
        `<div class="course-prefix row"><a href="x/${code}"><span class="prefix-abbrev push_one two columns">${code}</span><span class="prefix-name nine columns">${name}</span></a></div>`,
    )
    .join("")}</div>`;

interface Fake {
  pages: Map<string, string>;
  requests: string[];
  fetch: typeof fetch;
  /** PlanetTerp's professor list page at an offset; tests swap in broken answers. */
  professors: (offset: number) => Response;
  /** PlanetTerp's grades for a course. */
  grades: (course: string) => Response;
}

const planetTerpProfessors = (offset: number) =>
  Response.json(
    offset === 0
      ? [JSON.parse(planetterpKruskal), ...JSON.parse(planetterpPage)]
      : [],
  );
const planetTerpGrades = (course: string) =>
  course === "CMSC351"
    ? new Response(planetterpGrades)
    : new Response(planetterpCourseNotFound, { status: 400 });

function fakeInternet(): Fake {
  const pages = new Map<string, string>([
    [`${SOC}/`, socIndex],
    [
      `${SOC}/202701`,
      deptList({
        AGNR: "Agriculture and Natural Resources",
        CMSC: "Computer Science",
      }),
    ],
    [`${SOC}/202701/AGNR`, agnrDept],
    [`${SOC}/202701/CMSC`, cmscDept],
    [`${SOC}/202701/sections/AGNR`, agnrSections],
    [`${SOC}/202701/sections/CMSC`, cmscSections],
    [
      `${SOC}/202608`,
      deptList({
        HESI: "Higher Education, Student Affairs, and International Education Policy",
      }),
    ],
    [`${SOC}/202608/HESI`, soc202608Dept],
    [`${SOC}/202608/sections/HESI`, soc202608Sections],
    [`${SOC}/202612`, deptList({ CMSC: "Computer Science" })],
    [`${SOC}/202612/CMSC`, soc202612Dept],
    [`${SOC}/202612/sections/CMSC`, soc202612Sections],
    [`${SOC}/202605`, deptList({ CMSC: "Computer Science" })],
    [`${SOC}/202605/CMSC`, soc202605Dept],
    [`${SOC}/202605/sections/CMSC`, soc202605Sections],
    ["https://provost.umd.edu/calendar.md", calendarMd],
    ["https://provost.umd.edu/calendar/archived", calendarArchived],
  ]);
  const requests: string[] = [];
  const fake: Fake = {
    pages,
    requests,
    professors: planetTerpProfessors,
    grades: planetTerpGrades,
    fetch: async (input) => {
      const url = String(input instanceof Request ? input.url : input);
      requests.push(url);
      // The sections endpoint: answer with the saved page for the first course's department.
      const sections = /\/soc\/(\d{6})\/sections\?courseIds=([A-Z]{4})/.exec(
        url,
      );
      const key = sections
        ? `${SOC}/${sections[1]}/sections/${sections[2]}`
        : url;
      if (url.startsWith("https://planetterp.com/api/v1/professors")) {
        return fake.professors(Number(new URL(url).searchParams.get("offset")));
      }
      if (url.startsWith("https://planetterp.com/api/v1/grades")) {
        return fake.grades(new URL(url).searchParams.get("course") ?? "");
      }
      if (url.startsWith("https://services9.arcgis.com/"))
        return new Response(buildingAllSearch);
      if (url.startsWith(`${SOC}/buildings/ZZZ`))
        return new Response(buildingPopup);
      const page = pages.get(key);
      return page === undefined
        ? new Response("not found", { status: 404 })
        : new Response(page, { headers: { "Content-Type": "text/html" } });
    },
  };
  return fake;
}

async function readJson<T>(
  key: string,
  schema: { parse(v: unknown): T },
): Promise<T> {
  const object = await env.DATA.get(key);
  if (!object) throw new Error(`missing ${key}`);
  return schema.parse(await object.json());
}

const at = (iso: string) => new Date(iso);

// Jobs log a summary per run; keep test output readable.
beforeEach(() => {
  for (const level of ["info", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe("catalog job", () => {
  it("publishes terms, chunks and manifests, and rewrites nothing on an unchanged rerun", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });

    const terms = await readJson(TERMS_KEY, TermsFileSchema);
    expect(terms.terms.map((t) => `${t.id}:${t.status}`)).toEqual([
      "202701:active",
      "202612:active",
      "202608:active",
      "202605:active",
    ]);
    const manifest = await readJson(manifestKey("202701"), ManifestSchema);
    expect(
      manifest.departments.map((d) => [d.code, d.name, d.courseCount]),
    ).toEqual([
      ["AGNR", "Agriculture and Natural Resources", 2],
      ["CMSC", "Computer Science", 75],
    ]);
    const cmsc = manifest.departments[1];
    const chunk = await readJson(
      deptChunkKey("202701", "CMSC", cmsc?.hash ?? ""),
      DeptChunkSchema,
    );
    expect(
      chunk.courses.find((c) => c.code === "CMSC131")?.sections,
    ).toHaveLength(9);

    const before = (await env.DATA.list({ prefix: "catalog/" })).objects.map(
      (o) => `${o.key}@${o.etag}`,
    );
    await runCatalogJob({
      env,
      now: at("2026-09-25T18:00:00Z"),
      fetch: fake.fetch,
    });
    const after = (
      await env.DATA.list({ prefix: "catalog/202701/dept/" })
    ).objects.map((o) => `${o.key}@${o.etag}`);
    expect(after.every((entry) => before.includes(entry))).toBe(true);
    const again = await readJson(manifestKey("202701"), ManifestSchema);
    expect(again.catalogCrawledAt).toBe("2026-09-25T18:00:00.000Z");
    expect(again.departments).toEqual(manifest.departments);
  });

  it("publishes the course index across every term, and rewrites none of it on an unchanged rerun", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    const manifest = await readJson(
      COURSE_INDEX_MANIFEST_KEY,
      CourseIndexManifestSchema,
    );
    expect(manifest.departments.map((d) => d.code)).toEqual([
      "AGNR",
      "CMSC",
      "HESI",
    ]);
    const cmscHash = manifest.departments[1]?.hash ?? "";
    const cmsc = await readJson(
      courseIndexDeptKey("CMSC", cmscHash),
      CourseIndexDeptSchema,
    );
    const phd = cmsc.courses.find((c) => c.code === "CMSC898");
    expect(phd?.offered).toEqual(["202701", "202612", "202605"]);
    const search = await readJson(
      courseSearchKey(manifest.search.hash),
      CourseSearchFileSchema,
    );
    expect(search.courses.find((r) => r[0] === "CMSC351")).toEqual([
      "CMSC351",
      "Algorithms",
      3,
      3,
      [],
    ]);

    const before = (await env.DATA.list({ prefix: "courses/" })).objects.map(
      (o) => `${o.key}@${o.etag}`,
    );
    await runCatalogJob({
      env,
      now: at("2026-09-25T18:00:00Z"),
      fetch: fake.fetch,
    });
    const after = (await env.DATA.list({ prefix: "courses/" })).objects.map(
      (o) => `${o.key}@${o.etag}`,
    );
    expect(after).toEqual(before);
  });

  it("archives a term Testudo drops, and keeps its files", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    fake.pages.set(
      `${SOC}/`,
      socIndex.replace(/<option value="202605">Summer 2026<\/option>/, ""),
    );
    await runCatalogJob({
      env,
      now: at("2026-09-26T12:00:00Z"),
      fetch: fake.fetch,
    });
    const terms = await readJson(TERMS_KEY, TermsFileSchema);
    expect(terms.terms.find((t) => t.id === "202605")?.status).toBe("archived");
    expect(await env.DATA.head(manifestKey("202605"))).not.toBeNull();
  });

  it("keeps a department's previous chunk when its page fails, and says since when", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    const first = await readJson(manifestKey("202701"), ManifestSchema);
    fake.pages.delete(`${SOC}/202701/CMSC`);
    await runCatalogJob({
      env,
      now: at("2026-09-25T18:00:00Z"),
      fetch: fake.fetch,
    });
    const second = await readJson(manifestKey("202701"), ManifestSchema);
    // The same chunk, marked with the crawl that last read it (DATA.md §2.4).
    expect(second.departments.find((d) => d.code === "CMSC")).toEqual({
      ...first.departments.find((d) => d.code === "CMSC"),
      catalogAsOf: "2026-09-25T12:00:00.000Z",
    });
    expect(second.catalogCrawledAt).toBe("2026-09-25T18:00:00.000Z");
  });
});

describe("history job", () => {
  it("records who taught what in every term the catalog job published", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runHistoryJob({ env, now: at("2026-09-25T12:41:00Z") });

    const manifest = await readJson(
      HISTORY_MANIFEST_KEY,
      HistoryManifestSchema,
    );
    expect(manifest.terms.map((t) => t.termId)).toEqual([
      "202701",
      "202612",
      "202608",
      "202605",
    ]);
    const cmsc = manifest.departments.find((d) => d.code === "CMSC");
    const dept = await readJson(
      historyDeptKey("CMSC", cmsc?.hash ?? ""),
      HistoryDeptSchema,
    );
    const cmsc131 = dept.courses.find((c) => c.code === "CMSC131");
    expect(cmsc131?.offerings[0]?.termId).toBe("202701");
    expect(cmsc131?.offerings[0]?.sections).toHaveLength(9);

    // And the offered file, from the same terms.
    const offeredManifest = await readJson(
      OFFERED_MANIFEST_KEY,
      HistoryOfferedManifestSchema,
    );
    expect(Object.keys(offeredManifest.built).sort()).toEqual([
      "202605",
      "202608",
      "202612",
      "202701",
    ]);
    const offered = await readJson(
      offeredKey(offeredManifest.hash),
      HistoryOfferedSchema,
    );
    expect(offered.terms).toEqual(["202605", "202608", "202612", "202701"]);
    expect(offered.courses.some(([code]) => code === "CMSC131")).toBe(true);

    // Nothing changed since: the next run rewrites nothing.
    const list = async () =>
      [
        ...(await env.DATA.list({ prefix: "history/" })).objects,
        ...(await env.DATA.list({ prefix: "offered/" })).objects,
      ].map((o) => `${o.key}@${o.etag}`);
    const before = await list();
    await runHistoryJob({ env, now: at("2026-09-25T18:41:00Z") });
    expect(await list()).toEqual(before);
  });
});

describe("seats job", () => {
  it("publishes seats, then records changed and cancelled sections", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runSeatsJob({
      env,
      now: at("2026-09-25T12:05:00Z"),
      fetch: fake.fetch,
    });

    const manifest = await readJson(manifestKey("202701"), ManifestSchema);
    expect(manifest.seats?.fetchedAt).toBe("2026-09-25T12:05:00.000Z");
    const seats = await readJson(
      seatsKey("202701", manifest.seats?.hash ?? ""),
      SeatsFileSchema,
    );
    expect(seats.seats["CMSC131-0101"]).toEqual([30, 30, null, null]);
    // HESI's page has the stamp: 09/24/2026 10:30 PM Eastern.
    const fall = await readJson(manifestKey("202608"), ManifestSchema);
    expect(fall.seats?.asOf).toBe("2026-09-25T02:30:00.000Z");

    // Within the hour and the stamp hasn't moved: nothing is fetched but the stamp page.
    fake.requests.length = 0;
    await runSeatsJob({
      env,
      now: at("2026-09-25T12:10:00Z"),
      fetch: fake.fetch,
    });
    expect(fake.requests.some((u) => u.includes("/sections?"))).toBe(false);

    // An hour later Testudo moved CMSC131-0101 and dropped CMSC131-0102.
    // Edit only inside CMSC131's block; other courses use the same times and codes.
    const start = cmscSections.indexOf('id="CMSC131"');
    const end = cmscSections.indexOf('class="course-sections"', start + 40);
    const block = cmscSections
      .slice(start, end)
      .replace(
        '<span class="class-start-time">1:00pm</span> - <span class="class-end-time">1:50pm</span>',
        '<span class="class-start-time">2:00pm</span> - <span class="class-end-time">2:50pm</span>',
      )
      // 0102 disappears and a new section appears in its place.
      .replace(/(<span class="section-id">\s*)0102(\s*<\/span>)/, "$1XXXX$2");
    const moved =
      cmscSections.slice(0, start) + block + cmscSections.slice(end);
    fake.pages.set(`${SOC}/202701/sections/CMSC`, moved);
    await runSeatsJob({
      env,
      now: at("2026-09-25T13:15:00Z"),
      fetch: fake.fetch,
    });

    const later = await readJson(manifestKey("202701"), ManifestSchema);
    const changes = await readJson(
      changesKey("202701", later.changes?.hash ?? ""),
      ChangesFileSchema,
    );
    const kinds = changes.changes.map((c) => `${c.kind} ${c.sectionKey}`);
    expect(kinds).toContain("changed CMSC131-0101");
    expect(kinds).toContain("added CMSC131-XXXX");
    expect(kinds).toContain("cancelled CMSC131-0102");
    expect(later.changes?.latestAt).toBe("2026-09-25T13:15:00.000Z");

    // The department chunk follows in the same run.
    const cmsc = later.departments.find((d) => d.code === "CMSC");
    const chunk = await readJson(
      deptChunkKey("202701", "CMSC", cmsc?.hash ?? ""),
      DeptChunkSchema,
    );
    const c131 = chunk.courses.find((c) => c.code === "CMSC131");
    expect(c131?.sections.map((s) => s.code)).not.toContain("0102");
    expect(c131?.sections[0]?.meetings[0]).toMatchObject({
      start: 840,
      end: 890,
    });
  });
});

describe("planetterp job", () => {
  it("stores PlanetTerp's reviews for Reviews' pages, then only what changed", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runPlanetTerpJob({
      env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });
    const stored = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM planetterp_reviews WHERE instructor_id = 'kruskal'",
    ).first<{ n: number }>();
    expect(stored?.n).toBeGreaterThan(100);
    const first = await planetTerpReviews(env.DB, {
      instructorId: "kruskal",
      course: null,
      cursor: null,
      limit: 5,
    });
    expect(first.reviews).toHaveLength(5);
    // Newest first, with no author: PlanetTerp publishes none.
    const months = first.reviews.map((r) => r.createdMonth);
    expect(months).toEqual([...months].sort().reverse());
    for (const r of first.reviews)
      expect(Object.keys(r).sort()).toEqual([
        "body",
        "course",
        "createdDate",
        "createdMonth",
        "expectedGrade",
        "id",
        "instructorId",
        "rating",
      ]);
    const second = await planetTerpReviews(env.DB, {
      instructorId: "kruskal",
      course: null,
      cursor: first.next,
      limit: 5,
    });
    expect(second.reviews[0]?.id).not.toBe(first.reviews[0]?.id);
    const byCourse = await planetTerpReviews(env.DB, {
      instructorId: null,
      course: "CMSC351",
      cursor: null,
      limit: 20,
    });
    expect(byCourse.reviews.every((r) => r.course === "CMSC351")).toBe(true);

    // The next night PlanetTerp has nothing new: nothing is rewritten.
    const before = await env.DB.prepare(
      "SELECT updated_at FROM planetterp_review_sets WHERE instructor_id = 'kruskal'",
    ).first<{ updated_at: string }>();
    await runPlanetTerpJob({
      env,
      now: at("2026-09-27T05:17:00Z"),
      fetch: fake.fetch,
    });
    const after = await env.DB.prepare(
      "SELECT updated_at FROM planetterp_review_sets WHERE instructor_id = 'kruskal'",
    ).first<{ updated_at: string }>();
    expect(after?.updated_at).toBe(before?.updated_at);
  });

  it("keeps only what Schedule's preview shows while our Reviews pages are off", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runPlanetTerpJob({
      // Env types each var as its wrangler.jsonc value.
      env: { ...env, REVIEWS_PAGES_ENABLED: undefined } as unknown as Env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });
    const perCourse = await env.DB.prepare(
      "SELECT course, COUNT(*) AS n FROM planetterp_reviews WHERE instructor_id = 'kruskal' GROUP BY course",
    ).all<{ course: string | null; n: number }>();
    expect(perCourse.results.length).toBeGreaterThan(0);
    for (const row of perCourse.results) {
      expect(row.course).not.toBeNull();
      expect(row.n).toBeLessThanOrEqual(PREVIEW_REVIEWS);
    }
  });

  it("joins the history's names too, so a past instructor is one person (Fawzi Emad in Spring 2025)", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runHistoryJob({ env, now: at("2026-09-25T12:41:00Z") });
    // The backfill's Spring 2025, as PlanetTerp spells it: Fawzi Emad
    // taught CMSC250 and CMSC122 then, and teaches nothing Testudo lists
    // now, so the catalog alone never names him.
    const manifest = await readJson(
      HISTORY_MANIFEST_KEY,
      HistoryManifestSchema,
    );
    const entry = manifest.departments.find((d) => d.code === "CMSC");
    const dept = await readJson(
      historyDeptKey("CMSC", entry?.hash ?? ""),
      HistoryDeptSchema,
    );
    const spring2025 = {
      termId: "202501",
      source: "planetterp",
      instructors: ["Fawzi Emad", "Maksym Morawski"],
      sections: [
        { code: "0101", instructors: ["Fawzi Emad", "Maksym Morawski"] },
        { code: "0201", instructors: ["Fawzi Emad"] },
      ],
    } as const;
    const courses = [
      ...dept.courses.map((c) =>
        c.code === "CMSC250"
          ? { ...c, offerings: [...c.offerings, spring2025] }
          : c,
      ),
      {
        code: "CMSC122",
        title: "Introduction to Computer Programming via the Web",
        offerings: [
          { ...spring2025, instructors: ["Fawzi Emad"], sections: [] },
        ],
      },
    ].sort((a, b) => (a.code < b.code ? -1 : 1));
    const hash = "00000000000000ee";
    await env.DATA.put(
      historyDeptKey("CMSC", hash),
      JSON.stringify(HistoryDeptSchema.parse({ ...dept, courses })),
    );
    await env.DATA.put(
      HISTORY_MANIFEST_KEY,
      JSON.stringify({
        ...manifest,
        departments: manifest.departments.map((d) =>
          d.code === "CMSC" ? { ...d, hash } : d,
        ),
      }),
    );
    const emad = {
      name: "Fawzi Emad",
      slug: "emad_fawzi",
      type: "professor",
      courses: ["CMSC122", "CMSC131", "CMSC250"],
      average_rating: 4.4,
      reviews: [],
    };
    fake.professors = (offset) =>
      Response.json(
        offset === 0
          ? [JSON.parse(planetterpKruskal), emad, ...JSON.parse(planetterpPage)]
          : [],
      );
    const row = (course: string, section: string) => ({
      course,
      professor: "Fawzi Emad",
      semester: "202501",
      section,
      ...Object.fromEntries(
        ["A+", "A", "A-", "B+", "B", "B-", "C+", "C", "C-"].map((k) => [k, 4]),
      ),
      ...Object.fromEntries(
        ["D+", "D", "D-", "F", "W", "Other"].map((k) => [k, 1]),
      ),
    });
    fake.grades = (course) =>
      course === "CMSC250"
        ? Response.json([row("CMSC250", "0101"), row("CMSC250", "0201")])
        : course === "CMSC122"
          ? Response.json([row("CMSC122", "0101")])
          : planetTerpGrades(course);
    await runPlanetTerpJob({
      env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });

    const pt = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );
    const cmsc = pt.departments.find((d) => d.code === "CMSC");
    const file = await readJson(
      planetTerpDeptKey("CMSC", cmsc?.hash ?? ""),
      PlanetTerpDeptSchema,
    );
    // His history spelling and his grades' slug are one key: a course page
    // lists him once, with his page.
    expect(file.names["fawzi emad"]).toBe("emad_fawzi");
    expect(file.instructors.emad_fawzi?.name).toBe("Fawzi Emad");
    expect(Object.keys(file.courses.CMSC250?.byInstructor ?? {})).toContain(
      "emad_fawzi",
    );
    // A course only the history knows gets its grades too.
    expect(file.courses.CMSC122?.byInstructor.emad_fawzi?.semesters).toBe(1);
    // A name PlanetTerp doesn't know stays out of `names`: no guessing.
    expect(file.names["maksym morawski"]).toBeUndefined();

    // Totals: PlanetTerp's whole list, and the history's grade rows
    // (0101 under two professors is two rows, 0201 one, CMSC122's one).
    const index = await readJson(
      planetTerpIndexKey(pt.index?.hash ?? ""),
      PlanetTerpIndexSchema,
    );
    const listed = [
      JSON.parse(planetterpKruskal),
      emad,
      ...JSON.parse(planetterpPage),
    ];
    expect(index.totals).toMatchObject({
      professors: listed.length,
      reviews: listed.reduce(
        (n: number, p: { reviews?: unknown[] }) => n + (p.reviews?.length ?? 0),
        0,
      ),
      grades: 4,
    });
    let courseCount = 0;
    for (const d of pt.departments)
      courseCount += Object.keys(
        (
          await readJson(
            planetTerpDeptKey(d.code, d.hash),
            PlanetTerpDeptSchema,
          )
        ).courses,
      ).length;
    expect(index.totals?.courses).toBe(courseCount);
  });

  it("joins Testudo names to slugs and publishes grades per department", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runPlanetTerpJob({
      env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });

    const manifest = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );
    expect(manifest.gradesThrough).toBe("202501");
    const cmsc = manifest.departments.find((d) => d.code === "CMSC");
    const file = await readJson(
      planetTerpDeptKey("CMSC", cmsc?.hash ?? ""),
      PlanetTerpDeptSchema,
    );
    expect(file.names["clyde kruskal"]).toBe("kruskal");
    expect(file.instructors.kruskal).toMatchObject({
      name: "Clyde Kruskal",
      type: "professor",
      reviewCount: 111,
    });
    expect(file.instructors.kruskal?.latestReviewAt).toMatch(/^20\d\d-/);
    const grades = file.courses.CMSC351;
    // W and Other are kept, summed over every semester.
    expect(grades?.all?.counts).toHaveLength(15);
    expect(grades?.all?.latestTermId).toBe("202501");
    expect(grades?.byInstructor.kruskal?.semesters).toBeGreaterThan(1);
    expect(file.courses.CMSC131).toEqual({ all: null, byInstructor: {} });

    // The index finds instructors without a department, and ranks what's
    // offered now by students.
    const index = await readJson(
      planetTerpIndexKey(manifest.index?.hash ?? ""),
      PlanetTerpIndexSchema,
    );
    expect(index.instructors.kruskal).toEqual(["Clyde Kruskal", ["CMSC"], 111]);
    expect(index.mostTaken[0]).toEqual([
      "CMSC351",
      "Algorithms",
      expect.any(Number),
    ]);

    // The manifest says how current PlanetTerp is. The fixture's newest
    // review is from April, months before this run: stale, not broken.
    expect(manifest.source).toEqual({
      status: "stale",
      lastSuccessAt: "2026-09-26T05:17:00.000Z",
      gradesThrough: "202501",
      latestReviewAt: "2026-04-19T23:53:54.033Z",
    });
  });

  /** Publishes the catalog, then PlanetTerp with `extra` people listed; answers a department's file. */
  async function withPeople(fake: Fake, extra: Record<string, unknown>[]) {
    fake.professors = (offset) =>
      Response.json(
        offset === 0
          ? [
              JSON.parse(planetterpKruskal),
              ...JSON.parse(planetterpPage),
              ...extra.map((p) => ({
                type: "professor",
                average_rating: null,
                reviews: [],
                ...p,
              })),
            ]
          : [],
      );
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runPlanetTerpJob({
      env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });
    const manifest = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );
    return (code: string) =>
      readJson(
        planetTerpDeptKey(
          code,
          manifest.departments.find((d) => d.code === code)?.hash ?? "",
        ),
        PlanetTerpDeptSchema,
      );
  }

  it("gives two people with one name each their own department's courses", async () => {
    const fake = fakeInternet();
    // AGNR has a Clyde Kruskal of its own, whom nobody has reviewed.
    fake.pages.set(
      `${SOC}/202701/sections/AGNR`,
      agnrSections.replaceAll(
        /(class="section-instructor">)[^<]*/g,
        "$1Clyde Kruskal",
      ),
    );
    const file = await withPeople(fake, [
      { name: "Clyde Kruskal", slug: "kruskal_clyde", courses: ["AGNR301"] },
    ]);
    expect((await file("CMSC")).names["clyde kruskal"]).toBe("kruskal");
    expect((await file("AGNR")).names["clyde kruskal"]).toBe("kruskal_clyde");
  });

  it("leaves out a person whose entry we can't publish, not their whole department", async () => {
    // Without the last test's files, which a failed department would keep.
    await env.DATA.delete(PLANETTERP_MANIFEST_KEY);
    const fake = fakeInternet();
    const file = await withPeople(fake, [
      // Teaches in CMSC on Testudo, so CMSC's file would name them.
      { name: "Alan Liu", slug: "alan liu", courses: ["CMSC412"] },
    ]);
    const cmsc = await file("CMSC");
    expect(cmsc.names["clyde kruskal"]).toBe("kruskal");
    expect(cmsc.names["alan liu"]).toBeUndefined();
  });

  /** A good run, then one with PlanetTerp answering `professors`; returns what was captured. */
  async function goodThenBroken(
    professors: (offset: number) => Response,
    brokenAt = "2026-09-27T05:17:00Z",
  ) {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runPlanetTerpJob({
      env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });
    const before = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );

    fake.professors = professors;
    const events: { event: string; properties: Record<string, unknown> }[] = [];
    const run = runPlanetTerpJob({
      // Telemetry on, so the failure event reaches the fake PostHog below.
      env: {
        ...env,
        POSTHOG_TOKEN: "test-token" as Env["POSTHOG_TOKEN"],
      },
      now: at(brokenAt),
      fetch: async (input, init) => {
        if (String(input).startsWith("https://us.i.posthog.com/")) {
          events.push(JSON.parse(String(init?.body)));
          return new Response("ok");
        }
        return fake.fetch(input, init);
      },
    });
    return { before, run, events };
  }

  it("keeps the last good files and marks PlanetTerp stale when its list comes back empty", async () => {
    const { before, run, events } = await goodThenBroken(() =>
      Response.json([]),
    );
    await expect(run).rejects.toThrow(/PlanetTerp listed no professors/);

    const after = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );
    // Same department files, still published; only the source block changed.
    expect(after.departments).toEqual(before.departments);
    expect(after.generatedAt).toBe(before.generatedAt);
    expect(after.source).toMatchObject({
      status: "stale",
      lastSuccessAt: "2026-09-26T05:17:00.000Z",
      gradesThrough: "202501",
    });
    const cmsc = after.departments.find((d) => d.code === "CMSC");
    const file = await readJson(
      planetTerpDeptKey("CMSC", cmsc?.hash ?? ""),
      PlanetTerpDeptSchema,
    );
    expect(file.instructors.kruskal?.reviewCount).toBe(111);

    const state = (await (
      await env.DATA.get("_jobs/planetterp/state.json")
    )?.json()) as Record<string, unknown>;
    expect(state).toMatchObject({
      status: "stale",
      reason: "PlanetTerp listed no professors",
      lastSuccessAt: "2026-09-26T05:17:00.000Z",
      professors: 11,
      reviews: 171,
    });

    const failed = events.find((e) => e.event === "cron_job_failed");
    expect(failed?.properties).toMatchObject({
      job: "planetterp",
      firstError: "PlanetTerp listed no professors",
      counts: { professors: 0, reviews: 0, previousProfessors: 11 },
    });
  });

  it("treats a list more than 10% short as a failure, and weeks of them as gone", async () => {
    // Kruskal's page drops out: 10 of 11 professors, 60 of 171 reviews.
    const { before, run, events } = await goodThenBroken(
      (offset) =>
        offset === 0 ? new Response(planetterpPage) : Response.json([]),
      "2026-10-28T05:17:00Z",
    );
    await expect(run).rejects.toThrow(/60 reviews, down from 171/);
    const after = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );
    expect(after.departments).toEqual(before.departments);
    // Over 30 days since the last good run.
    expect(after.source?.status).toBe("gone");
    expect(
      events.find((e) => e.event === "cron_job_failed")?.properties.firstError,
    ).toMatch(/the floor is 154/);
  });

  it("leaves the courses it had no time for to the next night, and publishes", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    // PlanetTerp has had enough of us, for longer than the night's run.
    let asked = 0;
    fake.grades = () => {
      asked++;
      return new Response("error code: 1015", {
        status: 429,
        headers: { "Retry-After": "90" },
      });
    };
    const result = await runPlanetTerp({
      http: createHttpClient({
        fetch: fake.fetch,
        budgetMs: 60_000,
        sleep: async () => {},
      }),
      store: createR2BlobStore(env.DATA),
      now: at("2026-09-26T05:17:00Z"),
      log: silentLogger,
    });
    // The ones on their way when it said so, and no more.
    expect(asked).toBeLessThanOrEqual(3);
    expect(result).toMatchObject({ gradeRequests: 0, errors: [] });
    expect(result.gradesLeft).toBeGreaterThan(0);
    expect(result.departments).toBeGreaterThan(0);
  });

  it("never replaces stored grades with an empty answer", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    await runPlanetTerpJob({
      env,
      now: at("2026-09-26T05:17:00Z"),
      fetch: fake.fetch,
    });
    // PlanetTerp forgets CMSC351: "course not found", then an empty list.
    for (const [day, answer] of [
      ["27", () => new Response(planetterpCourseNotFound, { status: 400 })],
      ["28", () => Response.json([])],
    ] as const) {
      fake.grades = answer;
      await runPlanetTerpJob({
        env,
        now: at(`2026-09-${day}T05:17:00Z`),
        fetch: fake.fetch,
      });
      const manifest = await readJson(
        PLANETTERP_MANIFEST_KEY,
        PlanetTerpManifestSchema,
      );
      const cmsc = manifest.departments.find((d) => d.code === "CMSC");
      const file = await readJson(
        planetTerpDeptKey("CMSC", cmsc?.hash ?? ""),
        PlanetTerpDeptSchema,
      );
      expect(file.courses.CMSC351?.all?.latestTermId).toBe("202501");
      expect(file.courses.CMSC351?.byInstructor.kruskal).toBeDefined();
      expect(manifest.source?.gradesThrough).toBe("202501");
    }

    // Any other 400 is an error, not "no grades": the course keeps its rows.
    fake.grades = () =>
      Response.json({ error: "something else" }, { status: 400 });
    await runPlanetTerpJob({
      env,
      now: at("2026-09-29T05:17:00Z"),
      fetch: fake.fetch,
    });
    const manifest = await readJson(
      PLANETTERP_MANIFEST_KEY,
      PlanetTerpManifestSchema,
    );
    expect(manifest.gradesThrough).toBe("202501");
  });
});

describe("calendar + buildings job", () => {
  it("publishes term calendars and joins new building codes", async () => {
    const fake = fakeInternet();
    await runCatalogJob({
      env,
      now: at("2026-09-25T12:00:00Z"),
      fetch: fake.fetch,
    });
    // A code the seed doesn't know, seen with a room.
    await env.DATA.put(
      "_jobs/catalog/building-rooms.json",
      JSON.stringify({
        codes: { ZZZ: { room: "2102", lastSeen: "2026-09-25T12:00:00.000Z" } },
      }),
    );
    await runCalendarBuildingsJob({
      env,
      now: at("2026-09-28T06:23:00Z"),
      fetch: fake.fetch,
    });

    const spring = await readJson(
      calendarKey("202701"),
      AcademicCalendarSchema,
    );
    expect(spring).toMatchObject({
      status: "published",
      classesStart: "2027-01-27",
      classesEnd: "2027-05-11",
    });
    const summer = await readJson(
      calendarKey("202605"),
      AcademicCalendarSchema,
    );
    expect(summer).toMatchObject({
      status: "published",
      source: "https://provost.umd.edu/calendar/archived",
    });

    const geo = await readJson(GEO_MANIFEST_KEY, GeoManifestSchema);
    expect(geo.routes).toBeNull();
    const buildings = await readJson(
      buildingsKey(geo.buildings.hash),
      BuildingsFileSchema,
    );
    expect(buildings.buildings.find((b) => b.code === "IRB")).toMatchObject({
      number: "432",
    });
    expect(buildings.buildings.find((b) => b.code === "ZZZ")).toMatchObject({
      number: "037",
    });
    expect(buildings.offCampus.map((o) => o.code)).toContain("BLD4");
  });

  it("marks terms the provost hasn't published", async () => {
    const fake = fakeInternet();
    await env.DATA.put(
      TERMS_KEY,
      JSON.stringify({
        schemaVersion: 1,
        generatedAt: "2026-09-25T12:00:00.000Z",
        terms: [
          {
            id: "203008",
            name: "Fall 2030",
            season: "fall",
            year: 2030,
            status: "active",
            firstSeen: "2026-09-25T12:00:00.000Z",
            lastSeen: "2026-09-25T12:00:00.000Z",
          },
        ],
      }),
    );
    await runCalendarBuildingsJob({
      env,
      now: at("2026-09-28T06:23:00Z"),
      fetch: fake.fetch,
    });
    expect(
      (await readJson(calendarKey("203008"), AcademicCalendarSchema)).status,
    ).toBe("not-published");
  });
});
