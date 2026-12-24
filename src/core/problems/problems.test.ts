import { describe, expect, it } from "vitest";
import {
  aBlock,
  aCourse,
  aMeeting,
  anUntimedMeeting,
  aPlan,
  aPlanCourse,
  aSavedCourse,
  aSeatTuple,
  aSection,
} from "~/fixtures";
import { buildCatalogIndex, snapshotOf } from "../catalog/catalog-index";
import {
  type Course,
  DEFAULT_TRAVEL_SETTINGS,
  type Message,
  type MessagePart,
  type Plan,
  type PlanCourse,
  type Problem,
  ProblemSchema,
} from "../schema";
import { campusMap, EMPTY_CAMPUS } from "../travel/campus";
import { decodeRoutes, encodeRoutes } from "../travel/routes-binary";
import type { ProblemsInput } from "./detect";
import {
  countBySeverity,
  planProblems,
  planWithSection,
  sortProblems,
  withWatches,
} from "./problems";

/** A plan course placed in one of `course`'s sections, snapshotted as it is now. */
function placed(course: Course, sectionCode: string): PlanCourse {
  const section = course.sections.find((s) => s.code === sectionCode);
  if (!section) throw new Error(`${course.code} has no section ${sectionCode}`);
  return aPlanCourse({
    courseCode: course.code,
    sectionCode,
    snapshot: snapshotOf(section),
  });
}

const TERM = "202701";

const routes = decodeRoutes(
  encodeRoutes({
    buildings: ["IRB", "ESJ", "KEY"],
    // IRB–KEY is far (12 min typical); everything else is 3 min.
    distance: (_m, a, b) =>
      a + b === "IRBKEY" || a + b === "KEYIRB" ? 3000 : 700,
  }),
);

function input(
  courses: Course[],
  plan: Plan,
  extra: Partial<ProblemsInput> = {},
): ProblemsInput {
  return {
    plan,
    index: buildCatalogIndex(TERM, courses),
    blocks: [],
    travel: DEFAULT_TRAVEL_SETTINGS,
    campus: campusMap(routes, null),
    seats: null,
    ...extra,
  };
}

/** Renders a message the way the UI would, for readable assertions. */
function partWords(p: MessagePart): string {
  switch (p.kind) {
    case "text":
      return p.text;
    case "course":
      return p.courseCode;
    case "section":
      return p.sectionKey.replace("-", " ");
    case "block":
      return p.label;
    case "days":
      return p.days.join("");
    case "time":
      return String(p.minutes);
    case "duration":
      return `${p.minutes} min`;
  }
}

function words(message: Message): string {
  return message.map(partWords).join("");
}

const summary = (ps: readonly Problem[]) =>
  ps.map((p) => [p.severity, p.kind, words(p.title), p.fix?.label ?? null]);

const cmsc330 = aCourse({
  code: "CMSC330",
  sections: [
    aSection({
      code: "0101",
      meetings: [aMeeting({ start: 600, end: 650, building: "IRB" })],
    }),
  ],
});

