import {
  type UseQueryResult,
  useQueries,
  useQuery,
} from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import type {
  AcademicCalendar,
  BuildingCode,
  DeptCode,
  PlanetTerpDept,
  PlanetTerpSource,
  ReviewsDept,
  RouteGeometry,
  TermId,
  TravelMode,
} from "~/core/schema";
import type { CampusMap } from "~/core/travel";
import { campusTimeWords, relativeWords } from "~/core/words";
import { type LoadState, useCatalog } from "./catalog-store";
import {
  buildingsQuery,
  calendarQuery,
  campusFrom,
  geoManifestQuery,
  isNotPublished,
  planetTerpDeptQuery,
  planetTerpEntry,
  planetTerpManifestQuery,
  routeGeometryQuery,
  routesQuery,
} from "./query/catalog";
import { usePublishedSource } from "./query/published";
import { reviewsDeptQuery, reviewsManifestQuery } from "./query/review-numbers";

// Hooks for published data beyond the term catalog. Each one starts its own
// load (cached, validated, once per session) and re-renders when it lands.

/** A clock that ticks every `ms`, for relative times ("2 minutes ago"). */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

export type SeatsFreshnessState =
  | "loading"
  | "live"
  /** One department's counts are older than the term's: Testudo didn't answer for it. */
  | "behind"
  | "offline"
  | "archived"
  | "unknown";

export interface SeatsFreshness {
  state: SeatsFreshnessState;
  /** Plain words to show above the section list; empty while loading. */
  text: string;
  /** Testudo's "Open Seats as of" time (or when we fetched, if Testudo didn't say). */
  asOf: string | null;
}

/**
 * "Seats as of 2 minutes ago" (SPEC §3.4), from Testudo's as-of time. Archived
 * terms say their seats stopped updating; when the server can't be reached,
 * "Offline · showing saved data". Never alarming.
 */
export function useSeatsFreshness(
  termId: TermId | null,
  /** The department on screen, whose counts can be older than the term's (DATA.md §2.4). */
  dept: DeptCode | null = null,
): SeatsFreshness {
  const now = useNow();
  const term = useCatalog((s) => s.terms?.find((t) => t.id === termId));
  const catalog = useCatalog((s) => (termId ? s.byTerm[termId] : undefined));
  const offline = useCatalog((s) => s.network === "offline");

  if (term?.status === "archived") {
    return {
      state: "archived",
      text: "Seats stopped updating when this term was archived.",
      asOf: catalog?.seats?.asOf ?? catalog?.manifest?.seats?.fetchedAt ?? null,
    };
  }
  if (!catalog?.manifest) return { state: "loading", text: "", asOf: null };
  const kept = dept
    ? catalog.manifest.departments.find((d) => d.code === dept)?.seatsAsOf
    : undefined;
  const asOf =
    kept ?? catalog.seats?.asOf ?? catalog.manifest.seats?.fetchedAt ?? null;
  if (offline && catalog.seats) {
    // Saved counts still say how old they are: offline is when they age.
    return {
      state: "offline",
      text: asOf
        ? `Offline · seats as of ${relativeWords(asOf, now)}`
        : "Offline · showing saved data",
      asOf,
    };
  }
  if (!catalog.seats || !asOf) {
    return { state: "unknown", text: "Seats unknown", asOf: null };
  }
  if (kept) {
    return {
      state: "behind",
      text: `Seats as of ${relativeWords(kept, now)}`,
      asOf: kept,
    };
  }
  return {
    state: "live",
    text: `Seats as of ${relativeWords(asOf, now)}`,
    asOf,
  };
}

/**
 * How long past its last crawl the catalog can be before course details say
 * so: two missed crawls and some slack (the crawl runs every 2 hours).
 */
export const CATALOG_LATE_MS = 5 * 60 * 60_000;

export interface CatalogFreshness {
  /** Why the details may be behind Testudo. */
  reason: "department" | "late" | "offline";
  /** "Course details from 5 hours ago". */
  text: string;
  /** When Testudo last gave these details. */
  asOf: string;
  /** The same time on College Park's clock: "2:30 PM", "yesterday at 2:30 PM". */
  at: string;
}

/**
 * Whether a course's details (title, credits, text, its sections' times and
 * rooms) may be behind Testudo, and since when (docs/ACCURACY.md): its
 * department couldn't be read on the last crawl (`catalogAsOf`), the crawl
 * itself is late, or this device is offline with a saved copy. Null when
 * they're as fresh as the crawl, which is most of the time: then nothing
 * needs saying.
 */
