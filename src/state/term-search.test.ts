import { afterEach, describe, expect, it, vi } from "vitest";
import { buildCatalogIndex } from "~/core/catalog";
import type { Course } from "~/core/schema";
import * as engine from "~/core/search/search";
import { aCourse, aManifest, aManifestDepartment } from "~/fixtures";
import { loadSearchIndex } from "./search-engine";
import { indexWhileLoading, takeBegun } from "./term-search";

// A term's search index begun while its departments load.

const course = (code: string, title: string) => aCourse({ code, title });
const CMSC = [
  course("CMSC131", "Programming"),
  course("CMSC351", "Algorithms"),
];
const MATH = [
  course("MATH140", "Calculus I"),
  course("MATH141", "Calculus II"),
];
const manifest = aManifest({
  departments: ["CMSC", "MATH"].map((code) =>
    aManifestDepartment({ code, name: code }),
  ),
});
const names = new Map([
  ["CMSC", "CMSC"],
  ["MATH", "MATH"],
]);
const term = (courses: Course[]) =>
  buildCatalogIndex(manifest.termId, courses, names);

const store = vi.hoisted(() => ({
  so: [] as unknown[],
  tell: (_: string) => {},
}));
vi.mock("./catalog-store", () => ({
  coursesSoFar: () => store.so,
  onDeptLoaded: (listener: (termId: string) => void) => {
    store.tell = listener;
    return () => {};
  },
}));

const docs = (e: typeof engine, index: ReturnType<typeof term>) =>
  [...index.courses.values()].map((c) => e.courseSearchDoc(c, index.deptNames));

/** Loads CMSC, begins the index with it, and waits until it's in. */
async function begin() {
  store.so = CMSC;
  const grow = vi.spyOn(engine.emptyIndex().constructor.prototype, "addAll");
  const stop = indexWhileLoading(manifest);
  await vi.waitFor(() => expect(grow).toHaveBeenCalled());
  return stop;
}

afterEach(() => vi.restoreAllMocks());

describe("a term's index, begun while the term loads", () => {
  it("adds only what's left, and finds the same as one built whole", async () => {
    const stop = await begin();
    const whole = term([...CMSC, ...MATH]);
    const added = vi.spyOn(engine.emptyIndex().constructor.prototype, "add");
    const { search } = await loadSearchIndex(whole, docs, "term", takeBegun);
    stop();
    expect(added).toHaveBeenCalledTimes(MATH.length);
    expect(JSON.stringify(search.mini)).toBe(
      JSON.stringify((await engine.buildSearch(docs(engine, whole))).mini),
    );
    expect(engine.searchCourses(search, "calculus")).toEqual([
      "MATH140",
      "MATH141",
    ]);
  });

  it("is built whole when a step stopped partway", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const stop = await begin();
    // Departments that no longer line up offer a course that's in already.
    store.so = [...CMSC, ...MATH, CMSC[1]];
    store.tell(manifest.termId);
    await vi.waitFor(() => expect(console.error).toHaveBeenCalled());
    const whole = term([...CMSC, ...MATH]);
    const { search } = await loadSearchIndex(whole, docs, "term", takeBegun);
    stop();
    expect(engine.searchCourses(search, "calculus")).toEqual([
      "MATH140",
      "MATH141",
    ]);
  });

  it("is built whole when a department in it has changed since", async () => {
    const stop = await begin();
    const changed = term([
      course("CMSC131", "Object-Oriented Programming"),
      ...MATH,
    ]);
    const { search } = await loadSearchIndex(changed, docs, "term", takeBegun);
    stop();
    expect(engine.searchCourses(search, "algorithms")).toEqual([]);
    expect(engine.searchCourses(search, "object")).toEqual(["CMSC131"]);
  });
});
