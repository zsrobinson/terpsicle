import { GRADE_KEYS, type GradeCounts, type GradeKey } from "../schema";
import { gradeBars, gradeSummary } from "./grades";

// The grade chart's geometry: a column per grade, + and − beside their
// letter, W and other marks set apart, and where the average falls between
// the letters. Places are shares of the chart's width, so the chart is one
// shape at every size.

/** Gaps, in columns. */
const GROUP_GAP = 0.6;
const APART_GAP = 1.4;
/** "Other" is a word: its column needs the room. */
const OTHER_WIDTH = 2.4;

export type GradeColumn = {
  readonly key: GradeKey;
  /** Under the column: "A", or the + or − beside it. */
  readonly mark: string;
  readonly count: number;
  /** Of every student in the data, 0–1. */
  readonly share: number;
  /** 0–1 of the chart's width. */
  readonly left: number;
  readonly width: number;
};

export type GradeGroup = {
  readonly letter: "A" | "B" | "C" | "D" | "F" | "W" | "Other";
  readonly count: number;
  readonly share: number;
  readonly left: number;
  readonly width: number;
  /** W and Other don't count toward the average. */
  readonly apart: boolean;
  readonly columns: readonly GradeColumn[];
};

const widthOf = (letter: GradeGroup["letter"], columns: number) =>
  letter === "Other" ? OTHER_WIDTH : columns;

/** The chart's groups, left to right. */
export function gradeGroups(counts: GradeCounts): GradeGroup[] {
  const bars = gradeBars(counts);
  const gapBefore = (i: number) =>
    i === 0 ? 0 : bars[i]?.letter === "W" ? APART_GAP : GROUP_GAP;
  const total = bars.reduce(
    (sum, bar, i) =>
      sum + gapBefore(i) + widthOf(bar.letter, bar.segments.length),
    0,
  );
  let at = 0;
  return bars.map((bar, i) => {
    at += gapBefore(i);
    const start = at;
    const width = widthOf(bar.letter, bar.segments.length);
    at += width;
    const each = width / bar.segments.length;
    return {
      letter: bar.letter,
      count: bar.count,
      share: bar.share,
      left: start / total,
      width: width / total,
      apart: bar.letter === "W" || bar.letter === "Other",
      columns: bar.segments.map((s, n) => ({
        key: s.key,
        mark: s.modifier || bar.letter,
        count: s.count,
        share: s.share,
        left: (start + n * each) / total,
        width: each / total,
      })),
    };
  });
}

/** Each column's points where the average is read off; A+ and A are both 4.0, so A stands for them. */
const SCALE: readonly (readonly [GradeKey, number])[] = [
  ["A", 4],
  ["A-", 3.7],
  ["B+", 3.3],
  ["B", 3],
  ["B-", 2.7],
  ["C+", 2.3],
  ["C", 2],
  ["C-", 1.7],
  ["D+", 1.3],
  ["D", 1],
  ["D-", 0.7],
  ["F", 0],
];

/**
 * Where an average falls across the chart, 0–1: over a grade's own column
 * at its points (2.7 is over B−), between two columns in between.
 */
export function averagePlace(
  groups: readonly GradeGroup[],
  gpa: number,
): number {
  const centers = new Map(
    groups.flatMap((g) =>
      g.columns.map((c) => [c.key, c.left + c.width / 2] as const),
    ),
  );
  const center = (key: GradeKey) => centers.get(key) ?? 0;
  const next = SCALE.findIndex(([, points]) => points <= gpa);
  const below = SCALE[next === -1 ? SCALE.length - 1 : next];
  const above = SCALE[next - 1];
  if (!below) return 0;
  if (!above) return center(below[0]);
  const part = (above[1] - gpa) / (above[1] - below[1]);
  return center(above[0]) + part * (center(below[0]) - center(above[0]));
}

/** The chart's top steps, so a change of filter rarely changes the scale. */
const TOPS = [0.15, 0.2, 0.3, 0.4, 0.6, 0.8, 1] as const;

/** The share a full-height column stands for. */
export function chartTop(
  ...charts: readonly (readonly GradeGroup[])[]
): number {
  const tallest = Math.max(
    0,
    ...charts.flatMap((groups) =>
      groups.flatMap((g) => g.columns.map((c) => c.share)),
    ),
  );
  return TOPS.find((top) => top >= tallest) ?? 1;
}

/** "13", "<1" and "0": a column's percentage, without its sign. */
export function shareNumber(share: number): string {
  const p = share * 100;
  return p > 0 && p < 0.5 ? "<1" : `${Math.round(p)}`;
}

/** Everyone's average and the rest, as a table's rows. */
export function gradeTable(
  counts: GradeCounts,
): { key: GradeKey; count: number; percent: string }[] {
  const { students } = gradeSummary(counts);
  return GRADE_KEYS.map((key, i) => {
    const count = counts[i] ?? 0;
    return {
      key,
      count,
      percent: `${shareNumber(students > 0 ? count / students : 0)}%`,
    };
  });
}
