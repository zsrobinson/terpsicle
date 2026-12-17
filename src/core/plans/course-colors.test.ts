import { describe, expect, it } from "vitest";
import {
  aMeeting,
  aPlan,
  aPlanCourse,
  aSectionSnapshot,
  demoCourseColors,
  demoPlans,
} from "~/fixtures";
import {
  colorForNewCourse,
  courseColors,
  freezeCourseColors,
  meetNextTo,
  paintedColor,
  planCourseColors,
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

// Review r12, the owner's rule: "a new course takes an unused hue while one
// exists; once all are used, never a hue that touches it on the grid." A
// new schedule after the demo, eight courses added in the reviewer's
// order: CMSC131, CMSC351 and ECON200 already had colors from the demo's
// schedules, kept them, and ECON200 landed blue beside CMSC131's blue on
// Tuesday and Thursday at 9:30 while amber was never used.
describe("a new schedule takes unused hues first, then never a neighbour's", () => {
  const day = (days: Day[], start: number, end: number) =>
    aMeeting({ days, start, end });
  // Each course's placed section, then every section its ghosts show
  // (the mock catalog's where it has the course, else by hand).
  const courses: [string, Meeting[], Meeting[]][] = [
    [
      "CMSC131",
      [mwf(780, 830), tuth(570, 620)],
      [
        mwf(780, 830),
        tuth(570, 620),
        tuth(750, 800),
        day(["M", "W"], 840, 915),
      ],
    ],
    [
      "MATH140",
      [mwf(660, 710), tuth(660, 710)],
      [mwf(660, 710), tuth(660, 710)],
    ],
    [
      "ENGL101",
      [mwf(540, 590)],
      [mwf(480, 530), mwf(540, 590), tuth(570, 645)],
    ],
    ["COMM107", [tuth(480, 555)], [tuth(480, 555), mwf(540, 590)]],
    ["PSYC100", [mwf(600, 650)], [mwf(600, 650), tuth(660, 735)]],
    ["HIST200", [tuth(840, 890)], [tuth(840, 890), mwf(720, 770)]],
    // Tuesday and Thursday at 9:30, beside CMSC131's lecture.
    ["ECON200", [tuth(570, 645)], [tuth(570, 645), tuth(840, 915)]],
    ["CMSC351", [mwf(600, 650)], [mwf(600, 650), mwf(840, 890), mwf(660, 710)]],
  ];
  const fresh = aPlan({ id: "plan_new", courses: [] });
  // The demo's schedules, as the app loads them: every course they hold
  // has a stored color (the archived term's CMSC131 among them).
  const demoState: PlansState = {
    plans: [...demoPlans],
    blocks: [],
    colors: freezeCourseColors(
      demoPlans,
      Object.fromEntries(demoCourseColors.map((c) => [c.courseCode, c.color])),
    ),
  };
  const start: PlansState = {
    ...demoState,
    plans: [...demoState.plans, fresh],
  };

  /** What `planId` paints each of its courses with. */
  function paintOf(s: PlansState, planId: string) {
    const p = s.plans.find((x) => x.id === planId);
    if (!p) return {};
    const all = planCourseColors(p, s.colors);
    return Object.fromEntries(
      p.courses.map((c) => [c.courseCode, all[c.courseCode]]),
    );
  }

  function build(from: PlansState = start) {
    let s = from;
    const steps: {
      code: string;
      shown: string;
      before: Record<string, unknown>;
      free: boolean;
    }[] = [];
    for (const [code, section, all] of courses) {
      const p = s.plans.find((x) => x.id === fresh.id);
      const before = paintOf(s, fresh.id);
      const used = new Set(
        Object.values(before).map((c) => paintedColor(c as never)),
      );
      const shown = colorForNewCourse(
        code,
        all,
        (p?.courses ?? []).map(planCourseMeetings),
        planCourseColors(p ?? fresh, s.colors),
      );
      s = plansReducer(s, {
        type: "course/add",
        planId: fresh.id,
        courseCode: code,
        section: {
          code: "0101",
          snapshot: aSectionSnapshot({ meetings: section }),
        },
        now: T,
        meetings: all,
      });
      steps.push({ code, shown, before, free: used.size < 6 });
    }
    return { s, steps };
  }

  it("starts from codes the demo already colored", () => {
    for (const code of ["CMSC131", "CMSC351", "ECON200"])
      expect(start.colors[code], code).toBeDefined();
  });

  it("gives each course an unused hue while one is free", () => {
    const { s, steps } = build();
    const painted = paintOf(s, fresh.id);
    for (const { code, before, free } of steps) {
      if (!free) continue;
      expect(
        Object.values(before).map((c) => paintedColor(c as never)),
        code,
      ).not.toContain(paintedColor(painted[code] as never));
    }
    // Six courses, six hues: amber among them.
    expect(new Set(steps.slice(0, 6).map((x) => painted[x.code])).size).toBe(6);
  });

  it("gives an unused hue even where the course is colored elsewhere", () => {
    // The reviewer's other schedules had CMSC131, ECON200 and CMSC351 all
    // blue; the new one came out blue three times, amber never used.
    const { s, steps } = build({
      ...start,
      colors: {
        ...start.colors,
        CMSC131: "blue",
        ECON200: "blue",
        CMSC351: "blue",
      },
    });
    const painted = paintOf(s, fresh.id);
    expect(new Set(steps.slice(0, 6).map((x) => painted[x.code])).size).toBe(6);
    const blues = Object.values(painted).filter((c) => c === "blue");
    expect(blues.length).toBeLessThanOrEqual(2);
    // Their global colors stay theirs on the other schedules.
    expect(s.colors.ECON200).toBe("blue");
  });

  it("never gives two courses that touch on the grid one hue", () => {
    const { s } = build();
    const p = s.plans.find((x) => x.id === fresh.id);
    const list = (p?.courses ?? []).map(planCourseMeetings);
    const painted = paintOf(s, fresh.id);
    for (const a of list)
      for (const b of list)
        if (a.courseCode < b.courseCode && meetNextTo(a.meetings, b.meetings))
          expect(
            paintedColor(painted[a.courseCode] as never),
            `${a.courseCode} beside ${b.courseCode}`,
          ).not.toBe(paintedColor(painted[b.courseCode] as never));
  });

  it("adds each course in the hue its preview showed, moving no other", () => {
    const { s, steps } = build();
    const painted = paintOf(s, fresh.id);
    for (const { code, shown } of steps)
      expect(paintedColor(painted[code] as never), code).toBe(shown);
    // Each add kept every earlier course's hue.
    let state = start;
    for (const [code, section, all] of courses) {
      const before = paintOf(state, fresh.id);
      state = plansReducer(state, {
        type: "course/add",
        planId: fresh.id,
        courseCode: code,
        section: {
          code: "0101",
          snapshot: aSectionSnapshot({ meetings: section }),
        },
        now: T,
        meetings: all,
      });
      const after = paintOf(state, fresh.id);
      for (const [c, color] of Object.entries(before))
        expect(after[c], `${c} after adding ${code}`).toBe(color);
    }
  });

  it("leaves the demo's schedules as they were", () => {
    const { s } = build();
    for (const plan of demoPlans)
      expect(paintOf(s, plan.id), plan.name).toEqual(paintOf(start, plan.id));
  });

  it("changes a hue this schedule holds on its own here only", () => {
    const { s } = build();
    const own = s.plans.find((x) => x.id === fresh.id)?.colors ?? {};
    const [code] = Object.keys(own);
    expect(code).toBeDefined();
    if (!code) return;
    const changed = plansReducer(s, {
      type: "color/set",
      courseCode: code,
      color: "orange",
      planId: fresh.id,
    });
    expect(paintOf(changed, fresh.id)[code]).toBe("orange");
    expect(changed.colors).toBe(s.colors);
  });
});

// The owner's condition on Plan.colors (review round 12): "no existing
// course on any schedule changes hue when it's written." Three schedules
// share courses; writing B's own hue for a course, by adding it beside its
// global color's wearer and then by picking a color for it, repaints
// nothing on A or C, and nothing else on B.
describe("a schedule's own hue moves no other course", () => {
  const coursesOf = (codes: [string, Meeting[]][]) =>
    codes.map(([code, meetings]) => placed(code, meetings));
  const a = aPlan({
    id: "plan_a",
    order: 0,
    courses: coursesOf([
      ["CMSC131", [mwf(600, 650)]],
      ["MATH140", [tuth(570, 645)]],
    ]),
  });
  // B already has a blue course where CMSC131 (globally blue) will go.
  const b = aPlan({
    id: "plan_b",
    order: 1,
    courses: coursesOf([["STAT400", [mwf(600, 650)]]]),
  });
  const c = aPlan({
    id: "plan_c",
    order: 2,
    courses: coursesOf([
      ["CMSC131", [mwf(780, 830)]],
      ["ENGL101", [mwf(840, 890)]],
    ]),
  });
  const start: PlansState = {
    plans: [a, b, c],
    blocks: [],
    colors: {
      CMSC131: "blue",
      MATH140: "green",
      STAT400: "blue",
      ENGL101: "amber",
    },
  };
  const paintAll = (s: PlansState) =>
    Object.fromEntries(
      s.plans.map((p) => {
        const all = planCourseColors(p, s.colors);
        return [
          p.id,
          Object.fromEntries(
            p.courses.map((x) => [x.courseCode, all[x.courseCode]]),
          ),
        ];
      }),
    );

  it("adds a course in its own hue on B, and A and C keep theirs", () => {
    const before = paintAll(start);
    const added = plansReducer(start, {
      type: "course/add",
      planId: b.id,
      courseCode: "CMSC131",
      section: {
        code: "0101",
        snapshot: aSectionSnapshot({ meetings: [mwf(600, 650)] }),
      },
      now: T,
      meetings: [mwf(600, 650)],
    });
    const after = paintAll(added);
    // B holds its own hue for CMSC131: blue is STAT400's, beside it.
    expect(
      added.plans.find((p) => p.id === b.id)?.colors?.CMSC131,
    ).toBeDefined();
    expect(after.plan_b?.CMSC131).not.toBe("blue");
    expect(after.plan_b?.STAT400).toBe(before.plan_b?.STAT400);
    expect(after.plan_a).toEqual(before.plan_a);
    expect(after.plan_c).toEqual(before.plan_c);
    expect(added.colors).toEqual(start.colors);

    // Picking another color for it on B changes B's alone.
    const picked = plansReducer(added, {
      type: "color/set",
      courseCode: "CMSC131",
      color: "pink",
      planId: b.id,
    });
    const repainted = paintAll(picked);
    expect(repainted.plan_b?.CMSC131).toBe("pink");
    expect(repainted.plan_b?.STAT400).toBe(before.plan_b?.STAT400);
    expect(repainted.plan_a).toEqual(before.plan_a);
    expect(repainted.plan_c).toEqual(before.plan_c);

    // Removing it from B drops B's hue and leaves the rest.
    const removed = plansReducer(picked, {
      type: "course/remove",
      planId: b.id,
      courseCode: "CMSC131",
      now: T,
    });
    expect(removed.plans.find((p) => p.id === b.id)?.colors).toBeUndefined();
    expect(paintAll(removed)).toEqual(before);
  });
});
