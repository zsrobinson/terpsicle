import { describe, expect, it } from "vitest";
import {
  anOwnTask,
  anUnpublishedCalendar,
  aPlan,
  aPlanCourse,
  aPublishedCalendar,
  aSectionSnapshot,
  aTimedMeeting,
  aTodoItem,
} from "~/fixtures";
import { DEFAULT_TRAVEL_SETTINGS, type TodoItem } from "../schema";
import { EMPTY_CAMPUS } from "../travel/campus";
import { nextClassDay } from "./today";
import {
  laterDayWords,
  startsInWords,
  termWeek,
  weekByClass,
  weekDueWords,
  weekOf,
  weekReach,
} from "./week";

// Home's week (docs/V3.md §1.5): Todo's items a class at a time, what's
// after the week, the term's week number and the next class's words.

/** Files an item under its code, else its ELMS name, as Todo does. */
const byCode = (item: TodoItem) => ({
  key: item.courseCode ?? item.courseLabel ?? "Other",
  code: item.courseCode,
  label: item.courseLabel,
});

const due = (
  uid: string,
  courseCode: string | null,
  dueDate: string,
  dueAt: string | null = null,
) => aTodoItem({ uid, courseCode, dueDate, dueAt, title: uid });

// Monday 2026-09-28 starts the week; Sunday 2026-10-04 ends it.
const WEEK = { from: "2026-09-28", to: "2026-10-04" };

describe("weekOf", () => {
  it("is Todo's week: Monday to Sunday, or from Sunday when set", () => {
    expect(weekOf("2026-10-01", "monday")).toEqual(WEEK);
    expect(weekOf("2026-10-04", "monday")).toEqual(WEEK);
    expect(weekOf("2026-10-01", "sunday")).toEqual({
      from: "2026-09-27",
      to: "2026-10-03",
    });
  });
});

describe("weekReach", () => {
  it("is the week, but for Monday's look back and the weekend's look ahead", () => {
    expect(weekReach("2026-09-28", "monday")).toEqual({
      from: "2026-09-27",
      to: "2026-10-04",
    });
    for (const day of ["2026-09-29", "2026-10-02"])
      expect(weekReach(day, "monday")).toEqual(WEEK);
    expect(weekReach("2026-10-03", "monday").to).toBe("2026-10-09");
    expect(weekReach("2026-10-04", "monday").to).toBe("2026-10-10");
  });
});

// Before anything's due: nothing in the week is over yet.
const START = {
  ms: Date.parse("2026-09-28T04:00:00.000Z"),
  today: "2026-09-28",
};

