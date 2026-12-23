import { NOT_FOUND_PATH, type PageRequestContext } from "~/core/routing";
import {
  type ClosestCourse,
  type ClosestInstructor,
  closestCourse,
  closestInstructor,
} from "~/core/seo";
import {
  loadCourseSearch,
  loadPlanetTerpIndex,
  readerFor,
} from "~/features/reviews/data";

// What the missing page (docs/PRODUCT-MODEL.md §3) shows beyond its title:
// the address asked for, and what it most likely meant. Worked out in the
// splat route's loader (src/routes/_app/$.tsx), so a dead link's first paint
// already has its match: on the server from R2, the same files Reviews'
// own 404 reads, and in the browser from /data. The page never adds a
// match after it's drawn, so nothing is pushed down.

export interface MissingPageData {
  /** The address, for the muted line under the title; null for a page someone may not load. */
  address: string | null;
  course: ClosestCourse | null;
  instructor: ClosestInstructor | null;
}

/**
 * How long the browser waits for the files before drawing the page without
 * a match: a slow or missing connection shouldn't hold the page up.
 */
const BROWSER_WAIT_MS = 1500;

const NOTHING = { course: null, instructor: null } as const;

export async function loadMissingPage(
  pathname: string,
  serverContext?: PageRequestContext,
): Promise<MissingPageData> {
  // The Worker's 404 for a gated page: say nothing about the address.
  if (pathname === NOT_FOUND_PATH) return { address: null, ...NOTHING };
  const match = closest(pathname, serverContext).catch(() => NOTHING);
  const settled = serverContext
    ? await match
    : await Promise.race([
        match,
        new Promise<typeof NOTHING>((resolve) =>
          setTimeout(() => resolve(NOTHING), BROWSER_WAIT_MS),
        ),
      ]);
  return { address: pathname, ...settled };
}

async function closest(
  pathname: string,
  serverContext?: PageRequestContext,
): Promise<Pick<MissingPageData, "course" | "instructor">> {
  const reader = await readerFor(serverContext);
  const course = closestCourse(pathname, await loadCourseSearch(reader));
  if (course) return { course, instructor: null };
  const index = await loadPlanetTerpIndex(reader);
  const instructor = index
    ? closestInstructor(pathname, (id) => index.instructors[id]?.[0] ?? null)
    : null;
  return { course: null, instructor };
}
