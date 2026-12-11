import {
  COURSE_COLORS,
  type CourseCode,
  type CourseColor,
  type Meeting,
} from "../schema";

// Course colors (SPEC §3.2–3.3): soft tints from a fixed palette. Core deals
// in palette ids only; the UI maps each id to light and dark theme tokens.
//
// Each tint is a Flexoki hue (or the oklab mix of two) at one OKLCH
// lightness: src/styles.css has the values, docs/DESIGN.md §7.1 the why.

/**
 * The colors a course can wear: six hues, every two clearly different at a
 * glance (review r9: ten at one lightness sat as close as deltaEOK 0.026,
 * and cyan beside blue read as one color). Pickers offer these, and new
 * courses get one of them. In `COURSE_COLORS` order.
 */
export const COURSE_PALETTE = [
  "blue",
  "green",
  "amber",
  "violet",
  "pink",
  "orange",
] as const satisfies readonly CourseColor[];
export type PaletteColor = (typeof COURSE_PALETTE)[number];

/**
 * Ids people's prefs may still hold from the ten-color palette, and the
 * palette color each now paints as: the nearest by fill and bar. The ids
 * stay valid (stored prefs and share links keep parsing); they just look
 * like their neighbour.
 */
export const RETIRED_COURSE_COLORS = {
  cyan: "blue",
  teal: "blue",
  lime: "green",
  indigo: "violet",
} as const satisfies Record<Exclude<CourseColor, PaletteColor>, PaletteColor>;

function isPaletteColor(color: CourseColor): color is PaletteColor {
  return (COURSE_PALETTE as readonly CourseColor[]).includes(color);
}

/** The palette color a course color paints as. */
export function paintedColor(color: CourseColor): PaletteColor {
  return isPaletteColor(color) ? color : RETIRED_COURSE_COLORS[color];
}

const PALETTE_LABELS = {
  blue: "Blue",
  green: "Green",
  amber: "Amber",
  violet: "Violet",
  pink: "Pink",
  orange: "Orange",
} as const satisfies Record<PaletteColor, string>;

/** A color's name, as it paints: a retired id is named for its stand-in. */
export const COURSE_COLOR_LABELS = Object.fromEntries(
  COURSE_COLORS.map((c) => [c, PALETTE_LABELS[paintedColor(c)]]),
) as Record<CourseColor, string>;

/**
 * Theme token names for a palette color, e.g. `course-blue-bg`. The UI
 * defines each token for both themes and maps it to a Tailwind class.
 */
export type CourseColorTokens = {
  /** Block fill: the soft tint. */
  readonly bg: string;
  /** A placed block's 1px edge, a step past the tint. */
  readonly ring: string;
  /** The bar down a block's left edge, and a ghost's dashed edge. */
  readonly border: string;
  /** Text on the fill. */
  readonly fg: string;
  /** The course dot. */
  readonly dot: string;
};

