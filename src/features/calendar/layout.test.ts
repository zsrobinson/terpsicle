import { describe, expect, it } from "vitest";
import { buildCatalogIndex } from "~/core/catalog";
import { buildFitContext } from "~/core/fit";
import {
  type Course,
  DEFAULT_TRAVEL_SETTINGS,
  sectionKey,
} from "~/core/schema";
import { EMPTY_CAMPUS } from "~/core/travel";
import {
  aBlock,
  aConnection,
  aCourse,
  anUntimedMeeting,
  aPlan,
  aPlanCourse,
  aSection,
  aSectionSnapshot,
  aTimedMeeting,
  demoBlocks,
  demoPlan,
  fixtureTermId,
  mockCourse,
  mockCourses,
  mockSeats,
} from "~/fixtures";
import {
  type Box,
  buildCalendarModel,
  type CalendarInput,
  type ClassEntry,
  clockLabel,
  codeSpan,
  foldColumn,
  foldLanes,
  ghostLabel,
  ghostLanesFor,
  ghostScrollDelta,
  laneBox,
  MIN_READABLE_LANE,
  type Pill,
  type PlacedWalk,
  packDay,
  pillsWhileComparing,
  placePills,
  planHours,
  previewChanges,
  previewOrder,
  previewWords,
  stepPreview,
  textRoom,
} from "./layout";
import { daysBetween, snapMinute } from "./new-block";

const code = (n: number) => String(n).padStart(4, "0");

/** Placed sections of `courses`, one per course, in a plan. */
function input(
  courses: readonly Course[],
  overrides: Partial<CalendarInput> = {},
): CalendarInput {
  const plan = aPlan({
    courses: courses.map((c) =>
      aPlanCourse({ courseCode: c.code, sectionCode: c.sections[0]?.code }),
    ),
  });
  return {
    plan,
    index: buildCatalogIndex(fixtureTermId, courses),
    blocks: [],
    colors: {},
    connections: [],
    ghostCourse: null,
    fit: null,
    seats: null,
    preview: null,
    ...overrides,
  };
}

