import { describe, expect, it } from "vitest";
import {
  aCourse,
  anUntimedMeeting,
  aSection,
  aTimedMeeting,
  fixtureTermId,
} from "~/fixtures";
import { buildCatalogIndex } from "../catalog/catalog-index";
import type { GenItem } from "../schema";
import { alwaysOverlapping, requiredCount } from "./nothing-fits";

const at = (code: string, start: number, days = ["M", "W", "F"] as const) =>
  aSection({
    code,
    meetings: [aTimedMeeting({ days: [...days], start, end: start + 50 })],
  });

// CMSC351 and MATH240 meet only at 10am MWF; STAT400 also has a 2pm section.
const index = buildCatalogIndex(fixtureTermId, [
  aCourse({ code: "CMSC351", sections: [at("0101", 600), at("0201", 600)] }),
  aCourse({ code: "MATH240", sections: [at("0101", 620)] }),
  aCourse({ code: "STAT400", sections: [at("0101", 600), at("0201", 840)] }),
  aCourse({
    code: "ENGL101",
    sections: [aSection({ meetings: [anUntimedMeeting()] })],
  }),
]);

const course = (courseCode: string, required = true): GenItem => ({
  kind: "course",
  courseCode,
  required,
});

describe("alwaysOverlapping", () => {
  it("names two required courses whose every section overlaps", () => {
    expect(
      alwaysOverlapping(
        [course("STAT400"), course("CMSC351"), course("MATH240")],
        index,
      ),
    ).toEqual(["CMSC351", "MATH240"]);
  });

  it("names none when one section of either gets clear", () => {
    expect(
      alwaysOverlapping([course("CMSC351"), course("STAT400")], index),
    ).toBeNull();
  });

  it("reads a course's sections as the form restricts them", () => {
    const only: GenItem = {
      kind: "course",
      courseCode: "STAT400",
      required: true,
      sections: ["0101"],
    };
    expect(alwaysOverlapping([course("CMSC351"), only], index)).toEqual([
      "CMSC351",
      "STAT400",
    ]);
  });

  it("leaves out optional courses, and ones with no set times", () => {
    expect(
      alwaysOverlapping([course("CMSC351"), course("MATH240", false)], index),
    ).toBeNull();
    expect(
      alwaysOverlapping([course("CMSC351"), course("ENGL101")], index),
    ).toBeNull();
  });
});

describe("requiredCount", () => {
  it("counts required courses, each pick and each required wildcard's courses", () => {
    expect(
      requiredCount([
        course("CMSC351"),
        course("MATH240", false),
        {
          kind: "pick",
          id: "g",
          count: 2,
          courses: [
            { courseCode: "ENGL101" },
            { courseCode: "STAT400" },
            { courseCode: "MATH240" },
          ],
        },
        {
          kind: "wildcard",
          wildcard: { kind: "pattern", pattern: "CMSC4XX" },
          required: true,
          count: 2,
        },
        {
          kind: "wildcard",
          wildcard: { kind: "pattern", pattern: "MATH4XX" },
          required: false,
          count: 1,
        },
      ]),
    ).toBe(5);
  });
});
