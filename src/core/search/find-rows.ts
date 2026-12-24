import type { CourseSearchRow } from "../schema";
import { buildSearch, searchCourses, searchRowDoc } from "./search";

// The course index's rows (every course's code and title, any term) by what
// someone typed, in Reviews' and Chat's course finders: ranked as every other
// course search ranks (./search), so a course whose whole title is what you
// typed comes before the ones that only mention it.

/** The rows for what someone typed, best first. */
export type FindRows = (query: string) => CourseSearchRow[];

/**
 * Building an index takes a tenth of a second: one per list of rows. Kept
 * once built, never on the way: server renders share the rows, and a build
 * belongs to its request, so one that's cancelled would never finish.
 */
const finders = new WeakMap<readonly CourseSearchRow[], FindRows>();

/** The search over a list of rows. */
export async function rowFinder(
  rows: readonly CourseSearchRow[],
): Promise<FindRows> {
  const built = finders.get(rows);
  if (built) return built;
  const search = await buildSearch(rows.map(searchRowDoc));
  const byCode = new Map(rows.map((row) => [row[0], row]));
  const finder: FindRows = (query) =>
    searchCourses(search, query)
      .map((code) => byCode.get(code))
      .filter((row) => row !== undefined);
  finders.set(rows, finder);
  return finder;
}