describe("buildCalendarModel", () => {
  it("gives courses with no stored color distinct colors (a shared link)", () => {
    // The shared plan whose three courses once all came out pink.
    const courses = ["ENEE322", "BMGT220", "BIOE221", "ECON306"].map((c) =>
      aCourse({ code: c }),
    );
    const model = buildCalendarModel(
      input(courses, { colors: { ECON306: "green" } }),
    );
    const byCourse = new Map(
      model.columns
        .flatMap((c) => c.entries)
        .flatMap((e) => (e.kind === "class" ? [[e.courseCode, e.color]] : [])),
    );
    expect(byCourse.get("ECON306")).toBe("green");
    expect(new Set(byCourse.values()).size).toBe(4);
  });

  it("fits hours to the plan, never less than 8am–5pm, Monday to Friday", () => {
    const model = buildCalendarModel(input([aCourse()]));
    expect(model.startMinute).toBe(8 * 60);
    expect(model.endMinute).toBe(17 * 60);
    expect(model.days).toEqual(["M", "Tu", "W", "Th", "F"]);

    const late = aCourse({
      code: "ENGL101",
      sections: [
        aSection({
          meetings: [aTimedMeeting({ start: 18 * 60, end: 20 * 60 + 30 })],
        }),
      ],
    });
    expect(buildCalendarModel(input([late])).endMinute).toBe(21 * 60);
  });

  it("keeps a section's own dates on its blocks, for the tooltip", () => {
    const summer = aCourse({
      sections: [
        aSection({ dates: { start: "2026-06-01", end: "2026-07-24" } }),
      ],
    });
    const blocks = buildCalendarModel(
      input([summer, aCourse({ code: "ENGL101" })]),
    )
      .columns.flatMap((c) => c.entries)
      .filter((e) => e.kind === "class");
    expect(
      blocks.filter((b) => b.courseCode === "CMSC351").map((b) => b.dates),
    ).toContainEqual({ start: "2026-06-01", end: "2026-07-24" });
    // The whole term: nothing to say.
    expect(
      blocks.filter((b) => b.courseCode === "ENGL101").map((b) => b.dates),
    ).toEqual([null, null, null]);
  });

  it("adds Saturday only when something meets then", () => {
    const saturday = aCourse({
      sections: [aSection({ meetings: [aTimedMeeting({ days: ["Sa"] })] })],
    });
    expect(buildCalendarModel(input([saturday])).days).toEqual([
      "M",
      "Tu",
      "W",
      "Th",
      "F",
      "Sa",
    ]);
  });

  it("lists sections with no set time in the strip, not the grid", () => {
    const online = aCourse({
      code: "ENGL393",
      sections: [
        aSection({
          code: "0312",
          delivery: "online-async",
          meetings: [anUntimedMeeting()],
        }),
      ],
    });
    // An internship Testudo lists with no meetings at all.
    const internship = aCourse({
      code: "COMM288",
      sections: [aSection({ code: "0101", delivery: "f2f", meetings: [] })],
    });
    const model = buildCalendarModel(input([aCourse(), online, internship]));
    expect(model.untimed).toMatchObject([
      {
        courseCode: "ENGL393",
        sectionCode: "0312",
        delivery: "online-async",
        reason: "online",
      },
      { courseCode: "COMM288", reason: "contact-department" },
    ]);
    expect(
      model.columns
        .flatMap((c) => c.entries)
        .map((e) => e.kind === "class" && e.courseCode),
    ).not.toContain("ENGL393");
  });

  it("draws blocks and overlapping classes in lanes, with course colors", () => {
    const a = aCourse({ code: "CMSC330" });
    const b = aCourse({ code: "ENGL393" });
    const model = buildCalendarModel(
      input([a, b], {
        blocks: [aBlock({ days: ["F"], start: 780, end: 960 })],
        colors: { CMSC330: "pink" },
      }),
    );
    const monday = model.columns.find((c) => c.day === "M");
    expect(
      monday?.entries.map((e) => [
        e.kind === "class" && e.courseCode,
        e.lane,
        e.lanes,
      ]),
    ).toEqual([
      ["CMSC330", 0, 2],
      ["ENGL393", 1, 2],
    ]);
    expect(monday?.entries[0]).toMatchObject({ color: "pink" });
    const friday = model.columns.find((c) => c.day === "F");
    expect(friday?.entries.some((e) => e.kind === "block")).toBe(true);
  });

  it("shows the open course's other sections as ghosts, merging identical times", () => {
    const course = aCourse({
      sections: [
        aSection({ code: "0101" }),
        aSection({
          code: "0201",
          meetings: [aTimedMeeting({ start: 780, end: 830 })],
        }),
        aSection({
          code: "0202",
          meetings: [aTimedMeeting({ start: 780, end: 830 })],
        }),
        aSection({
          code: "0203",
          meetings: [aTimedMeeting({ start: 780, end: 830 })],
        }),
      ],
    });
    const model = buildCalendarModel(input([course], { ghostCourse: course }));
    const ghosts = model.columns.find((c) => c.day === "M")?.ghosts ?? [];
    expect(ghosts[0]?.sectionCodes).toEqual(["0201", "0202", "0203"]);
    expect(model.ghost).toMatchObject({
      courseCode: "CMSC351",
      placedCode: "0101",
    });
  });

  it("doesn't draw ghosts over the placed section's own meetings", () => {
    // MATH140-style: one lecture per instructor, a discussion per section.
    const lecture = aTimedMeeting({ days: ["M", "W", "F"], start: 600 });
    const discussion = (start: number) =>
      aTimedMeeting({
        days: ["Tu", "Th"],
        start,
        end: start + 50,
        kind: "discussion",
      });
    const course = aCourse({
      code: "MATH140",
      sections: [
        aSection({ code: "0211", meetings: [lecture, discussion(720)] }),
        aSection({ code: "0212", meetings: [lecture, discussion(780)] }),
        aSection({
          code: "0311",
          meetings: [
            aTimedMeeting({ days: ["M", "W", "F"], start: 660 }),
            discussion(720),
          ],
        }),
      ],
    });
    const base = input([course], { ghostCourse: course });
    const ghostsOn = (
      model: ReturnType<typeof buildCalendarModel>,
      day: string,
    ) =>
      (model.columns.find((c) => c.day === day)?.ghosts ?? []).map((g) => [
        g.sectionCodes[0],
        g.start,
      ]);

    const model = buildCalendarModel(base);
    // 0212 shares 0211's lecture: only its own discussion is drawn.
    expect(ghostsOn(model, "M")).toEqual([["0311", 660]]);
    // 0311's discussion is at 0211's discussion time: left out too.
    expect(ghostsOn(model, "Tu")).toEqual([["0212", 780]]);
    // Both are still there to pick.
    expect(model.ghost?.groups.map((g) => g.sections[0]?.code)).toEqual([
      "0212",
      "0311",
    ]);

    // Previewing one draws what differs: 0212's lecture is the placed
    // one (same time, same room), so it isn't drawn a second time.
    const previewed = buildCalendarModel({
      ...base,
      preview: sectionKey("MATH140", "0212"),
    });
    expect(ghostsOn(previewed, "M")).toEqual([["0311", 660]]);
    expect(ghostsOn(previewed, "Tu")).toEqual([["0212", 780]]);

    // The same time in another room is another lecture: drawn when previewed.
    const elsewhere = aCourse({
      code: "MATH140",
      sections: [
        aSection({ code: "0211", meetings: [lecture, discussion(720)] }),
        aSection({
          code: "0212",
          meetings: [{ ...lecture, room: "1120" }, discussion(780)],
        }),
      ],
    });
    const other = buildCalendarModel({
      ...input([elsewhere], { ghostCourse: elsewhere }),
      preview: sectionKey("MATH140", "0212"),
    });
    expect(ghostsOn(other, "M")).toEqual([["0212", 600]]);
  });

  it("caps ghosts at 12 in section order, and still draws a previewed one past the cap", () => {
    const course = aCourse({
      sections: Array.from({ length: 16 }, (_, i) =>
        aSection({
          code: code(101 + i),
          meetings: [
            aTimedMeeting({
              days: ["Tu"],
              start: 480 + i * 30,
              end: 505 + i * 30,
            }),
          ],
        }),
      ),
    });
    const notPlaced = {
      ...input([aCourse({ code: "MATH240" })]),
      ghostCourse: course,
    };
    const model = buildCalendarModel(notPlaced);
    const tuesday = model.columns.find((c) => c.day === "Tu")?.ghosts ?? [];
    expect(tuesday).toHaveLength(12);
    expect(tuesday.map((g) => g.sectionCodes[0])).toEqual(
      Array.from({ length: 12 }, (_, i) => code(101 + i)),
    );
    expect(model.ghost?.overflow).toBe(4);

    const previewed = buildCalendarModel({
      ...notPlaced,
      preview: sectionKey("CMSC351", "0116"),
    });
    const drawn = previewed.columns.find((c) => c.day === "Tu")?.ghosts ?? [];
    expect(drawn).toHaveLength(13);
    expect(drawn.find((g) => g.previewed)?.sectionCodes).toEqual(["0116"]);
  });

  it("labels ghosts Full and Overlaps from seats and fit", () => {
    const other = aCourse({
      code: "MATH240",
      sections: [
        aSection({ meetings: [aTimedMeeting({ start: 780, end: 830 })] }),
      ],
    });
    const course = aCourse({
      sections: [
        aSection({ code: "0101" }),
        aSection({
          code: "0201",
          meetings: [aTimedMeeting({ start: 780, end: 830 })],
        }),
        aSection({
          code: "0301",
          meetings: [aTimedMeeting({ start: 900, end: 950 })],
        }),
      ],
    });
    const base = input([course, other]);
    const fit = buildFitContext({
      plan: base.plan,
      index: base.index,
      blocks: [],
      travel: DEFAULT_TRAVEL_SETTINGS,
      campus: EMPTY_CAMPUS,
    });
    const model = buildCalendarModel({
      ...base,
      ghostCourse: course,
      fit,
      seats: { "CMSC351-0301": [0, 30, 4, 0] },
    });
    const ghosts = model.columns.find((c) => c.day === "M")?.ghosts ?? [];
    const by = Object.fromEntries(ghosts.map((g) => [g.sectionCodes[0], g]));
    // Drawn over MATH240, so it names it: the ghost hides MATH240's label.
    expect(by["0201"]).toMatchObject({
      overlaps: true,
      overlapsWith: "MATH240",
      full: false,
    });
    expect(by["0301"]).toMatchObject({
      overlaps: false,
      overlapsWith: null,
      full: true,
    });
  });

  describe("crowded ghosts", () => {
    const notPlaced = (
      course: Course,
      preview: CalendarInput["preview"] = null,
    ) =>
      buildCalendarModel({
        ...input([aCourse({ code: "MATH240" })]),
        ghostCourse: course,
        preview,
      });
    const on = (model: ReturnType<typeof buildCalendarModel>, day: string) =>
      model.columns.find((c) => c.day === day)?.ghosts ?? [];

    // Five sections: different lectures, one shared Tuesday 4pm discussion
    // (CMSC330's shape), so they don't merge as time-identical groups.
    const sharedDiscussion = aCourse({
      sections: Array.from({ length: 5 }, (_, i) =>
        aSection({
          code: code(301 + i),
          meetings: [
            aTimedMeeting({
              days: ["M"],
              start: 480 + i * 60,
              end: 530 + i * 60,
            }),
            aTimedMeeting({
              days: ["Tu"],
              start: 960,
              end: 1010,
              kind: "discussion",
            }),
          ],
        }),
      ),
    });

    it("merges ghosts at the same time that day into one, past three lanes", () => {
      const model = notPlaced(sharedDiscussion);
      expect(model.ghost?.groups).toHaveLength(5);
      const tuesday = on(model, "Tu");
      expect(tuesday).toHaveLength(1);
      expect(tuesday[0]).toMatchObject({
        sectionCodes: ["0301", "0302", "0303", "0304", "0305"],
        sameTimes: false,
        lanes: 1,
        start: 960,
        end: 1010,
      });
      // Monday's lectures don't overlap: five separate ghosts, as before.
      expect(on(model, "M").map((g) => g.sectionCodes)).toEqual([
        ["0301"],
        ["0302"],
        ["0303"],
        ["0304"],
        ["0305"],
      ]);
    });

    it("merges sooner in a phone-width column, so codes stay readable", () => {
      // Three overlapping ghosts: side by side on desktop, one on a phone.
      const three = aCourse({
        sections: Array.from({ length: 3 }, (_, i) =>
          aSection({
            code: code(301 + i),
            meetings: [
              aTimedMeeting({
                days: ["M"],
                start: 480 + i * 60,
                end: 530 + i * 60,
              }),
              aTimedMeeting({
                days: ["Tu"],
                start: 960 + i * 10,
                end: 1010 + i * 10,
                kind: "discussion",
              }),
            ],
          }),
        ),
      });
      const tuesday = on(notPlaced(three), "Tu");
      expect(tuesday).toHaveLength(3);
      expect(tuesday.map((g) => g.lanes)).toEqual([3, 3, 3]);
      expect(ghostLanesFor(194)).toBe(3); // 1440px desktop
      expect(ghostLanesFor(68)).toBe(1); // 390px phone
      expect(ghostLanesFor(0)).toBe(3); // not measured yet
      const phone = packDay([], tuesday, ghostLanesFor(68)).ghosts;
      expect(phone).toHaveLength(1);
      expect(phone[0]).toMatchObject({
        sectionCodes: ["0301", "0302", "0303"],
        lanes: 1,
      });
    });

    it("keeps the merged ghost in place while one of its sections is previewed", () => {
      const model = notPlaced(sharedDiscussion, sectionKey("CMSC351", "0303"));
      const tuesday = on(model, "Tu");
      expect(tuesday).toHaveLength(1);
      expect(tuesday[0]).toMatchObject({
        previewed: true,
        sectionKey: "CMSC351-0303",
      });
    });

    it("merges a staggered crowd into one ghost spanning it", () => {
      const staggered = aCourse({
        sections: Array.from({ length: 5 }, (_, i) =>
          aSection({
            code: code(101 + i),
            meetings: [
              aTimedMeeting({
                days: ["W"],
                start: 600 + i * 10,
                end: 675 + i * 10,
              }),
            ],
          }),
        ),
      });
      const wednesday = on(notPlaced(staggered), "W");
      expect(wednesday).toHaveLength(1);
      expect(wednesday[0]).toMatchObject({
        start: 600,
        end: 715,
        // Beside the plan's MATH240 (MWF 10am), dimmed but in view.
        lanes: 2,
      });
      expect(wednesday[0] && ghostLabel(wednesday[0], null)).toMatchObject({
        text: "0101–0105",
        count: "5 sections",
      });
    });

    it("leaves three side by side alone", () => {
      const three = aCourse({
        sections: Array.from({ length: 3 }, (_, i) =>
          aSection({
            code: code(101 + i),
            meetings: [
              aTimedMeeting({
                days: ["W"],
                start: 600 + i * 10,
                end: 675 + i * 10,
              }),
            ],
          }),
        ),
      });
      const wednesday = on(notPlaced(three), "W");
      // Four lanes: the plan's MATH240 (MWF 10am) keeps one of its own.
      expect(
        wednesday.map((g) => [g.sectionCodes, g.lanes, g.sameTimes]),
      ).toEqual([
        [["0101"], 4, true],
        [["0102"], 4, true],
        [["0103"], 4, true],
      ]);
    });
  });

  it("puts a travel pill halfway through the gap on its day", () => {
    const connection = aConnection();
    const model = buildCalendarModel(
      input([aCourse()], { connections: [connection] }),
    );
    const monday = model.columns.find((c) => c.day === "M");
    expect(monday?.pills).toEqual([
      { key: connection.id, day: "M", at: 655, connection },
    ]);
    expect(model.columns.find((c) => c.day === "Tu")?.pills).toEqual([]);
  });
});

