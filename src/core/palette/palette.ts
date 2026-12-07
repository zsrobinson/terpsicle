import type { CourseCode, SeatsFile } from "../schema";

// One search from anywhere (Round 5, 18B; docs/decisions.md "One search
// from anywhere"): ⌘K, or the bar's magnifier, opens one box over any page.
// Its results come in groups, in one order, from what the page can read
// without booting a product: courses from the course index and the
// course engine (~/core/search), seats from the term's seats file, people
// from PlanetTerp's index, to-dos the device already has, and the app's
// own pages. This module is the pure part: the groups, seat words and the
// name matching for what isn't a course.

export type PaletteGroup =
  | "actions"
  | "courses"
  | "sections"
  | "instructors"
  | "chat"
  | "todos"
  | "pages";

/** The groups in the order they show. */
export const PALETTE_GROUPS: readonly PaletteGroup[] = [
  "actions",
  "courses",
  "sections",
  "instructors",
  "chat",
  "todos",
  "pages",
];

export const PALETTE_GROUP_LABELS: Record<PaletteGroup, string> = {
  actions: "Actions",
  courses: "Courses",
  sections: "Sections",
  instructors: "Instructors",
  chat: "Chat rooms",
  todos: "To-dos",
  pages: "Pages",
};

/** How many of each group show, so one doesn't push the rest away. */
export const PALETTE_LIMITS: Record<PaletteGroup, number> = {
  actions: 3,
  courses: 6,
  sections: 6,
  instructors: 4,
  chat: 3,
  todos: 4,
  pages: 4,
};

/** A course's seats in a term: open seats, and how many sections. */
export interface CourseSeats {
  readonly open: number;
  readonly sections: number;
}

/** One section's seats, for the Sections group. */
export interface SectionSeats {
  readonly section: string;
  readonly open: number;
  readonly total: number;
}

const bySeats = new WeakMap<
  SeatsFile["seats"],
  ReadonlyMap<CourseCode, readonly SectionSeats[]>
>();

/** The seats file by course, each course's sections in code order; built once per file. */
export function seatsByCourse(
  seats: SeatsFile["seats"],
): ReadonlyMap<CourseCode, readonly SectionSeats[]> {
  const found = bySeats.get(seats);
  if (found) return found;
  const map = new Map<CourseCode, SectionSeats[]>();
  for (const [key, [open, total]] of Object.entries(seats)) {
    const dash = key.indexOf("-");
    if (dash < 0) continue;
    const code = key.slice(0, dash);
    const list = map.get(code) ?? [];
    list.push({ section: key.slice(dash + 1), open, total });
    map.set(code, list);
  }
  for (const list of map.values())
    list.sort((a, b) => a.section.localeCompare(b.section));
  bySeats.set(seats, map);
  return map;
}

/** A course's seats in the term; null when the term doesn't have it. */
export function courseSeats(
  byCourse: ReadonlyMap<CourseCode, readonly SectionSeats[]>,
  code: CourseCode,
): CourseSeats | null {
  const sections = byCourse.get(code);
  if (!sections || sections.length === 0) return null;
  return {
    open: sections.reduce((n, s) => n + s.open, 0),
    sections: sections.length,
  };
}

/** "12 open seats", "1 open seat", "Full". */
export function seatsWords(open: number): string {
  if (open === 0) return "Full";
  return `${open} open ${open === 1 ? "seat" : "seats"}`;
}

/** "12 open seats · 4 sections", "Full · 1 section". */
export function courseSeatsWords(seats: CourseSeats): string {
  const n = seats.sections;
  return `${seatsWords(seats.open)} · ${n} ${n === 1 ? "section" : "sections"}`;
}

const COURSE_CODE = /^([a-z]{4})\s*(\d{3}[a-z]?)$/i;

/** The course a query names exactly ("cmsc 131", "CMSC131H"), or null. */
export function namedCourse(query: string): CourseCode | null {
  const m = COURSE_CODE.exec(query.trim());
  return m?.[1] && m[2] ? `${m[1]}${m[2]}`.toUpperCase() : null;
}

function words(text: string): string[] {
  return (
    text
      .normalize("NFKD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .match(/[\p{L}\p{N}]+/gu) ?? []
  );
}

/**
 * Pure: the entries whose words start with every word of the query, best
 * first. A name that starts with the query's first word ranks above one
 * that only has it later; then shorter names, then the given order. For
 * what isn't a course (people, pages, to-dos): courses go through the
 * course engine.
 */
export function matchNames<T>(
  query: string,
  entries: Iterable<T>,
  text: (entry: T) => string,
  limit: number,
): T[] {
  const asked = words(query);
  if (asked.length === 0) return [];
  const ranked: { entry: T; rank: number; length: number; at: number }[] = [];
  let at = 0;
  for (const entry of entries) {
    const own = words(text(entry));
    if (asked.every((q) => own.some((w) => w.startsWith(q)))) {
      const first = asked[0] ?? "";
      ranked.push({
        entry,
        rank: own[0]?.startsWith(first) ? 0 : 1,
        length: own.join(" ").length,
        at,
      });
    }
    at += 1;
  }
  ranked.sort((a, b) => a.rank - b.rank || a.length - b.length || a.at - b.at);
  return ranked.slice(0, limit).map((r) => r.entry);
}

/** Where a page result goes. */
export type PalettePage =
  | "/home"
  | "/schedule"
  | "/schedule/generate"
  | "/reviews"
  | "/chat"
  | "/plan"
  | "/todo"
  | "/settings"
  | "/settings/notifications";

/** The app's own pages, with the other words people use for them. */
export const PALETTE_PAGES: readonly {
  readonly to: PalettePage;
  readonly label: string;
  readonly words: string;
}[] = [
  { to: "/home", label: "Home", words: "today now next" },
  { to: "/schedule", label: "Schedule", words: "calendar week classes" },
  {
    to: "/schedule/generate",
    label: "Generate schedules",
    words: "make build options",
  },
  { to: "/reviews", label: "Reviews", words: "ratings professors grades" },
  { to: "/chat", label: "Chat", words: "rooms messages" },
  { to: "/plan", label: "Plan", words: "four year degree semesters" },
  { to: "/todo", label: "Todo", words: "tasks assignments elms due" },
  { to: "/settings", label: "Settings", words: "account data travel" },
  {
    to: "/settings/notifications",
    label: "Notifications",
    words: "alerts email push settings",
  },
];

/** The pages a query names, best first. */
export function matchPages(query: string, limit: number) {
  return matchNames(
    query,
    PALETTE_PAGES,
    (p) => `${p.label} ${p.words}`,
    limit,
  );
}
