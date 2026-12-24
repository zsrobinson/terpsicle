import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { PlanetTerpCursor } from "~/core/schema";
import { planetTerpReviews } from "./planetterp";
import { listPublishedForPage } from "./store";

// A page's reviews come off the page's own index. A plan that walks every
// review PlanetTerp has reads thousands of rows for each page opened, and on
// 2026-12-23 it was enough for D1 to turn reads away.

/** The database, and how SQLite says it runs each query asked through it. */
function watched() {
  const plans: Promise<string>[] = [];
  const db = {
    prepare: (sql: string) => ({
      bind: (...values: unknown[]) => {
        plans.push(
          env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`)
            .bind(...values)
            .all<{ detail: string }>()
            .then(({ results }) => results.map((r) => r.detail).join("; ")),
        );
        return env.DB.prepare(sql).bind(...values);
      },
    }),
    // Only `prepare` and `bind` are used by a read.
  } as unknown as D1Database;
  return { db, plans };
}

const PAGES = [
  { instructorId: "kruskal", course: null, by: /\(instructor_id=\?/ },
  { instructorId: null, course: "CMSC351", by: /\(course=\?/ },
  {
    instructorId: "kruskal",
    course: "CMSC351",
    by: /\((instructor_id|course)=\?/,
  },
] as const;

describe("a page's reviews come off its own index", () => {
  it("for PlanetTerp's, in every order, rating and page", async () => {
    for (const { by, ...page } of PAGES)
      for (const sort of ["latest", "oldest", "highest", "lowest"] as const)
        for (const rating of [undefined, "high"] as const)
          for (const cursor of [null, "4|2024-05-01T00:00:00.000Z|9"]) {
            const { db, plans } = watched();
            await planetTerpReviews(db, {
              ...page,
              sort,
              ...(rating ? { rating } : {}),
              cursor: cursor as PlanetTerpCursor | null,
              limit: 10,
            });
            expect(await Promise.all(plans)).toEqual([
              expect.stringMatching(by),
            ]);
          }
  });

  it("for ours", async () => {
    for (const { by, ...page } of PAGES) {
      const { db, plans } = watched();
      await listPublishedForPage(db, { ...page, limit: 10 });
      expect(await Promise.all(plans)).toEqual([expect.stringMatching(by)]);
    }
  });
});