describe("ghosts at one time", () => {
  // MATH141's shape: a lecture per instructor, and discussions that land at
  // the same Tuesday time across lectures ("0111 ×2 | 0121 ×2 | 0131").
  const lecture = (start: number) =>
    aTimedMeeting({ days: ["M", "W", "F"], start, end: start + 50 });
  const discussion = (start: number) =>
    aTimedMeeting({
      days: ["Tu", "Th"],
      start,
      end: start + 50,
      kind: "discussion",
    });
  const math141 = aCourse({
    code: "MATH141",
    sections: [
      aSection({ code: "0101", meetings: [lecture(480), discussion(600)] }),
      aSection({ code: "0111", meetings: [lecture(540), discussion(840)] }),
      aSection({ code: "0112", meetings: [lecture(540), discussion(840)] }),
      aSection({ code: "0121", meetings: [lecture(600), discussion(840)] }),
      aSection({ code: "0122", meetings: [lecture(600), discussion(840)] }),
      aSection({ code: "0131", meetings: [lecture(660), discussion(840)] }),
    ],
  });
  const base = input([math141], { ghostCourse: math141 });
  const column = (model: ReturnType<typeof buildCalendarModel>, day: string) =>
    model.columns.find((c) => c.day === day);

  it("names the clash at this time and keeps each choice's other clashes", () => {
    const atTen = aCourse({
      code: "STAT400",
      sections: [aSection({ meetings: [lecture(600)] })],
    });
    const atTwo = aCourse({
      code: "CMSC330",
      sections: [aSection({ meetings: [discussion(840)] })],
    });
    const plan = input([atTen, atTwo]);
    const model = buildCalendarModel({
      ...plan,
      ghostCourse: math141,
      fit: buildFitContext({
        ...plan,
        travel: DEFAULT_TRAVEL_SETTINGS,
        campus: EMPTY_CAMPUS,
      }),
    });
    const shared = column(model, "Tu")?.ghosts.find((g) => g.start === 840);
    expect(shared?.overlapsWith).toBe("CMSC330");
    expect(shared?.conflicts).toMatchObject({
      "0111": ["CMSC330"],
      "0121": ["STAT400", "CMSC330"],
      "0131": ["CMSC330"],
    });
    expect(
      column(model, "M")?.ghosts.find((g) => g.start === 600)?.overlapsWith,
    ).toBe("STAT400");
  });

  it("always merge into one ghost, whose popover lists each one's times", () => {
    const tuesday = column(buildCalendarModel(base), "Tu")?.ghosts ?? [];
    expect(tuesday).toHaveLength(1);
    expect(tuesday[0]).toMatchObject({
      sectionCodes: ["0111", "0112", "0121", "0122", "0131"],
      sameTimes: false,
      lanes: 1,
    });
    expect(tuesday[0]?.when).toMatchObject({
      "0111": ["MWF 9am–9:50am", "TuTh 2pm–2:50pm"],
      "0131": ["MWF 11am–11:50am", "TuTh 2pm–2:50pm"],
    });
  });

  it("keep each one's own dates, and say them of the ghost only when shared", () => {
    const early = { start: "2026-06-01", end: "2026-07-10" };
    const late = { start: "2026-07-13", end: "2026-08-21" };
    const summer = aCourse({
      code: "MATH141",
      sections: [
        aSection({ code: "0101", dates: early }),
        aSection({ code: "0201", dates: late }),
      ],
    });
    const plan = { ...input([aCourse()]), ghostCourse: summer };
    const merged = column(buildCalendarModel(plan), "M")?.ghosts ?? [];
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      sectionCodes: ["0101", "0201"],
      dates: null,
      datesOf: { "0101": early, "0201": late },
    });
    const alone = aCourse({
      code: "MATH141",
      sections: [aSection({ code: "0101", dates: early })],
    });
    expect(
      column(buildCalendarModel({ ...plan, ghostCourse: alone }), "M")
        ?.ghosts[0],
    ).toMatchObject({ dates: early });
  });

  it("name the previewed section, drawn solid in place", () => {
    const tuesday =
      column(
        buildCalendarModel({
          ...base,
          preview: sectionKey("MATH141", "0121"),
        }),
        "Tu",
      )?.ghosts ?? [];
    expect(tuesday).toHaveLength(1);
    expect(tuesday[0]).toMatchObject({
      previewed: true,
      previewCode: "0121",
      sectionKey: "MATH141-0121",
    });
    expect(tuesday[0] && ghostLabel(tuesday[0], 60)).toEqual({
      text: "0121",
      count: "+4",
      instructor: false,
    });
  });

  it("keep the plan's own section clear: ghosts over it take the next lane", () => {
    // The placed 0101 meets MWF 8am; a ghost at 8:30 overlaps it.
    const overlapping = aCourse({
      code: "MATH141",
      sections: [
        aSection({ code: "0101", meetings: [lecture(480)] }),
        aSection({ code: "0201", meetings: [lecture(510)] }),
      ],
    });
    const model = buildCalendarModel(
      input([overlapping], { ghostCourse: overlapping }),
    );
    const monday = column(model, "M");
    expect(monday?.entries).toMatchObject([
      { courseCode: "MATH141", start: 480, lane: 0, lanes: 2 },
    ]);
    expect(monday?.ghosts).toMatchObject([
      { sectionCodes: ["0201"], lane: 1, lanes: 2 },
    ]);
  });

  it("keep the plan's other classes beside them, dimmed but visible (AAST200 over ENGL101)", () => {
    // ENGL101 is in the plan at MWF 10am; the open course has a section at
    // exactly that time, and one at 10:30.
    const engl101 = aCourse({ code: "ENGL101" });
    const aast200 = aCourse({
      code: "AAST200",
      sections: [
        aSection({ code: "0101", meetings: [lecture(600)] }),
        aSection({ code: "0201", meetings: [lecture(630)] }),
      ],
    });
    const model = buildCalendarModel({
      ...input([engl101]),
      index: buildCatalogIndex(fixtureTermId, [engl101, aast200]),
      ghostCourse: aast200,
    });
    const monday = column(model, "M");
    const placed = monday?.entries.find(
      (e) => e.kind === "class" && e.courseCode === "ENGL101",
    );
    // Its own lane, first: nothing is drawn over it.
    expect(placed).toMatchObject({ lane: 0, lanes: 3 });
    expect(monday?.ghosts.map((g) => [g.sectionCodes[0], g.lane])).toEqual([
      ["0101", 1],
      ["0201", 2],
    ]);
    // With nothing to compare, the plan packs as before.
    const plain = buildCalendarModel(input([engl101]));
    expect(column(plain, "M")?.entries).toMatchObject([{ lane: 0, lanes: 1 }]);
  });

  it("keep merged ghosts merged next to a placed class (ENGL101's many sections)", () => {
    const many = aCourse({
      code: "ENGL101",
      sections: Array.from({ length: 8 }, (_, i) =>
        aSection({
          code: code(101 + i),
          meetings: [
            aTimedMeeting({
              days: ["M"],
              start: 540 + (i % 4) * 10,
              end: 590 + (i % 4) * 10,
            }),
            aTimedMeeting({
              days: ["W"],
              start: 480 + i * 60,
              end: 530 + i * 60,
            }),
          ],
        }),
      ),
    });
    const stat400 = aCourse({ code: "STAT400" });
    const model = buildCalendarModel({
      ...input([stat400]),
      index: buildCatalogIndex(fixtureTermId, [stat400, many]),
      ghostCourse: many,
    });
    const monday = column(model, "M");
    // Four staggered start times past three lanes: one merged ghost, beside
    // STAT400 (MWF 10am), which keeps its lane.
    expect(monday?.ghosts.filter((g) => !g.overlay)).toHaveLength(1);
    const stat = monday?.entries.find(
      (e) => e.kind === "class" && e.courseCode === "STAT400",
    );
    const ghost = monday?.ghosts[0];
    expect(stat?.lane).not.toBe(ghost?.lane);
    expect(stat?.lanes).toBe(2);
  });

  it("draw a preview merged into a crowded stretch at its own time, over it", () => {
    const staggered = aCourse({
      sections: Array.from({ length: 5 }, (_, i) =>
        aSection({
          code: code(101 + i),
          meetings: [
            aTimedMeeting({
              days: ["W"],
              start: 600 + i * 10,
              end: 675 + i * 10,
            }),
          ],
        }),
      ),
    });
    const model = buildCalendarModel({
      ...input([aCourse({ code: "MATH240" })]),
      ghostCourse: staggered,
      preview: sectionKey("CMSC351", "0103"),
    });
    const wednesday = column(model, "W")?.ghosts ?? [];
    const merged = wednesday.find((g) => !g.overlay);
    const overlay = wednesday.find((g) => g.overlay);
    expect(merged).toMatchObject({ start: 600, end: 715, previewed: false });
    expect(overlay).toMatchObject({
      sectionCodes: ["0103"],
      previewed: true,
      start: 620,
      end: 695,
      lane: merged?.lane,
      lanes: merged?.lanes,
    });
    // Packing again for a narrower column keeps it.
    const w = column(model, "W");
    const phone = packDay(w?.entryItems ?? [], w?.ghostItems ?? [], 1).ghosts;
    expect(phone.filter((g) => g.overlay)).toHaveLength(1);
  });
});

