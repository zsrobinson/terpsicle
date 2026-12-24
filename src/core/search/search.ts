import MiniSearch, { type Options, type SearchOptions } from "minisearch";
import { matchesPattern } from "../catalog/wildcard";
import type { Course, CourseCode, CourseSearchRow, DeptCode } from "../schema";
import { courseLevel } from "./filters";
import { withoutNicknames } from "./nicknames";
import type { CourseQuery } from "./tokens";

// Course search (SPEC §3.5): code, title or instructor, with typo tolerance.
// One engine for every course search box (Schedule's Search, Plan's Search,
// Generate's course field), over whatever that product has loaded: a
// term's courses, with instructors, or the course index's rows, without.
// Course codes get their own tokenizing and a ranking tier above text
// relevance, so "cmsc 351", "CMSC351", "351" and "cmsc35" all put the right
// course first. Every word matches as a prefix, so "intro psych" finds
// Introduction to Psychology. "Calc 2" finds Calculus II, and where the
// departments' names are loaded, "english 101" finds ENGL101.

export type CourseSearchDoc = {
  readonly id: CourseCode;
  readonly code: string;
  readonly title: string;
  readonly instructors: string;
  /** Its department's name ("English"), where it's loaded. */
  readonly dept?: string;
};

/** A course index row (Plan): code and title, no instructors. */
export function searchRowDoc(row: CourseSearchRow): CourseSearchDoc {
  return { id: row[0], code: row[0], title: row[1], instructors: "" };
}

/** Each department's name by its code ("ENGL" → "English"). */
export type DeptNames = ReadonlyMap<DeptCode, string>;

export function courseSearchDoc(
  course: Course,
  names?: DeptNames,
): CourseSearchDoc {
  const instructors = new Set(course.sections.flatMap((s) => s.instructors));
  return {
    id: course.code,
    code: course.code,
    title: course.title,
    instructors: [...instructors].join(" "),
    dept: names?.get(course.code.slice(0, 4)) ?? "",
  };
}

const WORD = /[\p{L}\p{N}]+/gu;
/** Splits "cmsc351" into "cmsc" and "351", but keeps "351h" whole. */
const LETTERS_THEN_DIGITS = /^(\p{L}+)(\p{N}.*)$/u;

