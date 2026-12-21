import { describe, expect, it } from "vitest";
import {
  aCourse,
  aGenerateRequest,
  aMeeting,
  anUntimedMeeting,
  aSection,
  fixtureTermId,
} from "~/fixtures";
import { buildCatalogIndex } from "../catalog/catalog-index";
import { DEFAULT_TRAVEL_SETTINGS, type GenItem } from "../schema";
import { formatTime } from "../time";
import { campusMap } from "../travel/campus";
import { decodeRoutes, encodeRoutes } from "../travel/routes-binary";
import {
  type ClassTime,
  chosenCourses,
  freeWeekdays,
  hasChoices,
  NO_CHOICE,
  type ResultFacts,
  resultStep,
  tellApart,
} from "./describe";
import { generatePlans } from "./generate";
import { mergeSameWeek } from "./merge";

// ENGL101 as it is in Spring 2027: the same time in several rooms, and
// hybrid sections that meet on different days at the same hour.
const engl = aCourse({
  code: "ENGL101",
  sections: [
    aSection({
      code: "0301",
      meetings: [
        aMeeting({
          days: ["M", "W", "F"],
          start: 660,
          end: 710,
          building: "TWS",
        }),
      ],
    }),
    aSection({
      code: "0302",
      meetings: [
        aMeeting({
          days: ["M", "W", "F"],
          start: 660,
          end: 710,
          building: "KEY",
        }),
      ],
    }),
    aSection({
      code: "0303",
      meetings: [
        aMeeting({
          days: ["M", "W", "F"],
          start: 660,
          end: 710,
          building: "JMZ",
        }),
      ],
    }),
    aSection({
      code: "9012",
      meetings: [
        aMeeting({ days: ["M", "W"], start: 660, end: 710, building: "TWS" }),
        anUntimedMeeting(),
      ],
    }),
  ],
});
const cmsc = aCourse({
  code: "CMSC131",
  sections: [
    aSection({
      code: "0101",
      meetings: [
        aMeeting({ days: ["Tu", "Th"], start: 540, end: 615, building: "IRB" }),
      ],
    }),
  ],
});
const psyc = aCourse({
  code: "PSYC100",
  sections: [
    aSection({
      code: "0101",
      meetings: [
        aMeeting({ days: ["Tu"], start: 780, end: 830, building: "BPS" }),
      ],
    }),
  ],
});
const socy = aCourse({
  code: "SOCY100",
  sections: [
    aSection({
      code: "0101",
      meetings: [
        aMeeting({ days: ["Th"], start: 780, end: 830, building: "ASY" }),
      ],
    }),
  ],
});
const index = buildCatalogIndex(fixtureTermId, [engl, cmsc, psyc, socy]);

// Every pair of buildings a short walk apart, so travel never rules anything out.
const BUILDINGS = ["TWS", "KEY", "JMZ", "IRB", "BPS", "ASY"];
const campus = campusMap(
  decodeRoutes(encodeRoutes({ buildings: BUILDINGS, distance: () => 200 })),
  null,
);

const items: GenItem[] = [
  { kind: "course", courseCode: "ENGL101", required: true },
  { kind: "course", courseCode: "CMSC131", required: true },
  {
    kind: "pick",
    id: "dshs",
    count: 1,
    courses: [{ courseCode: "PSYC100" }, { courseCode: "SOCY100" }],
  },
];

describe("merging results with the same week", () => {
  it("folds sections at the same times in other rooms into one result", () => {
    const { results } = generatePlans(
      aGenerateRequest({ items, travel: DEFAULT_TRAVEL_SETTINGS }),
      { index, seats: null, campus, quality: new Map() },
    );
    // Two ENGL101 weeks (MWF, or MW + online) × two DSHS choices.
    expect(results).toHaveLength(4);
    const mwf = results.find((r) => r.sections.includes("ENGL101-0301"));
    expect(mwf?.equivalents).toEqual({
      count: 3,
      byCourse: [
        { courseCode: "ENGL101", sectionCodes: ["0301", "0302", "0303"] },
      ],
    });
  });

  it("keeps the first of a group and the order", () => {
    const plan = (sections: string[]) => ({
      id: sections.join(","),
      sections,
      skipped: [],
      filled: [],
      score: 1,
      breakdown: {
        compact: 1,
        "fewer-days": 1,
        "later-starts": 1,
        "best-rated": 1,
        "higher-gpa": 1,
        "safest-seats": 1,
      },
      stats: {
        credits: 3,
        daysOnCampus: 3,
        firstClass: 660,
        lastClass: 710,
        avgRating: null,
        avgGpa: null,
        fewestOpenSeats: null,
      },
      equivalents: { count: 1, byCourse: [] },
    });
    const merged = mergeSameWeek(
      [plan(["ENGL101-0302"]), plan(["ENGL101-9012"]), plan(["ENGL101-0303"])],
      index,
    );
    expect(merged.map((r) => r.id)).toEqual(["ENGL101-0302", "ENGL101-9012"]);
    expect(merged[0]?.equivalents.count).toBe(2);
  });
});

