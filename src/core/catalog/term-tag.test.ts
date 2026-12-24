import { describe, expect, it } from "vitest";
import { aPublishedCalendar, aTerm } from "~/fixtures";
import { termStatus } from "../four-year/status";
import type { TermId } from "../schema";
import {
  chatTerm,
  classesUnderWay,
  seatsSettled,
  termTagCandidates,
  termTagOf,
  termTags,
  todayTerm,
} from "./term-tag";

const FALL_2026 = "202608";
const WINTER_2027 = "202612";
const SPRING_2027 = "202701";
const SUMMER_2027 = "202705";
const FALL_2027 = "202708";

const fall2026 = aPublishedCalendar({
  termId: FALL_2026,
  classesStart: "2026-08-31",
  classesEnd: "2026-12-11",
  noClasses: [],
});

describe("classesUnderWay", () => {
  it("is a term's first to last day of classes, not its exams", () => {
    const on = (day: string) => classesUnderWay(FALL_2026, day, fall2026);
    expect(on("2026-08-30")).toBe(false);
    expect(on("2026-08-31")).toBe(true);
    expect(on("2026-12-11")).toBe(true);
    // Finals: still Now, with no classes to list by day.
    expect(on("2026-12-14")).toBe(false);
    expect(termTags("2026-12-14", [fall2026]).now).toBe(FALL_2026);
  });

  it("without published dates, is its season's usual months", () => {
    expect(classesUnderWay(SPRING_2027, "2026-12-21", null)).toBe(false);
    expect(classesUnderWay(SPRING_2027, "2027-03-01", null)).toBe(true);
  });
});

describe("seatsSettled", () => {
  const active = aTerm({ id: FALL_2026, status: "active" });

  it("once classes are over, while Testudo still lists the term", () => {
    expect(seatsSettled("2026-12-11", fall2026, active)).toBe(false);
    expect(seatsSettled("2026-12-12", fall2026, active)).toBe(true);
  });

  it("in a term Testudo has dropped, and never on a guess at the dates", () => {
    const archived = aTerm({ id: FALL_2026, status: "archived" });
    expect(seatsSettled("2026-10-01", null, archived)).toBe(true);
    expect(seatsSettled("2027-01-10", null, active)).toBe(false);
  });
});

describe("termTags", () => {
  it("tags the term in session Now and the next fall or spring Next", () => {
    expect(termTags("2026-09-28", [])).toEqual({
      now: FALL_2026,
      next: SPRING_2027,
    });
    expect(termTags("2027-03-01", [])).toEqual({
      now: SPRING_2027,
      next: FALL_2027,
    });
  });

  it("gives winter and summer Now while they're in session, never Next", () => {
    expect(termTags("2027-01-10", [])).toEqual({
      now: WINTER_2027,
      next: SPRING_2027,
    });
    expect(termTags("2027-07-01", [])).toEqual({
      now: SUMMER_2027,
      next: FALL_2027,
    });
  });

  it("reads the published calendar, as Plan's term status does", () => {
    // The season's months say fall, but its classes haven't started.
    expect(termTags("2026-08-25", [fall2026]).now).not.toBe(FALL_2026);
    expect(termTags("2026-08-25", [fall2026]).next).toBe(FALL_2026);
    // Grades are still coming in: Fall 2026 is still Now.
    expect(termTags("2026-12-20", [fall2026]).now).toBe(FALL_2026);
    for (const today of ["2026-08-25", "2026-10-01", "2026-12-20"]) {
      const now = termTags(today, [fall2026]).now === FALL_2026;
      expect(now).toBe(
        termStatus(FALL_2026, today, [fall2026]) === "in-progress",
      );
    }
  });

  it("names every candidate it can pick", () => {
    for (const today of ["2026-01-05", "2026-06-15", "2026-12-31"]) {
      const { now, next } = termTags(today, []);
      const candidates = termTagCandidates(today);
      if (now) expect(candidates).toContain(now);
      if (next) expect(candidates).toContain(next);
    }
  });
});

describe("termTagOf", () => {
  it("is now, next or nothing", () => {
    const tags = { now: FALL_2026, next: SPRING_2027 };
    expect(termTagOf(FALL_2026, tags)).toBe("now");
    expect(termTagOf(SPRING_2027, tags)).toBe("next");
    expect(termTagOf(FALL_2027, tags)).toBeNull();
  });
});