describe("travel problems", () => {
  const cmsc351 = aCourse({
    code: "CMSC351",
    sections: [
      aSection({
        code: "0201",
        meetings: [aMeeting({ start: 655, end: 705, building: "KEY" })],
      }),
      aSection({
        code: "0301",
        meetings: [aMeeting({ start: 654, end: 704, building: "ESJ" })],
      }), // tight
      aSection({
        code: "0401",
        meetings: [aMeeting({ start: 670, end: 720, building: "ESJ" })],
      }), // fine
    ],
  });

  it("groups not-enough-time across days and offers the best switch", () => {
    const plan = aPlan({
      termId: TERM,
      courses: [placed(cmsc330, "0101"), placed(cmsc351, "0201")],
    });
    const ps = planProblems(input([cmsc330, cmsc351], plan));
    expect(summary(ps)).toEqual([
      [
        "error",
        "not-enough-time",
        "Not enough time: CMSC330 to CMSC351",
        "Switch CMSC351 to 0401",
      ],
    ]);
    const [p] = ps;
    expect(p?.id).toBe("not-enough-time:CMSC330-0101>CMSC351-0201");
    expect(p?.subjects).toEqual([
      { kind: "connection", connectionId: "M:CMSC330-0101#0>CMSC351-0201#0" },
      { kind: "section", sectionKey: "CMSC351-0201" },
      { kind: "section", sectionKey: "CMSC330-0101" },
    ]);
    expect(words(p?.detail ?? [])).toBe(
      "About 12 min walk, 5 min between · MWF",
    );
    expect(p?.fix).toEqual({
      kind: "switch",
      sectionKey: "CMSC351-0401",
      label: "Switch CMSC351 to 0401",
      change: expect.any(Array),
    });
    // The line under the button: what the switch moves.
    expect(words(p?.fix?.kind === "switch" ? p.fix.change : [])).toMatch(
      /^[MTWFuh]+ \d/,
    );
    for (const problem of ps)
      expect(ProblemSchema.safeParse(problem).success).toBe(true);
  });

  it("gives a day whose walk is longer its own line", () => {
    // The Friday discussion is across campus from the lecture's building.
    const far = decodeRoutes(
      encodeRoutes({
        buildings: ["IRB", "ESJ", "KEY"],
        distance: (_m, a, b) => ((a + b).includes("KEY") ? 5000 : 3000),
      }),
    );
    const first = aCourse({
      code: "CMSC330",
      sections: [
        aSection({
          code: "0101",
          meetings: [
            aMeeting({ days: ["M", "W"], start: 600, end: 650 }),
            aMeeting({
              days: ["F"],
              start: 600,
              end: 650,
              building: "KEY",
              kind: "discussion",
            }),
          ],
        }),
      ],
    });
    const second = aCourse({
      code: "MATH240",
      sections: [
        aSection({
          code: "0101",
          meetings: [aMeeting({ start: 660, end: 710, building: "ESJ" })],
        }),
      ],
    });
    const plan = aPlan({
      termId: TERM,
      courses: [placed(first, "0101"), placed(second, "0101")],
    });
    const ps = planProblems(
      input([first, second], plan, { campus: campusMap(far, null) }),
    );
    expect(ps.map((p) => [p.id, words(p.detail)])).toEqual([
      [
        "not-enough-time:CMSC330-0101>MATH240-0101",
        "About 12 min walk, 10 min between · MW",
      ],
      [
        "not-enough-time:F:CMSC330-0101#1>MATH240-0101#0",
        "About 19 min walk, 10 min between · F",
      ],
    ]);
    // Each opens its own day's walk.
    expect(ps.map((p) => p.subjects[0])).toEqual([
      { kind: "connection", connectionId: "M:CMSC330-0101#0>MATH240-0101#0" },
      { kind: "connection", connectionId: "F:CMSC330-0101#1>MATH240-0101#0" },
    ]);
  });

  it("warns about tight connections", () => {
    const plan = aPlan({
      termId: TERM,
      courses: [placed(cmsc330, "0101"), placed(cmsc351, "0301")],
    });
    const [p] = planProblems(input([cmsc330, cmsc351], plan));
    expect(p).toMatchObject({
      severity: "warning",
      kind: "tight-connection",
      id: "tight-connection:CMSC330-0101>CMSC351-0301",
    });
    expect(words(p?.title ?? [])).toBe("Tight connection: CMSC330 to CMSC351");
  });

  it("stays quiet until routes load", () => {
    const plan = aPlan({
      termId: TERM,
      courses: [placed(cmsc330, "0101"), placed(cmsc351, "0201")],
    });
    expect(
      planProblems(input([cmsc330, cmsc351], plan, { campus: EMPTY_CAMPUS })),
    ).toEqual([]);
  });
});

