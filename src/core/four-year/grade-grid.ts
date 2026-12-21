import type { Grade } from "../schema/transcript";
import { gradeCountsInGpa, QUALITY_POINTS } from "./gpa";

// The grade picker's grid (docs/V3.md §2.5): a letter to a row and its
// modifier to a column, so A+, A and A- sit side by side; F and XF under
// D and D-; then, apart, the marks that carry no grade points. Where a key goes
// from a grade is worked out here, over the rows as they're drawn.

/** The letters, by row: +, plain, −. F has no modifiers, so it's under D. */
export const GRADE_LETTERS = [
  "A+",
  "A",
  "A-",
  "B+",
  "B",
  "B-",
  "C+",
  "C",
  "C-",
  "D+",
  "D",
  "D-",
  "F",
  "XF",
] as const satisfies readonly Grade[];

/** The marks with no grade points, in one row. */
export const GRADE_MARKS = [
  "P",
  "S",
  "I",
  "NG",
  "AUD",
] as const satisfies readonly Grade[];

/** Each row, its grades with where they stand across it, 0 to 1. */
const ROWS: readonly (readonly { grade: Grade; x: number }[])[] = [
  ...[0, 1, 2, 3].map((y) =>
    GRADE_LETTERS.slice(y * 3, y * 3 + 3).map((grade, i) => ({
      grade,
      x: (i + 0.5) / 3,
    })),
  ),
  [
    { grade: "F", x: 1.5 / 3 },
    { grade: "XF", x: 2.5 / 3 },
  ],
  GRADE_MARKS.map((grade, i) => ({
    grade,
    x: (i + 0.5) / GRADE_MARKS.length,
  })),
];

/** Every grade in the order the picker draws them. */
export const GRADE_GRID: readonly Grade[] = [...GRADE_LETTERS, ...GRADE_MARKS];

/** What a grade that isn't a plain letter means. */
const MEANINGS: Partial<Record<Grade, string>> = {
  XF: "F for academic dishonesty",
  P: "Pass, no effect on GPA",
  S: "Satisfactory, no effect on GPA",
  I: "Incomplete, no effect on GPA",
  NG: "No grade reported yet",
  AUD: "Audit, no credit",
};

/** The picker's caption: "Pass, no effect on GPA", and a letter's points, "3.3 grade points". */
export function gradeMeaning(grade: Grade): string {
  const meaning = MEANINGS[grade];
  if (meaning !== undefined) return meaning;
  return gradeCountsInGpa(grade)
    ? `${QUALITY_POINTS[grade].toFixed(1)} grade points`
    : "";
}

export type GradeKey =
  | "ArrowLeft"
  | "ArrowRight"
  | "ArrowUp"
  | "ArrowDown"
  | "Home"
  | "End";

const KEYS: ReadonlySet<string> = new Set<GradeKey>([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
]);

export function isGradeKey(key: string): key is GradeKey {
  return KEYS.has(key);
}

/**
 * Where a key goes from `from`. Left and right walk the whole grid, on from a
 * row's end to the next row; up and down go to the grade nearest under or
 * over it. It stops at the grid's edges.
 */
export function gradeStep(from: Grade, key: GradeKey): Grade {
  const at = GRADE_GRID.indexOf(from);
  if (key === "Home") return GRADE_GRID[0] ?? from;
  if (key === "End") return GRADE_GRID.at(-1) ?? from;
  if (key === "ArrowLeft") return GRADE_GRID[at - 1] ?? from;
  if (key === "ArrowRight") return GRADE_GRID[at + 1] ?? from;
  const y = ROWS.findIndex((row) => row.some((cell) => cell.grade === from));
  const x = ROWS[y]?.find((cell) => cell.grade === from)?.x ?? 0;
  const next = ROWS[key === "ArrowDown" ? y + 1 : y - 1] ?? [];
  const near = [...next].sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x));
  return near[0]?.grade ?? from;
}

/**
 * Where typing goes: a letter to the grade that is that letter ("b" to B, "f"
 * to F wherever it's typed), then "+" or "-" to that letter's own (B+); any
 * other letter to the mark it carries on ("a", "u" to AUD) or begins ("x" to
 * XF, "n" to NG). Null for a key that's no grade's.
 */
export function gradeTyped(from: Grade, key: string): Grade | null {
  if (key === "+" || key === "-") {
    const letter = from.replace(/[+-]$/, "");
    return GRADE_GRID.find((g) => g === `${letter}${key}`) ?? null;
  }
  if (!/^[a-z]$/i.test(key)) return null;
  const letter = key.toUpperCase();
  const exact = GRADE_GRID.find((g) => g === letter);
  if (exact) return exact;
  // The rest of the mark it's on already: the "g" of NG.
  if (from[1] === letter) return from;
  return (
    GRADE_GRID.find((g) => g.startsWith(`${from}${letter}`)) ??
    GRADE_GRID.find((g) => g.startsWith(letter)) ??
    null
  );
}
