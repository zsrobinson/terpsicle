import { useEffect, useMemo } from "react";
import type { CatalogIndex } from "~/core/catalog";
import type { Course, DeptCode, TermId } from "~/core/schema";
import { deptAsked } from "~/core/search/dept-asked";
import {
  courseFilter,
  isFiltering,
  type SearchFilters,
} from "~/core/search/filters";
import { type SearchSort, sortCourses } from "~/core/search/sort";
import { parseCourseQuery, queryFilters } from "~/core/search/tokens";
import {
  type WildcardSearchInfo,
  wildcardSearchInfo,
} from "~/core/search/wildcards";
import { type TermCatalog, useCatalog } from "~/state/catalog-store";
import { useLoadedPlanetTerp } from "~/state/data-hooks";
import { useFitContext, useTermCatalog } from "~/state/hooks";
import type { ReadySearch } from "~/state/search-engine";
import {
  usePartTermSearchIndex,
  useTermSearchIndex,
} from "~/state/term-search";

// Course search on the main thread (core measured ~3 ms a keystroke on a full
// term). Everything goes through `useCourseResults`. The engine and the
// term's index are the ones every course search box shares, built in steps
// as the term comes in (~/state/term-search).

const infos = new WeakMap<CatalogIndex, WildcardSearchInfo>();

/** The term's departments and GenEd codes, for reading filter tokens. */
export function searchInfoFor(index: CatalogIndex): WildcardSearchInfo {
  let info = infos.get(index);
  if (!info) {
    info = wildcardSearchInfo(index.courses.values());
    infos.set(index, info);
  }
  return info;
}

export type CourseResults =
  /** Nothing typed and no filter on: show the hints. */
  | { status: "idle" }
  /** The term's catalog is still loading. */
  | { status: "loading" }
  | { status: "ready"; courses: readonly Course[] };

/** Pure: matching courses, best first; filters alone list the catalog in code order. */
export function findCourses(
  { engine, search }: ReadySearch,
  index: CatalogIndex,
  query: string,
  filters: SearchFilters,
  ctx: Parameters<typeof courseFilter>[1],
): readonly Course[] {
  const parsed = parseCourseQuery(query, searchInfoFor(index));
  const keep = courseFilter(queryFilters(filters, parsed), ctx);
  return engine.queryCourses(
    search,
    parsed,
    (code) => index.courses.get(code),
    keep,
  );
}

/** The term's departments and GenEd codes, once the whole term has loaded. */
export function useSearchInfo(
  termId: TermId | null,
): WildcardSearchInfo | null {
  const catalog = useTermCatalog(termId);
  const index = catalog?.settled ? catalog.index : undefined;
  return useMemo(() => (index ? searchInfoFor(index) : null), [index]);
}

/**
 * The department `query` names (`deptAsked`), asked for ahead of the rest of
 * the term; null until it's in.
 */
function useDeptFirst(
  termId: TermId | null,
  query: string,
  catalog: TermCatalog | undefined,
): DeptCode | null {
  const ensureDepts = useCatalog((s) => s.ensureDepts);
  const listed = catalog?.manifest?.departments;
  const dept = useMemo(
    () =>
      listed ? deptAsked(query, new Set(listed.map((d) => d.code))) : null,
    [listed, query],
  );
  useEffect(() => {
    if (termId && dept) void ensureDepts(termId, [dept]);
  }, [termId, dept, ensureDepts]);
  return dept && catalog?.depts[dept] === "ready" ? dept : null;
}

export function useCourseResults(
  termId: TermId | null,
  query: string,
  filters: SearchFilters,
  sort: SearchSort = "relevance",
): CourseResults {
  const catalog = useTermCatalog(termId);
  const fit = useFitContext();
  const planetTerp = useLoadedPlanetTerp();
  const seats = catalog?.seats?.seats ?? null;
  const index = catalog?.index;
  const active = query.trim() !== "" || isFiltering(filters);
  // Only the whole term can say "no such course", and on a slow connection
  // it's a while coming.
  const ready = useTermSearchIndex(catalog?.settled ? index : null);
  // A search for a department's code needn't wait for the others: that one
  // loads first and its courses show, and what else matches joins under them.
  // Not in another order, where the rest would land between them.
  const dept = useDeptFirst(
    termId,
    ready || sort !== "relevance" ? "" : query,
    catalog,
  );
  const part = usePartTermSearchIndex(dept ? index : null);
  const found = useMemo((): CourseResults => {
    if (!active) return { status: "idle" };
    const search = ready ?? part;
    if (!index || !search) return { status: "loading" };
    const courses = findCourses(search, index, query, filters, { seats, fit });
    return ready || courses.length > 0
      ? { status: "ready", courses }
      : { status: "loading" };
  }, [active, index, ready, part, query, filters, seats, fit]);
  return useMemo(
    () =>
      found.status === "ready" && sort !== "relevance"
        ? {
            status: "ready",
            courses: sortCourses(found.courses, sort, {
              seats,
              planetTerp: (dept: DeptCode) => planetTerp.get(dept),
            }),
          }
        : found,
    [found, sort, seats, planetTerp],
  );
}
