import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  ChangesFileSchema,
  changesKey,
  ManifestSchema,
  manifestKey,
  SeatsFileSchema,
  seatsKey,
} from "~/core/schema";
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
 * on demand, or 200 with no sections in it (`sections: "empty"`, as Testudo did
 * for five departments on 2026-12-14 while it reloaded). The seats job leaves
 * the manifest alone when every department fails, so one has to keep working.
 */
function testudo() {
  const down: {
    page: boolean | "empty";
    sections: boolean | "empty";
    agnrPage: boolean;
  } = { page: false, sections: false, agnrPage: false };
  /** Set to run something once while GEOL's next sections answer is on its way. */
  const during: { sections: (() => Promise<unknown>) | null } = {
    sections: null,
  };
  /** Rewrites GEOL's sections page. */
  const edit = { sections: (html: string) => html };
  /** Testudo's "Open Seats as of" text on the smallest department's page. */
  const stamp: { text: string | null } = { text: null };
  const stamped = (html: string) =>
    stamp.text
      ? html.replace(
          /<body[^>]*>/,
          `$&<div id="seats-update-time">Open Seats as of ${stamp.text}</div>`,
        )
      : html;
  const ok = (body: string) => new Response(body, { status: 200 });
  const fail = () => new Response("Service Unavailable", { status: 503 });
  const answerSections = (url: URL) => {
    if (url.search.includes("AGNR"))
      return ok(read("202701/sections/AGNR.html"));
    return down.sections === "empty"
      ? ok("<div>\n</div>")
      : down.sections
        ? fail()
        : ok(edit.sections(read(`${TERM}/sections/GEOL.html`)));
  };
  const fetch = async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if (url.pathname === "/soc/")
      return ok(
        `<select id="term-id-input"><option value="${TERM}" selected>Summer 2027</option></select>`,
      );
    if (url.pathname === `/soc/${TERM}`)
      return ok(
        `<div class="course-prefix"><span class="prefix-abbrev">AGNR</span><span class="prefix-name">Agriculture</span></div><div class="course-prefix"><span class="prefix-abbrev">GEOL</span><span class="prefix-name">Geology</span></div>`,
      );
    if (url.pathname === `/soc/${TERM}/GEOL`)
      return down.page === "empty"
        ? ok("<!DOCTYPE html><html><body>One moment, please.</body></html>")
        : down.page
          ? fail()
          : ok(stamped(read(`${TERM}/dept/GEOL.html`)));
    if (url.pathname === `/soc/${TERM}/AGNR`)
      return down.agnrPage
        ? fail()
        : ok(stamped(read("202701/dept/AGNR.html")));
    if (url.pathname === `/soc/${TERM}/sections`) {
      const answer = answerSections(url);
      const { sections } = during;
      if (sections && url.search.includes("GEOL")) {
        during.sections = null;
        await sections();
      }
      return answer;
    }
    return new Response("not found", { status: 404 });
  };
  return {
    down,
    during,
    edit,
    stamp,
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

// 2026-12-14, 08:20 UTC: Testudo answered 200 with no sections for LGBT, LING,
// MATH, MEES and MIEH, and 303 sections read as cancelled until the next run.
describe("a department that suddenly has nothing", () => {
  const setup = async () => {
    const store = createMemoryBlobStore();
    const t = testudo();
    const common = (now: string) => ({
      http: t.http,
      store,
      now: at(now),
      log: silentLogger,
    });
    const crawl = (now: string) =>
      runCatalog({ ...common(now), courseIndex: false });
    const seats = (now: string) => runSeats({ ...common(now), force: true });
    await crawl("2026-12-05T18:00:00Z");
    await seats("2026-12-05T18:05:00Z");
    const before = await geol(store);
    expect(before?.sectionCount).toBeGreaterThan(0);
    const changes = async () => {
      const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
      return manifest?.changes?.count;
    };
    return { t, crawl, seats, store, before, changes };
  };

  it("keeps its sections when the seats job gets an empty answer, and cancels nothing", async () => {
    const { t, seats, store, before, changes } = await setup();
    t.down.sections = "empty";
    const result = await seats("2026-12-05T19:05:00Z");
    expect(result.errors).toHaveLength(1);
    expect(await geol(store)).toEqual({
      ...before,
      seatsAsOf: "2026-12-05T18:05:00.000Z",
    });
    expect(await changes()).toBe(0);

    t.down.sections = false;
    await seats("2026-12-05T20:05:00Z");
    expect(await geol(store)).toEqual(before);
    expect(await changes()).toBe(0);
  });

  it("takes the answer once Testudo has said it for twelve hours", async () => {
    const { t, seats, crawl, store, before, changes } = await setup();
    t.down.sections = "empty";
    await seats("2026-12-05T19:05:00Z");
    await seats("2026-12-06T05:05:00Z");
    expect((await geol(store))?.sectionCount).toBe(before?.sectionCount);
    await seats("2026-12-06T06:05:00Z");
    expect((await geol(store))?.sectionCount).toBe(0);
    expect((await geol(store))?.seatsAsOf).toBeUndefined();
    expect(await changes()).toBe(before?.sectionCount);
    // The catalog crawl agrees with it from here on.
    expect((await crawl("2026-12-06T08:00:00Z")).failed).toBe(0);
  });

  it("publishes none of a held answer's counts", async () => {
    const { t, seats, store } = await setup();
    const listing = (sections: number, open: number) => () =>
      `<div id="GEOL100" class="course-sections">${Array.from(
        { length: sections },
        (_, i) =>
          `<div class="section"><span class="section-id">${String(101 + i).padStart(4, "0")}</span><span class="total-seats-count">40</span><span class="open-seats-count">${open}</span></div>`,
      ).join("")}</div>`;
    const counts = async () => {
      const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
      const file = await readJson(
        store,
        seatsKey(TERM, manifest?.seats?.hash ?? ""),
        SeatsFileSchema,
      );
      return Object.entries(file?.seats ?? {}).filter(([key]) =>
        key.startsWith("GEOL100-"),
      );
    };
    t.edit.sections = listing(12, 0);
    await seats("2026-12-05T19:05:00Z");
    const full = await counts();
    expect(full).toHaveLength(12);
    // Four of the twelve, with seats open: watchers would get an email.
    t.edit.sections = listing(4, 40);
    expect((await seats("2026-12-05T20:05:00Z")).errors).toHaveLength(1);
    expect(await counts()).toEqual(full);
  });

  // Testudo's stamp can be half a day old when it reloads (a holiday, an
  // outage), and the marker on a held department is that stamp.
  it("holds for twelve hours from when we read it, however old Testudo's stamp is", async () => {
    const { t, seats, store, before, changes } = await setup();
    t.stamp.text = "12/04/2026 at 10:30 PM";
    await seats("2026-12-05T18:10:00Z");
    t.down.sections = "empty";
    await seats("2026-12-05T18:15:00Z");
    await seats("2026-12-05T18:20:00Z");
    expect(await geol(store)).toEqual({
      ...before,
      seatsAsOf: "2026-12-05T03:30:00.000Z",
    });
    expect(await changes()).toBe(0);
    await seats("2026-12-06T06:10:00Z");
    expect((await geol(store))?.sectionCount).toBe(0);
  });

  it("keeps its courses when the catalog crawl gets an empty answer", async () => {
    const { t, crawl, store, before } = await setup();
    const kept = { ...before, catalogAsOf: "2026-12-05T18:00:00.000Z" };
    t.down.sections = "empty";
    expect((await crawl("2026-12-05T20:00:00Z")).failed).toBe(1);
    expect(await geol(store)).toEqual(kept);
    // A department page that isn't one: 200, no courses.
    t.down.sections = false;
    t.down.page = "empty";
    expect((await crawl("2026-12-05T22:00:00Z")).failed).toBe(1);
    expect(await geol(store)).toEqual(kept);
    t.down.page = false;
    await crawl("2026-12-06T00:00:00Z");
    expect(await geol(store)).toEqual(before);
  });
});

describe("seats runs that overlap or break off", () => {
  const setup = async () => {
    const store = createMemoryBlobStore();
    const t = testudo();
    const common = (now: string) => ({
      http: t.http,
      store,
      now: at(now),
      log: silentLogger,
    });
    await runCatalog({
      ...common("2026-12-05T18:00:00Z"),
      courseIndex: false,
    });
    const seats = (
      now: string,
      onSeatsPublished?: Parameters<typeof runSeats>[0]["onSeatsPublished"],
    ) => runSeats({ ...common(now), force: true, onSeatsPublished });
    await seats("2026-12-05T18:05:00Z");
    const published = async () => {
      const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
      const changes = await readJson(
        store,
        changesKey(TERM, manifest?.changes?.hash ?? ""),
        ChangesFileSchema,
      );
      return {
        manifest,
        changes: changes?.changes.map((c) => `${c.at} ${c.sectionKey}`),
      };
    };
    const renameInstructor = () => {
      t.edit.sections = (html) =>
        html
          .replace("Samantha Kemper", "Ada Lovelace")
          .replace(/(open-seats-count">\s*)\d+/, "$17");
    };
    return { t, seats, published, renameInstructor };
  };

  it("doesn't let a slow run put older seats back over a newer run's", async () => {
    const { t, seats, published, renameInstructor } = await setup();
    let newer: Awaited<ReturnType<typeof published>> | null = null;
    // The 19:05 run has read the old page when the 19:10 run reads the new one.
    t.during.sections = async () => {
      renameInstructor();
      expect((await seats("2026-12-05T19:10:00Z")).errors).toEqual([]);
      newer = await published();
    };
    let alerts = 0;
    await seats("2026-12-05T19:05:00Z", async () => {
      alerts++;
    });
    expect(newer).toMatchObject({
      changes: [expect.stringContaining("2026-12-05T19:10:00.000Z GEOL")],
    });
    expect(await published()).toEqual(newer);
    expect(alerts).toBe(0);

    // The next run diffs against the newer run, so nothing is recorded twice.
    await seats("2026-12-05T20:10:00Z");
    expect((await published()).changes).toEqual(
      (newer as Awaited<ReturnType<typeof published>> | null)?.changes,
    );
  });

  it("records a change once even when another run starts while alerts go out", async () => {
    const { seats, published, renameInstructor } = await setup();
    renameInstructor();
    await seats("2026-12-05T19:05:00Z", async () => {
      await seats("2026-12-05T19:10:00Z");
    });
    expect((await published()).changes).toEqual([
      expect.stringContaining("2026-12-05T19:05:00.000Z GEOL"),
    ]);
  });

  it("doesn't put its older memory back over a run that finished while its alerts went out", async () => {
    const { t, seats, published, renameInstructor } = await setup();
    renameInstructor();
    await seats("2026-12-05T19:05:00Z", async () => {
      t.edit.sections = (html) =>
        html
          .replace("Samantha Kemper", "Grace Hopper")
          .replace(/(open-seats-count">\s*)\d+/, "$18");
      await seats("2026-12-05T19:10:00Z");
    });
    const { changes } = await published();
    expect(changes).toEqual([
      expect.stringContaining("2026-12-05T19:10:00.000Z GEOL"),
      expect.stringContaining("2026-12-05T19:05:00.000Z GEOL"),
    ]);
    await seats("2026-12-05T20:10:00Z");
    expect((await published()).changes).toEqual(changes);
  });

  it("reads the stamp from another department when the smallest one's page is down", async () => {
    const { t, seats } = await setup();
    t.down.agnrPage = true;
    const result = await seats("2026-12-05T19:05:00Z");
    expect(result.errors).toEqual([]);
    expect(result.terms.map((r) => r.status)).toEqual(["refreshed"]);
  });
});

describe("a department list that suddenly shrinks", () => {
  it("leaves the term alone instead of dropping the departments it lost", async () => {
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
    const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
    if (!manifest) throw new Error("no manifest");
    const extra = "ABCDEFGHIJK"
      .split("")
      .map((c) => aManifestDepartment({ code: `ZZZ${c}` }));
    const seeded = {
      ...manifest,
      departments: [...manifest.departments, ...extra],
    };
    await store.put(manifestKey(TERM), JSON.stringify(seeded));
    await expect(crawl("2026-12-05T20:00:00Z")).rejects.toThrow(
      /Testudo listed 2 departments where the last read had 13/,
    );
    expect(await readJson(store, manifestKey(TERM), ManifestSchema)).toEqual(
      seeded,
    );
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
    const alerts: { down: boolean; meanwhile?: () => Promise<void> } = {
      down: true,
    };
    const seats = (now: string, to = store) =>
      runSeats({
        http: t.http,
        store: to,
        now: at(now),
        log: silentLogger,
        onSeatsPublished: async (_, after) => {
          if (alerts.down) throw new Error("D1_ERROR");
          await alerts.meanwhile?.();
          told.push(Object.keys(after.seats).length);
        },
      });
    return { t, store, told, alerts, seats };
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

  it("run again for counts that went back to what they were before a failure", async () => {
    const { t, told, alerts, seats } = await start();
    alerts.down = false;
    await seats("2026-12-05T18:05:00Z");
    expect(told).toHaveLength(1);
    // New counts, and the alerts stop partway: some watches have seen them.
    alerts.down = true;
    t.edit.sections = (html) =>
      html.replace(/(open-seats-count">\s*)\d+/, "$17");
    await seats("2026-12-05T19:10:00Z");
    // Back to the first counts: those watches have to see that too.
    alerts.down = false;
    t.edit.sections = (html) => html;
    await seats("2026-12-05T20:15:00Z");
    expect(told).toHaveLength(2);
  });

  it("aren't marked done on a newer run's counts by an older run finishing late", async () => {
    const { t, told, alerts, seats } = await start();
    alerts.down = false;
    alerts.meanwhile = async () => {
      // A newer run, with new counts, whose alerts stop partway.
      delete alerts.meanwhile;
      alerts.down = true;
      t.edit.sections = (html) =>
        html.replace(/(open-seats-count">\s*)\d+/, "$17");
      await seats("2026-12-05T19:10:00Z");
      alerts.down = false;
      t.edit.sections = (html) => html;
    };
    await seats("2026-12-05T18:05:00Z");
    expect(told).toHaveLength(1);
    await seats("2026-12-05T20:15:00Z");
    expect(told).toHaveLength(2);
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
