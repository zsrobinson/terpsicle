import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  deptChunkKey,
  type Manifest,
  manifestKey,
  SCHEMA_VERSIONS,
  type SeatsFile,
  seatsKey,
  TERMS_KEY,
  type TermsFile,
} from "~/core/schema";
import { buildDeptChunk } from "~/ingest/soc/chunk";
import { parseDepartmentPage } from "~/ingest/soc/parse-department";
import { parseSectionsPage } from "~/ingest/soc/parse-sections";
import { exposition, lastSuccessFrom } from "./metrics";
import { DriftCannotRun, runDriftCheck } from "./run";
import { perRun, rotatingSample } from "./sample";
import { type PoliteFetcher, TESTUDO_ORIGIN } from "./source";

// A whole run against a fake Testudo (saved real pages) and a fake
// terpsicle.com whose seats refresh partway through.

const SOC = new URL("../../../src/ingest/__fixtures__/soc/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, SOC), "utf8");
const ORIGIN = "https://example.test";
const TERM = "202608";

function world() {
  const deptHtml = read(`${TERM}/dept/HESI.html`);
  const sectionsHtml = read(`${TERM}/sections/HESI.html`);
  const built = buildDeptChunk(
    TERM,
    "HESI",
    parseDepartmentPage(deptHtml),
    parseSectionsPage(sectionsHtml),
  );
  const truth = Object.fromEntries(built.seats);
  const keys = Object.keys(truth).sort();
  // Published seats start one count behind on the first section (Testudo
  // moved first) and wrong for good on the second.
  const stale = { ...truth };
  const [first, second] = keys;
  if (!first || !second) throw new Error("HESI needs two sections with seats");
  const t1 = truth[first];
  const t2 = truth[second];
  if (!t1 || !t2) throw new Error("no tuples");
  stale[first] = [t1[0] + 1, t1[1], t1[2], t1[3]];
  const wrong: [number, number, number | null, number | null] = [
    t2[0] + 5,
    t2[1],
    t2[2],
    t2[3],
  ];
  stale[second] = wrong;
  const seatsFile = (seats: SeatsFile["seats"]): SeatsFile => ({
    schemaVersion: SCHEMA_VERSIONS.catalog,
    termId: TERM,
    asOf: "2026-09-25T02:30:00.000Z",
    seats,
  });
  let refreshed = false;
  const manifest = (): Manifest => ({
    schemaVersion: SCHEMA_VERSIONS.catalog,
    termId: TERM,
    generatedAt: refreshed
      ? "2026-09-25T12:05:00.000Z"
      : "2026-09-25T11:00:00.000Z",
    catalogCrawledAt: "2026-09-25T06:00:00.000Z",
    departments: [
      {
        code: "HESI",
        name: "Higher Ed",
        hash: "aaaaaaaaaaaaaaaa",
        courseCount: 1,
        sectionCount: 1,
      },
    ],
    seats: {
      hash: refreshed ? "bbbbbbbbbbbbbbbb" : "cccccccccccccccc",
      asOf: "2026-09-25T02:30:00.000Z",
      fetchedAt: refreshed
        ? "2026-09-25T12:05:00.000Z"
        : "2026-09-25T11:00:00.000Z",
    },
    changes: null,
  });
  const terms: TermsFile = {
    schemaVersion: SCHEMA_VERSIONS.catalog,
    generatedAt: "2026-09-25T06:00:00.000Z",
    terms: [
      {
        id: TERM,
        name: "Fall 2026",
        season: "fall",
        year: 2026,
        status: "active",
        firstSeen: "2026-09-01T00:00:00.000Z",
        lastSeen: "2026-09-25T06:00:00.000Z",
      },
    ],
  };
  const stats = { testudo: 0, terpsicle: 0, cached: 0 };
  const fetcher: PoliteFetcher = {
    stats,
    async text(url) {
      if (url.startsWith(TESTUDO_ORIGIN)) {
        stats.testudo++;
        const path = url.slice(TESTUDO_ORIGIN.length);
        if (path === "/soc/")
          return `<select id="term-id-input"><option value="${TERM}">Fall 2026</option></select>`;
        if (path === `/soc/${TERM}`)
          return `<div class="course-prefix"><span class="prefix-abbrev">HESI</span></div>`;
        if (path === `/soc/${TERM}/HESI`) return deptHtml;
        if (path.startsWith(`/soc/${TERM}/sections`)) return sectionsHtml;
        throw new Error(`unexpected ${url}`);
      }
      stats.terpsicle++;
      const key = url.slice(`${ORIGIN}/data/`.length);
      if (key === TERMS_KEY) return JSON.stringify(terms);
      if (key === manifestKey(TERM)) return JSON.stringify(manifest());
      if (key === deptChunkKey(TERM, "HESI", "aaaaaaaaaaaaaaaa"))
        return JSON.stringify(built.chunk);
      if (key === seatsKey(TERM, "cccccccccccccccc"))
        return JSON.stringify(seatsFile(stale));
      if (key === seatsKey(TERM, "bbbbbbbbbbbbbbbb"))
        return JSON.stringify(seatsFile({ ...truth, [second]: wrong }));
      throw new Error(`unexpected ${url}`);
    },
  };
  let clock = Date.parse("2026-09-25T12:00:00Z");
  return {
    fetcher,
    first,
    second,
    options: {
      fetcher,
      origin: ORIGIN,
      now: () => new Date(clock),
      sleep: async (ms: number) => {
        clock += ms;
        // terpsicle.com's seats job runs during the wait.
        refreshed = true;
      },
      intervalMinutes: 15,
      recheckMinutes: 8,
    },
  };
}

describe("a drift-check run", () => {
  it("counts a difference the next refresh fixes as timing, and one it doesn't as a mismatch", async () => {
    const w = world();
    const { report, mismatches } = await runDriftCheck(w.options);
    expect(
      mismatches.map((m) => `${m.course}-${m.section} ${m.field}`),
    ).toEqual([`${w.second} seats`]);
    const term = report.terms[0];
    expect(term?.timing).toEqual({ seats: 1 });
    expect(term?.mismatches).toEqual({ seats: 1 });
    expect(term?.sections).toBeGreaterThan(0);
    expect(term?.catalogAgeSeconds).toBe(6 * 3600);
    const text = exposition(report);
    expect(text).toContain(
      `terpsicle_drift_mismatches{term="${TERM}",field="seats"} 1`,
    );
    expect(text).toContain(
      `terpsicle_drift_timing_differences{term="${TERM}",field="seats"} 1`,
    );
    expect(text).toContain("terpsicle_drift_up 1");
  });

  it("can't run when Testudo's term list doesn't load", async () => {
    const w = world();
    const broken: PoliteFetcher = {
      stats: w.fetcher.stats,
      text: (url) =>
        url.startsWith(TESTUDO_ORIGIN)
          ? Promise.reject(new Error("HTTP 503"))
          : w.fetcher.text(url),
    };
    await expect(
      runDriftCheck({ ...w.options, fetcher: broken }),
    ).rejects.toBeInstanceOf(DriftCannotRun);
  });
});

describe("the rotating sample", () => {
  const depts = Array.from(
    { length: 207 },
    (_, i) => `D${String(i).padStart(3, "0")}`,
  );

  it("covers every department in a day of 15-minute runs", () => {
    expect(perRun(207, 15)).toBe(3);
    const seen = new Set<string>();
    const start = Date.parse("2026-12-05T00:00:00Z");
    for (let i = 0; i < 96; i++) {
      for (const d of rotatingSample(
        depts,
        new Date(start + i * 15 * 60_000),
        15,
      ))
        seen.add(d);
    }
    expect(seen.size).toBe(207);
  });

  it("gives the same window to every run in a slot", () => {
    const a = rotatingSample(depts, new Date("2026-12-05T10:01:00Z"), 15);
    const b = rotatingSample(depts, new Date("2026-12-05T10:14:00Z"), 15);
    expect(a).toEqual(b);
    expect(a).toHaveLength(3);
  });
});

describe("the metrics file", () => {
  it("keeps the last success when a run fails", () => {
    const ok = exposition({
      up: true,
      lastSuccess: 1796500000,
      durationSeconds: 20,
      requests: { testudo: 25, terpsicle: 29 },
      terms: [],
    });
    expect(lastSuccessFrom(ok)).toBe(1796500000);
    const failed = exposition({
      up: false,
      lastSuccess: lastSuccessFrom(ok),
      durationSeconds: 1,
      requests: { testudo: 1, terpsicle: 0 },
      terms: [],
    });
    expect(failed).toContain("terpsicle_drift_up 0");
    expect(failed).toContain(
      "terpsicle_drift_last_success_timestamp_seconds 1796500000",
    );
    expect(failed).toMatch(/^# HELP terpsicle_drift_up /);
  });
});
