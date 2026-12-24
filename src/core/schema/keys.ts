import type { TravelMode } from "./geo";
import type {
  BuildingCode,
  ContentHash,
  DeptCode,
  InstructorSlug,
  TermId,
} from "./primitives";

// R2 object keys, in one place so producers and readers can't drift (docs/DATA.md §2).
// The browser fetches `/data/${key}`.

export const TERMS_KEY = "catalog/terms.json";
export const manifestKey = (termId: TermId): string =>
  `catalog/${termId}/manifest.json`;
export const deptChunkKey = (
  termId: TermId,
  dept: DeptCode,
  hash: ContentHash,
): string => `catalog/${termId}/dept/${dept}.${hash}.json`;
/** The whole term in one file (~/core/catalog/term-file). */
export const termFileKey = (termId: TermId, hash: ContentHash): string =>
  `catalog/${termId}/all.${hash}.json`;
export const seatsKey = (termId: TermId, hash: ContentHash): string =>
  `catalog/${termId}/seats.${hash}.json`;
export const changesKey = (termId: TermId, hash: ContentHash): string =>
  `catalog/${termId}/changes.${hash}.json`;

export const COURSE_INDEX_MANIFEST_KEY = "courses/manifest.json";
export const courseSearchKey = (hash: ContentHash): string =>
  `courses/search.${hash}.json`;
export const courseIndexDeptKey = (dept: DeptCode, hash: ContentHash): string =>
  `courses/dept/${dept}.${hash}.json`;

export const PLANETTERP_MANIFEST_KEY = "planetterp/manifest.json";
export const planetTerpDeptKey = (dept: DeptCode, hash: ContentHash): string =>
  `planetterp/dept/${dept}.${hash}.json`;
export const planetTerpIndexKey = (hash: ContentHash): string =>
  `planetterp/index.${hash}.json`;

/** Terpsicle reviews' numbers, never their text (V2 §7.6). */
export const REVIEWS_MANIFEST_KEY = "reviews/manifest.json";
export const reviewsDeptKey = (dept: DeptCode, hash: ContentHash): string =>
  `reviews/dept/${dept}.${hash}.json`;

/** Who taught what, per term (DATA.md §3.5). */
export const HISTORY_MANIFEST_KEY = "history/manifest.json";
export const historyTermKey = (termId: TermId, hash: ContentHash): string =>
  `history/term/${termId}.${hash}.json`;
/** When each course is offered, derived from the history (DATA.md §3.5). */
export const OFFERED_MANIFEST_KEY = "offered/manifest.json";
export const offeredKey = (hash: ContentHash): string =>
  `offered/courses.${hash}.json`;
export const historyDeptKey = (dept: DeptCode, hash: ContentHash): string =>
  `history/dept/${dept}.${hash}.json`;

export const GEO_MANIFEST_KEY = "geo/manifest.json";
export const buildingsKey = (hash: ContentHash): string =>
  `geo/buildings.${hash}.json`;
export const routesKey = (hash: ContentHash): string =>
  `geo/routes.${hash}.bin`;
export const routeGeometryKey = (
  from: BuildingCode,
  to: BuildingCode,
  mode: TravelMode,
): string => `geo/route/${from}-${to}-${mode}.json`;
export const TILES_KEY = "geo/tiles.pmtiles";

export const calendarKey = (termId: TermId): string =>
  `calendar/${termId}.json`;

/** Job state (resume cursors, last crawl snapshots). Never served. */
export const JOBS_PREFIX = "_jobs/";

/** The daily check that moderation's models answer (ModerationLivenessSchema). */
export const MODERATION_STATUS_KEY = "status/moderation.json";

/** PlanetTerp's front page, where the Reviews tab goes while our pages are off. */
export const PLANETTERP_HOME = "https://planetterp.com";

/** Where Terpsicle's code lives: how people check what its pages claim. */
export const REPO_URL = "https://github.com/zsrobinson/terpsicle";

export const planetTerpUrl = (slug: InstructorSlug): string =>
  `${PLANETTERP_HOME}/professor/${encodeURIComponent(slug)}`;

/** A course's page in Testudo's Schedule of Classes for a term: the source. */
export const testudoCourseUrl = (termId: string, code: string): string =>
  `https://app.testudo.umd.edu/soc/${encodeURIComponent(termId)}/${encodeURIComponent(code.slice(0, 4).toUpperCase())}/${encodeURIComponent(code.toUpperCase())}`;

/**
 * Testudo's Drop/Add, where registering happens, as its own front page links
 * it. It asks for a UMD sign-in, then comes back here.
 */
export const TESTUDO_DROP_ADD_URL = "https://app.testudo.umd.edu/main/dropAdd";

/** A course's page on PlanetTerp, which spells codes in capitals. */
export const planetTerpCourseUrl = (code: string): string =>
  `${PLANETTERP_HOME}/course/${encodeURIComponent(code.toUpperCase())}`;

/**
 * The key a Testudo instructor name is joined on (PlanetTerpDept.names).
 * Ingest and client must use this same function.
 */
export function instructorNameKey(name: string): string {
  return name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

export type DataCachePolicy = {
  /** Sent to the browser. */
  cacheControl: string;
  /** How long the Worker keeps it in the Cache API. */
  edgeTtlSeconds: number;
};

const HASHED = /\.[0-9a-f]{16}\.(json|bin)$/;
const YEAR = 365 * 24 * 3600;

/**
 * Caching for a key served under /data; null means don't serve it (404).
 * Everything served also gets an ETag.
 */
export function dataCachePolicy(key: string): DataCachePolicy | null {
  if (
    key.startsWith(JOBS_PREFIX) ||
    // Review summaries were stored here until Reviews dropped its AI
    // features (docs/decisions.md): whatever is left is never served.
    key.startsWith("summaries/") ||
    key.includes("..")
  )
    return null;
  if (HASHED.test(key))
    return {
      cacheControl: `public, max-age=${YEAR}, immutable`,
      edgeTtlSeconds: YEAR,
    };
  if (key === TERMS_KEY || key.endsWith("/manifest.json")) {
    return {
      cacheControl: "public, no-cache",
      edgeTtlSeconds: key.startsWith("catalog/") ? 60 : 3600,
    };
  }
  // Rewritten daily; the monitor wants today's.
  if (key === MODERATION_STATUS_KEY)
    return { cacheControl: "public, no-cache", edgeTtlSeconds: 300 };
  if (key.startsWith("calendar/"))
    return { cacheControl: "public, max-age=3600", edgeTtlSeconds: 3600 };
  if (key.startsWith("geo/route/"))
    return { cacheControl: "public, max-age=86400", edgeTtlSeconds: 86400 };
  if (key === TILES_KEY)
    return { cacheControl: "public, max-age=604800", edgeTtlSeconds: 604800 };
  return null;
}