describe("overlaps", () => {
  const math = aCourse({
    code: "MATH240",
    sections: [
      aSection({
        code: "0101",
        meetings: [
          aMeeting({ start: 630, end: 680, building: "IRB" }),
          aMeeting({ days: ["Tu"], start: 600, end: 650, building: "IRB" }),
        ],
      }),
      aSection({
        code: "0201",
        meetings: [
          aMeeting({
            days: ["Tu", "Th"],
            start: 780,
            end: 855,
            building: "IRB",
          }),
        ],
      }),
    ],
  });

  it("lists an overlap calmly, with its times, and a fix", () => {
    const plan = aPlan({
      termId: TERM,
      courses: [placed(cmsc330, "0101"), placed(math, "0101")],
    });
    const ps = planProblems(input([cmsc330, math], plan));
    expect(summary(ps)).toEqual([
      [
        "warning",
        "overlap",
        "CMSC330 and MATH240 overlap",
        "Switch MATH240 to 0201",
      ],
    ]);
    expect(ps[0]?.id).toBe("overlap:CMSC330-0101,MATH240-0101");
    expect(words(ps[0]?.detail ?? [])).toBe("MWF 630–650");
  });

  it("moves you out of a full section to the last seat in one that fits, not to another full one", () => {
    const [mw, tuTh] = math.sections;
    if (!mw || !tuTh) throw new Error("no sections");
    const three = {
      ...math,
      sections: [
        mw,
        { ...tuTh, code: "0201" },
        { ...tuTh, code: "0202" },
        { ...tuTh, code: "0203" },
      ],
    };
    const plan = aPlan({
      termId: TERM,
      courses: [placed(cmsc330, "0101"), placed(three, "0101")],
    });
    const seats = (last: number) => ({
      "MATH240-0101": aSeatTuple({ open: 0, total: 30 }),
      "MATH240-0201": aSeatTuple({ open: 0, total: 30 }),
      "MATH240-0202": aSeatTuple({ open: 1, total: 30 }),
      "MATH240-0203": aSeatTuple({ open: last, total: 30 }),
    });
    const fix = (last: number) =>
      planProblems(input([cmsc330, three], plan, { seats: seats(last) })).find(
        (p) => p.kind === "overlap",
      )?.fix?.label;
    expect(fix(0)).toBe("Switch MATH240 to 0202");
    // Plenty of seats is better again.
    expect(fix(20)).toBe("Switch MATH240 to 0203");
  });

  it("lists overlaps with blocks, but not between blocks", () => {
    const plan = aPlan({ termId: TERM, courses: [placed(math, "0201")] });
    const blocks = [
      aBlock({
        termId: TERM,
        id: "block-work",
        label: "Work",
        days: ["Tu"],
        start: 800,
        end: 900,
      }),
      aBlock({
        termId: TERM,
        id: "block-gym1",
        label: "Gym",
        days: ["Tu", "Th"],
        start: 840,
        end: 960,
      }),
    ];
    const ps = planProblems(input([math], plan, { blocks }));
    expect(
      ps.map((p) => [words(p.title), words(p.detail), p.fix?.label]),
    ).toEqual([
      ["MATH240 overlaps Work", "Tu 800–855", "Switch to 0101"],
      ["MATH240 overlaps Gym", "TuTh 840–855", "Switch to 0101"],
    ]);
    expect(ps[0]?.subjects[1]).toEqual({
      kind: "block",
      blockId: "block-work",
    });
  });

  it("offers no fix when every alternative creates a new problem", () => {
    const only = aCourse({
      code: "ENGL393",
      sections: [
        aSection({
          code: "0101",
          meetings: [aMeeting({ start: 620, end: 670 })],
        }),
      ],
    });
    const plan = aPlan({
      termId: TERM,
      courses: [placed(cmsc330, "0101"), placed(only, "0101")],
    });
    expect(planProblems(input([cmsc330, only], plan))[0]?.fix).toBeNull();
  });
});

