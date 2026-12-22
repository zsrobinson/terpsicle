import { describe, expect, it } from "vitest";
import { anUnpublishedCalendar, aPublishedCalendar, aTerm } from "~/fixtures";
import {
  pastChatTerms,
  pastTermRoomWords,
  pastTermRowWords,
} from "./past-terms";
import { chatRetention } from "./retention";

// Fall 2026's classes end Friday December 11: its rooms turn read-only at
// midnight starting December 22 in College Park, and are deleted 60 days
// later, at midnight starting February 20.
const fallCalendar = aPublishedCalendar({
  termId: "202608",
  classesStart: "2026-08-31",
  classesEnd: "2026-12-11",
});
const fall = aTerm({
  id: "202608",
  name: "Fall 2026",
  season: "fall",
  year: 2026,
});
const spring = aTerm();
const retention = chatRetention(fallCalendar, fall, 0);
if (!retention) throw new Error("a published calendar has a retention");
const { readOnlyAt, deleteAt } = retention;

describe("pastChatTerms", () => {
  const at = (now: number, chatTerm = spring.id) =>
    pastChatTerms(now, [spring, fall], [fallCalendar], chatTerm);

  it("is a term from the instant its rooms turn read-only until they're deleted", () => {
    expect(at(readOnlyAt - 1)).toEqual([]);
    expect(at(readOnlyAt)).toEqual([
      { termId: "202608", name: "Fall 2026", readableThrough: "2027-02-19" },
    ]);
    expect(at(deleteAt - 1).map((t) => t.termId)).toEqual(["202608"]);
    expect(at(deleteAt)).toEqual([]);
  });

  it("is never Chat's own term", () => {
    expect(at(readOnlyAt, fall.id)).toEqual([]);
  });

  it("needs a published calendar, so its date is one we can promise", () => {
    const archived = aTerm({ ...fall, status: "archived" });
    expect(
      pastChatTerms(readOnlyAt, [spring, archived], [], spring.id),
    ).toEqual([]);
    expect(
      pastChatTerms(
        readOnlyAt,
        [spring, archived],
        [anUnpublishedCalendar({ termId: "202608" })],
        spring.id,
      ),
    ).toEqual([]);
  });

  it("lists the newest first when two terms' rooms are kept at once", () => {
    // Winter's classes end January 22: read-only from February 2, while
    // Fall's are kept through February 19.
    const winterCalendar = aPublishedCalendar({
      termId: "202612",
      classesStart: "2027-01-04",
      classesEnd: "2027-01-22",
    });
    const winter = aTerm({
      id: "202612",
      name: "Winter 2027",
      season: "winter",
      year: 2027,
    });
    const now = Date.parse("2027-02-10T17:00:00Z");
    expect(
      pastChatTerms(
        now,
        [spring, winter, fall],
        [fallCalendar, winterCalendar],
        spring.id,
      ).map((t) => t.termId),
    ).toEqual(["202612", "202608"]);
  });
});

describe("past term words", () => {
  const past = {
    termId: "202608",
    name: "Fall 2026",
    readableThrough: "2027-02-19",
  };

  it("says the row's term and the last day it can be read", () => {
    expect(pastTermRowWords(past)).toBe("Fall 2026 · read-only until Feb 19");
  });

  it("says why a room of it takes no messages", () => {
    expect(pastTermRoomWords(past)).toBe(
      "This term's over. The rooms stay readable until Feb 19.",
    );
  });
});