export function courseColorTokens(color: CourseColor): CourseColorTokens {
  const base = `course-${paintedColor(color)}`;
  return {
    bg: `${base}-bg`,
    ring: `${base}-ring`,
    border: `${base}-border`,
    fg: `${base}-fg`,
    dot: `${base}-dot`,
  };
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

/**
 * Each color's hue in OKLCH degrees: its bar's (`-border`, src/styles.css),
 * which its fill and ring share. Only for keeping neighbours apart.
 */
export const COURSE_COLOR_HUE = {
  orange: 47,
  amber: 95,
  green: 141,
  blue: 226,
  violet: 289,
  pink: 350,
} as const satisfies Record<PaletteColor, number>;

/** Degrees between two colors' hues, as painted, the short way round. */
export function hueGap(a: CourseColor, b: CourseColor): number {
  const d =
    Math.abs(
      COURSE_COLOR_HUE[paintedColor(a)] - COURSE_COLOR_HUE[paintedColor(b)],
    ) % 360;
  return Math.min(d, 360 - d);
}

/**
 * A quarter turn: the course added just before is at least this far round
 * the wheel when one that far is free, so two courses added one after the
 * other never get neighbouring tints (review r8: violet then indigo).
 */
export const NEXT_COURSE_MIN_HUE_GAP = 90;

/**
 * The color a course gets when first added to a plan (DATA §5): the palette
 * color least used by the plan's other courses (a retired id counts as the
 * color it paints as) (`colorsInPlan`, in plan
 * order, so the last is the course added most recently). Among those, one a
 * quarter turn or more from the last course's hue, then the one farthest
 * from every color in the plan, so a plan's few courses read as far-apart
 * hues. Ties start from a spot picked by hashing the course code, so the
 * same course tends to get the same color.
 */
export function defaultCourseColor(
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
 * The colors one schedule paints its courses (or one four-year plan its
 * departments) with, every one a palette color. `keys` are in list order;
 * `days`, when known, are each one's meeting days. In three passes, so a
 * course's color doesn't move when an unrelated course joins later:
 *
 * 1. Stored palette colors, as picked.
 * 2. Stored retired ids (cyan, teal, lime, indigo), by key: the color it
 *    stands in for if this schedule isn't painting that yet, else the
 *    nearest by hue that it isn't, so a saved cyan beside a blue doesn't
 *    turn into a second blue (review r9).
 * 3. The rest (nothing stored: a shared link, a generated plan, or a
 *    seventh course), in list order: `defaultCourseColor`'s pick while a
 *    color is free.
 *
 * Only past six do two keys share a color (`repeatColor`), and then never
 * neighbours in the list, and as few shared meeting days as can be.
 */
export function resolveCourseColors<K extends string>(
  keys: Iterable<K>,
  stored: Readonly<Partial<Record<K, CourseColor>>>,
  days?: Readonly<Partial<Record<K, readonly string[]>>>,
): Record<K, PaletteColor> {
  const order = [...new Set(keys)];
  const out = {} as Record<K, PaletteColor>;
  const claimed = new Set<PaletteColor>();
  const take = (key: K, color: PaletteColor) => {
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
        : (free[0] ?? repeatColor(key, order, out, days, want)),
    );
  }
  for (const key of order) {
    if (out[key] !== undefined) continue;
    const placed = order.flatMap((k) => (out[k] === undefined ? [] : [out[k]]));
    take(
      key,
      claimed.size < COURSE_PALETTE.length
        ? defaultCourseColor(key, placed)
        : repeatColor(key, order, out, days, null),
    );
  }
  return out;
}

/**
 * A seventh course's color, or later's, when all six are taken: not the
 * color of either neighbour in the list (so two rows side by side never
 * match), then the one whose courses share the fewest meeting days with
 * this one (so the two are seldom on the calendar at once), then the one
 * used least, then `prefer` (a retired id's stand-in), then by hash.
 */
function repeatColor<K extends string>(
  key: K,
  order: readonly K[],
  out: Readonly<Partial<Record<K, PaletteColor>>>,
  days: Readonly<Partial<Record<K, readonly string[]>>> | undefined,
  prefer: PaletteColor | null,
): PaletteColor {
  const at = order.indexOf(key);
  const neighbours = new Set(
    [order[at - 1], order[at + 1]].flatMap((k) =>
      k === undefined || out[k] === undefined ? [] : [out[k]],
    ),
  );
  const mine = new Set(days?.[key] ?? []);
  const cost = (color: PaletteColor): [number, number, number, number] => {
    const holders = order.filter((k) => k !== key && out[k] === color);
    const shared = holders.reduce(
      (n, k) => n + (days?.[k] ?? []).filter((d) => mine.has(d)).length,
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

/**
 * Each placed course's meeting days, for `resolveCourseColors`: a saved
 * course, or one that meets at no set time, has none.
 */
export function courseDays(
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
