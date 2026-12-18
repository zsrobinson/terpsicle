import { useEffect, useSyncExternalStore } from "react";
import type { CatalogIndex } from "~/core/catalog";
import type { CourseSearchRow } from "~/core/schema";
import type { CourseSearch, CourseSearchDoc } from "~/core/search/search";

// The course search engine (~/core/search/search, with MiniSearch) loads
// when a search box first opens, not with the page: Schedule's Search tab
// and Plan's Search view share it, and neither page's first load carries
// it (scripts/check-bundle.ts).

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

/** Builds `source`'s index, once. `docs` says what its courses are. */
export function loadSearchIndex<T extends object>(
  source: T,
  docs: (engine: SearchEngine, source: T) => readonly CourseSearchDoc[],
): Promise<ReadySearch> {
  let built = building.get(source);
  if (!built) {
    built = loadSearchEngine().then(async (engine) => {
      const search = await engine.buildSearch(docs(engine, source));
      const found = { engine, search };
      ready.set(source, found);
      for (const listener of listeners) listener();
      return found;
    });
    building.set(source, built);
    // The chunk didn't load: the next ask tries again.
    built.catch(() => building.delete(source));
  }
  return built;
}

/** `source`'s index once it's built; asks for it while mounted. */
export function useSearchIndex<T extends object>(
  source: T | null | undefined,
  docs: (engine: SearchEngine, source: T) => readonly CourseSearchDoc[],
): ReadySearch | null {
  useEffect(() => {
    if (source)
      loadSearchIndex(source, docs).catch((error: unknown) =>
        console.error(error),
      );
  }, [source, docs]);
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => (source ? (ready.get(source) ?? null) : null),
  );
}

/** A term's courses, as the index reads them. */
export const termDocs = (engine: SearchEngine, index: CatalogIndex) =>
  [...index.courses.values()].map(engine.courseSearchDoc);

/** The course index's rows (Plan): codes and titles, every term. */
export const rowDocs = (
  engine: SearchEngine,
  rows: readonly CourseSearchRow[],
) => rows.map(engine.searchRowDoc);
