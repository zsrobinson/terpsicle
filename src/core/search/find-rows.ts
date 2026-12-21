import type { CourseSearchRow } from "../schema";
import { buildSearch, searchCourses, searchRowDoc } from "./search";

// The course index's rows (every course's code and title, any term) by what
// someone typed, in Reviews' and Chat's course finders: ranked as every other
// course search ranks (./search), so a course whose whole title is what you
// typed comes before the ones that only mention it.

/** The rows for what someone typed, best first. */
export type FindRows = (query: string) => CourseSearchRow[];

/** Building an index takes a tenth of a second: one per list of rows. */
const finders = new WeakMap<readonly CourseSearchRow[], Promise<FindRows>>();

/** The search over a list of rows, built once for it. */
export function rowFinder(rows: readonly CourseSearchRow[]): Promise<FindRows> {
  let finder = finders.get(rows);
  if (!finder) {
    finder = buildSearch(rows.map(searchRowDoc)).then((search) => {
      const byCode = new Map(rows.map((row) => [row[0], row]));
      return (query) =>
        searchCourses(search, query)
          .map((code) => byCode.get(code))
          .filter((row) => row !== undefined);
    });
    finders.set(rows, finder);
  }
  return finder;
}
