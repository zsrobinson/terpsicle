import { describe, expect, it } from "vitest";
import {
  aPlan,
  aPlanCourse,
  aPublishedCalendar,
  aSectionSnapshot,
  aTimedMeeting,
} from "~/fixtures";
import { termTags, todayTerm } from "../catalog/term-tag";
import {
  type AcademicCalendar,
  DEFAULT_TRAVEL_SETTINGS,
  type IsoDate,
  type Plan,
  type TermId,
} from "../schema";
import { EMPTY_CAMPUS } from "../travel";
import { homeStatusLine } from "./header";
import { homeDay, planMeeting } from "./lead";

// What Home leads with, through a year: today, the next day with classes, the
// term to come, or the way to start one; and that the line under the date
// never names a second term's dates.

const fall = aPublishedCalendar({
  termId: "202608",
  classesStart: "2026-08-31",
  classesEnd: "2026-12-11",
  noClasses: [
    { name: "Thanksgiving Break", start: "2026-11-25", end: "2026-11-29" },
  ],
});
const spring = aPublishedCalendar({
  termId: "202701",
  classesStart: "2027-01-27",
  classesEnd: "2027-05-11",
});
const winter = aPublishedCalendar({
  termId: "202612",
  classesStart: "2027-01-04",
  classesEnd: "2027-01-22",
  noClasses: [],
});
const published: readonly AcademicCalendar[] = [fall, spring];

/** Mondays and Wednesdays, 10 to 10:50. */
const planIn = (termId: TermId, online: boolean) =>
  aPlan({
    termId,
    courses: [
      aPlanCourse({
        courseCode: "CMSC351",
        sectionCode: "0101",
        snapshot: aSectionSnapshot({
          meetings: online
            ? []
            : [aTimedMeeting({ days: ["M", "W"], start: 600, end: 650 })],
        }),
      }),
    ],
  });

function on(
  today: IsoDate,
  planned: readonly TermId[],
  {
    minutes = 540,
    online = false,
    plan,
    calendars = published,
  }: {
    minutes?: number;
    online?: boolean;
    plan?: Plan;
    calendars?: readonly AcademicCalendar[];
  } = {},
) {
  const tags = termTags(today, calendars);
  const plans = new Map<TermId, Plan>(
    planned.map((t) => [t, plan ?? planIn(t, online)]),
  );
  const termId = todayTerm(
    today,
    tags,
    calendars,
    ["202605", "202608", "202612", "202701", "202705", "202708"],
    (t) => plans.has(t),
    (t) => {
      const own = plans.get(t);
      const calendar = calendars.find((c) => c.termId === t) ?? null;
      return own ? planMeeting(own, today, calendar) : false;
    },
  );
  const day = homeDay({
    today,
    minutes,
    termId,
    tags,
    calendars,
    planFor: (t) => plans.get(t) ?? null,
    travel: DEFAULT_TRAVEL_SETTINGS,
    campus: EMPTY_CAMPUS,
  });
  return {
    ...day,
    status: homeStatusLine(today, day.statusTerm, calendars, day.meeting),
  };
}

