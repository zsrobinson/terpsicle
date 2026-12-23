import { describe, expect, it } from "vitest";
import { aFourYear, aFourYearEntry } from "~/fixtures/builders";
import { gradesShown, semesterCounts } from "./loading-shape";
import { statusResolver } from "./status";

const entry = (id: string, term: string) => aFourYearEntry({ id, term });
/** Fall 2026 is under way. */
const statusOf = statusResolver("2026-10-01", []);

describe("semesterCounts", () => {
  it("counts Before UMD, then each fall and spring in order", () => {
    const doc = aFourYear({
      firstTermId: "202608",
      entries: [
        entry("a", "before"),
        entry("b", "before"),
        entry("c", "202608"),
        entry("d", "202701"),
        entry("e", "202701"),
      ],
    });
    expect(semesterCounts(doc, statusOf)).toEqual({
      before: 2,
      courses: [1, 2, 0, 0, 0, 0, 0, 0],
      grades: [1, 0, 0, 0, 0, 0, 0, 0],
    });
  });

  it("counts the line about a semester's schedule as one more row", () => {
    const doc = aFourYear({
      firstTermId: "202608",
      entries: [entry("a", "202608"), entry("b", "202701")],
    });
    expect(
      semesterCounts(doc, statusOf, new Set(["202701"])).courses.slice(0, 3),
    ).toEqual([1, 2, 0]);
  });

  it("stops at a year that isn't a fall and a spring", () => {
    const winter = aFourYear({
      firstTermId: "202608",
      entries: [entry("a", "202608"), entry("b", "202712")],
    });
    expect(semesterCounts(winter, statusOf)).toEqual({
      before: 0,
      courses: [1, 0],
      grades: [1, 0],
    });
    const spring = aFourYear({ firstTermId: "202701", entries: [] });
    expect(semesterCounts(spring, statusOf).courses).toEqual([]);
  });
});

describe("gradesShown", () => {
  const doc = aFourYear({
    firstTermId: "202508",
    entries: [
      entry("a", "202508"),
      entry("b", "202601"),
      entry("c", "202608"),
      entry("d", "202701"),
      entry("e", "202708"),
    ],
    grades: { a: "B+", b: "P", e: "A" },
  });

  it("is a GPA once a letter grade is in, whatever the semester", () => {
    expect(gradesShown(doc, "202508", statusOf)).toBe(2);
    expect(gradesShown(doc, "202708", statusOf)).toBe(2);
  });

  it("is the grade column alone while a semester under way or over has none", () => {
    expect(gradesShown(doc, "202601", statusOf)).toBe(1);
    expect(gradesShown(doc, "202608", statusOf)).toBe(1);
  });

  it("is nothing for a semester to come", () => {
    expect(gradesShown(doc, "202701", statusOf)).toBe(0);
  });
});