describe("chatTerm", () => {
  // Testudo's list, as Chat reads it: ids and whether a term is archived.
  const terms = (...ids: TermId[]) => ids.map((id) => aTerm({ id }));
  const listed = terms(SUMMER_2027, SPRING_2027, WINTER_2027, FALL_2026);
  /** The terms someone has a class in. */
  const taking =
    (...ids: TermId[]) =>
    (termId: TermId) =>
      ids.includes(termId);
  const nothing = taking();
  const spring = aPublishedCalendar({
    termId: SPRING_2027,
    classesStart: "2027-01-27",
    classesEnd: "2027-05-11",
  });
  const summer = aPublishedCalendar({
    termId: SUMMER_2027,
    classesStart: "2027-06-07",
    classesEnd: "2027-08-13",
  });

  it("is the listed term in session", () => {
    expect(chatTerm("2026-09-28", listed, [fall2026], nothing)).toBe(FALL_2026);
    expect(chatTerm("2027-01-10", listed, [], taking(WINTER_2027))).toBe(
      WINTER_2027,
    );
    expect(chatTerm("2027-07-01", listed, [], taking(SUMMER_2027))).toBe(
      SUMMER_2027,
    );
  });

  it("between terms, is the next to start: a winter or summer only for someone taking it", () => {
    // December 22: Fall's rooms are read-only, Winter starts in January
    // and Spring at the end of it.
    const dec22 = (who: (termId: TermId) => boolean) =>
      chatTerm("2026-12-22", listed, [fall2026, spring], who);
    expect(dec22(taking(SPRING_2027))).toBe(SPRING_2027);
    expect(dec22(taking(WINTER_2027))).toBe(WINTER_2027);
    expect(dec22(taking(WINTER_2027, SPRING_2027))).toBe(WINTER_2027);
    // No plans at all: the spring.
    expect(dec22(nothing)).toBe(SPRING_2027);
    // Spring's grades are in by 05-25; summer's classes start on 06-07.
    expect(
      chatTerm("2027-06-01", listed, [spring, summer], taking(SUMMER_2027)),
    ).toBe(SUMMER_2027);
    expect(
      chatTerm(
        "2027-06-01",
        terms(SUMMER_2027, SPRING_2027, FALL_2027),
        [spring, summer],
        nothing,
      ),
    ).toBe(FALL_2027);
    // Before Fall 2026's first day, with nothing in session: fall.
    expect(
      chatTerm(
        "2026-08-25",
        terms(SPRING_2027, FALL_2026),
        [fall2026],
        nothing,
      ),
    ).toBe(FALL_2026);
  });

  it("a winter or summer in session is Chat's term only for someone taking it", () => {
    // Mid-January: Winter is in session, Spring is next.
    expect(chatTerm("2027-01-12", listed, [spring], taking(SPRING_2027))).toBe(
      SPRING_2027,
    );
    // Taking both: Winter until it ends, then Spring.
    const both = taking(WINTER_2027, SPRING_2027);
    expect(chatTerm("2027-01-12", listed, [spring], both)).toBe(WINTER_2027);
    expect(chatTerm("2027-01-27", listed, [spring], both)).toBe(SPRING_2027);
    // July, summer in session, with a Fall plan only: Fall.
    const july = terms(SUMMER_2027, SPRING_2027, FALL_2027);
    expect(
      chatTerm("2027-07-01", july, [spring, summer], taking(FALL_2027)),
    ).toBe(FALL_2027);
  });

  it("a fall or spring in session stays, whatever is planned next", () => {
    // October, with Fall and Spring plans: Fall.
    expect(
      chatTerm(
        "2026-10-14",
        listed,
        [fall2026, spring],
        taking(FALL_2026, SPRING_2027),
      ),
    ).toBe(FALL_2026);
    // Planning a winter class doesn't take Fall's rooms away either.
    expect(
      chatTerm("2026-10-14", listed, [fall2026], taking(WINTER_2027)),
    ).toBe(FALL_2026);
  });

  it("counts only the terms Testudo lists", () => {
    // Fall 2026 is in session, but without its catalog it has no rooms.
    expect(chatTerm("2026-09-28", terms(SPRING_2027), [], nothing)).toBe(
      SPRING_2027,
    );
  });

  it("with nothing in session or to come, is the newest listed term", () => {
    expect(
      chatTerm("2027-09-01", terms(FALL_2026, SPRING_2027), [], nothing),
    ).toBe(SPRING_2027);
    expect(chatTerm("2027-09-01", [], [], nothing)).toBeNull();
  });

  it("moves on the day the term's rooms turn read-only, not when its grades are in", () => {
    // Fall 2026's classes end 12-11: rooms take messages through 12-21.
    const fallAndSpring = terms(SPRING_2027, FALL_2026);
    const on = (day: string) =>
      chatTerm(day, fallAndSpring, [fall2026], nothing);
    expect(on("2026-12-21")).toBe(FALL_2026);
    expect(on("2026-12-22")).toBe(SPRING_2027);
    // Grades' grace ends 12-25; Chat left days before.
    expect(on("2026-12-25")).toBe(SPRING_2027);
  });

  it("passes over an archived term with no calendar, whose rooms are read-only", () => {
    const archived = aTerm({ id: SUMMER_2027, status: "archived" });
    expect(
      chatTerm(
        "2027-07-01",
        [archived, aTerm({ id: FALL_2027 })],
        [],
        taking(SUMMER_2027),
      ),
    ).toBe(FALL_2027);
  });

  it("keeps a read-only term when nothing later is listed", () => {
    expect(chatTerm("2026-12-22", terms(FALL_2026), [fall2026], nothing)).toBe(
      FALL_2026,
    );
  });
});

