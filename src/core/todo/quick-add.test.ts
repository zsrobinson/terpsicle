import { describe, expect, it } from "vitest";
import {
  comingTime,
  parseQuickAdd,
  type QuickAddOptions,
  quickAddFields,
  withoutWords,
} from "./quick-add";
import { ownTaskDue } from "./tasks";

// Todo's composer, read like Todoist. 2026-09-29 is a Tuesday; noon in New
// York (EDT, UTC−4) is 16:00Z.
const NOON = Date.parse("2026-09-29T16:00:00.000Z");
const COURSES = ["CMSC351", "HIST200", "MATH240"];

const read = (text: string, options: Partial<QuickAddOptions> = {}) =>
  parseQuickAdd(text, { now: NOON, courses: COURSES, ...options });

/** Each recognized part as the text it covers. */
const spans = (text: string, options: Partial<QuickAddOptions> = {}) =>
  read(text, options).parts.map((p) => [p.kind, text.slice(p.start, p.end)]);

describe("parseQuickAdd: the owner's examples", () => {
  it('reads "read ch 4 for hist200 fri 5pm"', () => {
    const text = "read ch 4 for hist200 fri 5pm";
    expect(read(text)).toMatchObject({
      title: "read ch 4",
      date: "2026-10-02",
      time: 17 * 60,
      course: "HIST200",
    });
    expect(spans(text)).toEqual([
      ["course", "for hist200"],
      ["date", "fri"],
      ["time", "5pm"],
    ]);
  });

  it('reads "PS3 due tomorrow 11:59pm cmsc351"', () => {
    const text = "PS3 due tomorrow 11:59pm cmsc351";
    expect(read(text)).toMatchObject({
      title: "PS3",
      date: "2026-09-30",
      time: 23 * 60 + 59,
      course: "CMSC351",
    });
    expect(spans(text)).toEqual([
      ["date", "due tomorrow"],
      ["time", "11:59pm"],
      ["course", "cmsc351"],
    ]);
  });

  it('reads "exam 2 oct 14" as October 14th, not "2 oct"', () => {
    expect(read("exam 2 oct 14")).toMatchObject({
      title: "exam 2",
      date: "2026-10-14",
      time: null,
      course: null,
    });
  });
});

describe("parseQuickAdd: New York's clock", () => {
  it("reads tomorrow from New York's date, not UTC's", () => {
    // 11:30pm Tuesday in New York is already Wednesday in UTC.
    const late = Date.parse("2026-09-30T03:30:00.000Z");
    expect(read("tomorrow", { now: late }).date).toBe("2026-09-30");
    expect(read("today", { now: late }).date).toBe("2026-09-29");
  });

  it("dates a time alone today while it's ahead, else tomorrow", () => {
    expect(read("call mom 5pm")).toMatchObject({
      title: "call mom",
      date: "2026-09-29",
      time: 17 * 60,
    });
    expect(read("call mom 9am").date).toBe("2026-09-30");
  });

  it("keeps 11:59pm on its day across the end of daylight time", () => {
    // Saturday Oct 31, 2026; clocks go back early Sunday Nov 1.
    const saturday = Date.parse("2026-10-31T16:00:00.000Z");
    const text = "Lab 8 due sun 11:59pm cmsc351";
    const parse = read(text, { now: saturday });
    expect(parse).toMatchObject({ date: "2026-11-01", time: 23 * 60 + 59 });
    const fields = quickAddFields(text, parse);
    expect(
      ownTaskDue(fields?.dueDate ?? null, fields?.dueTime ?? null),
    ).toEqual(
      { dueDate: "2026-11-01", dueAt: "2026-11-02T04:59:00.000Z" }, // EST
    );
  });

  it("uses daylight time from the second Sunday in March", () => {
    const before = read("quiz mar 13 2027 9am");
    const after = read("quiz mar 15 2027 9am");
    expect(ownTaskDue(before.date, before.time).dueAt).toBe(
      "2027-03-13T14:00:00.000Z", // EST
    );
    expect(ownTaskDue(after.date, after.time).dueAt).toBe(
      "2027-03-15T13:00:00.000Z", // EDT
    );
  });
});

