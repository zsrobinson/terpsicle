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
import { campusMap } from "../travel/campus";
import { decodeRoutes, encodeRoutes } from "../travel/routes-binary";
import {
  chosenCourses,
  differencesFrom,
  freeWeekdays,
  hasChoices,
  movedFrom,
  type ResultFacts,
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

  it("says where a result differs from the top one", () => {
    expect(
      differencesFrom(
        { sections: ["ENGL101-9012", "CMSC131-0101", "SOCY100-0101"] },
        { sections: ["ENGL101-0301", "CMSC131-0101", "PSYC100-0101"] },
        index,
      ),
    ).toEqual([
      {
        courseCode: "ENGL101",
        sectionCode: "9012",
        days: "MW",
        onlineDays: "",
        start: 660,
      },
      {
        courseCode: "SOCY100",
        sectionCode: "0101",
        days: "Th",
        onlineDays: "",
        start: 780,
      },
    ]);
  });
});

describe("movedFrom", () => {
  const lecture = aMeeting({ days: ["Tu", "Th"], start: 600, end: 675 });
  const discussion = (start: number) =>
    aMeeting({
      days: ["F"],
      start,
      end: start + 50,
      kind: "discussion",
    });
  const course = aCourse({
    code: "CMSC330",
    sections: [
      aSection({ code: "0101", meetings: [lecture, discussion(720)] }),
      aSection({ code: "0102", meetings: [lecture, discussion(840)] }),
      aSection({ code: "0103", meetings: [discussion(720), lecture] }),
      aSection({ code: "0104", meetings: [anUntimedMeeting()] }),
    ],
  });
  const catalog = buildCatalogIndex(fixtureTermId, [course]);
  const moved = (to: string) =>
    movedFrom(
      { sections: [`CMSC330-${to}`] },
      { sections: ["CMSC330-0101"] },
      catalog,
    );

  it("says only the meetings that moved", () => {
    expect(moved("0102")).toEqual([
      {
        courseCode: "CMSC330",
        sectionCode: "0102",
        days: "F",
        onlineDays: "",
        start: 840,
      },
    ]);
  });

  it("leaves out another section at the same times, and says one gone online", () => {
    expect(moved("0103")).toEqual([]);
    expect(moved("0104")).toMatchObject([{ days: "", start: null }]);
  });
});

describe("tellApart", () => {
  const row = (patch: Partial<ResultFacts> = {}): ResultFacts => ({
    courses: "",
    shape: "No Friday · 9am to 3pm",
    mark: "2 hr of gaps",
    apart: "1 section differs",
    ...patch,
  });

  it("says what every result shares once, and leads each with what's its own", () => {
    const { shared, rows } = tellApart([
      row(),
      row({ mark: "3 hr of gaps" }),
      row({ mark: "4 hr of gaps", apart: "2 sections differ" }),
    ]);
    expect(shared).toEqual(["shape"]);
    expect(rows.map((r) => [r.lead, r.rest])).toEqual([
      ["mark", ["apart"]],
      ["mark", ["apart"]],
      ["mark", ["apart"]],
    ]);
  });

  it("leads with the courses a result took before its days, and those before its mark", () => {
    const { rows } = tellApart([
      row({ courses: "CMSC420" }),
      row({ courses: "CMSC421", mark: "3 hr of gaps" }),
      row({ courses: "CMSC421", shape: "9am to 5pm" }),
    ]);
    expect(rows.map((r) => r.lead)).toEqual(["courses", "courses", "shape"]);
  });

  it("leads with sections where an earlier result says all the same", () => {
    const { rows } = tellApart([row(), row({ shape: "9am to 5pm" }), row()]);
    expect(rows[2]).toEqual({
      lead: "sections",
      like: 0,
      rest: ["shape"],
    });
  });

  it("shares nothing in a list of one, and skips a fact with no words", () => {
    const { shared, rows } = tellApart([row({ apart: "" })]);
    expect(shared).toEqual([]);
    expect(rows).toEqual([{ lead: "shape", like: null, rest: ["mark"] }]);
  });
});
