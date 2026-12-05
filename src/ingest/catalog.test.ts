import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  DeptChunkSchema,
  deptChunkKey,
  ManifestSchema,
  manifestKey,
} from "~/core/schema";
import { createMemoryBlobStore } from "./blob-store";
import { runCatalog } from "./catalog";
import { createHttpClient } from "./http";
import { readJson, silentLogger } from "./publish";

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
});