describe("parseQuickAdd: dates", () => {
  it.each([
    ["mon", "2026-10-05"],
    ["tue", "2026-09-29"], // today is Tuesday
    ["this thursday", "2026-10-01"],
    ["Friday", "2026-10-02"],
    ["sun", "2026-10-04"],
    ["next fri", "2026-10-09"],
    ["next mon", "2026-10-05"],
    ["next week", "2026-10-05"],
    ["in 3 days", "2026-10-02"],
    ["in a week", "2026-10-06"],
    ["in 2 weeks", "2026-10-13"],
    ["In 2 Weeks", "2026-10-13"],
    ["Friday, Oct 16", "2026-10-16"],
    ["wed 10/14", "2026-10-14"],
    ["tmrw", "2026-09-30"],
    ["October 14th", "2026-10-14"],
    ["oct. 14, 2027", "2027-10-14"],
    ["14 oct", "2026-10-14"],
    ["10/14", "2026-10-14"],
    ["10/14/27", "2027-10-14"],
    ["12/1/2026", "2026-12-01"],
    ["2026-10-14", "2026-10-14"],
    ["due 2026-12-01", "2026-12-01"],
    ["due sunday night", "2026-10-04"],
    ["tomorrow morning", "2026-09-30"],
    ["next fri afternoon", "2026-10-09"],
    ["the 15th", "2026-10-15"],
    ["due on the 1st", "2026-10-01"],
    ["the 29th", "2026-09-29"], // today
    ["the 31st", "2026-10-31"], // September has none
  ])("reads %s", (text, date) => {
    expect(read(`essay ${text}`)).toMatchObject({ title: "essay", date });
  });

  it("starts next week on Sunday when that's the setting", () => {
    expect(read("next week", { weekStart: "sunday" }).date).toBe("2026-10-04");
  });

  it("reads a month and day as the coming one, unless it's under a month gone", () => {
    const november = Date.parse("2026-11-20T17:00:00.000Z");
    expect(read("jan 20", { now: november }).date).toBe("2027-01-20");
    expect(read("sep 25").date).toBe("2026-09-25");
  });

  it('reads "by 5" as a time, and a count as a count', () => {
    expect(read("lab report by 5")).toMatchObject({
      title: "lab report",
      time: 17 * 60,
    });
    expect(read("essay due by 9 fri")).toMatchObject({
      title: "essay",
      date: "2026-10-02",
      time: 9 * 60,
    });
    for (const text of [
      "lab report by 5 tmw",
      "lab report by 5 2026-10-02",
      "lab report by 5 next week",
      "lab report by 5 for cmsc351",
    ])
      expect(read(text).time).toBe(17 * 60);
    expect(read("cut essay by 5 pages")).toMatchObject({
      title: "cut essay by 5 pages",
      time: null,
    });
  });

  it("leaves a date that doesn't exist in the title", () => {
    expect(read("pset 2/30")).toMatchObject({ title: "pset 2/30", date: null });
    expect(read("feb 30 thing").date).toBeNull();
  });

  it("doesn't find days inside words", () => {
    expect(read("friend's party").date).toBeNull();
    expect(read("satisfy the monitor").date).toBeNull();
    expect(read("Wednesday Addams essay").date).toBe("2026-09-30");
  });

  it.each([
    "study for the SAT",
    "read The Sun Also Rises",
    "lab report, the Friday after break",
  ])(
    'leaves "the SAT", "The Sun" and a day after another in the title: %s',
    (text) => {
      expect(read(text)).toMatchObject({ title: text, date: null, parts: [] });
    },
  );

  it("still finds the day after one", () => {
    expect(read("study for the SAT sat 9am")).toMatchObject({
      title: "study for the SAT",
      date: "2026-10-03",
      time: 9 * 60,
    });
    expect(read("write the essay fri").date).toBe("2026-10-02");
  });

  it('reads the day of a class with "the" before it', () => {
    expect(read("review for the Friday quiz 5pm")).toMatchObject({
      date: "2026-10-02",
      time: 17 * 60,
    });
    expect(read("essay due by the Friday")).toMatchObject({
      title: "essay",
      date: "2026-10-02",
    });
  });
});

