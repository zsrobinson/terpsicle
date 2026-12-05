// The sitemap (routes.ts, sitemap.ts): the site's pages, then Reviews'
// pages built from what's published.
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import {
  COURSE_INDEX_MANIFEST_KEY,
  courseSearchKey,
  PLANETTERP_MANIFEST_KEY,
  planetTerpIndexKey,
} from "~/core/schema";
import {
  aCourseIndexManifest,
  aCourseSearchFile,
  aPlanetTerpIndex,
  aPlanetTerpManifest,
  FIXTURE_HASH,
} from "~/fixtures";
import { replacePlanetTerpReviews } from "../reviews/planetterp";
import { serveSeoFile } from "./routes";

const get = async (path: string, bindings: Env = env) => {
  const response = await serveSeoFile(
    new Request(`https://terpsicle.com${path}`),
    bindings,
  );
  if (!response) throw new Error(`${path} isn't a sitemap`);
  return response;
};

beforeEach(async () => {
  await env.DATA.put(
    COURSE_INDEX_MANIFEST_KEY,
    JSON.stringify(aCourseIndexManifest()),
  );
  await env.DATA.put(
    courseSearchKey(aCourseIndexManifest().search.hash),
    JSON.stringify(aCourseSearchFile()),
  );
  await env.DATA.put(
    PLANETTERP_MANIFEST_KEY,
    JSON.stringify(aPlanetTerpManifest({ index: { hash: FIXTURE_HASH } })),
  );
  await env.DATA.put(
    planetTerpIndexKey(FIXTURE_HASH),
    JSON.stringify(
      aPlanetTerpIndex({
        instructors: { kruskal: ["Clyde Kruskal", ["CMSC"]] },
      }),
    ),
  );
});

describe("sitemap", () => {
  it("is one file, cached at the edge for an hour", async () => {
    const response = await get("/sitemap.xml");
    expect(response.headers.get("Content-Type")).toBe(
      "application/xml; charset=utf-8",
    );
    expect(response.headers.get("Cache-Control")).toContain("s-maxage=3600");
    const xml = await response.text();
    expect(xml).toContain("<urlset");
    expect(xml).not.toContain("<sitemapindex");
  });

  it("lists every course in the course index", async () => {
    const xml = await (await get("/sitemap.xml")).text();
    for (const [code] of aCourseSearchFile().courses)
      expect(xml).toContain(
        `<loc>https://terpsicle.com/reviews/${code.toLowerCase()}</loc>`,
      );
  });

  it("lists every instructor PlanetTerp's index knows", async () => {
    const xml = await (
      await get("/sitemap.xml", {
        ...env,
        // Env types each var as its wrangler.jsonc value.
        REVIEWS_ENABLED: "off",
      } as unknown as Env)
    ).text();
    expect(xml).toContain("<loc>https://terpsicle.com/reviews/kruskal</loc>");
  });

  it("dates each page by the month of its newest review, from either source", async () => {
    await env.DB.batch(
      replacePlanetTerpReviews(
        env.DB,
        "kruskal",
        [
          {
            id: "0123456789abcdef",
            course: "CMSC351",
            rating: 3,
            expectedGrade: null,
            body: "Hard but fair.",
            created: "2026-04-29T15:02:11.000Z",
          },
        ],
        "hash",
        new Date("2026-09-26T05:17:00.000Z"),
      ),
    );
    const xml = await (await get("/sitemap.xml")).text();
    // A month, as readers see dates: never the day a review went up.
    expect(xml).toContain(
      "<loc>https://terpsicle.com/reviews/kruskal</loc><lastmod>2026-04</lastmod>",
    );
    expect(xml).toContain(
      "<loc>https://terpsicle.com/reviews/cmsc351</loc><lastmod>2026-04</lastmod>",
    );
  });

  it("lists the public pages first, and leaves other paths alone", async () => {
    const xml = await (await get("/sitemap.xml")).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    expect(locs.slice(0, 2)).toEqual([
      "https://terpsicle.com/",
      "https://terpsicle.com/schedule",
    ]);
    expect(xml).toContain("<loc>https://terpsicle.com/reviews</loc>");
    expect(xml).toContain("<loc>https://terpsicle.com/reviews/policy</loc>");
    expect(xml).not.toContain("/reviews/mine");
    expect(
      await serveSeoFile(
        new Request("https://terpsicle.com/sitemaps/pages.xml"),
        env,
      ),
    ).toBeNull();
  });

  it("lists Plan and Todo, each once, and no scheduler view", async () => {
    const xml = await (await get("/sitemap.xml")).text();
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    for (const page of ["/schedule", "/plan", "/todo"])
      expect(
        locs.filter((l) => l === `https://terpsicle.com${page}`),
      ).toHaveLength(1);
    expect(locs.some((l) => l?.includes("/schedule/"))).toBe(false);
  });

  it("lists no Reviews page while they're off, and still lists the products", async () => {
    const xml = await (
      await get("/sitemap.xml", {
        ...env,
        REVIEWS_PAGES_ENABLED: undefined,
      } as unknown as Env)
    ).text();
    expect(xml).not.toContain("/reviews");
    expect(xml).toContain("<loc>https://terpsicle.com/schedule</loc>");
    expect(xml).toContain("<loc>https://terpsicle.com/plan</loc>");
    expect(xml).toContain("<loc>https://terpsicle.com/todo</loc>");
  });
});