describe("homeDay, in session", () => {
  it("leads with today's classes while any are left", () => {
    expect(on("2026-09-28", ["202608"])).toMatchObject({
      lead: { kind: "today", classes: [{ courseCode: "CMSC351" }] },
      note: null,
      phase: "classes",
      status: "Week 5 of Fall 2026",
    });
    // Under way still counts; over doesn't.
    expect(on("2026-09-28", ["202608"], { minutes: 649 }).lead.kind).toBe(
      "today",
    );
  });

  it("then with the next day that has some, today said once under the date", () => {
    expect(on("2026-09-28", ["202608"], { minutes: 650 })).toMatchObject({
      lead: { kind: "later", date: "2026-09-30" },
      note: "Today's classes are done",
    });
    expect(on("2026-10-03", ["202608"])).toMatchObject({
      lead: { kind: "later", date: "2026-10-05" },
      note: "No classes today",
    });
    expect(on("2026-11-25", ["202608"])).toMatchObject({
      lead: { kind: "later", date: "2026-11-30" },
      note: "Thanksgiving Break",
    });
  });

  it("says so when nothing meets soon", () => {
    // Nothing in the plan meets at a set time, in October or in its last week.
    for (const day of ["2026-10-01", "2026-12-08"])
      expect(on(day, ["202608"], { online: true }), day).toMatchObject({
        lead: { kind: "none" },
        phase: "classes",
      });
  });

  it("moves on to finals once its last class is over, before the term's last day", () => {
    // Its last class ends at 10:50 on Wednesday, December 9.
    expect(on("2026-12-09", ["202608", "202701"]).lead.kind).toBe("today");
    expect(
      on("2026-12-09", ["202608", "202701"], { minutes: 700 }),
    ).toMatchObject({
      lead: { kind: "term", plan: { termId: "202701" } },
      statusTerm: "202608",
      note: "Today's classes are done",
      phase: "finals",
    });
    expect(on("2026-12-10", ["202608"])).toMatchObject({
      lead: { kind: "start", termId: "202701" },
      note: "No classes today",
      phase: "finals",
    });
  });

  it("moves on once a half-term course has met for the last time, weeks before the term's last day", () => {
    const half = aPlan({
      termId: "202608",
      courses: [
        aPlanCourse({
          snapshot: aSectionSnapshot({
            meetings: [aTimedMeeting({ days: ["M"], start: 600, end: 650 })],
            dates: { start: "2026-08-31", end: "2026-10-16" },
          }),
        }),
      ],
    });
    const lead = (today: IsoDate, plan = half) =>
      on(today, ["202608"], { plan }).lead;
    expect(lead("2026-10-07")).toMatchObject({
      kind: "later",
      date: "2026-10-12",
    });
    expect(lead("2026-10-13")).toEqual({ kind: "start", termId: "202701" });

    // An online course with no set time is still going, to December 11.
    const mixed = {
      ...half,
      courses: [...half.courses, ...planIn("202608", true).courses],
    };
    expect(lead("2026-10-13", mixed)).toEqual({ kind: "none" });
    expect(lead("2026-12-01", mixed)).toEqual({
      kind: "start",
      termId: "202701",
    });
  });

  it("starts this term's schedule, or in registration season the next one's", () => {
    expect(on("2026-09-28", []).lead).toEqual({
      kind: "start",
      termId: "202608",
    });
    expect(on("2026-11-02", []).lead).toEqual({
      kind: "start",
      termId: "202701",
    });
    // With one for the next term already, that's what there is to show.
    expect(on("2026-11-02", ["202701"]).lead).toMatchObject({
      kind: "term",
      plan: { termId: "202701" },
    });
  });
});

describe("homeDay, with a section on its own dates", () => {
  /** Mondays and Wednesdays, from two days before Spring's classes to nine after. */
  const plan = aPlan({
    termId: "202701",
    courses: [
      aPlanCourse({
        courseCode: "BUSI650",
        sectionCode: "0501",
        snapshot: aSectionSnapshot({
          meetings: [aTimedMeeting({ days: ["M", "W"], start: 600, end: 650 })],
          dates: { start: "2027-01-25", end: "2027-05-20" },
        }),
      }),
    ],
  });

  it("names its first day before the term's", () => {
    expect(on("2026-12-28", ["202701"], { plan })).toMatchObject({
      lead: { kind: "term", first: { date: "2027-01-25" } },
      phase: "ahead",
    });
  });

  it("has its classes on, before the term's first day and after its last", () => {
    for (const today of ["2027-01-25", "2027-05-12"])
      expect(on(today, ["202701"], { plan }), today).toMatchObject({
        lead: { kind: "today" },
        phase: "classes",
        status: "Spring 2027",
      });
    expect(on("2027-05-13", ["202701"], { plan })).toMatchObject({
      lead: { kind: "later", date: "2027-05-17" },
      phase: "classes",
    });
    expect(on("2027-05-20", ["202701"], { plan })).toMatchObject({
      phase: "finals",
    });
  });
});