export function useCatalogFreshness(
  termId: TermId | null,
  dept: DeptCode | null,
): CatalogFreshness | null {
  const now = useNow();
  const term = useCatalog((s) => s.terms?.find((t) => t.id === termId));
  const manifest = useCatalog((s) =>
    termId ? s.byTerm[termId]?.manifest : undefined,
  );
  const offline = useCatalog((s) => s.network === "offline");
  if (!manifest || term?.status === "archived") return null;
  const kept = dept
    ? manifest.departments.find((d) => d.code === dept)?.catalogAsOf
    : undefined;
  const asOf = kept ?? manifest.catalogCrawledAt;
  const reason = kept
    ? "department"
    : offline
      ? "offline"
      : now - Date.parse(asOf) > CATALOG_LATE_MS
        ? "late"
        : null;
  if (!reason) return null;
  const ago = relativeWords(asOf, now);
  return {
    reason,
    text:
      reason === "offline"
        ? `Offline · course details from ${ago}`
        : `Course details from ${ago}`,
    asOf,
    at: campusTimeWords(asOf, now),
  };
}

/**
 * Routes and off-campus codes for travel; `EMPTY_CAMPUS` until they load.
 * With `load` false it only reads what's already loaded (the scheduler
 * loads it once the plan has somewhere to walk between).
 */
export function useCampus(load = true): {
  campus: CampusMap;
  state: LoadState | "idle";
} {
  const source = usePublishedSource((s) => s.source);
  const manifest = useQuery({ ...geoManifestQuery(source), enabled: load });
  const buildings = useQuery({
    ...buildingsQuery(source, manifest.data),
    enabled: load,
  });
  const routes = useQuery({
    ...routesQuery(source, manifest.data),
    enabled: load,
  });
  const campus = useMemo(
    () => campusFrom(buildings.data, routes.data),
    [buildings.data, routes.data],
  );
  const hasRoutes = Boolean(manifest.data?.routes);
  const state: LoadState | "idle" =
    buildings.data && (!hasRoutes || routes.data)
      ? "ready"
      : manifest.isError || buildings.isError || routes.isError
        ? "error"
        : load && source
          ? "loading"
          : "idle";
  return { campus, state };
}

/**
 * Loads the department a course is in ahead of the rest of the term, and its
 * PlanetTerp file beside it, so the course's details show as soon as those
 * two arrive rather than after the whole catalog (DATA.md §5.1).
 */
export function useCourseDept(termId: TermId | null, dept: DeptCode): void {
  const client = useCatalog((s) => s.client);
  const ensureDepts = useCatalog((s) => s.ensureDepts);
  useEffect(() => {
    if (!client || !termId) return;
    void ensureDepts(termId, [dept]);
  }, [client, termId, dept, ensureDepts]);
  useInstructors(dept);
}

/** PlanetTerp's manifest; `load` false only reads what's already loaded. */
function usePlanetTerpManifest(load: boolean) {
  const source = usePublishedSource((s) => s.source);
  const manifest = useQuery({
    ...planetTerpManifestQuery(source),
    enabled: load,
  });
  return { source, manifest };
}

/**
 * A department's PlanetTerp file: instructors (by slug), the Testudo name →
 * slug join (`names`, keyed by `instructorNameKey`), and grades per course.
 * `source` says how current PlanetTerp is (null until its manifest loads);
 * `state: "error"` means the file didn't load, which isn't "no data".
 * `retry` asks again (the manifest if that's what failed).
 */
export function useInstructors(dept: DeptCode | null): {
  data: PlanetTerpDept | null;
  state: LoadState | "idle";
  source: PlanetTerpSource | null;
  retry: () => void;
} {
  const { source, manifest } = usePlanetTerpManifest(dept !== null);
  const entry = dept ? planetTerpEntry(manifest.data, dept) : undefined;
  // A file the server deleted asks for the manifest again before it fails
  // (`planetTerpDeptQuery`), so until then it's loading, never an error.
  const file = useQuery(planetTerpDeptQuery(source, entry));
  const state: LoadState | "idle" =
    !dept || !source
      ? "idle"
      : manifest.data === undefined
        ? manifest.isError
          ? "error"
          : "loading"
        : !entry || file.data
          ? "ready"
          : file.isError
            ? "error"
            : "loading";
  return {
    data: entry ? (file.data ?? null) : null,
    state,
    source: manifest.data?.source ?? null,
    retry: () =>
      void (manifest.data === undefined ? manifest.refetch() : file.refetch()),
  };
}

/**
 * Ratings by department, from whatever PlanetTerp files are already loaded
 * (a course's details loads its department's): sorting and ranking read
 * these, and never load more.
 */
export function useLoadedPlanetTerp(): ReadonlyMap<DeptCode, PlanetTerpDept> {
  const { source, manifest } = usePlanetTerpManifest(false);
  const departments = manifest.data?.departments ?? NO_DEPARTMENTS;
  // One observer per department (~200): built once per manifest, not per
  // render, and read as the loaded files alone, so a render where none
  // changed hands back the same array, and so the same Map.
  const queries = useMemo(
    () =>
      departments.map((d) => ({
        ...planetTerpDeptQuery(source, d),
        enabled: false,
      })),
    [source, departments],
  );
  const loaded = useQueries({ queries, combine: loadedFiles });
  return useMemo(
    () => new Map(loaded.map((file) => [file.dept, file] as const)),
    [loaded],
  );
}
const NO_DEPARTMENTS: readonly { code: DeptCode; hash: string }[] = [];
/** The files that have loaded; Query keeps the array's identity while they don't change. */
function loadedFiles(
  files: UseQueryResult<PlanetTerpDept>[],
): readonly PlanetTerpDept[] {
  return files.flatMap((f) => (f.data ? [f.data] : []));
}