describe("ghost labels", () => {
  const ghosts = (...sectionCodes: string[]) => ({
    sectionCodes: sectionCodes as ClassEntry["sectionCode"][],
    previewCode: null,
  });
  const run = ghosts("0101", "0102", "0103", "0104", "0105", "0106");

  it("say the codes, and after a run how many that is", () => {
    expect(ghostLabel(run, 190)).toEqual({
      text: "0101–0106",
      count: "6 sections",
      instructor: true,
    });
    expect(ghostLabel(run, null).count).toBe("6 sections");
  });

  it("name a few without a count: the codes say it", () => {
    expect(ghostLabel(ghosts("0701", "1501"), 190)).toEqual({
      text: "0701, 1501",
      count: null,
      instructor: true,
    });
  });

  it("where that doesn't fit, the first code and how many more", () => {
    for (const width of [120, 90, 50])
      expect(ghostLabel(run, width)).toEqual({
        text: "0101",
        count: "+5",
        instructor: false,
      });
    expect(ghostLabel(ghosts("0701", "1501"), 60)).toMatchObject({
      text: "0701",
      count: "+1",
    });
    expect(ghostLabel(ghosts("0201"), 40).text).toBe("0201");
  });

  it("never claim a range that isn't one (CMSC330's Friday 10am)", () => {
    const span = (...codes: string[]) =>
      codeSpan(ghosts(...codes).sectionCodes);
    expect(span("0102", "0201", "0302")).toBe("0102, 0201, 0302");
    expect(span("0101", "0102", "0103")).toBe("0101–0103");
    // Past three, first–last keeps it short.
    expect(span("0111", "0112", "0121", "0131")).toBe("0111–0131");
    expect(span("0201")).toBe("0201");
  });
});

describe("previewWords", () => {
  it("says how a previewed schedule compares", () => {
    expect(previewWords("some", "Schedule A")).toBe(
      "Outlined classes are changes from Schedule A.",
    );
    expect(previewWords("most", "Schedule A")).toBe(
      "Most classes differ from Schedule A.",
    );
    expect(previewWords("fewer", "Schedule A")).toBe(
      "The same as Schedule A, with fewer classes.",
    );
    expect(previewWords("none", "Schedule A")).toBe(
      "The same sections as Schedule A.",
    );
    expect(previewWords("some")).toBe("Outlined classes are changes");
    expect(previewWords("fewer")).toBe("The same, with fewer classes");
  });
});

describe("previewChanges", () => {
  const keys = (...codes: string[]) =>
    codes.map((c) => sectionKey(`CMSC${c}`, "0101"));
  const open = keys("101", "102", "103", "104");

  it("outlines only what changed", () => {
    const out = previewChanges(open, keys("101", "102", "103", "999"));
    expect([...out.outlined]).toEqual(keys("999"));
    expect(out.differ).toBe("some");
  });

  it("outlines nothing when most of it changed, or none did", () => {
    const most = previewChanges(open, keys("101", "997", "998", "999"));
    expect([most.outlined.size, most.differ]).toEqual([0, "most"]);
    // Nothing on the open one: nothing to compare with.
    expect(previewChanges([], open)).toEqual({
      outlined: new Set(),
      differ: null,
    });
    const none = previewChanges(open, open);
    expect([none.outlined.size, none.differ]).toEqual([0, "none"]);
  });

  it("says when a course is only left out, outlining nothing", () => {
    for (const left of [keys("101", "102", "103"), keys("101"), []]) {
      const fewer = previewChanges(open, left);
      expect([fewer.outlined.size, fewer.differ]).toEqual([0, "fewer"]);
    }
  });
});

