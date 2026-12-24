// Finding an instructor on /reviews by their name's words. Its courses come
// from every product's course search (~/core/search/search).
import type { InstructorSlug, PlanetTerpIndex } from "~/core/schema";

/**
 * A name's words, or a query's, as anyone would type them: no accents or
 * apostrophes ("obrien", "o'brien") or full stops ("j. ruiz"), split at a
 * hyphen as at a space.
 */
const nameWords = (text: string): string[] =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\p{M}'’‘`.]/gu, "")
    .split(/[\s,-]+/)
    .filter(Boolean);

/** What comes before a name, and isn't in it: "prof ruiz", "Dr. Ruiz". */
const TITLES = new Set(["dr", "prof", "professor"]);

/** A query's name words, without a title unless that's all there is. */
function askedWords(query: string): string[] {
  const words = nameWords(query);
  const named = words.filter((w) => !TITLES.has(w));
  return named.length > 0 ? named : words;
}

/** An instructor the search found: [slug, name]. */
export type InstructorMatch = [InstructorSlug, string];

/**
 * Instructors whose name has every word typed, anywhere in a part of it
 * ("wyss", "gallif"). Those with a part that starts with each word come first
 * (so "ada" finds Ada Brandt before Jo Canada), then the most reviewed: the
 * professors people look for. `reviewCounts` fills in counts an older index
 * lacks. Nothing for a course code: that's a course search.
 */
export function matchInstructors(
  instructors: PlanetTerpIndex["instructors"],
  query: string,
  reviewCounts: ReadonlyMap<InstructorSlug, number> = new Map(),
): InstructorMatch[] {
  const words = askedWords(query);
  if (words.length === 0 || /\d/.test(query)) return [];
  const found: { match: InstructorMatch; starts: boolean; reviews: number }[] =
    [];
  for (const [slug, entry] of Object.entries(instructors)) {
    const [name] = entry;
    const parts = nameWords(name);
    if (!words.every((w) => parts.some((p) => p.includes(w)))) continue;
    found.push({
      match: [slug, name],
      starts: words.every((w) => parts.some((p) => p.startsWith(w))),
      reviews: entry[2] ?? reviewCounts.get(slug) ?? 0,
    });
  }
  return found
    .sort(
      (a, b) =>
        Number(b.starts) - Number(a.starts) ||
        b.reviews - a.reviews ||
        a.match[1].localeCompare(b.match[1]),
    )
    .map((f) => f.match);
}
