import { describe, expect, it } from "vitest";
import { GRADES, type Grade } from "~/core/schema";
import {
  aCourseIndexEntry,
  aFourYear,
  aFourYearCreditEntry,
  aFourYearEntry,
  aFourYearWildcardEntry,
} from "~/fixtures";
import { fourYearCourses } from "./course-lookup";
import {
  formatPlanGpa,
  gpaByTerm,
  gradeCountsInGpa,
  planGpa,
  QUALITY_POINTS,
  termGpa,
} from "./gpa";
import { statusAround } from "./test-helpers";

const lookup = fourYearCourses([
  aCourseIndexEntry({ code: "CMSC131", credits: { min: 4, max: 4 } }),
  aCourseIndexEntry({ code: "CMSC132", credits: { min: 4, max: 4 } }),
  aCourseIndexEntry({ code: "CMSC351" }),
  aCourseIndexEntry({ code: "CMSC389T", credits: { min: 1, max: 3 } }),
  aCourseIndexEntry({ code: "ENGL101" }),
]);
// Fall 2026 is in progress: Spring 2026 is done, Spring 2027 planned.
const statusOf = statusAround("202608");

/** One 3-credit course in Spring 2026 with this grade. */
function oneGraded(grade: Grade) {
  return aFourYear({
    entries: [aFourYearEntry({ id: "entry_a", term: "202601" })],
    grades: { entry_a: grade },
  });
}

describe("QUALITY_POINTS", () => {
  it("gives every letter UMD's points, and XF an F's", () => {
    expect(QUALITY_POINTS).toEqual({
      "A+": 4,
      A: 4,
      "A-": 3.7,
      "B+": 3.3,
      B: 3,
      "B-": 2.7,
      "C+": 2.3,
      C: 2,
      "C-": 1.7,
      "D+": 1.3,
      D: 1,
      "D-": 0.7,
      F: 0,
      XF: 0,
    });
  });

  it("takes each letter's points as the GPA of one course", () => {
    for (const [grade, points] of Object.entries(QUALITY_POINTS)) {
      const result = planGpa(oneGraded(grade as Grade), lookup, statusOf);
      expect(result.gpa).toBeCloseTo(points, 10);
      expect(result.credits).toBe(3);
      expect(result.qualityPoints).toBeCloseTo(points * 3, 10);
    }
  });
});

describe("gradeCountsInGpa", () => {
  it("counts the letters and XF, and nothing else", () => {
    const outside = GRADES.filter((g) => !gradeCountsInGpa(g));
    expect(outside).toEqual(["P", "S", "I", "NG", "AUD"]);
  });

  it("leaves P, S, I, NG and AUD out of both points and credits", () => {
    for (const grade of ["P", "S", "I", "NG", "AUD"] as const) {
      const doc = aFourYear({
        entries: [
          aFourYearEntry({ id: "entry_a", term: "202601" }),
          aFourYearEntry({ id: "entry_b", term: "202601", code: "ENGL101" }),
        ],
        grades: { entry_a: "B", entry_b: grade },
      });
      expect(planGpa(doc, lookup, statusOf)).toEqual({
        gpa: 3,
        credits: 3,
        qualityPoints: 9,
      });
    }
  });

  it("keeps an XF's credits in the denominator", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_a", term: "202601" }),
        aFourYearEntry({ id: "entry_b", term: "202601", code: "ENGL101" }),
      ],
      grades: { entry_a: "A", entry_b: "XF" },
    });
    expect(planGpa(doc, lookup, statusOf)).toEqual({
      gpa: 2,
      credits: 6,
      qualityPoints: 12,
    });
  });
});