describe("travel pills", () => {
  const pillsOf = (model: ReturnType<typeof buildCalendarModel>) =>
    model.columns.flatMap((c) => c.pills.map((p) => p.connection.id));
  const tight = aConnection();
  const farApart = aConnection({
    id: "M:far",
    gapMinutes: 180,
    verdict: "ok",
    walkMinutes: 6,
  });

  it("show only between back-to-back classes, or when time is short", () => {
    const model = buildCalendarModel(
      input([aCourse()], { connections: [tight, farApart] }),
    );
    expect(pillsOf(model)).toEqual([tight.id]);
  });

  it("thin a cluster at one spot to the ones that matter", () => {
    // One class leading into three others ("17 min | 4 min | 15 min" on
    // real data): only the back-to-back and the tight ones stay.
    const from = tight.from;
    const cluster = [
      aConnection({ id: "Tu:a", from, gapMinutes: 15, verdict: "ok" }),
      aConnection({ id: "Tu:b", from, gapMinutes: 75, verdict: "ok" }),
      aConnection({ id: "Tu:c", from, gapMinutes: 45, verdict: "tight" }),
    ];
    const model = buildCalendarModel(
      input([aCourse()], { connections: cluster }),
    );
    expect(pillsOf(model)).toEqual(["Tu:a", "Tu:c"]);
  });

  it("show the connection open in the sidebar, whatever its gap", () => {
    const model = buildCalendarModel(
      input([aCourse()], {
        connections: [tight, farApart],
        selectedConnection: farApart.id,
      }),
    );
    expect(pillsOf(model)).toEqual([tight.id, farApart.id]);
  });

  it("hide while ghosts show, since they'd sit on ghost labels", () => {
    const course = aCourse({
      sections: [aSection(), aSection({ code: "0201" })],
    });
    const model = buildCalendarModel(
      input([course], { connections: [tight], ghostCourse: course }),
    );
    expect(pillsOf(model)).toEqual([]);
  });
});

describe("preview order", () => {
  const course = aCourse({
    sections: ["0101", "0201", "0301"].map((c, i) =>
      aSection({
        code: c,
        meetings: [aTimedMeeting({ start: 480 + i * 120, end: 530 + i * 120 })],
      }),
    ),
  });
  const model = buildCalendarModel(input([course], { ghostCourse: course }));
  const order = previewOrder(model.ghost);

  it("steps through every section in section order, the placed one included", () => {
    expect(order).toEqual(["CMSC351-0101", "CMSC351-0201", "CMSC351-0301"]);
    expect(stepPreview(order, "CMSC351-0101", 1)).toBe("CMSC351-0201");
    expect(stepPreview(order, "CMSC351-0301", 1)).toBe("CMSC351-0101");
    expect(stepPreview(order, "CMSC351-0101", -1)).toBe("CMSC351-0301");
    expect(stepPreview([], null, 1)).toBeNull();
  });
});

describe("dragging a block", () => {
  it("snaps to 15 minutes inside the grid", () => {
    const bounds = { start: 480, end: 1020 };
    expect(snapMinute(727, bounds)).toBe(720);
    expect(snapMinute(733, bounds)).toBe(735);
    expect(snapMinute(400, bounds)).toBe(480);
    expect(snapMinute(1100, bounds)).toBe(1020);
  });

  it("covers every day between the start and end columns", () => {
    const days = ["M", "Tu", "W", "Th", "F"] as const;
    expect(daysBetween(days, 3, 1)).toEqual(["Tu", "W", "Th"]);
    expect(daysBetween(days, 2, 2)).toEqual(["W"]);
  });
});

describe("performance", () => {
  it("lays out the demo plan with 12 ghosts well inside a frame", () => {
    const courses = mockCourses();
    const index = buildCatalogIndex(fixtureTermId, courses);
    // The course with the most distinct meeting times, for the most ghosts.
    const ghostCourse =
      [...courses].sort((a, b) => b.sections.length - a.sections.length)[0] ??
      mockCourse("CMSC351");
    const fit = buildFitContext({
      plan: demoPlan,
      index,
      blocks: demoBlocks,
      travel: DEFAULT_TRAVEL_SETTINGS,
      campus: EMPTY_CAMPUS,
    });
    const run = (preview: string | null) =>
      buildCalendarModel({
        plan: demoPlan,
        index,
        blocks: demoBlocks,
        colors: {},
        connections: [],
        ghostCourse,
        fit,
        seats: mockSeats.seats,
        preview,
      });
    const keys = ghostCourse.sections.map((s) =>
      sectionKey(ghostCourse.code, s.code),
    );
    run(null); // warm core's per-section caches, as the first render does
    const rounds = 200;
    const started = performance.now();
    for (let i = 0; i < rounds; i++) run(keys[i % keys.length] ?? null);
    const perRun = (performance.now() - started) / rounds;
    // A frame is 16 ms; layout gets a small slice of it.
    expect(perRun).toBeLessThan(4);
    expect(run(null).ghost?.groups.length).toBeGreaterThan(0);
  });
});

describe("pillsWhileComparing", () => {
  // aConnection: STAT400-0101 → CMSC351-0301.
  const pill = (connection = aConnection()) => ({
    key: connection.id,
    day: connection.day,
    at: 655,
    connection,
  });
  const other = pill(
    aConnection({
      from: { ...aConnection().from, sectionKey: "ENGL393-0101" },
      to: { ...aConnection().to, sectionKey: "ECON200-0101" },
    }),
  );

  it("keeps every pill when no course's sections show", () => {
    expect(pillsWhileComparing([pill(), other], null)).toHaveLength(2);
  });

  it("keeps only pills touching the course being compared", () => {
    expect(pillsWhileComparing([pill(), other], "CMSC351")).toEqual([pill()]);
    expect(pillsWhileComparing([pill(), other], "MATH140")).toEqual([]);
  });
});

describe("clockLabel", () => {
  const nineThirty = 9 * 60 + 30;
  const quarterTo = 10 * 60 + 45;

  it("shows the whole range when it fits", () => {
    expect(clockLabel(nineThirty, quarterTo, 180, 14)).toBe("9:30am–10:45am");
    expect(clockLabel(nineThirty, quarterTo, null, 14)).toBe("9:30am–10:45am");
  });

  it("gives up the end before truncating, in a phone's narrow lanes", () => {
    // A 390px phone: 64px per day, or about 30px for two side by side.
    expect(clockLabel(nineThirty, quarterTo, 64, 14)).toBe("9:30am");
    expect(clockLabel(12 * 60, 12 * 60 + 50, 42, 6)).toBe("12pm");
    expect(clockLabel(nineThirty, quarterTo, 30, 6)).toBeNull();
  });

  it("never draws a time wider than its room (review round 13)", () => {
    // "10am" draws about 31px: not in a 30px lane.
    expect(clockLabel(10 * 60, 10 * 60 + 50, 30, 6)).toBeNull();
    expect(clockLabel(12 * 60, 12 * 60 + 50, 30, 6)).toBeNull();
    // "10am–10:50am" draws about 89px: weighed with room to spare.
    expect(clockLabel(10 * 60, 10 * 60 + 50, 90 + 14, 14)).toBe("10am");
    expect(clockLabel(10 * 60, 10 * 60 + 50, 100 + 14, 14)).toBe(
      "10am–10:50am",
    );
  });
});