/** The apostrophe inside a word ("O'Brien", "Women’s"). */
const APOSTROPHE = /(?<=[\p{L}\p{N}])['’‘`](?=[\p{L}\p{N}])/gu;

const wordsIn = (text: string): string[] => text.match(WORD) ?? [];

/** A text's words as typed without their apostrophes: "O'Brien" is "obrien". */
function words(text: string): string[] {
  return wordsIn(plain(text).replace(APOSTROPHE, ""));
}

const plain = (text: string): string =>
  text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/**
 * Index-side: a name or title's words, and the parts of one with an
 * apostrophe, so "obrien", "o brien" and "brien" all find O'Brien.
 */
function textTokens(text: string): string[] {
  const parts = plain(text)
    .split(/\s+/)
    .filter((w) => w.search(APOSTROPHE) >= 0)
    .flatMap(wordsIn);
  return [...words(text), ...parts];
}

/** Index-side: a course code yields itself, its department, its number and the number's digits. */
export function codeTokens(code: string): string[] {
  const lower = code.toLowerCase();
  const dept = lower.slice(0, 4);
  const number = lower.slice(4);
  const digits = number.replace(/\D+$/, "");
  return [...new Set([lower, dept, number, digits].filter(Boolean))];
}

/** Query-side: words, with a letters-then-digits word split in two. */
export function queryTokens(query: string): string[] {
  return words(query).flatMap((w) => {
    const m = LETTERS_THEN_DIGITS.exec(w);
    return m?.[1] && m[2] ? [m[1], m[2]] : [w];
  });
}

/**
 * A course's place in its sequence, however it's written: "Calculus II" and
 * "calc 2" share "#2". The # keeps it from being any word's start, or a
 * course number's: "2" also begins MATH241, which is Calculus III.
 */
const NUMERALS: ReadonlyMap<string, string> = new Map(
  ["i", "ii", "iii", "iv"].flatMap((roman, i) => [
    [roman, `#${i + 1}`],
    [`${i + 1}`, `#${i + 1}`],
  ]),
);

function titleTokens(title: string): string[] {
  return textTokens(title).flatMap((w) => {
    const numeral = NUMERALS.get(w);
    return numeral ? [w, numeral] : [w];
  });
}

function numeralTokens(query: string): string[] {
  return queryTokens(query).map((w) => NUMERALS.get(w) ?? w);
}

/** Whether a query has a numeral beside other words ("calc 2"): alone, it's a course number or a word. */
function hasNumeral(query: string): boolean {
  const tokens = queryTokens(query);
  return tokens.length > 1 && tokens.some((w) => NUMERALS.has(w));
}

/** Typos allowed only in words (4+ letters, no digits): codes must match as typed. */
export function fuzziness(term: string): number | false {
  return term.length >= 4 && !/\d/.test(term) ? 0.2 : false;
}

/**
 * Small words a title may say another way ("intro to psych", "Psychology:
 * an Introduction"), and what comes before a name ("dr. hollis"): dropped from
 * a query that has other words.
 */
const STOP_WORDS = new Set([
  "a",
  "an",
  "and",
  "dr",
  "for",
  "in",
  "of",
  "on",
  "prof",
  "professor",
  "the",
  "to",
  "with",
]);

/** The query without its stop words, unless that leaves nothing. */
export function withoutStopWords(query: string): string {
  const kept = words(query).filter((w) => !STOP_WORDS.has(w));
  return kept.length > 0 ? kept.join(" ") : query;
}

/**
 * How much a text match counts for, by its number: "microeconomics" is the
 * Principles course before the graduate seminars. 100- and 200-level courses
 * count for more, graduate ones for less, and so do numbers ending in 8 or 9,
 * which UMD keeps for topics, research and seminars. Enough to settle near
 * ties, not to hide a better title.
 */
export function courseWeight(code: CourseCode): number {
  const level = courseLevel(code);
  const byLevel = level >= 600 ? 0.6 : level <= 200 ? 1.25 : 1;
  return /^[A-Z]{4}\d\d[89]/.test(code) ? byLevel * 0.6 : byLevel;
}

export const SEARCH_OPTIONS: SearchOptions = {
  // Not the department's name, which ranks under all of these.
  fields: ["code", "title", "instructors"],
  boost: { code: 4, title: 2, instructors: 1 },
  combineWith: "AND",
  // Every word, not just the last: "intro psych" is how people type titles.
  prefix: true,
  fuzzy: (term) => fuzziness(term),
  maxFuzzy: 2,
  boostDocument: (id) => courseWeight(id as CourseCode),
  tokenize: queryTokens,
};

const DOC_FIELDS = ["code", "title", "instructors", "dept"] as const;

export const MINISEARCH_OPTIONS: Options<CourseSearchDoc> = {
  fields: [...DOC_FIELDS],
  storeFields: [],
  tokenize: (text, field) =>
    field === "code"
      ? codeTokens(text)
      : field === "title"
        ? titleTokens(text)
        : textTokens(text),
  processTerm: (term) => term.toLowerCase(),
  searchOptions: SEARCH_OPTIONS,
};

export type CourseSearch = {
  readonly mini: MiniSearch<CourseSearchDoc>;
  /** Every indexed code, sorted, for code-prefix lookups. */
  readonly codes: readonly CourseCode[];
};

function indexDocs(docs: readonly CourseSearchDoc[]): CourseSearch {
  const mini = emptyIndex();
  mini.addAll(docs);
  return { mini, codes: docs.map((d) => d.code).sort() };
}

/** How many courses a step of `buildSearch` indexes: a few milliseconds. */
const BUILD_STEP = 200;

/**
 * The same index, built in steps with a turn between them (MiniSearch's
 * `addAllAsync`): a term is a tenth of a second in one go, and that landed
 * on the first letter typed. `begun` is an index that already holds the first
 * of `docs`: the rest are added to it.
 */
export async function buildSearch(
  docs: readonly CourseSearchDoc[],
  begun: MiniSearch<CourseSearchDoc> = emptyIndex(),
): Promise<CourseSearch> {
  await begun.addAllAsync(docs.slice(begun.documentCount), {
    chunkSize: BUILD_STEP,
  });
  return { mini: begun, codes: docs.map((d) => d.code).sort() };
}

export const emptyIndex = () =>
  new MiniSearch<CourseSearchDoc>(MINISEARCH_OPTIONS);

/** A term's courses, with their instructors and departments' names. */
export function createCourseSearch(
  courses: Iterable<Course>,
  names?: DeptNames,
): CourseSearch {
  return indexDocs([...courses].map((c) => courseSearchDoc(c, names)));
}

/** The course index's rows (Plan): codes and titles, every term. */
export function createRowSearch(rows: Iterable<CourseSearchRow>): CourseSearch {
  return indexDocs([...rows].map(searchRowDoc));
}

/** The first index in sorted `codes` at or after `prefix`. */
function lowerBound(codes: readonly string[], prefix: string): number {
  let lo = 0;
  let hi = codes.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if ((codes[mid] ?? "") < prefix) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function codesWithPrefix(codes: readonly string[], prefix: string): string[] {
  const out: string[] = [];
  for (let i = lowerBound(codes, prefix); i < codes.length; i++) {
    const code = codes[i] ?? "";
    if (!code.startsWith(prefix)) break;
    out.push(code);
  }
  return out;
}

/** Shorter queries only match codes. */
export const MIN_TEXT_QUERY = 2;

const CODE_PREFIX = /^[A-Z]{1,4}$|^[A-Z]{4}\d{1,3}[A-Z]?$/;
const NUMBER_PREFIX = /^\d{1,3}[A-Z]?$/;

/**
 * The department a query starts with ("cmsc3", "cmsc prog"), when the term
 * has one: its courses outrank other departments' typo matches (FMSC374 for
 * "cmsc3").
 */
function queryDept(search: CourseSearch, query: string): string | null {
  const first = queryTokens(query)[0]?.toUpperCase() ?? "";
  return isDept(search, first) ? first : null;
}

/** Whether `word` is one of the term's departments ("cmsc"). */
function isDept(search: CourseSearch, word: string): boolean {
  const dept = word.toUpperCase();
  if (!/^[A-Z]{4}$/.test(dept)) return false;
  const next = search.codes[lowerBound(search.codes, dept)] ?? "";
  return next.startsWith(dept);
}

/**
 * The department an "intro to stats" is about, or null. Its first courses are
 * the ones meant, and few titles say so: STAT100 is "Elementary Statistics and
 * Probability", and what does say "Introduction" is often a seminar's.
 */
function introDept(search: CourseSearch, query: string): string | null {
  const [intro = "", word = "", ...more] = queryTokens(withoutStopWords(query));
  if (more.length > 0 || !/^intro(duction|ductory)?$/.test(intro)) return null;
  // The Biological Sciences Program, whose name and code say it another way
  // (BIOL is graduate).
  const dept = word === "biology" ? "BSCI" : word.slice(0, 4).toUpperCase();
  if (!isDept(search, dept)) return null;
  // A word starts like its department's code ("economics"), or like another's
  // ("archaeology", ARCH): the department's name says which.
  const named = () =>
    search.mini
      .search(word, { fields: ["dept"], prefix: false, fuzzy: false })
      .some((hit) => String(hit.id).startsWith(dept));
  return word.length === 4 || dept === "BSCI" || named() ? dept : null;
}

/** A 100- or 200-level course that isn't special topics, whose numbers end in 8 or 9. */
const isFirstCourse = (code: CourseCode) =>
  [100, 200].includes(courseLevel(code)) && !/^[A-Z]{4}\d\d[89]/.test(code);

/**
 * Course codes best match first:
 * 1. the exact code, then other codes the query is a prefix of, in code order;
 * 2. codes whose number starts with the query ("351"), in code order;
 * 3. everything else MiniSearch finds, by relevance (from two characters on),
 *    the query's department first, titles with the query's numeral ("calc 2")
 *    first, then its exact number. A word that's one of the term's departments matches as
 *    typed, never as a typo of another. "intro to stats" starts with that
 *    department's 100- and 200-level courses;
 * 4. courses found by their department's name ("english 101"), last: a title
 *    that says "history" comes before all of HIST. A department's code says
 *    which one is meant, so "math" adds no other whose name has it.
 *
 * A nickname ("cs 216", "orgo") is searched as what it stands for first, then
 * as typed.
 */
export function searchCourses(
  search: CourseSearch,
  typedQuery: string,
): CourseCode[] {
  const query = withoutSection(search, typedQuery);
  const meant = withoutNicknames(queryTokens(query));
  const typed = searchTyped(search, query);
  return meant
    ? [
        ...new Set([
          // "cs 131 0101" names a section only once "cs" is a department.
          ...searchTyped(search, withoutSection(search, meant.join(" "))),
          ...typed,
        ]),
      ]
    : typed;
}

/** The course code a query spells out in full ("cs 420", "CMSC420-0101"), or null. */
export function spelledCode(query: string): CourseCode | null {
  const tokens = queryTokens(query);
  const words = (withoutNicknames(tokens) ?? tokens).join(" ");
  const [, dept, number] =
    WITH_SECTION.exec(words) ?? WHOLE_CODE.exec(words) ?? [];
  return dept && number
    ? `${dept}${number.replace(" ", "")}`.toUpperCase()
    : null;
}

/** "cmsc 131 0101", "CMSC131-0101", "cmsc131 (fc01)": a course, then a section. */
const WITH_SECTION =
  /^\s*([a-z]{4})\s*-?\s*(\d{3}[a-z]?)[\s(-]+(?=[a-z]*\d)[a-z0-9]{4}\)?\s*$/i;

const WHOLE_CODE = /^([a-z]{4}) ?(\d{3} ?[a-z]?)$/i;

/**
 * The course alone, where a query names one of its sections: that's how
 * friends, syllabi and our own rows write one, and only the course is here to
 * find.
 */
function withoutSection(search: CourseSearch, query: string): string {
  const [, dept, number] = WITH_SECTION.exec(query) ?? [];
  if (!dept || !number) return query;
  const code = `${dept}${number}`.toUpperCase();
  return search.codes[lowerBound(search.codes, code)] === code ? code : query;
}

function searchTyped(search: CourseSearch, query: string): CourseCode[] {
  const compact = query.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact === "") return [];
  const seen = new Set<CourseCode>();
  const out: CourseCode[] = [];
  const take = (code: CourseCode) => {
    if (!seen.has(code)) {
      seen.add(code);
      out.push(code);
    }
  };
  if (CODE_PREFIX.test(compact)) {
    const matches = codesWithPrefix(search.codes, compact);
    if (matches.includes(compact)) take(compact);
    for (const code of matches) take(code);
  }
  if (NUMBER_PREFIX.test(compact))
    for (const code of search.codes)
      if (code.slice(4).startsWith(compact)) take(code);
  // One character matches a prefix of nearly every word; only codes are useful.
  if (compact.length < MIN_TEXT_QUERY) return out;
  // A department the term has is a code, typed as meant: fuzzing it would
  // find every department a letter off ("cmsc" finding VMSC and FMSC).
  const text = withoutStopWords(query);
  const find = (options: SearchOptions) =>
    search.mini
      .search(text, {
        fuzzy: (term) => (isDept(search, term) ? false : fuzziness(term)),
        ...options,
      })
      .map((hit) => hit.id as CourseCode);
  const numbers = new Set(queryTokens(text).map((w) => w.toUpperCase()));
  const ranked = (options: SearchOptions) => {
    // The first of a sequence is the lower one: "physics 2" is Fundamentals
    // of Physics II before Quantum Physics II.
    const numeral = hasNumeral(text)
      ? find({ ...options, tokenize: numeralTokens }).sort(
          (a, b) => courseLevel(a) - courseLevel(b),
        )
      : [];
    // "english 101" is ENGL101 before ENGL101A.
    const rest = find(options);
    const exact = rest.filter((code) => numbers.has(code.slice(4)));
    return [...numeral, ...exact, ...rest];
  };
  const hits = ranked({});
  const intro = introDept(search, query);
  if (intro)
    for (const code of [...hits, ...codesWithPrefix(search.codes, intro)])
      if (code.startsWith(intro) && isFirstCourse(code)) take(code);
  const dept = queryDept(search, query);
  if (dept) for (const code of hits) if (code.startsWith(dept)) take(code);
  for (const code of hits) take(code);
  if (!(dept && CODE_PREFIX.test(compact)))
    for (const code of ranked({ fields: [...DOC_FIELDS] })) take(code);
  return out;
}

/**
 * What a parsed query finds, best first, as the caller's items (`get`),
 * kept by `keep` (the chips plus the query's filter tokens: `queryFilters`).
 * With text, the index ranks; without, a pattern lists its codes and chips
 * alone list every course, in code order. A pattern narrows the text's
 * results ("cmsc4xx algorithms"); two patterns take either.
 */
export function queryCourses<T>(
  search: CourseSearch,
  query: CourseQuery,
  get: (code: CourseCode) => T | undefined,
  keep: (item: T) => boolean,
): T[] {
  const codes =
    query.text.trim() !== "" ? searchCourses(search, query.text) : search.codes;
  const out: T[] = [];
  for (const code of codes) {
    if (
      query.patterns.length > 0 &&
      !query.patterns.some((p) => matchesPattern(p, code))
    )
      continue;
    const item = get(code);
    if (item !== undefined && keep(item)) out.push(item);
  }
  return out;
}
