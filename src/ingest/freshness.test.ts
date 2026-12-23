import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ManifestSchema, manifestKey } from "~/core/schema";
import { aManifestDepartment } from "~/fixtures";
import { createMemoryBlobStore } from "./blob-store";
import { runCatalog } from "./catalog";
import { createHttpClient } from "./http";
import { readJson, silentLogger } from "./publish";
import { markSeats, runSeats } from "./seats";

// A department that can't be read keeps its last data, and the manifest says
// how old that data is (DATA.md §2.4): `catalogAsOf` from the catalog crawl,
// `seatsAsOf` from the seats job. Saved real Testudo pages (Summer 2027 GEOL).

const FIXTURES = new URL("./__fixtures__/soc/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, FIXTURES), "utf8");
const TERM = "202705";

/**
 * Testudo with two departments, GEOL (Summer 2027's saved pages) and AGNR
 * (Spring 2027's, standing in), with GEOL's page or sections answering 503
 * on demand. The seats job leaves the manifest alone when every department
 * fails, so one has to keep working.
 */
function testudo() {
  const down = { page: false, sections: false };
  const fetch = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const ok = (body: string) => new Response(body, { status: 200 });
    const fail = () => new Response("Service Unavailable", { status: 503 });
    if (url.pathname === "/soc/")
      return ok(
        `<select id="term-id-input"><option value="${TERM}" selected>Summer 2027</option></select>`,
      );
    if (url.pathname === `/soc/${TERM}`)
      return ok(
        `<div class="course-prefix"><span class="prefix-abbrev">AGNR</span><span class="prefix-name">Agriculture</span></div><div class="course-prefix"><span class="prefix-abbrev">GEOL</span><span class="prefix-name">Geology</span></div>`,
      );
    if (url.pathname === `/soc/${TERM}/GEOL`)
      return down.page ? fail() : ok(read(`${TERM}/dept/GEOL.html`));
    if (url.pathname === `/soc/${TERM}/AGNR`)
      return ok(read("202701/dept/AGNR.html"));
    if (url.pathname === `/soc/${TERM}/sections`) {
      if (url.search.includes("AGNR"))
        return ok(read("202701/sections/AGNR.html"));
      return down.sections ? fail() : ok(read(`${TERM}/sections/GEOL.html`));
    }
    return new Response("not found", { status: 404 });
  };
  return {
    down,
    http: createHttpClient({ fetch, sleep: async () => {} }),
  };
}

const at = (iso: string) => new Date(iso);

async function geol(store: ReturnType<typeof createMemoryBlobStore>) {
  const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
  return manifest?.departments.find((d) => d.code === "GEOL");
}

describe("a department that can't be read", () => {
  it("says since when its courses are from, until a crawl reads it again", async () => {
    const store = createMemoryBlobStore();
    const t = testudo();
    const crawl = (now: string) =>
      runCatalog({
        http: t.http,
        store,
        now: at(now),
        log: silentLogger,
        courseIndex: false,
      });

    await crawl("2026-12-05T18:00:00Z");
    expect((await geol(store))?.catalogAsOf).toBeUndefined();

    t.down.sections = true;
    const failed = await crawl("2026-12-05T20:00:00Z");
    expect(failed.failed).toBe(1);
    expect((await geol(store))?.catalogAsOf).toBe("2026-12-05T18:00:00.000Z");

    // Still down: still from the last crawl that read it.
    await crawl("2026-12-05T22:00:00Z");
    expect((await geol(store))?.catalogAsOf).toBe("2026-12-05T18:00:00.000Z");

    t.down.sections = false;
    await crawl("2026-12-06T00:00:00Z");
    expect((await geol(store))?.catalogAsOf).toBeUndefined();
  });

  it("says how old its seats are, and the catalog crawl keeps that mark", async () => {
    const store = createMemoryBlobStore();
    const t = testudo();
    await runCatalog({
      http: t.http,
      store,
      now: at("2026-12-05T18:00:00Z"),
      log: silentLogger,
      courseIndex: false,
    });
    const seats = (now: string) =>
      runSeats({
        http: t.http,
        store,
        now: at(now),
        log: silentLogger,
        force: true,
      });

    await seats("2026-12-05T18:05:00Z");
    expect((await geol(store))?.seatsAsOf).toBeUndefined();

    // Summer has no "Open Seats as of" stamp, so the kept counts are from
    // when the job last fetched them.
    t.down.sections = true;
    const result = await seats("2026-12-05T19:05:00Z");
    expect(result.errors).toHaveLength(1);
    const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
    expect(
      manifest?.departments.find((d) => d.code === "GEOL")?.seatsAsOf,
    ).toBe("2026-12-05T18:05:00.000Z");

    // The catalog job rewrites the department list and keeps the mark.
    t.down.sections = false;
    await runCatalog({
      http: t.http,
      store,
      now: at("2026-12-05T20:00:00Z"),
      log: silentLogger,
      courseIndex: false,
    });
    expect((await geol(store))?.seatsAsOf).toBe("2026-12-05T18:05:00.000Z");

    await seats("2026-12-05T20:05:00Z");
    expect((await geol(store))?.seatsAsOf).toBeUndefined();
  });
});

