import type { CourseCode, CourseColor, Meeting, Plan } from "../schema";
import {
  COURSE_PALETTE,
  hueGap,
  NEXT_COURSE_MIN_HUE_GAP,
  type PaletteColor,
  paintedColor,
} from "./color";

// Review r10 made a course's color something it gets once, when added, and
// keeps (`nextCourseColor`). Before, round 9 worked every schedule's colors
// out afresh on each paint: a course with no stored color, or a stored
// retired one (cyan, teal, lime, indigo), painted whatever the rest of its
// schedule left it. So that nobody's schedule changes color the day the
// new rule ships, the first load after it stores, for every such course, the
// color round 9 painted it with (`freezeCourseColors`). The resolver below
// is round 9's, kept only for that one migration: nothing paints with it.

/**
 * The stored colors with every course on a plan given the color round 9
 * painted it with, where that isn't what's stored: a course with no color,
 * or a retired id. Stored palette colors stay as they are, so a second run
 * changes nothing; the same object comes back when nothing changes.
 *
 * Colors are per course, not per plan, so a course two plans painted
 * differently (a saved cyan beside a blue on one, not the other) can keep
 * only one: the first plan's in `plans`. The caller lists the plans people
 * look at first (each term's open plan, then its main plan, then the most
 * recently changed: `freezeOrder`).
 */
export function freezeCourseColors(
  plans: readonly Pick<Plan, "courses">[],
  stored: Readonly<Record<CourseCode, CourseColor>>,
): Readonly<Record<CourseCode, CourseColor>> {
  const frozen: Record<CourseCode, CourseColor> = {};
  for (const plan of plans) {
    const painted = round9Colors(
      plan.courses.map((c) => c.courseCode),
      stored,
      round9Days(plan.courses),
    );
    for (const [code, color] of Object.entries(painted))
      if (stored[code] !== color && frozen[code] === undefined)
        frozen[code] = color;
  }
  return Object.keys(frozen).length === 0 ? stored : { ...stored, ...frozen };
}

/**
 * Plans in the order `freezeCourseColors` lets them keep a course's color:
 * the plans open in their terms, then main plans, then the rest, most
 * recently changed first.
 */
export function freezeOrder<P extends Pick<Plan, "id" | "updatedAt">>(
  plans: readonly P[],
  first: ReadonlySet<string>,
  then: ReadonlySet<string>,
): P[] {
  const rank = (p: P) => (first.has(p.id) ? 0 : then.has(p.id) ? 1 : 2);
  return [...plans].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.updatedAt > b.updatedAt ? -1 : a.updatedAt < b.updatedAt ? 1 : 0),
  );
}

function isPaletteColor(color: CourseColor): color is PaletteColor {
  return (COURSE_PALETTE as readonly CourseColor[]).includes(color);
}