describe("section problems", () => {
  const course = aCourse({
    code: "CMSC351",
    sections: [
      aSection({ code: "0101", restriction: "Restricted to CMSC majors." }),
      aSection({
        code: "0201",
        instructors: [],
        meetings: [aMeeting({ days: ["Tu"] })],
      }),
      aSection({
        code: "0301",
        delivery: "online-async",
        meetings: [anUntimedMeeting()],
      }),
      aSection({
        code: "0401",
        meetings: [anUntimedMeeting({ online: false })],
      }),
      aSection({ code: "0501", meetings: [aMeeting({ days: ["Th"] })] }),
    ],
  });
  const plan = (code: string) =>
    aPlan({ termId: TERM, courses: [placed(course, code)] });

  it("turns a watched full section's problem into a note, Watching for a seat", () => {
    const seats = {
      "CMSC351-0101": aSeatTuple({ open: 0, total: 30, waitlist: 9 }),
    };
    const problems = planProblems(input([course], plan("0101"), { seats }));
    // Nothing watched, or another section: the same array back.
    expect(withWatches(problems, new Set())).toBe(problems);
    expect(withWatches(problems, new Set(["CMSC351-0501"]))).toBe(problems);

    const watched = withWatches(problems, new Set(["CMSC351-0101"]));
    expect(summary(watched)).toEqual([
      ["warning", "restricted", "CMSC351 0101 is restricted", "Switch to 0501"],
      [
        "info",
        "watching",
        "Watching for a seat in CMSC351 0101",
        "Watch for a seat",
      ],
    ]);
    const note = watched.find((p) => p.kind === "watching");
    expect(words(note?.detail ?? [])).toBe(
      "It's full. 9 waitlisted. We'll let you know when a seat opens.",
    );
    // The watch stays its fix, so it can be stopped from there.
    expect(note?.fix).toEqual(problems[0]?.fix);
    expect(ProblemSchema.safeParse(note).success).toBe(true);
    expect(countBySeverity(watched)).toEqual({ error: 0, warning: 1, info: 1 });
  });

  it("warns about full and low sections, with seat words", () => {
    const seats = {
      "CMSC351-0101": aSeatTuple({ open: 0, total: 30, waitlist: 9 }),
      "CMSC351-0501": aSeatTuple({ open: 20, total: 30 }),
    };
    const full = planProblems(input([course], plan("0101"), { seats }));
    expect(summary(full)).toEqual([
      // Full sections stay addable: the fix watches for a seat.
      ["warning", "full", "CMSC351 0101 is full", "Watch for a seat"],
      ["warning", "restricted", "CMSC351 0101 is restricted", "Switch to 0501"],
    ]);
    expect(words(full[0]?.detail ?? [])).toBe("9 waitlisted.");
    expect(full[0]?.fix).toEqual({
      kind: "watch",
      sectionKey: "CMSC351-0101",
      label: "Watch for a seat",
    });
    const low = planProblems(
      input([course], plan("0101"), {
        seats: { "CMSC351-0101": aSeatTuple({ open: 1, total: 30 }) },
      }),
    );
    expect(words(low[0]?.title ?? [])).toBe("CMSC351 0101 has 1 seat left");
    const empty = planProblems(
      input([course], plan("0101"), {
        seats: { "CMSC351-0101": aSeatTuple({ open: 0, total: 30 }) },
      }),
    );
    expect(words(empty[0]?.detail ?? [])).toBe("Nobody's on the waitlist yet.");
    const noList = planProblems(
      input([course], plan("0101"), {
        seats: { "CMSC351-0101": aSeatTuple({ open: 0, waitlist: null }) },
      }),
    );
    expect(words(noList[0]?.detail ?? [])).toBe(
      "Testudo doesn't show a waitlist for it.",
    );
  });

  it("doesn't count full or low sections in an archived term, whose seats never change", () => {
    for (const seat of [
      aSeatTuple({ open: 0, total: 30, waitlist: 9 }),
      aSeatTuple({ open: 1, total: 30 }),
    ]) {
      const seats = { "CMSC351-0101": seat };
      const kinds = (seatsFrozen: boolean) =>
        planProblems(input([course], plan("0101"), { seats, seatsFrozen })).map(
          (p) => p.kind,
        );
      const frozen = kinds(true);
      expect(frozen).not.toContain("full");
      expect(frozen).not.toContain("few-seats");
      // Nothing else is lost with them.
      expect(kinds(false)).toHaveLength(frozen.length + 1);
    }
  });

  it("doesn't count a registered section as full, low or restricted", () => {
    const registered = aPlan({
      termId: TERM,
      courses: [placed(course, "0101")],
      registered: ["CMSC351-0101"],
    });
    for (const seat of [
      aSeatTuple({ open: 0, total: 30, waitlist: 9 }),
      aSeatTuple({ open: 1, total: 30 }),
    ])
      expect(
        summary(
          planProblems(
            input([course], registered, {
              seats: { "CMSC351-0101": seat },
            }),
          ),
        ),
      ).toEqual([]);
    // A key for a section the plan doesn't have changes nothing.
    const stale = aPlan({
      termId: TERM,
      courses: [placed(course, "0101")],
      registered: ["CMSC351-0501"],
    });
    expect(
      summary(
        planProblems(
          input([course], stale, {
            seats: { "CMSC351-0101": aSeatTuple({ open: 0, total: 30 }) },
          }),
        ),
      ).map(([, kind]) => kind),
    ).toEqual(["full", "restricted"]);
  });

  it("never offers to switch a registered section away", () => {
    const other = aCourse({
      code: "ENGL393",
      sections: [
        aSection({ code: "0101", meetings: [aMeeting({ days: ["M"] })] }),
        aSection({ code: "0201", meetings: [aMeeting({ days: ["W"] })] }),
      ],
    });
    const mine = aCourse({
      code: "CMSC330",
      sections: [
        aSection({ code: "0101", meetings: [aMeeting({ days: ["M"] })] }),
        aSection({ code: "0201", meetings: [aMeeting({ days: ["F"] })] }),
      ],
    });
    const courses = [placed(mine, "0101"), placed(other, "0101")];
    const fixes = (registered: string[]) =>
      planProblems(
        input([mine, other], aPlan({ termId: TERM, courses, registered })),
      )
        .filter((p) => p.kind === "overlap")
        .map((p) => p.fix?.sectionKey ?? null);
    // Either course could move; with one registered, only the other does.
    expect(fixes([])).toHaveLength(1);
    expect(fixes(["CMSC330-0101"])).toEqual(["ENGL393-0201"]);
    expect(fixes(["ENGL393-0101"])).toEqual(["CMSC330-0201"]);
    expect(fixes(["CMSC330-0101", "ENGL393-0101"])).toEqual([null]);
  });

  it("notes TBA instructors and sections with no set times", () => {
    expect(summary(planProblems(input([course], plan("0201"))))).toEqual([
      ["info", "instructor-tba", "Instructor TBA for CMSC351 0201", null],
    ]);
    expect(summary(planProblems(input([course], plan("0301"))))).toEqual([
      [
        "info",
        "no-set-times",
        "CMSC351 0301 is online with no set times",
        null,
      ],
    ]);
    expect(
      words(planProblems(input([course], plan("0401")))[0]?.title ?? []),
    ).toBe("CMSC351 0401 has no set times");
  });

  it("ignores saved-for-later courses", () => {
    const p = aPlan({ termId: TERM, courses: [aSavedCourse("CMSC351")] });
    expect(
      planProblems(
        input([course], p, {
          seats: { "CMSC351-0101": aSeatTuple({ open: 0 }) },
        }),
      ),
    ).toEqual([]);
  });
});

