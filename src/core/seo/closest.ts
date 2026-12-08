import { courseFromSlug, instructorIdCandidates } from "../reviews/slugs";
import type { CourseCode, CourseSearchRow, InstructorId } from "../schema";
import { editDistance } from "./suggest";

// The missing page's closest match (docs/PRODUCT-MODEL.md §3, "The missing
// page"): what a dead address most likely meant, from the course index and
// PlanetTerp's instructor list already on the device. Only a confident match
// counts: a course code exactly, once its case and punctuation are set
// aside, or the one code a single typo away; an instructor whose PlanetTerp
// id the address names. Anything less shows nothing, since a wrong guess
// sends someone further from what they wanted.

/** A course the address names or nearly names. */
export type ClosestCourse = { code: CourseCode; title: string };

/** An instructor the address names. */
export type ClosestInstructor = { id: InstructorId; name: string };

/** The address's parts, decoded; an undecodable part is dropped. */
export function pathParts(pathname: string): string[] {
  return pathname
    .split("/")
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return "";
      }
    })
    .filter((part) => part.length > 0);
}

/**
 * A part as a course code would be written: letters and digits only, in
 * capitals ("cmsc-131" → "CMSC131"). Null when it couldn't be a code even
 * with one typo: a code is four letters, three digits and maybe a letter.
 */
function codeShape(part: string): string | null {
  const bare = part.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return /^[A-Z]{3,5}\d[A-Z0-9]{1,4}$/.test(bare) && bare.length <= 9
    ? bare
    : null;
}

/**
 * The course the address names: a part that is a code, in any case and
 * with any punctuation, or the one code a typo away from it. Null with no
 * such part, or when a typo could be any of several courses ("CMSC13" is a
 * letter from CMSC131 and CMSC132 alike).
 */
export function closestCourse(
  pathname: string,
  rows: readonly CourseSearchRow[],
): ClosestCourse | null {
  const shapes = pathParts(pathname)
    .map(codeShape)
    .filter((s): s is string => s !== null);
  if (shapes.length === 0) return null;
  const byCode = new Map(rows.map((row) => [row[0] as string, row]));
  for (const shape of shapes) {
    const exact = byCode.get(shape);
    if (exact) return { code: exact[0], title: exact[1] };
  }
  for (const shape of shapes) {
    const near = rows.filter((row) => editDistance(shape, row[0]) <= 1);
    const only = near.length === 1 ? near[0] : undefined;
    if (only) return { code: only[0], title: only[1] };
  }
  return null;
}

/**
 * The instructor the address's last part names, by their PlanetTerp id as
 * Reviews writes it (in any case; a hyphen may stand for PlanetTerp's
 * underscore). `known` gives a name for an id PlanetTerp lists. A part that
 * reads as a course code is the course's, never a name.
 */
export function closestInstructor(
  pathname: string,
  known: (id: InstructorId) => string | null,
): ClosestInstructor | null {
  const last = pathParts(pathname).at(-1)?.toLowerCase();
  if (!last || courseFromSlug(last)) return null;
  for (const id of instructorIdCandidates(last)) {
    const name = known(id);
    if (name) return { id, name };
  }
  return null;
}