describe("weekByClass", () => {
  const items = [
    due("hw4", "MATH240", "2026-10-02"),
    due("hw3", "MATH240", "2026-09-28"),
    due("proj2", "CMSC216", "2026-09-29", "2026-09-30T03:59:00.000Z"),
    due("quiz", "CMSC216", "2026-09-29", "2026-09-29T17:00:00.000Z"),
    due("essay", "ENGL101", "2026-09-30"),
    // Last week and next week: not this week's.
    due("old", "CMSC216", "2026-09-27"),
    due("later", "ENGL101", "2026-10-05"),
    anOwnTask({ uid: "no-date" }),
  ];

  it("tallies each class's week and lists what's open, soonest first", () => {
    const rows = weekByClass(
      items,
      new Set(["hw3", "essay"]),
      WEEK,
      WEEK,
      byCode,
      START,
    );
    expect(
      rows.map((r) => [r.key, r.done, r.total, r.open.map((i) => i.uid)]),
    ).toEqual([
      ["CMSC216", 0, 2, ["quiz", "proj2"]],
      ["MATH240", 1, 2, ["hw4"]],
      // All done: last.
      ["ENGL101", 1, 1, []],
    ]);
  });

  it("puts the class whose next item is soonest first, and done classes by name", () => {
    const rows = weekByClass(
      items,
      new Set(["quiz", "proj2", "essay"]),
      WEEK,
      WEEK,
      byCode,
      START,
    );
    expect(rows.map((r) => r.key)).toEqual(["MATH240", "CMSC216", "ENGL101"]);
  });

  it("never has an event that's over as the one to do next", () => {
    const lecture = (uid: string, courseCode: string) => ({
      ...due(uid, courseCode, "2026-09-28", "2026-09-28T14:00:00.000Z"),
      kind: "event" as const,
    });
    const rows = weekByClass(
      [
        lecture("lecture", "CMSC216"),
        due("proj2", "CMSC216", "2026-10-02"),
        lecture("talk", "ENGL101"),
        due("hw4", "MATH240", "2026-10-03"),
        // Overdue work still comes first in its class.
        due("hw3", "MATH240", "2026-09-28"),
      ],
      new Set(),
      WEEK,
      WEEK,
      byCode,
      { ms: Date.parse("2026-09-29T16:00:00.000Z"), today: "2026-09-29" },
    );
    expect(
      rows.map((r) => [r.key, r.done, r.total, r.open.map((i) => i.uid)]),
    ).toEqual([
      ["MATH240", 0, 2, ["hw3", "hw4"]],
      ["CMSC216", 0, 2, ["proj2"]],
      // Only a talk that's over: nothing left, though it isn't checked off.
      ["ENGL101", 0, 1, []],
    ]);
  });

  it("at the weekend, has what's due in the week ahead, and counts only this one's", () => {
    const today = "2026-10-04";
    const rows = weekByClass(
      [
        ...items,
        due("quiz2", "CMSC216", "2026-10-05"),
        due("far", "MATH240", "2026-10-11"),
      ],
      new Set(["hw3", "hw4", "essay", "quiz", "proj2", "quiz2"]),
      WEEK,
      weekReach(today, "monday"),
      byCode,
      { ms: Date.parse("2026-10-05T01:00:00.000Z"), today },
    );
    expect(
      rows.map((r) => [r.key, r.done, r.total, r.open.map((i) => i.uid)]),
    ).toEqual([
      ["ENGL101", 1, 1, ["later"]],
      // Monday's quiz is done already, and Sunday week is too far to name.
      ["CMSC216", 2, 2, []],
      ["MATH240", 2, 2, []],
    ]);
  });

  it("on Monday, still has what was missed on Sunday, until it's checked off", () => {
    const now = {
      ms: Date.parse("2026-09-28T04:05:00.000Z"),
      today: "2026-09-28",
    };
    const missed = (done: string[]) =>
      weekByClass(
        [
          due("old", "CMSC216", "2026-09-27", "2026-09-28T03:59:00.000Z"),
          due("older", "CMSC216", "2026-09-26"),
          // A talk that's over isn't something you missed handing in.
          { ...due("talk", "ENGL101", "2026-09-27"), kind: "event" as const },
        ],
        new Set(done),
        WEEK,
        weekReach(now.today, "monday"),
        byCode,
        now,
      ).map((r) => [r.key, r.total, r.open.map((i) => i.uid)]);
    expect(missed([])).toEqual([["CMSC216", 0, ["old"]]]);
    expect(missed(["old"])).toEqual([]);
  });

  it("files items with no code under their ELMS course name", () => {
    const rows = weekByClass(
      [
        aTodoItem({
          uid: "club",
          courseCode: null,
          courseLabel: "Robotics Club",
          dueDate: "2026-09-30",
        }),
      ],
      new Set(),
      WEEK,
      WEEK,
      byCode,
      START,
    );
    expect(rows).toMatchObject([
      { key: "Robotics Club", code: null, label: "Robotics Club", total: 1 },
    ]);
  });
});

describe("termWeek", () => {
  // Spring 2027's classes start Wednesday Jan 27 and end May 11.
  const calendars = [aPublishedCalendar()];

  it("counts weeks from the Monday of the week classes start", () => {
    expect(termWeek("2027-01-27", "202701", calendars)).toBe(1);
    expect(termWeek("2027-01-31", "202701", calendars)).toBe(1);
    expect(termWeek("2027-02-01", "202701", calendars)).toBe(2);
    expect(termWeek("2027-05-11", "202701", calendars)).toBe(16);
  });

  it("is null outside the classes, or without a published calendar", () => {
    expect(termWeek("2027-01-26", "202701", calendars)).toBeNull();
    expect(termWeek("2027-05-12", "202701", calendars)).toBeNull();
    expect(termWeek("2027-02-01", "202701", [])).toBeNull();
    expect(
      termWeek("2027-02-01", "202701", [
        anUnpublishedCalendar({ termId: "202701" }),
      ]),
    ).toBeNull();
  });
});

describe("startsInWords", () => {
  it("says how long until a class, up to three hours", () => {
    expect(startsInWords(600, 595)).toBe("in 5 min");
    expect(startsInWords(600, 560)).toBe("in 40 min");
    expect(startsInWords(600, 520)).toBe("in 1 hr 20 min");
    expect(startsInWords(600, 480)).toBe("in 2 hr");
    expect(startsInWords(600, 420)).toBe("in 3 hr");
  });

  it("says nothing once it's started, or when it's hours away", () => {
    expect(startsInWords(600, 600)).toBeNull();
    expect(startsInWords(600, 610)).toBeNull();
    expect(startsInWords(600, 419)).toBeNull();
  });
});