describe("catalog changes", () => {
  const before = aCourse({
    code: "CMSC351",
    sections: [
      aSection({ code: "0101" }),
      aSection({ code: "0201", meetings: [aMeeting({ days: ["Tu"] })] }),
    ],
  });
  const plan = aPlan({ termId: TERM, courses: [placed(before, "0101")] });

  it("errors on a cancelled section and offers another", () => {
    const after = aCourse({
      code: "CMSC351",
      sections: [before.sections[1] ?? aSection()],
    });
    const ps = planProblems(input([after], plan));
    expect(summary(ps)).toEqual([
      ["error", "cancelled", "CMSC351 0101 was cancelled", "Switch to 0201"],
    ]);
    expect(words(ps[0]?.detail ?? [])).toBe(
      "It's no longer in the Schedule of Classes.",
    );
  });

  it("doesn't call a section cancelled while its department is loading", () => {
    expect(
      planProblems({
        ...input([], plan),
        pendingDepts: new Set(["CMSC"]),
      }),
    ).toEqual([]);
  });

  it("describes changed dates", () => {
    const after = aCourse({
      code: "CMSC351",
      sections: [
        aSection({
          code: "0101",
          dates: { start: "2027-03-22", end: "2027-05-11" },
        }),
      ],
    });
    const [p] = planProblems(input([after], plan));
    expect(p?.fix?.label).toBe("Keep new times");
    expect(words(p?.detail ?? [])).toBe(
      "Now meets Mar 22–May 11; was the whole term.",
    );
  });

  it("errors on a changed section and offers to keep the new times", () => {
    const after = aCourse({
      code: "CMSC351",
      sections: [
        aSection({
          code: "0101",
          meetings: [
            aMeeting({
              days: ["Tu", "Th"],
              start: 660,
              end: 735,
              room: "1116",
            }),
          ],
        }),
      ],
    });
    const [p] = planProblems(input([after], plan));
    expect(p).toMatchObject({
      kind: "changed",
      severity: "error",
      fix: {
        kind: "accept-change",
        sectionKey: "CMSC351-0101",
        label: "Keep new times",
      },
    });
    expect(words(p?.detail ?? [])).toBe(
      "Now TuTh 660–735 in IRB 1116; was MWF 600–650 in IRB 0324.",
    );
  });

  it("describes instructor and delivery changes", () => {
    const after = aCourse({
      code: "CMSC351",
      sections: [
        aSection({ code: "0101", instructors: [], delivery: "blended" }),
      ],
    });
    const [changed] = planProblems(input([after], plan)).filter(
      (p) => p.kind === "changed",
    );
    expect(changed?.fix?.label).toBe("Keep changes");
    expect(words(changed?.detail ?? [])).toBe(
      "Instructor is now TBA; was Ada Brandt. Now blended; was in person.",
    );
  });

  it("describes online and unlisted meetings", () => {
    const after = aCourse({
      code: "CMSC351",
      sections: [
        aSection({
          code: "0101",
          meetings: [
            aMeeting({ online: true, building: null, room: null }),
            anUntimedMeeting(),
          ],
        }),
      ],
    });
    const [p] = planProblems(input([after], plan));
    expect(words(p?.detail ?? [])).toBe(
      "Now MWF 600–650 online; no set times; was MWF 600–650 in IRB 0324.",
    );
    const bare = aPlan({
      termId: TERM,
      courses: [
        {
          ...placed(before, "0101"),
          snapshot: { ...snapshotOf(aSection()), meetings: [] },
        },
      ],
    });
    const [q] = planProblems(input([before], bare));
    expect(words(q?.detail ?? [])).toContain("was no meetings listed");
  });
});