describe("ghostScrollDelta", () => {
  // The calendar under the day names, with a phone's drawer at half below.
  const view = { top: 100, bottom: 420 };

  it("leaves the calendar alone when any ghost is in view", () => {
    expect(
      ghostScrollDelta(
        [
          { top: 300, bottom: 360 },
          { top: 600, bottom: 660 },
        ],
        view,
      ),
    ).toBe(0);
  });

  it("scrolls the first ghost just under the top when none shows (CMSC401 at 12:30)", () => {
    expect(
      ghostScrollDelta(
        [
          { top: 700, bottom: 760 },
          { top: 560, bottom: 620 },
        ],
        view,
      ),
    ).toBe(560 - 100 - 8);
    // Above the band (scrolled past): back up.
    expect(ghostScrollDelta([{ top: -200, bottom: -150 }], view)).toBe(
      -200 - 100 - 8,
    );
  });

  it("does nothing with no ghosts, or no room to show them", () => {
    expect(ghostScrollDelta([], view)).toBe(0);
    expect(
      ghostScrollDelta([{ top: 900, bottom: 950 }], { top: 100, bottom: 100 }),
    ).toBe(0);
  });

  it("brings a section just added all the way out from under the drawer", () => {
    // Its top peeks above the drawer at half: a ghost counts as seen, a
    // section just added doesn't.
    const peeking = [{ top: 401, bottom: 449 }];
    expect(ghostScrollDelta(peeking, view)).toBe(0);
    expect(ghostScrollDelta(peeking, view, { whole: true })).toBe(
      449 - 420 + 8,
    );
    // Wholly in view already: nothing moves.
    expect(
      ghostScrollDelta([{ top: 300, bottom: 360 }], view, { whole: true }),
    ).toBe(0);
    // Taller than the band: its top comes just under the band's top.
    expect(
      ghostScrollDelta([{ top: 500, bottom: 900 }], view, { whole: true }),
    ).toBe(500 - 100 - 8);
  });

  it("shows an option from its first class unless every class is already in view", () => {
    // 11am to 3:15pm with the week at 8am: the 11am classes sit on the
    // band's foot, everything after noon is under the drawer.
    const eleven = [
      { top: 380, bottom: 430 },
      { top: 600, bottom: 660 },
    ];
    expect(ghostScrollDelta(eleven, view, { every: true })).toBe(380 - 100 - 8);
    // All of them in the band: nothing moves.
    const fits = [
      { top: 150, bottom: 200 },
      { top: 300, bottom: 400 },
    ];
    expect(ghostScrollDelta(fits, view, { every: true })).toBe(0);
    // Already from its first class, the rest under the drawer: nothing moves.
    expect(
      ghostScrollDelta(
        [
          { top: 108, bottom: 160 },
          { top: 700, bottom: 760 },
        ],
        view,
        { every: true },
      ),
    ).toBe(0);
  });
});

// Review r11 (docs/RULES.md §1): the week painted 8am–5pm while the
// schedule loaded, then 8am–6pm once the catalog was in, and fitted to the
// departments that came first before the last one arrived: the hour lines
// moved twice. The plan's saved sections give its hours from the start.
describe("the plan's hours before the catalog is in", () => {
  const late = aCourse({
    code: "ECON200",
    sections: [
      aSection({
        code: "0201",
        meetings: [aTimedMeeting({ days: ["M"], start: 960, end: 1035 })],
      }),
    ],
  });
  const early = aCourse({
    code: "MATH240",
    sections: [
      aSection({
        code: "0101",
        meetings: [aTimedMeeting({ days: ["M"], start: 480, end: 530 })],
      }),
    ],
  });
  const plan = aPlan({
    courses: [early, late].map((c) =>
      aPlanCourse({
        courseCode: c.code,
        sectionCode: c.sections[0]?.code ?? null,
        snapshot: aSectionSnapshot({ meetings: c.sections[0]?.meetings }),
      }),
    ),
  });

  it("fits the saved sections and blocks, as the loaded week does", () => {
    expect(planHours(plan, [])).toEqual({ start: 480, end: 1080 });
    const model = buildCalendarModel({
      ...input([early, late]),
      plan,
    });
    expect([model.fitStartMinute, model.fitEndMinute]).toEqual([480, 1080]);
    expect(
      planHours(aPlan({ courses: [] }), [
        aBlock({ days: ["F"], start: 1140, end: 1200 }),
      ]),
    ).toEqual({ start: 480, end: 1200 });
  });

  it("waits for a placed course with nothing saved (a shared link's)", () => {
    expect(
      planHours(
        aPlan({
          courses: [aPlanCourse({ courseCode: "ECON200", snapshot: null })],
        }),
        [],
      ),
    ).toBeNull();
  });

  it("keeps a course's saved hours while its department is still loading", () => {
    // Only MATH's department is in: the week still runs to ECON200's 6pm.
    const model = buildCalendarModel({ ...input([early]), plan });
    expect([model.fitStartMinute, model.fitEndMinute]).toEqual([480, 1080]);
    expect([model.startMinute, model.endMinute]).toEqual([480, 1080]);
  });
});

