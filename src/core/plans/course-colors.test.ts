import { describe, expect, it } from "vitest";
import { aMeeting, aPlan, aPlanCourse, aSectionSnapshot } from "~/fixtures";
import {
  colorForNewCourse,
  courseColors,
  freezeCourseColors,
  meetNextTo,
  paintedColor,
  planCourseMeetings,
} from "../color";
import type { Day, Meeting, PlanCourse } from "../schema";
import { type PlanAction, type PlansState, plansReducer } from "./reducer";

// Review r10: a course gets its color when it's added and keeps it. Adding
// or removing a course never recolors another, a color change touches only
// its course, and a course's dot and ghosts show the color it then gets.

const T = "2026-12-11T12:00:00.000Z";
const mwf = (start: number, end: number): Meeting =>
  aMeeting({ days: ["M", "W", "F"], start, end });
const tuth = (start: number, end: number): Meeting =>
  aMeeting({ days: ["Tu", "Th"], start, end });
const placed = (courseCode: string, meetings: Meeting[]): PlanCourse =>
  aPlanCourse({ courseCode, snapshot: aSectionSnapshot({ meetings }) });

// The reviewer's schedule: six courses, two with a color picked and the
// rest never given one (round 9 worked theirs out on every paint).
const plan = aPlan({
  id: "plan_r10",
  courses: [
    placed("CMSC351", [mwf(660, 710)]),
    placed("CMSC330", [tuth(570, 645)]),
    placed("STAT400", [mwf(600, 650)]),
    placed("ENGL393", [tuth(570, 645)]),
    placed("ECON200", [tuth(840, 915)]),
    placed("HIST200", [aMeeting({ days: ["M", "W"], start: 780, end: 830 })]),
  ],
});
const saved = { CMSC351: "violet", ENGL393: "amber" } as const;
// As the app loads it: hydrate freezes what round 9 painted.
const loaded: PlansState = {
  plans: [plan],
  blocks: [],
  colors: freezeCourseColors([plan], saved),
};

/** What the schedule paints each course with. */
function paint(s: PlansState) {
  const p = s.plans.find((x) => x.id === plan.id);
  return courseColors((p?.courses ?? []).map(planCourseMeetings), s.colors);
}

function add(courseCode: string, meetings: Meeting[]): PlanAction {
  return {
    type: "course/add",
    planId: plan.id,
    courseCode,
    section: { code: "0101", snapshot: aSectionSnapshot({ meetings }) },
    now: T,
    meetings,
  };
}

/** The color a course's dot and ghosts show before it's added. */
function preview(s: PlansState, courseCode: string, meetings: Meeting[]) {
  const p = s.plans.find((x) => x.id === plan.id);
  return colorForNewCourse(
    courseCode,
    meetings,
    (p?.courses ?? []).map(planCourseMeetings),
    s.colors,
  );
}

// MWF 10am, beside STAT400 (same time) and CMSC351 (right after).
const psyc = [mwf(600, 650)];
// TuTh 9:30, over CMSC330 and ENGL393.
const math = [tuth(570, 645)];

describe("course colors stay put", () => {
  it("keeps the six colors the schedule showed", () => {
    expect(new Set(Object.values(paint(loaded))).size).toBe(6);
  });

  it("adds a seventh and eighth without recoloring another course", () => {
    const before = paint(loaded);
    const seventh = plansReducer(loaded, add("PSYC100", psyc));
    const eighth = plansReducer(seventh, add("MATH240", math));
    for (const [code, color] of Object.entries(before)) {
      expect(paint(seventh)[code], code).toBe(color);
      expect(paint(eighth)[code], code).toBe(color);
    }
    expect(paint(eighth).PSYC100).toBe(paint(seventh).PSYC100);
  });

  it("gives the seventh and eighth a color used least, not a neighbour's", () => {
    const seventh = plansReducer(loaded, add("PSYC100", psyc));
    const eighth = plansReducer(seventh, add("MATH240", math));
    const colors = paint(eighth);
    const courses = eighth.plans[0]?.courses ?? [];
    for (const code of ["PSYC100", "MATH240"]) {
      const at = courses.findIndex((c) => c.courseCode === code);
      const mine = courses[at];
      const earlier = courses.slice(0, at);
      const uses = (color: string) =>
        earlier.filter((c) => colors[c.courseCode] === color).length;
      const least = Math.min(
        ...["blue", "green", "amber", "violet", "pink", "orange"].map(uses),
      );
      expect(uses(colors[code] ?? ""), code).toBe(least);
      // Every color is used once before the seventh, so the tie-break
      // decides: no course beside it on the calendar wears its color.
      const beside = earlier.filter((c) =>
        meetNextTo(
          planCourseMeetings(c).meetings,
          mine?.snapshot?.meetings ?? [],
        ),
      );
      expect(beside.length, code).toBeGreaterThan(0);
      for (const c of beside)
        expect(colors[c.courseCode], `${code} beside ${c.courseCode}`).not.toBe(
          colors[code],
        );
    }
  });

  it("changes only the course whose color is changed", () => {
    const eighth = [add("PSYC100", psyc), add("MATH240", math)].reduce(
      plansReducer,
      loaded,
    );
    const before = paint(eighth);
    const changed = plansReducer(eighth, {
      type: "color/set",
      courseCode: "CMSC351",
      color: "green",
    });
    const after = paint(changed);
    expect(after.CMSC351).toBe("green");
    for (const [code, color] of Object.entries(before))
      if (code !== "CMSC351") expect(after[code], code).toBe(color);
  });

  it("shows a course's preview in the color adding it gives it", () => {
    let s = loaded;
    for (const [code, meetings] of [
      ["PSYC100", psyc],
      ["MATH240", math],
      ["AAAS100", [tuth(840, 915)]],
    ] as const) {
      const shown = preview(s, code, [...meetings]);
      s = plansReducer(s, add(code, [...meetings]));
      expect(paint(s)[code], code).toBe(shown);
      expect(paintedColor(s.colors[code] ?? "blue"), code).toBe(shown);
    }
  });

  it("frees no color when a course is removed", () => {
    const eighth = [add("PSYC100", psyc), add("MATH240", math)].reduce(
      plansReducer,
      loaded,
    );
    const before = paint(eighth);
    const removed = plansReducer(eighth, {
      type: "course/remove",
      planId: plan.id,
      courseCode: "CMSC330",
      now: T,
    });
    for (const [code, color] of Object.entries(paint(removed)))
      expect(color, code).toBe(before[code]);
  });
});