describe("ordering and counts", () => {
  it("sorts by severity, stably", () => {
    const ps = [
      { severity: "info" as const, n: 1 },
      { severity: "error" as const, n: 2 },
      { severity: "warning" as const, n: 3 },
      { severity: "error" as const, n: 4 },
    ];
    expect(sortProblems(ps).map((p) => p.n)).toEqual([2, 4, 3, 1]);
  });

  it("counts by severity", () => {
    const course = aCourse({
      sections: [
        aSection({ instructors: [], restriction: "Restricted to majors." }),
      ],
    });
    const plan = aPlan({ termId: TERM, courses: [placed(course, "0101")] });
    expect(countBySeverity(planProblems(input([course], plan)))).toEqual({
      error: 0,
      warning: 1,
      info: 1,
    });
  });

  it("switches a plan's section with a fresh snapshot", () => {
    const course = aCourse({
      sections: [
        aSection({ code: "0101" }),
        aSection({ code: "0201", instructors: ["A B"] }),
      ],
    });
    const plan = aPlan({
      termId: TERM,
      courses: [placed(course, "0101"), aSavedCourse("CMSC330")],
    });
    // biome-ignore lint/style/noNonNullAssertion: built with two sections
    const next = planWithSection(plan, "CMSC351", course.sections[1]!);
    expect(next.courses[0]).toEqual(placed(course, "0201"));
    expect(next.courses[1]).toBe(plan.courses[1]);
  });
});
