import { describe, expect, it } from "vitest";
import { compareInstructors } from "./compare";
import type { CourseInstructorRow } from "./pages";

const row = (
  name: string,
  rest: Partial<CourseInstructorRow> & { rated?: [number | null, number] } = {},
): CourseInstructorRow => {
  const { rated, ...own } = rest;
  return {
    id: name,
    name,
    teaching: false,
    planetTerp: rated ? { rating: rated[0], reviewCount: rated[1] } : null,
    terpsicle: null,
    grades: null,
    gpa: null,
    lastTermId: null,
    ...own,
  };
};
const names = (rows: readonly CourseInstructorRow[]) => rows.map((r) => r.name);

describe("compareInstructors", () => {
  it("keeps who you can register for apart from who taught it before", () => {
    const { teaching, before } = compareInstructors(
      [row("ada"), row("ben", { teaching: true })],
      "reviewed",
    );
    expect(names(teaching)).toEqual(["ben"]);
    expect(names(before)).toEqual(["ada"]);
  });

  it("leads with the most reviewed now, and the most recent before", () => {
    const { teaching, before } = compareInstructors(
      [
        row("few", { teaching: true, rated: [5, 2] }),
        row("many", { teaching: true, rated: [3, 90] }),
        row("old", { lastTermId: "201908", rated: [4, 200] }),
        row("recent", { lastTermId: "202608", rated: [4, 3] }),
      ],
      "reviewed",
    );
    expect(names(teaching)).toEqual(["many", "few"]);
    expect(names(before)).toEqual(["recent", "old"]);
  });

  it("ranks by rating, a handful of reviews after the well known", () => {
    const { before } = compareInstructors(
      [
        row("none"),
        row("one", { rated: [5, 1] }),
        row("good", { rated: [4.5, 40] }),
        row("okay", { rated: [3, 40] }),
      ],
      "rating",
    );
    expect(names(before)).toEqual(["good", "okay", "one", "none"]);
  });

  it("weighs both sources in a rating", () => {
    const { before } = compareInstructors(
      [
        row("a", { rated: [4, 10] }),
        row("b", {
          rated: [3, 10],
          terpsicle: { rating: 5, reviewCount: 90 },
        }),
      ],
      "rating",
    );
    expect(names(before)).toEqual(["b", "a"]);
  });

  it("ranks by GPA in the course, no grades last", () => {
    const { before } = compareInstructors(
      [row("none"), row("low", { gpa: 2.1 }), row("high", { gpa: 3.2 })],
      "gpa",
    );
    expect(names(before)).toEqual(["high", "low", "none"]);
  });
});