describe("todayTerm", () => {
  const spring2027 = aPublishedCalendar({
    termId: SPRING_2027,
    classesStart: "2027-01-27",
    classesEnd: "2027-05-11",
  });
  const winter2027 = aPublishedCalendar({
    termId: WINTER_2027,
    classesStart: "2027-01-04",
    classesEnd: "2027-01-22",
    noClasses: [],
  });
  const calendars = [fall2026, winter2027, spring2027];
  const listed = [FALL_2026, WINTER_2027, SPRING_2027];
  const none = () => false;
  const on = (
    today: string,
    planned: (termId: TermId) => boolean = none,
    list: readonly TermId[] | null = listed,
    meeting: (termId: TermId) => boolean = none,
  ) =>
    todayTerm(
      today,
      termTags(today, calendars),
      calendars,
      list,
      planned,
      meeting,
    );

  it("is the term in session until its finals are over", () => {
    // Fall 2026's last day of classes is 12-11; its chat rooms, like
    // Today, move on on the 22nd, after the exams.
    expect(on("2026-12-11")).toBe(FALL_2026);
    expect(on("2026-12-21")).toBe(FALL_2026);
    // Its grades window still makes it Now, but Today has moved on.
    expect(termTags("2026-12-22", calendars).now).toBe(FALL_2026);
    expect(on("2026-12-22")).not.toBe(FALL_2026);
  });

  it("between terms, is the next term to start that has a plan here", () => {
    expect(on("2026-12-22", (id) => id === SPRING_2027)).toBe(SPRING_2027);
    expect(on("2026-12-22", (id) => id === WINTER_2027)).toBe(WINTER_2027);
    expect(on("2026-12-22", () => true)).toBe(WINTER_2027);
  });

  it("between terms with no plan, is the next fall or spring", () => {
    expect(on("2026-12-22")).toBe(SPRING_2027);
    // Spring's grades are in by 05-25, and its finals over by 05-22.
    expect(
      todayTerm(
        "2027-05-22",
        termTags("2027-05-22", calendars),
        calendars,
        [SPRING_2027, FALL_2027],
        none,
        none,
      ),
    ).toBe(FALL_2027);
  });

  it("is a term whose plan has classes on already, once the one in session has none", () => {
    const winter = (id: TermId) => id === WINTER_2027;
    // A Winter course from November waits for Fall's classes, not its finals.
    expect(on("2026-12-11", winter, listed, winter)).toBe(FALL_2026);
    expect(on("2026-12-14", winter, listed, winter)).toBe(WINTER_2027);
    // Fall's own can run past its last day too.
    expect(on("2026-12-14", winter, listed, () => true)).toBe(FALL_2026);
    // And past the day its chat rooms close.
    expect(on("2026-12-22", none, listed, (id) => id === FALL_2026)).toBe(
      FALL_2026,
    );
    // Spring's from Monday the 25th, with Winter's rooms still open.
    const spring = (id: TermId) => id === SPRING_2027;
    expect(on("2027-01-25", spring)).toBe(WINTER_2027);
    expect(on("2027-01-25", spring, listed, spring)).toBe(SPRING_2027);
  });

  it("is never a term Testudo doesn't list, so the link always opens", () => {
    // Fall 2026 is in session, but Schedule can't open it without a listing.
    expect(on("2026-09-28", none, [SPRING_2027])).toBe(SPRING_2027);
    // Until the list is read, the term in session.
    expect(on("2026-09-28", none, null)).toBe(FALL_2026);
  });

  it("without a calendar, holds the term in session to its season's months", () => {
    expect(
      todayTerm("2026-12-28", termTags("2026-12-28", []), [], null, none, none),
    ).toBe(FALL_2026);
    expect(
      todayTerm("2027-01-02", termTags("2027-01-02", []), [], null, none, none),
    ).toBe(WINTER_2027);
  });

  it("with nothing in session or to come, is null", () => {
    expect(on("2026-09-28", none, [])).toBeNull();
  });
});
