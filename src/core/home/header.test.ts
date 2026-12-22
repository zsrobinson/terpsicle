import { describe, expect, it } from "vitest";
import { aFourYear, aPlan, aPlanCourse, aPublishedCalendar } from "~/fixtures";
import { termTags, todayTerm } from "../catalog/term-tag";
import type { IsoDate, TermId } from "../schema";
import {
  homeStatusLine,
  homeTitle,
  isHomeEmpty,
  registeringTerm,
} from "./header";
import { termStartNote } from "./today";

// Home's header (docs/PRODUCT-MODEL.md §3, "/home"): the day as the title,
// the week of the term under it, and when Home is empty.

describe("homeTitle", () => {
  it("names the day in full", () => {
    expect(homeTitle("2026-12-07")).toBe("Monday, December 7");
    expect(homeTitle("2027-02-01")).toBe("Monday, February 1");
    expect(homeTitle("2026-09-26")).toBe("Saturday, September 26");
  });
});

describe("homeStatusLine", () => {
  const fall = aPublishedCalendar({
    termId: "202608",
    classesStart: "2026-08-31",
    classesEnd: "2026-12-11",
  });
  const spring = aPublishedCalendar({
    termId: "202701",
    classesStart: "2027-01-27",
    classesEnd: "2027-05-11",
  });

  it("counts the week of classes from the published calendar", () => {
    expect(homeStatusLine("2026-12-07", "202608", [fall])).toBe(
      "Week 15 of Fall 2026",
    );
    expect(homeStatusLine("2026-08-31", "202608", [fall])).toBe(
      "Week 1 of Fall 2026",
    );
  });

  it("names the term around its classes, or before its calendar loads", () => {
    expect(homeStatusLine("2026-12-15", "202608", [fall])).toBe("Fall 2026");
    expect(homeStatusLine("2026-12-07", "202608", [])).toBe("Fall 2026");
  });

  it("says when a term still to start begins", () => {
    expect(homeStatusLine("2026-12-22", "202701", [fall, spring])).toBe(
      "Spring 2027 starts Wednesday, January 27",
    );
    expect(homeStatusLine("2026-12-22", "202701", [fall])).toBe("Spring 2027");
  });

  it("says when there's no term to name", () => {
    expect(homeStatusLine("2027-01-10", null, [])).toBe("Between semesters");
  });
});

// The line under the date and Today's card name one term, Today's term,
// and say when its classes start in one place.
describe("Home's status line and Today, together", () => {
  const fall = aPublishedCalendar({
    termId: "202608",
    classesStart: "2026-08-31",
    classesEnd: "2026-12-11",
  });
  const spring = aPublishedCalendar({
    termId: "202701",
    classesStart: "2027-01-27",
    classesEnd: "2027-05-11",
  });
  const calendars = [fall, spring];
  const page = (today: IsoDate, planned: readonly TermId[] = []) => {
    const termId = todayTerm(
      today,
      termTags(today, calendars),
      calendars,
      ["202608", "202701"],
      (t) => planned.includes(t),
    );
    const calendar = calendars.find((c) => c.termId === termId) ?? null;
    return {
      status: homeStatusLine(today, termId, calendars),
      today: termId && termStartNote(termId, calendar, today),
    };
  };

  it("is Fall 2026 through its finals, with Today's own words", () => {
    // The last day of classes is 12-11, finals end before the 22nd.
    expect(page("2026-12-11")).toEqual({
      status: "Week 15 of Fall 2026",
      today: null,
    });
    expect(page("2026-12-21", ["202701"])).toEqual({
      status: "Fall 2026",
      today: null,
    });
  });

  it("is Spring 2027 from the day after, the start said once", () => {
    for (const planned of [[], ["202701"]] as const)
      expect(page("2026-12-22", planned)).toEqual({
        status: "Spring 2027 starts Wednesday, January 27",
        today: "No classes today.",
      });
    expect(page("2027-01-26").today).toBe("No classes today.");
  });

  it("counts Spring's weeks from its first day", () => {
    expect(page("2027-01-27")).toEqual({
      status: "Week 1 of Spring 2027",
      today: null,
    });
  });
});

describe("registeringTerm", () => {
  it("is the next fall or spring, else the one in session", () => {
    expect(registeringTerm({ now: "202608", next: "202701" })).toBe("202701");
    expect(registeringTerm({ now: "202608", next: null })).toBe("202608");
    expect(registeringTerm({ now: null, next: null })).toBeNull();
  });
});

describe("isHomeEmpty", () => {
  it("is empty with no plan anywhere", () => {
    expect(isHomeEmpty({ plans: [], fourYear: null })).toBe(true);
    // A plan with nothing in it is no plan yet.
    expect(
      isHomeEmpty({ plans: [aPlan({ courses: [] })], fourYear: null }),
    ).toBe(true);
  });

  it("isn't, with a course in any term's plan or a four-year plan", () => {
    expect(
      isHomeEmpty({
        plans: [aPlan({ courses: [aPlanCourse()] })],
        fourYear: null,
      }),
    ).toBe(false);
    expect(isHomeEmpty({ plans: [], fourYear: aFourYear() })).toBe(false);
  });
});
