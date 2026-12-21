import { describe, expect, it } from "vitest";
import { GRADE_KEYS, type GradeCounts, type GradeKey } from "../schema";
import {
  averageClear,
  averagePlace,
  chartTop,
  gradeGroups,
  gradeTable,
  percentWords,
  wholePercents,
} from "./distribution";

const counts = (some: Partial<Record<GradeKey, number>>): GradeCounts =>
  GRADE_KEYS.map((key) => some[key] ?? 0) as unknown as GradeCounts;

const MIXED = counts({ "A+": 5, A: 20, "A-": 10, B: 30, C: 20, F: 5, W: 10 });

describe("gradeGroups", () => {
  it("puts + and − on either side of their letter, W and Other apart", () => {
    const groups = gradeGroups(MIXED);
    expect(groups.map((g) => g.letter)).toEqual([
      "A",
      "B",
      "C",
      "D",
      "F",
      "W",
      "Other",
    ]);
    expect(groups[0]?.columns.map((c) => c.key)).toEqual(["A+", "A", "A-"]);
    expect(groups[0]?.share).toBeCloseTo(0.35);
    expect(groups.filter((g) => g.apart).map((g) => g.letter)).toEqual([
      "W",
      "Other",
    ]);
  });

  it("fills the width, left to right, with nothing over anything", () => {
    const columns = gradeGroups(MIXED).flatMap((g) => g.columns);
    expect(columns[0]?.left).toBe(0);
    let end = 0;
    for (const c of columns) {
      expect(c.left).toBeGreaterThanOrEqual(end - 1e-9);
      end = c.left + c.width;
    }
    expect(end).toBeCloseTo(1);
  });

  it("is one shape whatever the counts, so a filter moves only heights", () => {
    const places = (c: GradeCounts) =>
      gradeGroups(c).flatMap((g) => g.columns.map((x) => [x.left, x.width]));
    expect(places(MIXED)).toEqual(places(counts({ F: 1 })));
  });
});

describe("averagePlace", () => {
  const groups = gradeGroups(MIXED);
  const center = (key: GradeKey) => {
    const c = groups.flatMap((g) => g.columns).find((x) => x.key === key);
    return c ? c.left + c.width / 2 : Number.NaN;
  };

  it("is over the grade the average is", () => {
    expect(averagePlace(groups, 4)).toBeCloseTo(center("A"));
    expect(averagePlace(groups, 2.7)).toBeCloseTo(center("B-"));
    expect(averagePlace(groups, 0)).toBeCloseTo(center("F"));
  });

  it("is partway between the two grades it falls between", () => {
    expect(averagePlace(groups, 2.85)).toBeCloseTo(
      (center("B") + center("B-")) / 2,
    );
  });
});

describe("chartTop", () => {
  it("steps up to the tallest column of every chart given", () => {
    const flat = gradeGroups(MIXED);
    expect(chartTop(flat)).toBe(0.3);
    expect(chartTop(flat, gradeGroups(counts({ A: 1 })))).toBe(1);
  });

  it("holds with no grades at all", () => {
    expect(chartTop(gradeGroups(counts({})))).toBeGreaterThan(0);
  });
});

describe("averageClear", () => {
  const columns = [
    { left: 0, width: 0.2, height: 0.5 },
    { left: 0.2, width: 0.2, height: 0.8 },
    { left: 0.5, width: 0.2, height: 0.3 },
  ];

  it("is the top of the column the average falls on", () => {
    expect(averageClear(columns, 0.1)).toBe(0.5);
    expect(averageClear(columns, 0.6)).toBe(0.3);
  });

  it("is the taller of two it falls between, whose numbers it would cross", () => {
    expect(averageClear(columns, 0.198)).toBe(0.8);
  });

  it("is nothing in the gap between letters", () => {
    expect(averageClear(columns, 0.45)).toBeNull();
  });
});

describe("the printed percentages", () => {
  it("give back what rounding down lost, to whoever lost most", () => {
    // 4.4, 20.4 and 9.4 are 34.2 together.
    expect(wholePercents([44, 204, 94], 1000, 34)).toEqual([5, 20, 9]);
    expect(wholePercents([1, 1, 1], 3, 100)).toEqual([34, 33, 33]);
    expect(wholePercents([0, 0], 0, 100)).toEqual([0, 0]);
  });

  it("add up: a letter's columns to its total, and the totals to 100", () => {
    const uneven = [
      MIXED,
      counts({ "A+": 44, A: 204, "A-": 94, B: 333, "C-": 1, F: 7, W: 317 }),
      counts({ "A+": 1, "B+": 1, "D-": 1, F: 1, W: 1, Other: 1, C: 1 }),
      counts({ A: 1 }),
    ];
    for (const c of uneven) {
      const groups = gradeGroups(c);
      const sum = (all: readonly { percent: number }[]) =>
        all.reduce((n, x) => n + x.percent, 0);
      expect(sum(groups)).toBe(100);
      for (const g of groups) expect(sum(g.columns), g.letter).toBe(g.percent);
    }
  });

  it("never round someone away", () => {
    expect(percentWords({ count: 3, percent: 13 })).toBe("13");
    expect(percentWords({ count: 1, percent: 0 })).toBe("<1");
    expect(percentWords({ count: 0, percent: 0 })).toBe("0");
  });

  it("are a table's rows too, one for every grade", () => {
    const rows = gradeTable(MIXED);
    expect(rows).toHaveLength(GRADE_KEYS.length);
    expect(rows.find((r) => r.key === "B")).toEqual({
      key: "B",
      count: 30,
      percent: "30%",
    });
    expect(gradeTable(counts({})).every((r) => r.percent === "0%")).toBe(true);
  });
});
