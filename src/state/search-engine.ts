import { useEffect, useSyncExternalStore } from "react";
import type { CatalogIndex } from "~/core/catalog";
import type { CourseSearchRow } from "~/core/schema";
import type { CourseSearch, CourseSearchDoc } from "~/core/search/search";

// The course search engine (~/core/search/search, with MiniSearch) loads
// after the page, not with it: in Schedule once the term is in, in Plan when
// Search opens. Neither page's first load carries it
// (scripts/check-bundle.ts).

export type SearchEngine = typeof import("~/core/search/search");

let loading: Promise<SearchEngine> | null = null;
const listeners = new Set<() => void>();

/** Loads the engine once; a failed load can be tried again. */
function loadSearchEngine(): Promise<SearchEngine> {
  loading ??= import("~/core/search/search").catch((error: unknown) => {
    loading = null;
    throw error;
  });
  return loading;
}

// One index per list of courses (a term's catalog, the course index's rows,
// the offered file), built the first time something asks, a few milliseconds
// at a time so no key or tap waits for it. Everything that searches the same
// list shares it: Search and Generate, Plan's Search and "Counts as".

/** The engine with one list's index, ready to query. */
export type ReadySearch = {
  readonly engine: SearchEngine;
  readonly search: CourseSearch;
};

const ready = new WeakMap<object, ReadySearch>();
const building = new WeakMap<object, Promise<ReadySearch>>();

// A list is replaced while it's on screen (a term's catalog, when Testudo
// changes a department), and its index takes a moment to build again. The
// list's last one answers meanwhile: a course it doesn't know yet is better
// missing for a moment than every result gone.
const latest = new Map<string, { asked: number; found: ReadySearch }>();
let asks = 0;

/**
 * Builds `source`'s index, once. `docs` says what its courses are; `list`
 * names the list it's an edition of, where there's more than one.
 */
export function loadSearchIndex<T extends object>(
  source: T,
  docs: (engine: SearchEngine, source: T) => readonly CourseSearchDoc[],
  list?: string,
): Promise<ReadySearch> {
  let built = building.get(source);
  if (!built) {
    const asked = ++asks;
    built = loadSearchEngine().then(async (engine) => {
      const search = await engine.buildSearch(docs(engine, source));
      const found = { engine, search };
      ready.set(source, found);
      // Two editions can finish out of order: the newer one stays.
      if (list && (latest.get(list)?.asked ?? 0) < asked)
        latest.set(list, { asked, found });
      for (const listener of listeners) listener();
      return found;
    });
    building.set(source, built);
    // The chunk didn't load: the next ask tries again.
    built.catch(() => building.delete(source));
  }
  return built;
}

/**
 * `source`'s index once it's built, the last edition of its `list` until
 * then; asks for it while mounted.
 */
export function useSearchIndex<T extends object>(
  source: T | null | undefined,
  docs: (engine: SearchEngine, source: T) => readonly CourseSearchDoc[],
  list?: string,
): ReadySearch | null {
  useEffect(() => {
    if (source)
      loadSearchIndex(source, docs, list).catch((error: unknown) =>
        console.error(error),
      );
  }, [source, docs, list]);
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () =>
      source
        ? (ready.get(source) ?? latest.get(list ?? "")?.found ?? null)
        : null,
  );
}

/** A term's courses, as the index reads them. */
const termDocs = (engine: SearchEngine, index: CatalogIndex) =>
  [...index.courses.values()].map(engine.courseSearchDoc);

/**
 * A term's index. Pass the catalog's only once the whole term is in: each
 * department that arrives makes another, and would build this again.
 */
export function useTermSearchIndex(
  index: CatalogIndex | null | undefined,
): ReadySearch | null {
  return useSearchIndex(index, termDocs, index?.termId);
}

/** The course index's rows (Plan): codes and titles, every term. */
export const rowDocs = (
  engine: SearchEngine,
  rows: readonly CourseSearchRow[],
) => rows.map(engine.searchRowDoc);

/** The course index's rows for what someone typed, best first. */
export type FindRows = (query: string) => CourseSearchRow[];

/**
 * A search over the course index's rows, ranked as Schedule's and Plan's
 * searches rank (`searchCourses`): a course whose whole title is what you
 * typed comes before the ones that only mention it.
 */
export async function rowFinder(
  rows: readonly CourseSearchRow[],
): Promise<FindRows> {
  const { engine, search } = await loadSearchIndex(rows, rowDocs);
  const byCode = new Map(rows.map((row) => [row[0], row]));
  return (query) =>
    engine
      .searchCourses(search, query)
      .map((code) => byCode.get(code))
      .filter((row) => row !== undefined);
}