describe("homeDay, with a plan that mixes dates", () => {
  /** One Winter class from November 30 to February 19, and one on the term's days. */
  const meets = { meetings: [aTimedMeeting({ days: ["M"] })] };
  const plan = aPlan({
    termId: "202612",
    courses: [
      aPlanCourse({
        courseCode: "ECON642",
        sectionCode: "PRW1",
        snapshot: aSectionSnapshot({
          ...meets,
          dates: { start: "2026-11-30", end: "2027-02-19" },
        }),
      }),
      aPlanCourse({
        courseCode: "ENGL101",
        sectionCode: "WB11",
        snapshot: aSectionSnapshot(meets),
      }),
    ],
  });
  const codes = (day: ReturnType<typeof on>) =>
    day.lead.kind === "today"
      ? day.lead.classes.map((c) => c.courseCode)
      : day.lead.kind;

  it("has only the dated one before the term, with its calendar or without", () => {
    for (const calendars of [published, [...published, winter]]) {
      const day = on("2026-12-14", ["202612"], { plan, calendars });
      expect(day).toMatchObject({
        statusTerm: "202612",
        status: "Winter 2027",
      });
      expect(codes(day)).toEqual(["ECON642"]);
    }
    const both = on("2027-01-11", ["202612"], {
      plan,
      calendars: [...published, winter],
    });
    expect(codes(both)).toEqual(["ECON642", "ENGL101"]);
  });

  it("says a plan that's begun has its next classes, not its first", () => {
    // Fall has no classes left on its last day; the Winter class met Monday.
    const calendars = [...published, winter];
    expect(
      on("2026-12-11", ["202612"], { plan, calendars }).lead,
    ).toMatchObject({
      kind: "term",
      begun: true,
      first: { date: "2026-12-14" },
    });
  });
});

describe("homeDay, between terms", () => {
  it("in a winter you have no classes in, says when the spring starts", () => {
    expect(
      on("2027-01-10", ["202701"], { calendars: [...published, winter] }),
    ).toMatchObject({
      statusTerm: "202701",
      status: "Spring 2027 starts Wednesday, January 27",
      lead: { kind: "term", begun: false },
    });
  });

  it("leads with a winter or summer you're taking before the term after it", () => {
    const all = ["202608", "202612", "202701"];
    // Through Fall's finals, and once its own last class is over.
    for (const day of ["2026-12-10", "2026-12-15"])
      expect(on(day, all).lead, day).toMatchObject({
        kind: "term",
        plan: { termId: "202612" },
      });
    expect(on("2027-05-13", ["202701", "202705", "202708"]).lead).toMatchObject(
      { kind: "term", plan: { termId: "202705" } },
    );
    // Without one, it's the fall or spring, and never one after that.
    expect(on("2026-12-15", ["202608", "202701"]).lead).toMatchObject({
      plan: { termId: "202701" },
    });
    expect(on("2026-12-15", ["202608", "202705"]).lead).toEqual({
      kind: "start",
      termId: "202701",
    });
  });

  it("through finals, leads with the next term and says this one's over", () => {
    expect(on("2026-12-15", ["202608", "202701"])).toMatchObject({
      lead: {
        kind: "term",
        plan: { termId: "202701" },
        first: { date: "2027-01-27" },
      },
      phase: "finals",
      status: "Fall 2026 classes are over",
    });
  });

  it("then is about the next term, with its first day of classes", () => {
    expect(on("2026-12-23", ["202608", "202701"])).toMatchObject({
      lead: { kind: "term", first: { date: "2027-01-27" } },
      note: null,
      phase: "ahead",
      status: "Spring 2027 starts Wednesday, January 27",
    });
    expect(on("2026-12-23", ["202608"]).lead).toEqual({
      kind: "start",
      termId: "202701",
    });
    expect(on("2027-01-27", ["202701"]).lead.kind).toBe("today");
  });

  it("passes over a summer you have no classes in", () => {
    const july = on("2027-07-06", ["202708"]);
    expect(july).toMatchObject({
      lead: { kind: "term", plan: { termId: "202708" } },
      statusTerm: "202708",
    });
    // No published dates: no first day to show.
    expect(july.lead).toMatchObject({ first: null });
    // With classes that summer, it's the summer's days.
    expect(on("2027-07-06", ["202705", "202708"]).lead).toMatchObject({
      kind: "later",
      date: "2027-07-07",
    });
  });
});