describe("describing a result", () => {
  it("names the free weekdays", () => {
    expect(
      freeWeekdays({ sections: ["ENGL101-9012", "CMSC131-0101"] }, index),
    ).toEqual(["F"]);
  });

  it("lists the pick-N and optional courses a result includes", () => {
    expect(hasChoices(items)).toBe(true);
    expect(hasChoices(items.slice(0, 2))).toBe(false);
    expect(
      chosenCourses(
        { sections: ["ENGL101-0301", "CMSC131-0101", "SOCY100-0101"] },
        [...items, { kind: "course", courseCode: "CMSC131", required: false }],
      ),
    ).toEqual(["SOCY100", "CMSC131"]);
  });
});

describe("tellApart", () => {
  const tuth = (start: number, days: ("Tu" | "Th")[] = ["Tu", "Th"]) =>
    aMeeting({ days, start, end: start + 75 });
  const discussion = (start: number) =>
    aMeeting({ days: ["F"], start, end: start + 50, kind: "discussion" });
  const catalog = buildCatalogIndex(fixtureTermId, [
    aCourse({
      code: "ENGL101",
      sections: [
        aSection({ code: "0101", meetings: [tuth(750)] }),
        aSection({ code: "0102", meetings: [tuth(1020)] }),
        aSection({ code: "0103", meetings: [tuth(750, ["Tu"])] }),
        // The same times as 0101, the term's second half.
        aSection({
          code: "0104",
          meetings: [tuth(750)],
          dates: { start: "2027-03-22", end: "2027-05-11" },
        }),
      ],
    }),
    aCourse({
      code: "CMSC330",
      sections: [
        aSection({ code: "0101", meetings: [tuth(600), discussion(720)] }),
        aSection({ code: "0102", meetings: [tuth(600), discussion(840)] }),
        aSection({ code: "0201", meetings: [tuth(870), discussion(720)] }),
      ],
    }),
  ]);
  const result = (
    engl: string,
    cmsc: string,
    facts: Partial<ResultFacts> = {},
  ) => ({
    sections: [`ENGL101-${engl}`, `CMSC330-${cmsc}`],
    facts: {
      shape: "Fri off · 9am–3pm",
      mark: "2 hr gaps",
      courses: null,
      ...facts,
    },
  });
  const said = (t: ClassTime) =>
    [
      t.courseCode,
      t.numbered ? t.sectionCode : null,
      t.days,
      t.start === null ? "online" : formatTime(t.start),
    ]
      .filter(Boolean)
      .join(" ");
  const told = (list: ReturnType<typeof result>[]) => {
    const { shared, rows } = tellApart(list, catalog);
    return {
      shared,
      rows: rows.map((r) => [...r.classes.map((t) => said(t)), ...r.facts]),
    };
  };

  it("says the class that varies on every row with one title, the first too", () => {
    expect(told([result("0101", "0101"), result("0102", "0101")]).rows).toEqual(
      [["ENGL101 TuTh 12:30pm"], ["ENGL101 TuTh 5pm"]],
    );
  });

  it("says nothing more of a row whose title is its own", () => {
    const { rows } = told([
      result("0101", "0101"),
      result("0102", "0101", { shape: "5 days · 9am–5pm" }),
    ]);
    expect(rows).toEqual([[], []]);
  });

  it("says a second class only where two rows still read alike, each in its own words", () => {
    const { rows } = told([
      result("0101", "0101"),
      result("0102", "0101"),
      result("0101", "0102"),
      result("0103", "0101"),
    ]);
    // Only the discussion that moved, not the lecture they share.
    expect(rows).toEqual([
      ["ENGL101 TuTh 12:30pm", "CMSC330 F 12pm"],
      ["ENGL101 TuTh 5pm"],
      ["ENGL101 TuTh 12:30pm", "CMSC330 F 2pm"],
      ["ENGL101 Tu 12:30pm"],
    ]);
    expect(new Set(rows.map(String)).size).toBe(rows.length);
  });

  it("says a course once: its section's number where its lecture and discussion both move", () => {
    const { rows } = told([
      result("0101", "0101"),
      result("0101", "0102"),
      result("0101", "0201"),
    ]);
    expect(rows).toEqual([
      ["CMSC330 0101 TuTh 10am"],
      ["CMSC330 0102 TuTh 10am"],
      ["CMSC330 TuTh 2:30pm"],
    ]);
  });

  it("names the section where only its dates differ", () => {
    expect(told([result("0101", "0101"), result("0104", "0101")]).rows).toEqual(
      [["ENGL101 0101 TuTh 12:30pm"], ["ENGL101 0104 TuTh 12:30pm"]],
    );
  });

  it("says a fact every result shares over the list, and on no row", () => {
    expect(
      told([
        result("0101", "0101", { mark: "1 hr gaps", courses: ["PHIL140"] }),
        result("0102", "0101", { courses: ["PHIL140"] }),
      ]),
    ).toEqual({
      shared: ["courses"],
      rows: [
        ["ENGL101 TuTh 12:30pm", "mark"],
        ["ENGL101 TuTh 5pm", "mark"],
      ],
    });
  });

  it("lets the courses taken tell two apart, after the figure", () => {
    expect(
      told([
        result("0101", "0101", { mark: "1 hr gaps", courses: ["PHIL140"] }),
        result("0102", "0101", { courses: ["MUSC130"] }),
      ]).rows,
    ).toEqual([
      ["mark", "courses"],
      ["mark", "courses"],
    ]);
  });

  it("doesn't say again, among the courses taken, one its times have named", () => {
    const engl = (section: string, courses: string[]) =>
      result(section, "0101", { mark: "", courses });
    const { rows } = tellApart(
      [
        engl("0101", ["ENGL101"]),
        engl("0102", ["ENGL101"]),
        engl("0101", ["ENGL101", "MUSC130"]),
        engl("0102", ["ENGL101", "MUSC130"]),
        engl("0101", ["MUSC130"]),
        engl("0101", []),
      ],
      catalog,
    );
    expect(
      rows.map((r) => [...r.classes.map(said), ...r.facts, ...r.courses]),
    ).toEqual([
      ["ENGL101 TuTh 12:30pm"],
      ["ENGL101 TuTh 5pm"],
      ["ENGL101 TuTh 12:30pm", "courses", "MUSC130"],
      ["ENGL101 TuTh 5pm", "courses", "MUSC130"],
      ["courses", "MUSC130"],
      // It took none of them, which is a fact of its own.
      ["courses"],
    ]);
  });

  it("shares nothing in a list of one, and skips a fact with no words", () => {
    expect(told([result("0101", "0101", { mark: "" })])).toEqual({
      shared: [],
      rows: [[]],
    });
  });
});

