import { describe, expect, it } from "vitest";
import { aPlan, aPlanCourse, aSavedCourse, fixtureTermId } from "~/fixtures";
import { draftFor, EMPTY_DRAFT } from "./generate-drafts";

describe("draftFor", () => {
  const plan = aPlan({
    termId: fixtureTermId,
    courses: [
      aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
      aSavedCourse("MUSC130"),
    ],
  });

  it("starts an untouched form with the open plan's courses", () => {
    expect(draftFor({}, fixtureTermId, plan)).toEqual({
      ...EMPTY_DRAFT,
      items: [
        { kind: "course", courseCode: "CMSC351", required: true },
        { kind: "course", courseCode: "MUSC130", required: false },
      ],
    });
  });

  it("keeps a saved draft, even an empty one", () => {
    const built = {
      ...EMPTY_DRAFT,
      items: [
        { kind: "course" as const, courseCode: "ENGL101", required: true },
      ],
    };
    expect(draftFor({ [fixtureTermId]: built }, fixtureTermId, plan)).toBe(
      built,
    );
    expect(
      draftFor({ [fixtureTermId]: EMPTY_DRAFT }, fixtureTermId, plan),
    ).toBe(EMPTY_DRAFT);
  });

  it("is empty without a plan, or with another term's", () => {
    expect(draftFor({}, fixtureTermId)).toBe(EMPTY_DRAFT);
    expect(draftFor({}, fixtureTermId, { ...plan, termId: "202608" })).toBe(
      EMPTY_DRAFT,
    );
    expect(draftFor({}, fixtureTermId, { ...plan, courses: [] })).toBe(
      EMPTY_DRAFT,
    );
  });

  it("adds the four-year plan's semester to the plan's courses", () => {
    const dshs = { kind: "gen-ed" as const, code: "DSHS" };
    const semester = { courses: ["CMSC351", "MATH240"], placeholders: [dshs] };
    expect(draftFor({}, fixtureTermId, plan, semester).items).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "MUSC130", required: false },
      { kind: "course", courseCode: "MATH240", required: true },
      { kind: "wildcard", wildcard: dshs, required: true, count: 1 },
    ]);
    // With no plan open, the semester alone.
    expect(draftFor({}, fixtureTermId, null, semester).items).toEqual([
      { kind: "course", courseCode: "CMSC351", required: true },
      { kind: "course", courseCode: "MATH240", required: true },
      { kind: "wildcard", wildcard: dshs, required: true, count: 1 },
    ]);
    // A saved draft still wins.
    expect(
      draftFor({ [fixtureTermId]: EMPTY_DRAFT }, fixtureTermId, plan, semester),
    ).toBe(EMPTY_DRAFT);
  });
});
