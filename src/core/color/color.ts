import { COURSE_COLORS, type CourseCode, type CourseColor } from "../schema";

// Course colors (SPEC §3.2–3.3): soft tints from a fixed palette. Core deals
// in palette ids only; the UI maps each id to light and dark theme tokens.
//
// Each tint is a Flexoki hue (or the oklab midpoint of two) at one OKLCH
// lightness and chroma: src/styles.css has the values, docs/DESIGN.md §7.1
// the why.

export const COURSE_COLOR_LABELS = {
  blue: "Blue",
  green: "Green",
  amber: "Amber",
  violet: "Violet",
  cyan: "Cyan",
  pink: "Pink",
  lime: "Lime",
  // The id is stored in people's prefs, so it stays; the color moved from
  // between blue and violet (where it matched both) to between violet and
  // pink (review r8).
  indigo: "Plum",
  orange: "Orange",
  teal: "Teal",
} as const satisfies Record<CourseColor, string>;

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
  const base = `course-${color}`;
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
  amber: 87,
  lime: 121,
  green: 147,
  teal: 187,
  cyan: 221,
  blue: 251,
  violet: 293,
  indigo: 321,
  pink: 350,
} as const satisfies Record<CourseColor, number>;

/** Degrees between two hues, the short way round. */
export function hueGap(a: CourseColor, b: CourseColor): number {
  const d = Math.abs(COURSE_COLOR_HUE[a] - COURSE_COLOR_HUE[b]) % 360;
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
 * color least used by the plan's other courses (`colorsInPlan`, in plan
 * order, so the last is the course added most recently). Among those, one a
 * quarter turn or more from the last course's hue, then the one farthest
 * from every color in the plan, so a plan's few courses read as far-apart
 * hues. Ties start from a spot picked by hashing the course code, so the
 * same course tends to get the same color.
 */
export function defaultCourseColor(
  courseCode: CourseCode,
  colorsInPlan: Iterable<CourseColor>,
): CourseColor {
  const used = [...colorsInPlan];
  const uses = new Map<CourseColor, number>();
  for (const c of used) uses.set(c, (uses.get(c) ?? 0) + 1);
  const last = used.at(-1);
  const n = COURSE_COLORS.length;
  const startAt = hash(courseCode) % n;
  let best: CourseColor = COURSE_COLORS[startAt] ?? "blue";
  let bestUses = Number.POSITIVE_INFINITY;
  let bestScore = -1;
  for (let k = 0; k < n; k++) {
    const color = COURSE_COLORS[(startAt + k) % n] ?? "blue";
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
 * A color for every course in a plan: its stored color if it has one, else
 * `defaultCourseColor` against the colors already taken, in plan order. For
 * plans whose courses have no stored color (a shared link, a generated
 * result), so courses still come out distinct instead of whatever their
 * codes hash to, which can collide.
 */
export function resolveCourseColors(
  courseCodes: Iterable<CourseCode>,
  stored: Readonly<Partial<Record<CourseCode, CourseColor>>>,
): Record<CourseCode, CourseColor> {
  const codes = [...new Set(courseCodes)];
  const out: Record<CourseCode, CourseColor> = {};
  const used: CourseColor[] = [];
  for (const code of codes) {
    const color = stored[code];
    if (color) {
      out[code] = color;
      used.push(color);
    }
  }
  for (const code of codes) {
    if (out[code]) continue;
    const color = defaultCourseColor(code, used);
    out[code] = color;
    used.push(color);
  }
  return out;
}