describe("resultStep", () => {
  const items: GenItem[] = [
    { kind: "course", courseCode: "CMSC351", required: true },
    { kind: "course", courseCode: "ENGL393", required: false },
  ];
  const plan = (id: string, ...sections: string[]) => ({
    id,
    sections: ["CMSC351-0101", ...sections],
  });
  const results = [
    plan("a", "ENGL393-0101"),
    plan("b"),
    plan("c", "ENGL393-0201"),
  ];

  it("says where a schedule is, and what's on each side", () => {
    expect(resultStep("a", results, items, null)).toEqual({
      at: 1,
      of: 3,
      previous: null,
      next: "b",
    });
    expect(resultStep("c", results, items, null)).toEqual({
      at: 3,
      of: 3,
      previous: "b",
      next: null,
    });
    expect(resultStep("gone", results, items, null)).toBeNull();
  });

  it("steps through the list as it's filtered", () => {
    expect(resultStep("c", results, items, "ENGL393")).toEqual({
      at: 2,
      of: 2,
      previous: "a",
      next: null,
    });
    expect(resultStep("b", results, items, NO_CHOICE)?.of).toBe(1);
    // A link to one the filter leaves out: every schedule.
    expect(resultStep("b", results, items, "ENGL393")?.of).toBe(3);
  });
});
