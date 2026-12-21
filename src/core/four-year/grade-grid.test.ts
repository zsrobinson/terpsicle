import { describe, expect, it } from "vitest";
import { GRADES } from "../schema/transcript";
import { gradeCountsInGpa } from "./gpa";
import {
  GRADE_GRID,
  GRADE_MARKS,
  gradeMeaning,
  gradeStep,
  gradeTyped,
} from "./grade-grid";

describe("the grade picker's grid", () => {
  it("holds every grade once, those without grade points apart", () => {
    expect([...GRADE_GRID].sort()).toEqual([...GRADES].sort());
    expect(GRADES.filter((g) => !gradeCountsInGpa(g))).toEqual([
      ...GRADE_MARKS,
    ]);
  });

  it("says what each mark means, and a letter's points", () => {
    expect(gradeMeaning("P")).toBe("Pass, no effect on GPA");
    expect(gradeMeaning("B+")).toBe("3.3 grade points");
    expect(gradeMeaning("A")).toBe("4.0 grade points");
    for (const grade of GRADES) expect(gradeMeaning(grade)).not.toBe("");
  });

  it("moves in two dimensions and stops at the edges", () => {
    expect(gradeStep("B", "ArrowLeft")).toBe("B+");
    expect(gradeStep("B", "ArrowRight")).toBe("B-");
    expect(gradeStep("B", "ArrowUp")).toBe("A");
    expect(gradeStep("B", "ArrowDown")).toBe("C");
    expect(gradeStep("A-", "ArrowRight")).toBe("B+");
    expect(gradeStep("A+", "ArrowLeft")).toBe("A+");
    expect(gradeStep("A", "ArrowUp")).toBe("A");
    expect(gradeStep("I", "ArrowDown")).toBe("I");
    expect(gradeStep("C", "Home")).toBe("A+");
    expect(gradeStep("C", "End")).toBe("AUD");
  });

  it("keeps its place across rows of different lengths", () => {
    expect(gradeStep("D+", "ArrowDown")).toBe("F");
    expect(gradeStep("D", "ArrowDown")).toBe("F");
    expect(gradeStep("D-", "ArrowDown")).toBe("XF");
    expect(gradeStep("F", "ArrowUp")).toBe("D");
    expect(gradeStep("F", "ArrowDown")).toBe("I");
    expect(gradeStep("XF", "ArrowDown")).toBe("AUD");
    expect(gradeStep("P", "ArrowUp")).toBe("F");
    expect(gradeStep("NG", "ArrowUp")).toBe("XF");
  });

  it("goes to a typed letter, then to its + or -", () => {
    expect(gradeTyped("A+", "b")).toBe("B");
    expect(gradeTyped("B", "+")).toBe("B+");
    expect(gradeTyped("B+", "-")).toBe("B-");
    expect(gradeTyped("B", "a")).toBe("A");
    expect(gradeTyped("F", "+")).toBeNull();
    expect(gradeTyped("F", "x")).toBe("XF");
    expect(gradeTyped("F", "n")).toBe("NG");
    expect(gradeTyped("F", "q")).toBeNull();
    expect(gradeTyped("F", "Enter")).toBeNull();
  });

  it("goes to the grade that is the letter, from any other", () => {
    const letters = GRADE_GRID.filter((g) => g.length === 1);
    expect(letters).toHaveLength(8);
    for (const from of GRADE_GRID)
      for (const letter of letters)
        expect(gradeTyped(from, letter.toLowerCase())).toBe(letter);
  });

  it("goes to a longer mark by the letter that's only its own", () => {
    expect(gradeTyped("A", "u")).toBe("AUD");
    expect(gradeTyped("XF", "x")).toBe("XF");
    expect(gradeTyped("NG", "g")).toBe("NG");
  });
});