// Review r11: with six hues the seventh course repeats one, and Friday's
// PSYC100 9–9:50 went blue right above CMSC351's blue 10am (and COMM107's
// 8am violet above CMSC330's violet 9am). Every hue had some course beside
// some section of PSYC100's, so the tie fell through to the wheel.
describe("a repeated hue lands away from its own color", () => {
  const day = (days: Day[], start: number, end: number) =>
    aMeeting({ days, start, end });
  // The reviewer's Schedule A, in the order it was built, colors as it got.
  const r11 = aPlan({
    id: "plan_r11",
    courses: [
      placed("CMSC351", [mwf(600, 650)]),
      placed("MATH240", [mwf(660, 710), day(["Th"], 720, 770)]),
      placed("ENGL393", [mwf(480, 530)]),
      placed("CMSC330", [tuth(570, 645), day(["F"], 540, 590)]),
      placed("STAT400", [mwf(600, 650)]),
      placed("HIST200", [tuth(840, 890), day(["Th"], 570, 620)]),
    ],
  });
  const r11Colors = {
    CMSC351: "blue",
    MATH240: "orange",
    ENGL393: "green",
    CMSC330: "violet",
    STAT400: "amber",
    HIST200: "pink",
  } as const;
  const start: PlansState = { plans: [r11], blocks: [], colors: r11Colors };

  // PSYC100's sections as its ghosts showed them; 0101 is the one placed.
  const psyc0101 = [day(["M"], 930, 1030), day(["F"], 540, 590)];
  const psycAll = [
    ...psyc0101,
    day(["F"], 600, 650),
    day(["F"], 660, 710),
    day(["F"], 720, 770),
    day(["F"], 780, 830),
    day(["F"], 840, 890),
    day(["Tu"], 750, 850),
    day(["W"], 720, 770),
    day(["W"], 780, 830),
    day(["Tu"], 930, 1030),
  ];
  // COMM107: MWF 8am, every section in the morning.
  const comm0101 = [mwf(480, 530)];
  const commAll = [...comm0101, tuth(480, 555), mwf(540, 590)];
  const econ0101 = [tuth(570, 645)];

  function addSection(
    s: PlansState,
    courseCode: string,
    section: Meeting[],
    all: Meeting[],
  ): PlansState {
    return plansReducer(s, {
      type: "course/add",
      planId: r11.id,
      courseCode,
      section: {
        code: "0101",
        snapshot: aSectionSnapshot({ meetings: section }),
      },
      now: T,
      meetings: all,
    });
  }

  /** Courses that share `code`'s hue and meet beside it. */
  function besideSameHue(s: PlansState, code: string): string[] {
    const p = s.plans.find((x) => x.id === r11.id);
    const courses = (p?.courses ?? []).map(planCourseMeetings);
    const own = courses.find((c) => c.courseCode === code);
    const colors = courseColors(courses, s.colors);
    return courses
      .filter(
        (c) =>
          c.courseCode !== code &&
          colors[c.courseCode] === colors[code] &&
          meetNextTo(c.meetings, own?.meetings ?? []),
      )
      .map((c) => c.courseCode);
  }

  it("gives PSYC100 and COMM107 hues no back-to-back neighbour wears", () => {
    let s = addSection(start, "PSYC100", psyc0101, psycAll);
    expect(besideSameHue(s, "PSYC100")).toEqual([]);
    s = addSection(s, "ECON200", econ0101, [...econ0101, tuth(660, 735)]);
    s = addSection(s, "COMM107", comm0101, commAll);
    expect(besideSameHue(s, "COMM107")).toEqual([]);
    expect(besideSameHue(s, "ECON200")).toEqual([]);
    // Nobody else's color moved.
    for (const [code, color] of Object.entries(r11Colors))
      expect(s.colors[code]).toBe(color);
  });

  it("keeps the color the preview showed when the placed section is clear of it", () => {
    const shown = colorForNewCourse(
      "PSYC100",
      psycAll,
      r11.courses.map(planCourseMeetings),
      r11Colors,
    );
    // 0201 (Tu 3:30) sits beside nothing, so the add keeps the preview's.
    const s = addSection(start, "PSYC100", [day(["Tu"], 930, 1030)], psycAll);
    expect(s.colors.PSYC100).toBe(shown);
  });
});