describe("planGpa", () => {
  it("weights by credits, variable credits included", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_131", term: "202601", code: "CMSC131" }),
        aFourYearEntry({
          id: "entry_389",
          term: "202601",
          code: "CMSC389T",
          credits: 2,
        }),
        aFourYearEntry({ id: "entry_351", term: "202608" }),
      ],
      grades: { entry_131: "A", entry_389: "C", entry_351: "B+" },
    });
    // 4 × 4.0 + 2 × 2.0 + 3 × 3.3 = 29.9 over 9 credits.
    const result = planGpa(doc, lookup, statusOf);
    expect(result.credits).toBe(9);
    expect(result.qualityPoints).toBe(29.9);
    expect(result.gpa).toBeCloseTo(29.9 / 9, 10);
    expect(formatPlanGpa(result.gpa)).toBe("3.32");
  });

  it("never counts Before UMD or credit entries, graded or not", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_ap", term: "before", code: "ENGL101" }),
        aFourYearCreditEntry({ id: "entry_chem" }),
        aFourYearWildcardEntry({ id: "entry_4xx", term: "202601" }),
        aFourYearEntry({ id: "entry_a", term: "202601" }),
      ],
      grades: { entry_ap: "A", entry_chem: "A", entry_4xx: "A", entry_a: "C" },
    });
    expect(planGpa(doc, lookup, statusOf)).toEqual({
      gpa: 2,
      credits: 3,
      qualityPoints: 6,
    });
  });

  it("counts every attempt at a repeated course", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_first", term: "202601", code: "CMSC132" }),
        aFourYearEntry({ id: "entry_again", term: "202608", code: "CMSC132" }),
      ],
      grades: { entry_first: "D", entry_again: "A" },
    });
    expect(planGpa(doc, lookup, statusOf)).toEqual({
      gpa: 2.5,
      credits: 8,
      qualityPoints: 20,
    });
  });

  it("is null with no GPA credits: nothing graded, or 0 credits", () => {
    expect(planGpa(aFourYear(), lookup, statusOf).gpa).toBeNull();
    const zero = aFourYear({
      entries: [
        aFourYearEntry({
          id: "entry_z",
          term: "202601",
          code: "CMSC389T",
          credits: 0,
        }),
      ],
      grades: { entry_z: "A" },
    });
    expect(planGpa(zero, lookup, statusOf)).toEqual({
      gpa: null,
      credits: 0,
      qualityPoints: 0,
    });
    expect(planGpa(oneGraded("P"), lookup, statusOf).gpa).toBeNull();
  });

  it("counts a planned term's what-if grade only with include all", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_done", term: "202601" }),
        aFourYearEntry({ id: "entry_now", term: "202608", code: "ENGL101" }),
        aFourYearEntry({ id: "entry_later", term: "202701", code: "CMSC131" }),
      ],
      grades: { entry_done: "A", entry_now: "B", entry_later: "C" },
    });
    expect(planGpa(doc, lookup, statusOf)).toEqual({
      gpa: 3.5,
      credits: 6,
      qualityPoints: 21,
    });
    expect(planGpa(doc, lookup, statusOf, { include: "all" })).toEqual({
      gpa: 29 / 10,
      credits: 10,
      qualityPoints: 29,
    });
  });

  it("stops at upTo for the cumulative GPA through a term", () => {
    const doc = aFourYear({
      entries: [
        aFourYearEntry({ id: "entry_done", term: "202601" }),
        aFourYearEntry({ id: "entry_now", term: "202608", code: "ENGL101" }),
      ],
      grades: { entry_done: "A", entry_now: "C" },
    });
    expect(planGpa(doc, lookup, statusOf, { upTo: "202601" }).gpa).toBe(4);
    expect(planGpa(doc, lookup, statusOf, { upTo: "202608" }).gpa).toBe(3);
  });
});

describe("termGpa and gpaByTerm", () => {
  const doc = aFourYear({
    entries: [
      aFourYearCreditEntry({ id: "entry_chem" }),
      aFourYearEntry({ id: "entry_131", term: "202601", code: "CMSC131" }),
      aFourYearEntry({ id: "entry_101", term: "202601", code: "ENGL101" }),
      aFourYearEntry({ id: "entry_351", term: "202608" }),
      aFourYearEntry({ id: "entry_132", term: "202701", code: "CMSC132" }),
    ],
    grades: { entry_131: "B", entry_101: "A-", entry_351: "S" },
  });

  it("figures one term from its own grades", () => {
    // 4 × 3.0 + 3 × 3.7 = 23.1 over 7.
    const spring = termGpa(doc, "202601", lookup);
    expect(spring.credits).toBe(7);
    expect(spring.qualityPoints).toBe(23.1);
    expect(spring.gpa).toBeCloseTo(3.3, 10);
    expect(termGpa(doc, "202608", lookup).gpa).toBeNull();
  });

  it("has every term with an entry, Before UMD aside", () => {
    const byTerm = gpaByTerm(doc, lookup);
    expect([...byTerm.keys()]).toEqual(["202601", "202608", "202701"]);
    expect(byTerm.get("202601")).toEqual(termGpa(doc, "202601", lookup));
    expect(byTerm.get("202701")?.gpa).toBeNull();
  });
});

describe("formatPlanGpa", () => {
  it("rounds to two places, and shows a dash with nothing graded", () => {
    expect(formatPlanGpa(3.846)).toBe("3.85");
    expect(formatPlanGpa(4)).toBe("4.00");
    expect(formatPlanGpa(null)).toBe("—");
  });
});