describe("parseQuickAdd: times", () => {
  it.each([
    ["5pm", 17 * 60],
    ["5 PM", 17 * 60],
    ["5:30p", 17 * 60 + 30],
    ["11:59 p.m.", 23 * 60 + 59],
    ["12am", 0],
    ["12pm", 12 * 60],
    ["at 5", 17 * 60],
    ["at 9", 9 * 60],
    ["at 17:00", 17 * 60],
    // A clock time with no am or pm is read as "at 5" is, and 11:59 is a
    // deadline's.
    ["at 5:30", 17 * 60 + 30],
    ["12:15", 12 * 60 + 15],
    ["9:30", 9 * 60 + 30],
    ["11:59", 23 * 60 + 59],
    ["05:30", 5 * 60 + 30],
    ["at 8a", 8 * 60],
    ["5p", 17 * 60],
    ["by 9:15am", 9 * 60 + 15],
    ["by 5:30", 17 * 60 + 30],
    ["@ 5pm", 17 * 60],
    ["@5", 17 * 60],
    ["noon", 12 * 60],
    ["midnight", 23 * 60 + 59],
  ])("reads %s", (text, time) => {
    expect(read(`essay fri ${text}`)).toMatchObject({ title: "essay", time });
  });

  it("leaves counts alone", () => {
    expect(read("read ch 4").time).toBeNull();
    expect(read("do 3 a day").time).toBeNull();
    expect(read("13pm").time).toBeNull();
  });
});

describe("parseQuickAdd: what only looks like a date or time", () => {
  it.each([
    // Whose, not when.
    "review today's notes",
    "read for Monday’s class",
    // A problem's part, not 4am.
    "hw 4a",
    "do problems 3a and 3b",
    // A half, not January 2nd.
    "read 1/2 of the chapter",
    // From when to when: one time would lose the other.
    "office hours 5-7pm",
    "section 8:30–9:20",
    "office hours 5 to 7pm",
    "shift 9am - 5pm",
    // Nor from which day to which.
    "orientation jan 4-8",
    "trip 12/28-12/30",
    "trip dec 28 to jan 2",
    "trip 2026-12-28 to 2026-12-30",
    "study for mon/wed quiz",
    // Words of the title's own, with nothing after them to belong to.
    "check in",
    "find what the prompt asks for",
  ])("leaves %s alone", (text) => {
    expect(read(text)).toMatchObject({ title: text, date: null, time: null });
  });

  it("reads tonight's times as the evening's", () => {
    // "at 8" alone is the morning's; "tonight at 8" was 8am, hours ago.
    expect(read("email prof tonight at 8")).toMatchObject({
      title: "email prof",
      date: "2026-09-29",
      time: 20 * 60,
    });
    expect(read("run 9:30 tonight").time).toBe(21 * 60 + 30);
    expect(read("tonight at 12").time).toBe(23 * 60 + 59);
    expect(read("tonight 8am").time).toBe(8 * 60);
    expect(read("call home friday night at 9")).toMatchObject({
      title: "call home",
      date: "2026-10-02",
      time: 21 * 60,
    });
    expect(read("run friday morning at 7").time).toBe(7 * 60);
  });

  it("keeps a part of the day, or a number, that's the title's", () => {
    expect(read("sunday morning run")).toMatchObject({
      title: "morning run",
      date: "2026-10-04",
    });
    for (const text of ["read the 3rd chapter", "the 19th century essay"])
      expect(read(text)).toMatchObject({ title: text, date: null });
    expect(read("quiz the 15th 9am cmsc351")).toMatchObject({
      title: "quiz",
      date: "2026-10-15",
      time: 9 * 60,
      course: "CMSC351",
    });
  });

  it("leaves nothing of a date or time behind in the title, and takes nothing else", () => {
    expect(read("due by friday: read ch 4").title).toBe("read ch 4");
    expect(read("by 5:30 finish essay").title).toBe("finish essay");
    expect(read("essay due @ 5pm").title).toBe("essay");
    expect(read("lab report (due friday)").title).toBe("lab report");
    expect(read("lab (CMSC351, fri 5pm)").title).toBe("lab");
    // The course came off the front; the end is the title's own.
    expect(read("cmsc351 what to look for").title).toBe("what to look for");
    // A number before a dash isn't a time's start.
    expect(read("exam 2 - 5pm")).toMatchObject({ title: "exam 2", time: 1020 });
    expect(read("hw3-fri")).toMatchObject({
      title: "hw3",
      date: "2026-10-02",
    });
  });

  it("keeps the in of turning work in", () => {
    expect(read("turn in fri")).toMatchObject({
      title: "turn in",
      date: "2026-10-02",
    });
    expect(read("turn in cmsc351 essay")).toMatchObject({
      title: "turn in essay",
      course: "CMSC351",
    });
    expect(read("reading due for cmsc351").title).toBe("reading");
  });
});