// A walk's pill is drawn only in its own gap, whole, across the part of
// the column both its classes span; else a tight or not-enough walk is a
// badge in the later class's corner, and a fine one isn't drawn
// (owner, review rounds 13 and 14: a pill moved aside
// sat under MATH140 and read "MATH140, 6 min, CMSC351"; at 1920 "14 min"
// from ECON200 to CMSC298C sat over MATH240's discussion; the 2px gap
// marks read as gridlines).
describe("placePills", () => {
  // 120px an hour from 8am: a minute is 2px.
  const yOf = (minute: number) => (minute - 480) * 2;
  const aClass = (
    sectionKey: string,
    start: number,
    end: number,
    lane = 0,
    lanes = 1,
  ): ClassEntry & { lane: number; lanes: number } => ({
    kind: "class",
    key: `${sectionKey}:M`,
    day: "M",
    start,
    end,
    sectionKey: sectionKey as ClassEntry["sectionKey"],
    courseCode: sectionKey.slice(0, 7) as ClassEntry["courseCode"],
    sectionCode: sectionKey.slice(8) as ClassEntry["sectionCode"],
    meetingKind: "lecture",
    building: "ESJ" as ClassEntry["building"],
    room: "0202",
    online: false,
    color: "violet",
    dates: null,
    lane,
    lanes,
  });
  const walk = (
    from: string,
    fromEnd: number,
    to: string,
    toStart: number,
    walkMinutes = 8,
    verdict: "ok" | "tight" | "insufficient" = "tight",
  ): Pill => {
    const connection = aConnection({
      from: { ...aConnection().from, sectionKey: from as never, time: fromEnd },
      to: { ...aConnection().to, sectionKey: to as never, time: toStart },
      gapMinutes: toStart - fromEnd,
      walkMinutes,
      verdict,
    });
    return {
      key: `${from}>${to}`,
      day: "M",
      at: (fromEnd + toStart) / 2,
      connection,
    };
  };
  const meets = (a: Box, b: Box) =>
    a.left < b.right &&
    a.right > b.left &&
    a.top < b.bottom &&
    a.bottom > b.top;
  /** The drawn pill's box, as the grid draws it at 16px text. */
  const boxOf = (p: PlacedWalk | undefined, width: number): Box => {
    if (p?.form !== "pill") throw new Error(`not a pill: ${p?.form}`);
    const w =
      p.pill.connection.walkMinutes === null
        ? 28
        : 28 + 7.2 * `${p.pill.connection.walkMinutes} min`.length;
    return {
      left: p.x * width - w / 2,
      right: p.x * width + w / 2,
      top: p.top - 10,
      bottom: p.top + 10,
    };
  };
  /**
   * A badge sits inside its class's box, in its bottom-right corner, off
   * its first line (review round 15).
   */
  const expectBadgeIn = (placed: PlacedWalk | undefined, to: Box) => {
    expect(placed?.form).toBe("badge");
    if (placed?.form !== "badge") return;
    expect(placed.box.right).toBe(to.right - 1);
    expect(placed.box.bottom).toBe(to.bottom - 1);
    expect(placed.box.left).toBeGreaterThanOrEqual(to.left);
    expect(placed.box.top).toBeGreaterThanOrEqual(to.top);
  };

  it("draws a pill whole in its own gap, under the earlier class", () => {
    const a = aClass("STAT400-0101", 600, 650);
    const b = aClass("CMSC351-0301", 665, 715);
    const [placed] = placePills(
      [walk("STAT400-0101", 650, "CMSC351-0301", 665)],
      [a, b],
      yOf,
      160,
    );
    const box = boxOf(placed, 160);
    const from = laneBox(a, yOf, 160);
    const to = laneBox(b, yOf, 160);
    expect(box.top).toBeGreaterThan(from.bottom);
    expect(box.bottom).toBeLessThan(to.top);
    expect(box.left).toBeGreaterThanOrEqual(from.left);
    expect(box.right).toBeLessThanOrEqual(from.right);
  });

  it("is a badge on the later class where a tight walk's gap is shorter than the pill", () => {
    // A 10-minute gap is 19px here, 21px between the blocks' boxes less
    // the 1px each side the pill keeps: too short for its 20px.
    const y = (m: number) => (m - 480) * 1.9;
    const a = aClass("STAT400-0101", 600, 650);
    const b = aClass("CMSC351-0301", 660, 710);
    const placed = placePills(
      [walk("STAT400-0101", 650, "CMSC351-0301", 660)],
      [a, b],
      y,
      160,
    );
    expect(placed).toHaveLength(1);
    expectBadgeIn(placed[0], laneBox(b, y, 160));
    if (placed[0]?.form === "badge") {
      expect(placed[0].target).toBe(b.key);
      expect(placed[0].verdict).toBe("tight");
    }
  });

  it("draws nothing for a walk with time to spare, even where its pill fits", () => {
    // Owner, review round 14: plenty-of-time walks get no mark on the
    // calendar; Problems' Walks list them.
    const entries = [
      aClass("STAT400-0101", 600, 650),
      aClass("CMSC351-0301", 665, 715),
    ];
    for (const verdict of ["ok", "unknown", "no-route"] as const) {
      const pill = walk("STAT400-0101", 650, "CMSC351-0301", 665, 4);
      const c = { ...pill, connection: { ...pill.connection, verdict } };
      expect(placePills([c], entries, yOf, 160)).toEqual([]);
      // Nor before the column is laid out.
      expect(placePills([c], entries, yOf, 0)).toEqual([]);
    }
  });

  it("draws nothing for a walk with plenty of time whose pill doesn't fit", () => {
    const y = (m: number) => (m - 480) * 1.9;
    expect(
      placePills(
        [walk("STAT400-0101", 650, "CMSC351-0301", 660, 4, "ok")],
        [aClass("STAT400-0101", 600, 650), aClass("CMSC351-0301", 660, 710)],
        y,
        160,
      ),
    ).toEqual([]);
  });

  it("is a badge where its lane is narrower than the pill", () => {
    const entries = [
      aClass("STAT400-0101", 600, 650, 0, 3),
      aClass("CMSC351-0301", 665, 715, 0, 3),
      aClass("MATH140-0111", 600, 715, 1, 3),
      aClass("PSYC100-0101", 600, 715, 2, 3),
    ];
    const [placed] = placePills(
      [walk("STAT400-0101", 650, "CMSC351-0301", 665)],
      entries,
      yOf,
      150,
    );
    expectBadgeIn(
      placed,
      laneBox(
        entries[1] as ClassEntry & { lane: number; lanes: number },
        yOf,
        150,
      ),
    );
  });

  it("is a badge where its classes are back to back", () => {
    const b = aClass("CMSC351-0301", 650, 700);
    const placed = placePills(
      [walk("STAT400-0101", 650, "CMSC351-0301", 650)],
      [aClass("STAT400-0101", 600, 650), b],
      yOf,
      160,
    );
    expect(placed).toHaveLength(1);
    expectBadgeIn(placed[0], laneBox(b, yOf, 160));
  });

  it("badges a +N block a class it goes to is folded into", () => {
    const y = (m: number) => (m - 480) * 1.2;
    const entries = [
      aClass("ENGL101-0101", 540, 590),
      aClass("STAT400-0101", 600, 650, 0, 2),
    ];
    const psyc = aClass("PSYC100-0101", 600, 650);
    const more = {
      kind: "more" as const,
      key: "more",
      day: "M" as const,
      start: 600,
      end: 650,
      items: [psyc],
      alone: false,
      lane: 1,
      lanes: 2,
    };
    const [placed] = placePills(
      [walk("ENGL101-0101", 590, "PSYC100-0101", 600)],
      entries,
      y,
      68,
      1,
      [more],
    );
    expectBadgeIn(placed, laneBox(more, y, 68));
    if (placed?.form === "badge") expect(placed.target).toBe("more");
  });

  it("shows the worst of several walks into one class, and keeps them all", () => {
    const y = (m: number) => (m - 480) * 1.2;
    const entries = [
      aClass("ENGL101-0101", 540, 590, 0, 2),
      aClass("ECON200-0105", 540, 590, 1, 2),
      aClass("CMSC351-0101", 600, 650),
    ];
    const placed = placePills(
      [
        walk("ENGL101-0101", 590, "CMSC351-0101", 600, 9, "tight"),
        walk("ECON200-0105", 590, "CMSC351-0101", 600, 15, "insufficient"),
      ],
      entries,
      y,
      240,
    );
    expect(placed).toHaveLength(1);
    const [badge] = placed;
    expect(badge?.form).toBe("badge");
    if (badge?.form !== "badge") return;
    expect(badge.verdict).toBe("insufficient");
    expect(badge.walks.map((p) => p.connection.from.sectionKey)).toEqual([
      "ECON200-0105",
      "ENGL101-0101",
    ]);
  });

  it("goes in the lane its two classes share, never under another class", () => {
    // COMM107 and PSYC100 side by side at 10; MATH140 before and CMSC351
    // after each run the column's width (review round 13, Friday at 1280).
    const entries = [
      aClass("MATH140-0111", 540, 590),
      aClass("COMM107-0101", 600, 650, 0, 2),
      aClass("PSYC100-0101", 600, 650, 1, 2),
      aClass("CMSC351-0301", 665, 715),
    ];
    const pills = placePills(
      [
        walk("MATH140-0111", 590, "PSYC100-0101", 600, 7),
        walk("COMM107-0101", 650, "CMSC351-0301", 665, 6),
      ],
      entries,
      yOf,
      240,
    );
    expect(pills.map((p) => [p.form, p.form === "pill" ? p.x : null])).toEqual([
      ["pill", 0.75],
      ["pill", 0.25],
    ]);
    for (const p of pills)
      for (const e of entries)
        expect(meets(boxOf(p, 240), laneBox(e, yOf, 240))).toBe(false);
  });

  it("is never a pill between classes in lanes that don't overlap", () => {
    // Review round 14, Tuesday at 1920: CMSC330 and ECON200 side by side
    // at 9:30, then CMSC298C, MATH240's and STAT400's discussions in three
    // lanes. ECON200's walk to CMSC298C, centred between their lanes, sat
    // over MATH240's discussion.
    const entries = [
      aClass("CMSC330-0101", 570, 645, 0, 2),
      aClass("ECON200-0101", 570, 645, 1, 2),
      aClass("CMSC298C-0101", 660, 735, 0, 3),
      aClass("MATH240-0111", 720, 770, 1, 3),
      aClass("STAT400-0111", 720, 770, 2, 3),
    ];
    const target = laneBox(entries[2] as (typeof entries)[number], yOf, 290);
    const tight = placePills(
      [walk("ECON200-0101", 645, "CMSC298C-0101", 660, 14)],
      entries,
      yOf,
      290,
    );
    expect(tight).toHaveLength(1);
    expectBadgeIn(tight[0], target);
    // A fine walk there isn't drawn at all; one from the shared lane is.
    expect(
      placePills(
        [walk("ECON200-0101", 645, "CMSC298C-0101", 660, 4, "ok")],
        entries,
        yOf,
        290,
      ),
    ).toEqual([]);
    const shared = placePills(
      [walk("CMSC330-0101", 645, "CMSC298C-0101", 660, 13)],
      entries,
      yOf,
      290,
    );
    expect(shared.map((p) => p.form)).toEqual(["pill"]);
    const box = boxOf(shared[0], 290);
    expect(box.left).toBeGreaterThanOrEqual(target.left);
    expect(box.right).toBeLessThanOrEqual(target.right);
  });

  it("isn't drawn over a block in another lane, nor over a pill drawn before it", () => {
    const entries = [
      aClass("STAT400-0101", 600, 650, 0, 2),
      aClass("ENGL101-0101", 600, 720, 1, 2),
      aClass("CMSC351-0301", 665, 715, 0, 2),
    ];
    // Something else in its gap, where its pill would go: a tight walk is
    // its later class's badge.
    expect(
      placePills(
        [walk("STAT400-0101", 650, "ENGL101-0101", 720)],
        [
          aClass("STAT400-0101", 600, 650),
          aClass("MATH140-0111", 652, 715),
          aClass("ENGL101-0101", 720, 770),
        ],
        yOf,
        240,
      ).map((p) => p.form),
    ).toEqual(["badge"]);
    const twice = placePills(
      [
        walk("STAT400-0101", 650, "CMSC351-0301", 665),
        { ...walk("STAT400-0101", 650, "CMSC351-0301", 665), key: "again" },
      ],
      entries,
      yOf,
      240,
    );
    // The second has no room left in the gap: its class's badge.
    expect(twice.map((p) => p.form)).toEqual(["pill", "badge"]);
  });

  it("draws a pill, centred in its lane, before the column is laid out", () => {
    const pills = placePills(
      [walk("STAT400-0101", 650, "CMSC351-0301", 660)],
      [aClass("STAT400-0101", 600, 650), aClass("CMSC351-0301", 660, 710)],
      (m) => (m - 480) * 0.6,
      0,
    );
    expect(pills.map((p) => (p.form === "pill" ? p.x : null))).toEqual([0.5]);
  });
});

