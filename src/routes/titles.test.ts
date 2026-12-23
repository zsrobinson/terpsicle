import { describe, expect, it } from "vitest";

// Every page names itself in the browser's tab (docs/RULES.md §11): each file
// here gives its route a title in `head()`, so a new one without a title
// fails. What the titles say, in a browser: e2e/titles.spec.ts.

/** The root, whose bare "Terpsicle" is what a page without a title falls back to. */
const ROOT = "__root.tsx";

/** Routes that only ever send you on, so no tab shows one. */
const REDIRECTS: readonly string[] = [
  // Its unknown codes are the missing page, which names itself.
  "courses.$code.tsx",
  "chat.$course.index.tsx",
  "plan.problems.tsx",
  "plan.samples.tsx",
  "reviews.courses.$code.tsx",
  "reviews.instructors.$id.tsx",
  "schedule.blocks.tsx",
  "schedule.export.tsx",
  "schedule.travel.tsx",
];

type Head = (context: unknown) => unknown;
type RouteModule = {
  readonly Route: { readonly options: { readonly head?: Head } };
};

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob<RouteModule>(["./**/*.tsx", "!./**/*.test.tsx"]),
  ).map(([path, load]) => [path.replace("./", ""), load]),
);

/** The title a route's head gives, before any of its data has loaded. */
async function titleOf(load: () => Promise<RouteModule>) {
  const { Route } = await load();
  const head = (await Route.options.head?.({
    params: { code: "cmsc351", course: "CMSC351", blockId: "new" },
    match: { search: {} },
    matches: [],
  })) as { meta?: { title?: string }[] } | undefined;
  return head?.meta?.find((meta) => meta.title)?.title;
}

describe("route titles", () => {
  it("lists only redirects that exist", () => {
    expect(Object.keys(files)).toEqual(expect.arrayContaining([...REDIRECTS]));
  });

  // A minute each: a case's time is its route's import, which transforms that
  // page's code from cold, seconds of it on a busy machine.
  it.each(Object.entries(files).filter(([file]) => !REDIRECTS.includes(file)))(
    "%s names its page, then Terpsicle",
    async (file, load) => {
      const title = await titleOf(load);
      if (file === ROOT) expect(title).toBe("Terpsicle");
      else if (file === "index.tsx") expect(title).toMatch(/^Terpsicle: ./);
      else expect(title).toMatch(/^[^·]+( · [^·]+)? · Terpsicle$/);
    },
    60_000,
  );
});
