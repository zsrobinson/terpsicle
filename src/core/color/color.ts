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
 * Minutes between one class's end and the next's start that still count as
 * back to back: UMD's passing time is 10 minutes (MWF) or 15 (TuTh).
 */
export const BACK_TO_BACK_MINUTES = 15;

/**
 * How many times two courses meet side by side: each pair of their meetings
 * counted once per day they share where they overlap or are back to back.
 */
export function meetingsNextTo(
  a: readonly Meeting[],
  b: readonly Meeting[],
): number {
  let count = 0;
  for (const m of a) {
    if (!m.timed) continue;
    for (const n of b) {
      if (
        !n.timed ||
        m.start > n.end + BACK_TO_BACK_MINUTES ||
        n.start > m.end + BACK_TO_BACK_MINUTES
      )
        continue;
      count += m.days.filter((d) => n.days.includes(d)).length;
    }
  }
  return count;
}

/** Whether two courses meet at overlapping or back-to-back times on a day. */
export function meetNextTo(
  a: readonly Meeting[],
  b: readonly Meeting[],
): boolean {
  return meetingsNextTo(a, b) > 0;
}

/** A course on a schedule, as its color is picked: its color and meetings. */
export type ColoredCourse = {
  readonly color: CourseColor;
  readonly meetings: readonly Meeting[];
};

/**
 * The color a course gets when it's added to a schedule, picked once and
 * stored (review r10: colors worked out afresh on every paint moved when a
 * course joined). `existing` is the schedule's courses in list order, so
 * the last is the one added most recently; `meetings` the new course's.
 *
 * 1. The palette color the schedule's courses use least (a retired id
 *    counts as the color it paints as), so six courses get six colors.
 * 2. Among those, the one whose courses meet fewest times beside the
 *    section being placed (`placed`: overlapping, or back to back, on a day
 *    they share), so a course never lands beside one of its own color when
 *    a color that isn't is free (review r11: PSYC100's Friday 9am went blue
 *    above CMSC351's blue 10am, because every color had some course beside
 *    some section of PSYC100's and the tie fell through to the wheel).
 * 3. Then the one whose courses meet fewest times beside any of `meetings`
 *    (every section's, what its dot and ghosts were shown with). A preview
 *    has no `placed`, so it picks by this; an add then keeps the color the
 *    preview showed unless the placed section sits beside a course of it.
 * 4. Then one a quarter turn or more from the last course's hue, then the
 *    one farthest round the wheel from every color the schedule shows, so a
 *    few courses read as far-apart hues (review r8).
 * 5. Then the palette's order.
 *
 * Every preview of a course not yet on the schedule (its dot, its ghosts)
 * asks this with the same `meetings` its add will.
 */
export function nextCourseColor(
  existing: readonly ColoredCourse[],
  meetings: readonly Meeting[] = [],
  placed: readonly Meeting[] = [],
): PaletteColor {
  const used = existing.map((c) => paintedColor(c.color));
  const last = used.at(-1);
  const cost = (color: PaletteColor): readonly number[] => {
    const holders = existing.filter((c) => paintedColor(c.color) === color);
    const gap = Math.min(360, ...used.map((c) => hueGap(color, c)));
    const beside = (ms: readonly Meeting[]) =>
      holders.reduce((n, c) => n + meetingsNextTo(c.meetings, ms), 0);
    return [
      holders.length,
      beside(placed),
      beside(meetings),
      last !== undefined && hueGap(color, last) >= NEXT_COURSE_MIN_HUE_GAP
        ? 0
        : 1,
      -gap,
    ];
  };
  let best: PaletteColor = COURSE_PALETTE[0];
  let bestCost = cost(best);
  for (const color of COURSE_PALETTE.slice(1)) {
    const c = cost(color);
    const i = c.findIndex((v, j) => v !== bestCost[j]);
    if (i >= 0 && (c[i] ?? 0) < (bestCost[i] ?? 0)) {
      best = color;
      bestCost = c;
    }
  }
  return best;
}

/** A course with its meetings, for `courseColors`. */
export type CourseMeetings = {
  readonly courseCode: CourseCode;
  readonly meetings: readonly Meeting[];
  /** Its placed section's meetings, when `meetings` are every section's. */
  readonly placed?: readonly Meeting[];
};

/** A plan's course as `courseColors` takes it: its placed section's meetings. */
export function planCourseMeetings(course: {
  courseCode: CourseCode;
  snapshot: { meetings: readonly Meeting[] } | null;
}): CourseMeetings {
  return {
    courseCode: course.courseCode,
    meetings: course.snapshot?.meetings ?? [],
  };
}

/**
 * A course's meetings for its color before it's on the schedule: every
 * section's, as its ghosts show them. Adding it from Search or its details
 * passes these too, so its dot and ghosts show the color it gets.
 */
export function courseMeetings(course: {
  sections: readonly { meetings: readonly Meeting[] }[];
}): readonly Meeting[] {
  return course.sections.flatMap((s) => s.meetings);
}

/**
 * The colors a list of courses paints with: a stored color as it paints
 * (`paintedColor`), and for a course with none (a shared link, a generated
 * schedule, a course being added) the color adding it gives it: in list
 * order, `nextCourseColor` against the stored colors and the courses before
 * it. A course with a stored color never moves, so on a person's own
 * schedules, where every course has one, nothing does.
 */
export function courseColors(
  courses: Iterable<CourseMeetings>,
  stored: Readonly<Partial<Record<CourseCode, CourseColor>>>,
): Record<CourseCode, PaletteColor> {
  const list = [...new Map([...courses].map((c) => [c.courseCode, c]))].map(
    ([, c]) => c,
  );
  const out: Record<CourseCode, PaletteColor> = {};
  for (const { courseCode } of list) {
    const own = stored[courseCode];
    if (own) out[courseCode] = paintedColor(own);
  }
  for (const { courseCode, meetings, placed } of list) {
    if (out[courseCode] !== undefined) continue;
    out[courseCode] = nextCourseColor(
      list.flatMap((c) => {
        const color = out[c.courseCode];
        return color === undefined
          ? []
          : [{ color, meetings: c.placed ?? c.meetings }];
      }),
      meetings,
      placed ?? meetings,
    );
  }
  return out;
}

/**
 * The color a course would get if added to the schedule now, with
 * `meetings` as its add passes them: its stored color if it has one (colors
 * are per course, the same on every schedule), else `nextCourseColor` after
 * the schedule's courses. What its dot and ghosts show. A course already on
 * the schedule gets the color it paints with.
 */
export function colorForNewCourse(
  courseCode: CourseCode,
  meetings: readonly Meeting[],
  schedule: readonly CourseMeetings[],
  stored: Readonly<Partial<Record<CourseCode, CourseColor>>>,
): PaletteColor {
  const color = courseColors([...schedule, { courseCode, meetings }], stored)[
    courseCode
  ];
  return color ?? nextCourseColor([], meetings);
}