// Side-by-side classes too narrow to name fold into "+N"
// (review round 13: three blank coloured lozenges at 768px).
describe("foldLanes", () => {
  const at = (
    key: string,
    start: number,
    end: number,
    lane: number,
    lanes: number,
  ) => ({
    kind: "block" as const,
    key,
    blockId: key as never,
    label: key,
    day: "Th" as const,
    start,
    end,
    lane,
    lanes,
  });
  const three = [
    at("a", 570, 645, 0, 3),
    at("b", 570, 645, 1, 3),
    at("c", 570, 645, 2, 3),
  ];

  it("keeps lanes that each read", () => {
    // 3 lanes of 160/3 - 4 = 49px each: a code in 10px.
    expect(foldLanes(three, 160)).toEqual({ entries: three, more: [] });
  });

  it("folds the lanes past those that read into one +N", () => {
    // 120px: two lanes of 56px read, three of 36 don't.
    const { entries, more } = foldLanes(three, 120);
    expect(entries.map((e) => [e.key, e.lane, e.lanes])).toEqual([["a", 0, 2]]);
    expect(
      more.map((m) => [m.items.map((e) => e.key), m.lane, m.lanes, m.alone]),
    ).toEqual([[["b", "c"], 1, 2, false]]);
    for (const e of entries)
      expect(120 / e.lanes - 4).toBeGreaterThanOrEqual(MIN_READABLE_LANE);
  });

  it("goes by the longest code among them", () => {
    // 106px is two lanes of 49: seven letters, not CMSC250H's eight.
    const pair = (code: string) =>
      [0, 1].map((lane) => ({
        ...at(`${code}${lane}`, 570, 645, lane, 2),
        kind: "class" as const,
        courseCode: code,
      })) as unknown as Parameters<typeof foldLanes>[0];
    expect(foldLanes(pair("CMSC351"), 106).more).toEqual([]);
    expect(foldLanes(pair("CMSC250H"), 106).more).toHaveLength(1);
    expect(foldLanes(pair("CMSC250H"), 118).more).toEqual([]);
  });

  it("counts the whole cluster where not even two lanes read", () => {
    const { entries, more } = foldLanes(three, 50);
    expect(entries).toEqual([]);
    expect(more.map((m) => [m.items.length, m.lane, m.lanes, m.alone])).toEqual(
      [[3, 0, 1, true]],
    );
  });

  it("folds nothing before the column is laid out", () => {
    expect(foldLanes(three, 0).more).toEqual([]);
  });
});

// Review round 14: about 14 blank blocks on a 320px phone's course details,
// where the plan's classes shared 23px lanes with a course's sections.
describe("foldColumn", () => {
  const meet = (start: number, end: number) =>
    aTimedMeeting({ days: ["M"], start, end });
  const cmsc351 = aCourse({
    code: "CMSC351",
    sections: [
      aSection({ code: "0101", meetings: [meet(600, 650)] }),
      aSection({ code: "0301", meetings: [meet(660, 710)] }),
    ],
  });
  const stat400 = aCourse({
    code: "STAT400",
    sections: [aSection({ code: "0101", meetings: [meet(600, 650)] })],
  });
  const math240 = aCourse({
    code: "MATH240",
    sections: [aSection({ code: "0111", meetings: [meet(660, 710)] })],
  });
  const monday = () => {
    const base = input([cmsc351, stat400, math240]);
    const model = buildCalendarModel({
      ...base,
      ghostCourse: cmsc351,
      fit: buildFitContext({
        plan: base.plan,
        index: base.index,
        blocks: [],
        travel: DEFAULT_TRAVEL_SETTINGS,
        campus: EMPTY_CAMPUS,
      }),
    });
    const day = model.columns.find((c) => c.day === "M");
    if (!day) throw new Error("no Monday");
    return day;
  };
  const reads = (width: number) => (e: { lanes: number }) =>
    width / e.lanes - 4 >= MIN_READABLE_LANE;

  it("keeps the plan's classes beside the sections where every lane reads", () => {
    const day = monday();
    const out = foldColumn(day, 160, ghostLanesFor(160), "CMSC351");
    expect(out.entries).toEqual(day.entries);
    expect(out.ghosts).toEqual(day.ghosts);
    expect(out.more).toEqual([]);
    // Narrower lanes too, down to a code on two lines: beside the sections,
    // not under them.
    expect(foldColumn(day, 114, ghostLanesFor(114), "CMSC351").entries).toEqual(
      day.entries,
    );
  });

  it("lays the classes under the sections, folded, where lanes don't read", () => {
    // A 320px phone's day: 54px.
    const day = monday();
    const out = foldColumn(day, 54, ghostLanesFor(54), "CMSC351");
    expect([...out.entries, ...out.ghosts, ...out.more].every(reads(54))).toBe(
      true,
    );
    // CMSC351 and STAT400 at 10 in one block, the course's own class first.
    expect(out.more.map((m) => m.items.map((e) => e.key.slice(0, 7)))).toEqual([
      ["CMSC351", "STAT400"],
    ]);
    // Its 0301 at 11, over MATH240, says so.
    expect(out.ghosts.map((g) => [g.sectionCodes, g.overlapsWith])).toEqual([
      [["0301"], "MATH240"],
    ]);
    expect(out.entries.map((e) => e.key.slice(0, 7))).toEqual(["MATH240"]);
  });
});

// Review round 14, at 390px: "ENGL" / "393" under GEOL204's "×6", where a
// course's sections lie over the plan's classes in a narrow day.
describe("textRoom", () => {
  const yOf = (m: number) => (m - 480) * 2;
  const at = (start: number, end: number, lane = 0, lanes = 1) => ({
    day: "Tu" as const,
    start,
    end,
    lane,
    lanes,
  });
  const ghost = (start: number, end: number, lane = 0, lanes = 1) =>
    ({ ...at(start, end, lane, lanes) }) as unknown as Parameters<
      typeof textRoom
    >[1][number];

  it("is null where nothing is drawn over the class", () => {
    expect(textRoom(at(570, 645), [ghost(660, 735)], yOf, 68)).toBeNull();
    // A section in another lane doesn't cover it.
    expect(
      textRoom(at(570, 645, 0, 2), [ghost(570, 645, 1, 2)], yOf, 68),
    ).toBeNull();
  });

  it("leaves no room where a section covers its top", () => {
    expect(textRoom(at(570, 645), [ghost(570, 645)], yOf, 68)).toBe(0);
    expect(textRoom(at(600, 650), [ghost(570, 645)], yOf, 68)).toBe(0);
  });

  it("leaves the room above the first section over it", () => {
    // 9:30 to 10:45, sections from 10 and 10:15: 30 minutes, 60px.
    expect(
      textRoom(at(570, 645), [ghost(615, 700), ghost(600, 660)], yOf, 68),
    ).toBe(60);
  });
});
