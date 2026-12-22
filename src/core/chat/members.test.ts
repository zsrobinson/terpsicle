import { describe, expect, it } from "vitest";
import { aPlan, aPlanCourse, aSavedCourse, fixtureTermId } from "~/fixtures";
import { chatMembersFor, sectionsInPlans, takingClassesIn } from "./members";

const TERM = fixtureTermId;
const OTHER_TERM = "202608";

const planA = aPlan({
  id: "plan_a_000001",
  order: 0,
  courses: [
    aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" }),
    aSavedCourse("MUSC130"),
  ],
});
const planB = aPlan({
  id: "plan_b_000001",
  name: "Schedule B",
  order: 1,
  courses: [aPlanCourse({ courseCode: "CMSC351", sectionCode: "0201" })],
});
const fallPlan = aPlan({
  id: "plan_fall_0001",
  termId: OTHER_TERM,
  order: -5,
  courses: [aPlanCourse({ courseCode: "ENGL101", sectionCode: "0303" })],
});

describe("chatMembersFor", () => {
  it("lists the main schedule's courses, saved ones with no section", () => {
    expect(chatMembersFor(TERM, [planA, planB], {})).toEqual([
      { termId: TERM, courseCode: "CMSC351", sectionCode: "0101" },
      { termId: TERM, courseCode: "MUSC130", sectionCode: "" },
    ]);
    expect(chatMembersFor(TERM, [planA, planB], { [TERM]: planB.id })).toEqual([
      { termId: TERM, courseCode: "CMSC351", sectionCode: "0201" },
    ]);
  });

  it("is empty without a plan in the term", () => {
    expect(chatMembersFor(TERM, [fallPlan], {})).toEqual([]);
  });
});

describe("sectionsInPlans", () => {
  it("collects the course's placed sections from every plan in the term", () => {
    expect(sectionsInPlans(TERM, "CMSC351", [planB, planA, fallPlan])).toEqual([
      "0101",
      "0201",
    ]);
    expect(sectionsInPlans(TERM, "MUSC130", [planA])).toEqual([]);
    expect(sectionsInPlans(OTHER_TERM, "CMSC351", [planA])).toEqual([]);
  });
});

describe("takingClassesIn", () => {
  const empty = aPlan({ id: "plan_empty_001", termId: "202612", courses: [] });

  it("is the terms whose main schedule has a course", () => {
    const taking = takingClassesIn([planA, fallPlan, empty], {});
    expect(taking(TERM)).toBe(true);
    expect(taking(OTHER_TERM)).toBe(true);
    // A winter schedule with nothing on it isn't a winter class.
    expect(taking("202612")).toBe(false);
    expect(taking("202705")).toBe(false);
  });

  it("reads the main schedule, not a draft beside it", () => {
    const winter = aPlan({
      id: "plan_winter_01",
      termId: "202612",
      order: 1,
      courses: [aPlanCourse({ courseCode: "CMSC351", sectionCode: "0101" })],
    });
    expect(takingClassesIn([empty, winter], {})("202612")).toBe(false);
    expect(
      takingClassesIn([empty, winter], { "202612": winter.id })("202612"),
    ).toBe(true);
  });
});