/**
 * A department's Terpsicle review numbers (V2 §7.6), loaded on first use
 * through the query cache (./query/review-numbers.ts). Null while loading, when nothing is published for it, when the file
 * didn't load (PlanetTerp's numbers then stand alone), and whenever
 * `enabled` is false (`REVIEWS_ENABLED` off).
 */
export function useTerpsicleReviews(
  dept: DeptCode | null,
  enabled: boolean,
): ReviewsDept | null {
  const source = usePublishedSource((s) => s.source);
  const on = enabled && dept !== null;
  const manifest = useQuery({
    ...reviewsManifestQuery(source),
    enabled: on,
  });
  // A department the manifest doesn't list has no Terpsicle reviews yet.
  const entry = on
    ? manifest.data?.departments.find((d) => d.code === dept)
    : undefined;
  const file = useQuery(reviewsDeptQuery(source, entry));
  return entry ? (file.data ?? null) : null;
}

/**
 * How current PlanetTerp is, and whether this department's file failed to
 * load. Reads only: `useInstructors` does the loading.
 */
export function usePlanetTerpStatus(dept: DeptCode | null): {
  source: PlanetTerpSource | null;
  failed: boolean;
} {
  const { source, manifest } = usePlanetTerpManifest(false);
  const entry = dept ? planetTerpEntry(manifest.data, dept) : undefined;
  const file = useQuery({
    ...planetTerpDeptQuery(source, entry),
    enabled: false,
  });
  return {
    source: manifest.data?.source ?? null,
    failed:
      dept !== null &&
      file.data === undefined &&
      (file.isError || (manifest.data === undefined && manifest.isError)),
  };
}

/**
 * The term's academic calendar (.ics). `status: "not-published"`, and a
 * `ready` state with no calendar (no file for the term yet), both mean the
 * dates aren't out: say so plainly. `retry` asks again.
 */
export function useAcademicCalendar(termId: TermId | null): {
  calendar: AcademicCalendar | null;
  state: LoadState | "idle";
  retry: () => void;
} {
  const source = usePublishedSource((s) => s.source);
  const query = useQuery(calendarQuery(source, termId));
  const state: LoadState | "idle" =
    !termId || !source
      ? "idle"
      : query.data || isNotPublished(query.error)
        ? "ready"
        : query.isError
          ? "error"
          : "loading";
  return {
    calendar: query.data ?? null,
    state,
    retry: () => void query.refetch(),
  };
}

/** These terms' academic calendars, whichever have loaded (Now and Next). */
export function useAcademicCalendars(
  termIds: readonly TermId[],
): readonly AcademicCalendar[] {
  const source = usePublishedSource((s) => s.source);
  return useQueries({
    queries: termIds.map((id) => calendarQuery(source, id)),
    combine: combineCalendars,
  });
}
function combineCalendars(
  results: UseQueryResult<AcademicCalendar>[],
): readonly AcademicCalendar[] {
  return results.flatMap((r) => (r.data ? [r.data] : []));
}

/**
 * A connection's walking path, fetched when a map opens. `geometry` stays
 * null when there's no file: hide the map, never draw a straight line.
 */
export function useRouteGeometry(
  from: BuildingCode | null,
  to: BuildingCode | null,
  mode: TravelMode,
): { geometry: RouteGeometry | null; state: LoadState | "idle" } {
  const source = usePublishedSource((s) => s.source);
  const query = useQuery(routeGeometryQuery(source, from, to, mode));
  if (!from || !to) return { geometry: null, state: "idle" };
  if (query.data) return { geometry: query.data, state: "ready" };
  if (query.data === null || query.isError)
    return { geometry: null, state: "error" };
  return { geometry: null, state: "loading" };
}

/**
 * The seat poll (DATA.md §5.1 step 5) for the term on screen: its manifest
 * every minute while the page is visible, by one tab of this browser, and
 * again on coming back or reconnecting once it's stale; all Query's
 * (`pollTerm`, ./query/catalog-poll.ts). Archived terms don't poll: their
 * manifest is checked once per page. When the server publishes a newer
 * data format, the page reloads the next time it's shown (DATA.md §2.3).
 */
export function useCatalogPolling(termId: TermId | null) {
  const archived = useCatalog(
    (s) => s.terms?.find((t) => t.id === termId)?.status === "archived",
  );
  const client = useCatalog((s) => s.client);
  const pollTerm = useCatalog((s) => s.pollTerm);
  const stale = useCatalog((s) => s.appStale);
  useEffect(() => {
    if (!termId || !client || archived) return;
    return pollTerm(termId);
  }, [termId, client, archived, pollTerm]);
  useEffect(() => {
    if (!stale) return;
    const onShown = () => {
      if (document.visibilityState === "visible") window.location.reload();
    };
    document.addEventListener("visibilitychange", onShown);
    return () => document.removeEventListener("visibilitychange", onShown);
  }, [stale]);
}