/** FNV-1a: a small, stable string hash. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** Round 9's pick for a course with no color while one was free. */
function round9Default(
  courseCode: CourseCode,
  colorsInPlan: Iterable<CourseColor>,
): PaletteColor {
  const used = [...colorsInPlan].map(paintedColor);
  const uses = new Map<PaletteColor, number>();
  for (const c of used) uses.set(c, (uses.get(c) ?? 0) + 1);
  const last = used.at(-1);
  const n = COURSE_PALETTE.length;
  const startAt = hash(courseCode) % n;
  let best: PaletteColor = COURSE_PALETTE[startAt] ?? "blue";
  let bestUses = Number.POSITIVE_INFINITY;
  let bestScore = -1;
  for (let k = 0; k < n; k++) {
    const color = COURSE_PALETTE[(startAt + k) % n] ?? "blue";
    const u = uses.get(color) ?? 0;
    const score =
      last === undefined
        ? 0
        : (hueGap(color, last) >= NEXT_COURSE_MIN_HUE_GAP ? 360 : 0) +
          Math.min(...used.map((c) => hueGap(color, c)));
    if (u < bestUses || (u === bestUses && score > bestScore)) {
      best = color;
      bestUses = u;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Round 9's colors for one schedule, in three passes: stored palette
 * colors; stored retired ids, in code order, on their stand-in or the
 * nearest free hue; the rest in list order.
 */
function round9Colors(
  keys: readonly CourseCode[],
  stored: Readonly<Partial<Record<CourseCode, CourseColor>>>,
  days: Readonly<Partial<Record<CourseCode, readonly string[]>>>,
): Record<CourseCode, PaletteColor> {
  const order = [...new Set(keys)];
  const out: Record<CourseCode, PaletteColor> = {};
  const claimed = new Set<PaletteColor>();
  const take = (key: CourseCode, color: PaletteColor) => {
    out[key] = color;
    claimed.add(color);
  };
  for (const key of order) {
    const color = stored[key];
    if (color && isPaletteColor(color)) take(key, color);
  }
  const retired = order
    .filter((key) => {
      const color = stored[key];
      return color !== undefined && !isPaletteColor(color);
    })
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const key of retired) {
    const want = paintedColor(stored[key] ?? "blue");
    const free = COURSE_PALETTE.filter((c) => !claimed.has(c)).sort(
      (a, b) => hueGap(a, want) - hueGap(b, want),
    );
    take(
      key,
      free.includes(want)
        ? want
        : (free[0] ?? round9Repeat(key, order, out, days, want)),
    );
  }
  for (const key of order) {
    if (out[key] !== undefined) continue;
    const placed = order.flatMap((k) => (out[k] === undefined ? [] : [out[k]]));
    take(
      key,
      claimed.size < COURSE_PALETTE.length
        ? round9Default(key, placed)
        : round9Repeat(key, order, out, days, null),
    );
  }
  return out;
}

/** Round 9's seventh-or-later color, when all six were taken. */
function round9Repeat(
  key: CourseCode,
  order: readonly CourseCode[],
  out: Readonly<Partial<Record<CourseCode, PaletteColor>>>,
  days: Readonly<Partial<Record<CourseCode, readonly string[]>>>,
  prefer: PaletteColor | null,
): PaletteColor {
  const at = order.indexOf(key);
  const neighbours = new Set(
    [order[at - 1], order[at + 1]].flatMap((k) =>
      k === undefined || out[k] === undefined ? [] : [out[k]],
    ),
  );
  const mine = new Set(days[key] ?? []);
  const cost = (color: PaletteColor): [number, number, number, number] => {
    const holders = order.filter((k) => k !== key && out[k] === color);
    const shared = holders.reduce(
      (n, k) => n + (days[k] ?? []).filter((d) => mine.has(d)).length,
      0,
    );
    return [
      neighbours.has(color) ? 1 : 0,
      shared,
      holders.length,
      color === prefer ? 0 : 1,
    ];
  };
  const n = COURSE_PALETTE.length;
  const startAt = hash(key) % n;
  let best: PaletteColor = COURSE_PALETTE[startAt] ?? "blue";
  let bestCost = cost(best);
  for (let k = 1; k < n; k++) {
    const color = COURSE_PALETTE[(startAt + k) % n] ?? "blue";
    const c = cost(color);
    const i = c.findIndex((v, j) => v !== bestCost[j]);
    if (i >= 0 && (c[i] ?? 0) < (bestCost[i] ?? 0)) {
      best = color;
      bestCost = c;
    }
  }
  return best;
}

/** Each course's timed meeting days, as round 9 read them. */
function round9Days(
  courses: readonly {
    courseCode: CourseCode;
    snapshot: { meetings: readonly Meeting[] } | null;
  }[],
): Record<CourseCode, readonly string[]> {
  return Object.fromEntries(
    courses.map((c) => [
      c.courseCode,
      [
        ...new Set(
          (c.snapshot?.meetings ?? []).flatMap((m) => (m.timed ? m.days : [])),
        ),
      ],
    ]),
  );
}
