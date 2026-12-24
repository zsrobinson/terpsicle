import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { TermFileHeadSchema } from "~/core/catalog/term-file";
import {
  COURSE_INDEX_MANIFEST_KEY,
  CourseIndexManifestSchema,
  DeptChunkSchema,
  deptChunkKey,
  ManifestSchema,
  manifestKey,
  TERMS_KEY,
  TermsFileSchema,
  termFileKey,
} from "~/core/schema";
import { createMemoryBlobStore } from "./blob-store";
import { noteRoom, runCatalog } from "./catalog";
import { createHttpClient } from "./http";
import { readJson, silentLogger } from "./publish";
import { runSeats } from "./seats";

// The catalog job against saved Testudo pages (src/ingest/__fixtures__/soc).

const FIXTURES = new URL("./__fixtures__/soc/", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, FIXTURES), "utf8");

const TERM = "202705";
const DROPDOWN = `<select id="term-id-input"><option value="${TERM}" selected>Summer 2027</option></select>`;
const DEPARTMENTS = `<div class="course-prefix"><span class="prefix-abbrev">GEOL</span><span class="prefix-name">Geology</span></div>`;

/** Testudo as of 2026-12-05: a stray "GEOL110`" in a request fails it with 400. */
function testudo(requests: string[]) {
  return async (input: string | URL | Request) => {
    const url = new URL(String(input));
    requests.push(decodeURIComponent(url.pathname + url.search));
    const ok = (body: string) => new Response(body, { status: 200 });
    if (url.pathname === "/soc/") return ok(DROPDOWN);
    if (url.pathname === `/soc/${TERM}`) return ok(DEPARTMENTS);
    if (url.pathname === `/soc/${TERM}/GEOL`)
      return ok(read(`${TERM}/dept/GEOL.html`));
    if (url.pathname === `/soc/${TERM}/sections`) {
      if (url.search.includes("`"))
        return new Response("HTTP Status 400 – Bad Request", { status: 400 });
      return ok(read(`${TERM}/sections/GEOL.html`));
    }
    return new Response("not found", { status: 404 });
  };
}

describe("catalog crawl", () => {
  it("publishes a department whose page lists a stray course id, asking only for real ones", async () => {
    const store = createMemoryBlobStore();
    const requests: string[] = [];
    const result = await runCatalog({
      http: createHttpClient({
        fetch: testudo(requests),
        sleep: async () => {},
      }),
      store,
      now: new Date("2026-12-05T18:00:00Z"),
      log: silentLogger,
      courseIndex: false,
    });

    expect(result.errors).toEqual([]);
    expect(result.failed).toBe(0);
    expect(requests.filter((r) => r.includes("/sections"))).toEqual([
      `/soc/${TERM}/sections?courseIds=GEOL100,GEOL110,GEOL123`,
    ]);

    const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
    const geol = manifest?.departments.find((d) => d.code === "GEOL");
    expect(geol?.sectionCount).toBeGreaterThan(0);
    const chunk = await readJson(
      store,
      deptChunkKey(TERM, "GEOL", geol?.hash ?? ""),
      DeptChunkSchema,
    );
    // The term's one file holds the same, department by department.
    const all = await store.get(termFileKey(TERM, manifest?.all?.hash ?? ""));
    const [head, ...chunks] = JSON.parse(
      new TextDecoder().decode(all ?? undefined),
    );
    expect(TermFileHeadSchema.parse(head).departments).toEqual(
      manifest?.departments.map(({ code, hash }) => ({ code, hash })),
    );
    expect(chunks).toContainEqual(chunk);
    const courses = chunk?.courses ?? [];
    expect(courses.map((c) => c.code)).not.toContain("GEOL110`");
    expect(
      courses
        .filter((c) => c.sections.length > 0)
        .map((c) => `${c.code}:${c.sections.map((s) => s.code).join(",")}`),
    ).toMatchInlineSnapshot(`
      [
        "GEOL100:WB11",
        "GEOL110:WB11",
        "GEOL123:WB11",
      ]
    `);
  });

  // DATA.md §2.3: after a deploy that bumps the catalog, the next run sees
  // files of the old version and republishes everything.
  it("republishes over files of another schema version, keeping past terms", async () => {
    const store = createMemoryBlobStore();
    const run = (now: string) =>
      runCatalog({
        http: createHttpClient({ fetch: testudo([]), sleep: async () => {} }),
        store,
        now: new Date(now),
        log: silentLogger,
      });
    await run("2026-12-05T18:00:00Z");
    const archived = {
      id: "202605",
      name: "Summer 2026",
      season: "summer",
      year: 2026,
      status: "archived",
      firstSeen: "2026-03-01T00:00:00.000Z",
      lastSeen: "2026-09-01T00:00:00.000Z",
    };
    const seats = (now: string) =>
      runSeats({
        http: createHttpClient({ fetch: testudo([]), sleep: async () => {} }),
        store,
        now: new Date(now),
        log: silentLogger,
      });
    await seats("2026-12-05T18:55:00Z");
    const terms = await readJson(store, TERMS_KEY, TermsFileSchema);
    await store.put(
      TERMS_KEY,
      JSON.stringify({
        ...terms,
        schemaVersion: 99,
        terms: [...(terms?.terms ?? []), archived],
      }),
    );
    for (const key of [manifestKey(TERM), COURSE_INDEX_MANIFEST_KEY])
      await store.put(key, JSON.stringify({ schemaVersion: 99 }));

    // Until the crawl, the seats job skips the term.
    const waiting = await seats("2026-12-05T19:00:00Z");
    expect(waiting.errors).toEqual([]);
    expect(waiting.terms.map((t) => t.status)).toEqual(["skipped"]);

    const result = await run("2026-12-05T19:05:00Z");
    expect(result.errors).toEqual([]);
    const next = await readJson(store, TERMS_KEY, TermsFileSchema);
    expect(next?.terms.map((t) => [t.id, t.firstSeen])).toEqual([
      [TERM, "2026-12-05T18:00:00.000Z"],
      ["202605", archived.firstSeen],
    ]);
    const manifest = await readJson(store, manifestKey(TERM), ManifestSchema);
    expect(manifest?.departments.map((d) => d.code)).toEqual(["GEOL"]);
    expect(
      await readJson(
        store,
        COURSE_INDEX_MANIFEST_KEY,
        CourseIndexManifestSchema,
      ),
    ).not.toBeNull();

    // Seats come back on the next run, though Testudo's stamp hasn't moved.
    await seats("2026-12-05T19:10:00Z");
    const seated = await readJson(store, manifestKey(TERM), ManifestSchema);
    expect(seated?.seats?.fetchedAt).toBe("2026-12-05T19:10:00.000Z");
  });
});

describe("noteRoom", () => {
  it("keeps a building's room when a later class there has none", () => {
    const codes = {};
    noteRoom(codes, "ESJ", { room: null, lastSeen: "2026-12-01" });
    noteRoom(codes, "ESJ", { room: "0202", lastSeen: "2026-12-02" });
    noteRoom(codes, "ESJ", { room: null, lastSeen: "2026-12-03" });
    expect(codes).toEqual({ ESJ: { room: "0202", lastSeen: "2026-12-03" } });
  });
});