describe("seat alerts after new counts", () => {
  async function start() {
    const store = createMemoryBlobStore();
    const t = testudo();
    await runCatalog({
      http: t.http,
      store,
      now: at("2026-12-05T18:00:00Z"),
      log: silentLogger,
      courseIndex: false,
    });
    const told: number[] = [];
    const alerts = { down: true };
    const seats = (now: string, to = store) =>
      runSeats({
        http: t.http,
        store: to,
        now: at(now),
        log: silentLogger,
        onSeatsPublished: async (_, after) => {
          if (alerts.down) throw new Error("D1_ERROR");
          told.push(Object.keys(after.seats).length);
        },
      });
    return { store, told, alerts, seats };
  }

  it("run again on the next run after failing, though Testudo's counts stand still", async () => {
    const { told, alerts, seats } = await start();
    const failed = await seats("2026-12-05T18:05:00Z");
    expect(failed.errors).toEqual([`${TERM} seat alerts: D1_ERROR`]);

    // Still down: tried, and still owed.
    const again = await seats("2026-12-05T18:10:00Z");
    expect(again.terms[0]?.status).toBe("unchanged");
    expect(again.errors).toHaveLength(1);

    alerts.down = false;
    await seats("2026-12-05T18:15:00Z");
    expect(told).toHaveLength(1);
    expect(told[0]).toBeGreaterThan(0);

    // Done: the same counts aren't gone over again.
    await seats("2026-12-05T18:20:00Z");
    await seats("2026-12-05T19:30:00Z");
    expect(told).toHaveLength(1);
  });

  it("run again after a run that stopped once it had published the counts", async () => {
    const { store, told, alerts, seats } = await start();
    // The manifest has the new counts; neither the alerts nor the job's own
    // memory of the run got written.
    const stopped = {
      ...store,
      put: async (...args: Parameters<typeof store.put>) => {
        if (args[0].endsWith("/baseline.json")) throw new Error("stopped");
        return store.put(...args);
      },
    };
    await seats("2026-12-05T18:05:00Z", stopped);
    alerts.down = false;
    await seats("2026-12-05T18:10:00Z");
    expect(told).toHaveLength(1);
  });
});

describe("markSeats", () => {
  const dept = aManifestDepartment({ code: "CMSC" });
  const kept = "2026-12-05T18:30:00.000Z";

  it("clears the mark once the department is read", () => {
    expect(
      markSeats(
        { ...dept, seatsAsOf: kept },
        new Set(["CMSC"]),
        new Set(["CMSC"]),
        kept,
      ),
    ).toEqual(dept);
  });

  it("keeps the first failure's time across later failures", () => {
    const earlier = "2026-12-05T16:30:00.000Z";
    expect(
      markSeats(
        { ...dept, seatsAsOf: earlier },
        new Set(),
        new Set(["CMSC"]),
        kept,
      ).seatsAsOf,
    ).toBe(earlier);
  });

  it("leaves a department this run didn't try alone", () => {
    expect(markSeats(dept, new Set(), new Set(), kept)).toEqual(dept);
  });
});