describe("laterDayWords", () => {
  it("names tomorrow, and any later day by its weekday", () => {
    expect(laterDayWords("2026-09-29", "2026-09-28")).toBe("Tomorrow");
    expect(laterDayWords("2026-10-05", "2026-10-02")).toBe("Monday");
    // A week off or more, its name alone could be today's.
    expect(laterDayWords("2027-03-22", "2027-03-15")).toBe(
      "Back Monday, March 22",
    );
  });
});

describe("nextClassDay", () => {
  const plan = aPlan({
    courses: [
      aPlanCourse({
        courseCode: "CMSC351",
        sectionCode: "0101",
        snapshot: aSectionSnapshot({
          meetings: [aTimedMeeting({ days: ["M", "W"], start: 600, end: 650 })],
        }),
      }),
    ],
  });
  const travel = DEFAULT_TRAVEL_SETTINGS;

  it("finds the next day with classes: tomorrow, or after a weekend", () => {
    // Tuesday Feb 2, 2027 → Wednesday; Wednesday Feb 3 → Monday Feb 8.
    expect(
      nextClassDay(
        plan,
        "2027-02-02",
        aPublishedCalendar(),
        travel,
        EMPTY_CAMPUS,
      )?.date,
    ).toBe("2027-02-03");
    const monday = nextClassDay(
      plan,
      "2027-02-03",
      aPublishedCalendar(),
      travel,
      EMPTY_CAMPUS,
    );
    expect(monday?.date).toBe("2027-02-08");
    expect(monday?.classes.map((c) => c.courseCode)).toEqual(["CMSC351"]);
  });

  it("skips a break, and gives up after two weeks", () => {
    // Spring Break is Mar 14–21: from Friday Mar 12, the next class is Mar 22.
    expect(
      nextClassDay(
        plan,
        "2027-03-12",
        aPublishedCalendar(),
        travel,
        EMPTY_CAMPUS,
      )?.date,
    ).toBe("2027-03-22");
    expect(
      nextClassDay(
        plan,
        "2027-01-10",
        aPublishedCalendar(),
        travel,
        EMPTY_CAMPUS,
      ),
    ).toBeNull();
  });
});

describe("weekDueWords", () => {
  it("says when an event that's over was, never that it's overdue", () => {
    const words = (dueAt: string, dueDate: string) =>
      weekDueWords(
        aTodoItem({ kind: "event", dueAt, dueDate }),
        Date.parse("2027-03-03T17:00:00Z"),
        "2027-03-03",
      );
    expect(words("2027-03-03T15:00:00Z", "2027-03-03")).toEqual({
      words: "Today, 10am",
      overdue: false,
      relative: false,
    });
    expect(words("2027-03-01T18:00:00Z", "2027-03-01").words).toBe("Mon, 1pm");
  });

  const TODAY = "2027-03-03";
  const at = (iso: string) => Date.parse(iso);
  const noon = at("2027-03-03T17:00:00Z");
  const due = (dueAt: string | null, dueDate: string, now = noon) =>
    weekDueWords(aTodoItem({ dueAt, dueDate }), now, TODAY);

  it("counts down today, and says any other day with its time", () => {
    expect(due("2027-03-03T19:00:00Z", TODAY)).toMatchObject({
      words: "Due in 2 hours",
      relative: true,
    });
    expect(due("2027-03-04T20:00:00Z", "2027-03-04").words).toBe(
      "Tomorrow, 3pm",
    );
    expect(due("2027-03-06T04:59:00Z", "2027-03-05").words).toBe(
      "Fri, 11:59pm",
    );
    expect(due(null, TODAY)).toMatchObject({
      words: "Today, All day",
      overdue: false,
    });
  });

  it("says Overdue with the time it was due, never how long ago", () => {
    expect(due("2027-03-03T15:00:00Z", TODAY)).toEqual({
      words: "Overdue 10am",
      overdue: true,
      relative: false,
    });
    expect(due("2027-03-01T18:00:00Z", "2027-03-01").words).toBe(
      "Overdue Mon, 1pm",
    );
  });

  it("says ET for a reader whose clock isn't New York's", () => {
    expect(
      weekDueWords(
        aTodoItem({ dueAt: "2027-03-03T15:00:00Z", dueDate: TODAY }),
        noon,
        TODAY,
        { eastern: true },
      ).words,
    ).toBe("Overdue 10am ET");
  });
});