describe("parseQuickAdd: courses", () => {
  it("knows only the person's courses, spaced or not, any case", () => {
    expect(read("HIST 200 reading")).toMatchObject({
      title: "reading",
      course: "HIST200",
    });
    expect(read("reading in math240")).toMatchObject({
      title: "reading",
      course: "MATH240",
    });
    // As people say its department.
    for (const text of ["cs351 pset", "pset for cs 351"])
      expect(read(text)).toMatchObject({ title: "pset", course: "CMSC351" });
    expect(read("ABCD123 reading")).toMatchObject({
      title: "ABCD123 reading",
      course: null,
    });
  });
});

describe("parseQuickAdd: taking a part off", () => {
  it("leaves its words in the title", () => {
    const parse = read("read ch 4 fri cmsc351", { ignore: new Set(["date"]) });
    expect(parse).toMatchObject({
      title: "read ch 4 fri",
      date: null,
      course: "CMSC351",
    });
    expect(parse.parts.map((p) => p.kind)).toEqual(["course"]);
  });
});

describe("quickAddFields", () => {
  it("keeps the typed words when everything was recognized", () => {
    const text = "cmsc351 fri";
    expect(quickAddFields(text, read(text))).toEqual({
      title: "cmsc351 fri",
      courseCode: "CMSC351",
      dueDate: "2026-10-02",
      dueTime: null,
    });
  });

  const friday = {
    courseCode: "MATH240",
    dueDate: "2026-10-02",
    dueTime: 9 * 60,
  };

  it("puts the words over what was there: a day clicked, or a task being edited", () => {
    const due = (text: string) => quickAddFields(text, read(text), friday);
    // Nothing read: the task keeps everything it had.
    expect(due("essay")).toEqual({ title: "essay", ...friday });
    // A time alone is on that day, not today.
    expect(due("essay 5pm")).toMatchObject({
      dueDate: "2026-10-02",
      dueTime: 17 * 60,
    });
    // A day alone keeps the time.
    expect(due("essay mon cmsc351")).toMatchObject({
      courseCode: "CMSC351",
      dueDate: "2026-10-05",
      dueTime: 9 * 60,
    });
  });

  it("has no time without a date", () => {
    expect(
      quickAddFields("essay", read("essay"), { ...friday, dueDate: null }),
    ).toMatchObject({ dueDate: null, dueTime: null });
  });

  it("adds nothing for nothing typed", () => {
    expect(quickAddFields("  ", read("  "))).toBeNull();
  });
});

describe("withoutWords", () => {
  it("takes out only the words something was picked in place of", () => {
    const text = "essay fri 5pm for hist200";
    const parse = read(text);
    expect(withoutWords(text, parse, ["date"])).toBe("essay 5pm for hist200");
    expect(withoutWords(text, parse, ["date", "time"])).toBe(
      "essay for hist200",
    );
    expect(withoutWords("essay", read("essay"), ["date"])).toBe("essay");
  });
});

describe("comingTime", () => {
  // Noon in New York.
  it("is today while it's ahead, else tomorrow", () => {
    expect(comingTime(17 * 60, NOON)).toBe("2026-09-29");
    expect(comingTime(9 * 60, NOON)).toBe("2026-09-30");
  });
});
