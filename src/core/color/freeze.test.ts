import { describe, expect, it } from "vitest";
import { aMeeting, aPlan, aPlanCourse, aSectionSnapshot } from "~/fixtures";
import type { CourseColor, Meeting, Plan } from "../schema";
import { courseColors, planCourseMeetings } from "./color";
import { freezeCourseColors, freezeOrder } from "./freeze";

const course = (courseCode: string, meetings: Meeting[] = [aMeeting()]) =>
  aPlanCourse({ courseCode, snapshot: aSectionSnapshot({ meetings }) });

const paint = (plan: Plan, stored: Readonly<Record<string, CourseColor>>) =>
  courseColors(plan.courses.map(planCourseMeetings), stored);

// Saved before review r9: cyan and teal both paint as blue now, beside a
// blue. Round 9 moved them off it on every paint.
const retired = aPlan({
  id: "plan_retired",
  updatedAt: "2026-12-01T12:00:00.000Z",
  courses: [course("CMSC330"), course("ECON200"), course("HIST200")],
});

// Seven courses, most with no stored color (a returning student's), one
// with a retired id: round 9 worked the rest out on each paint.
const seven = aPlan({
  id: "plan_seven",
  updatedAt: "2026-12-02T12:00:00.000Z",
  courses: [
    course("CMSC351", [
      aMeeting({ days: ["M", "W", "F"], start: 660, end: 710 }),
    ]),
    course("CMSC330", [aMeeting({ days: ["Tu", "Th"], start: 570, end: 645 })]),
    course("STAT400", [
      aMeeting({ days: ["M", "W", "F"], start: 600, end: 650 }),
    ]),
    course("ENGL393", [aMeeting({ days: ["Tu", "Th"], start: 570, end: 645 })]),
    course("ECON200", [aMeeting({ days: ["Tu", "Th"], start: 840, end: 915 })]),
    course("MATH240", [aMeeting({ days: ["M", "W"], start: 780, end: 830 })]),
    course("PSYC100", [aMeeting({ days: ["F"], start: 540, end: 590 })]),
  ],
});

describe("freezeCourseColors", () => {
  it("stores what round 9 painted a schedule with retired colors", () => {
    const stored = {
      CMSC330: "cyan",
      ECON200: "blue",
      HIST200: "teal",
    } as const;
    const frozen = freezeCourseColors([retired], stored);
    // What round 9's resolver painted (src/core/color at 58cc725).
    expect(paint(retired, frozen)).toEqual({
      CMSC330: "violet",
      ECON200: "blue",
      HIST200: "green",
    });
    expect(frozen).toEqual({
      CMSC330: "violet",
      ECON200: "blue",
      HIST200: "green",
    });
  });

  it("stores what round 9 painted a seven-course schedule", () => {
    const stored = {
      CMSC351: "violet",
      ENGL393: "amber",
      MATH240: "indigo",
    } as const;
    const frozen = freezeCourseColors([seven], stored);
    expect(paint(seven, frozen)).toEqual({
      CMSC351: "violet",
      CMSC330: "blue",
      STAT400: "green",
      ENGL393: "amber",
      ECON200: "orange",
      MATH240: "pink",
      PSYC100: "amber",
    });
  });

  it("changes nothing the second time", () => {
    const stored = {
      CMSC330: "cyan",
      ECON200: "blue",
      HIST200: "teal",
      CMSC351: "violet",
    } as const;
    const once = freezeCourseColors([retired, seven], stored);
    expect(freezeCourseColors([retired, seven], once)).toBe(once);
  });

  it("leaves stored palette colors alone, and returns the same object when all are", () => {
    const stored = {
      CMSC330: "green",
      ECON200: "blue",
      HIST200: "pink",
    } as const;
    expect(freezeCourseColors([retired], stored)).toBe(stored);
  });

  it("gives a course two plans painted differently the color of the first", () => {
    // CMSC330's cyan paints blue alone; beside ECON200's blue, violet.
    const alone = aPlan({
      id: "plan_alone",
      updatedAt: "2026-12-03T12:00:00.000Z",
      courses: [course("CMSC330")],
    });
    const stored = {
      CMSC330: "cyan",
      ECON200: "blue",
      HIST200: "teal",
    } as const;
    expect(freezeCourseColors([alone, retired], stored).CMSC330).toBe("blue");
    expect(freezeCourseColors([retired, alone], stored).CMSC330).toBe("violet");
  });

  it("puts the open plans first, then main plans, then the newest", () => {
    const plans = [
      aPlan({ id: "plan_old", updatedAt: "2026-12-01T12:00:00.000Z" }),
      aPlan({ id: "plan_new", updatedAt: "2026-12-05T12:00:00.000Z" }),
      aPlan({ id: "plan_main", updatedAt: "2026-11-01T12:00:00.000Z" }),
      aPlan({ id: "plan_open", updatedAt: "2026-10-01T12:00:00.000Z" }),
    ];
    expect(
      freezeOrder(plans, new Set(["plan_open"]), new Set(["plan_main"])).map(
        (p) => p.id,
      ),
    ).toEqual(["plan_open", "plan_main", "plan_new", "plan_old"]);
  });
});
