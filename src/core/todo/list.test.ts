import { describe, expect, it } from "vitest";
import { anOwnTask, aTodoFeedState, aTodoItem } from "~/fixtures";
import type { TodoFetchError } from "../schema";
import {
  compareItems,
  courseChatTerm,
  dayLabel,
  dueTimeLabel,
  dueWords,
  feedWords,
  fetchProblemWords,
  isOverdue,
  isStale,
  itemCourse,
  listRange,
  newYorkClock,
  TODO_OPEN_REFRESH_MS,
} from "./list";

// 2026-09-29 is a Tuesday.
const TODAY = "2026-09-29";
const NOW = Date.parse("2026-09-29T16:00:00.000Z");

const item = (uid: string, dueDate: string, extra = {}) =>
  aTodoItem({ uid, dueDate, dueAt: null, title: uid, ...extra });

describe("listRange", () => {
  it("reaches four weeks back, for the chart, and fits inside todo/list's 120 days", () => {
    expect(listRange(TODAY)).toEqual({ from: "2026-09-01", to: "2026-12-29" });
    const { from, to } = listRange(TODAY);
    expect((Date.parse(to) - Date.parse(from)) / 86_400_000).toBeLessThan(120);
  });
});

describe("isOverdue", () => {
  it("is past its time, or past its day when it has none", () => {
    const at = (dueAt: string | null, dueDate: string | null) =>
      isOverdue(aTodoItem({ dueAt, dueDate }), NOW, TODAY);
    expect(at("2026-09-29T15:59:00.000Z", TODAY)).toBe(true);
    expect(at("2026-09-29T16:01:00.000Z", TODAY)).toBe(false);
    // Its first minute past is "Due now", not overdue yet.
    expect(at("2026-09-29T15:59:01.000Z", TODAY)).toBe(false);
    // Due any time today: not late until tomorrow.
    expect(at(null, TODAY)).toBe(false);
    expect(at(null, "2026-09-28")).toBe(true);
    expect(at(null, null)).toBe(false);
  });
});

describe("newYorkClock and dueTimeLabel", () => {
  it("reads the New York wall clock in daylight and standard time", () => {
    expect(newYorkClock(Date.parse("2026-09-30T03:59:00.000Z"))).toEqual({
      date: "2026-09-29",
      minutes: 23 * 60 + 59,
    });
    expect(newYorkClock(Date.parse("2026-12-01T18:00:00.000Z"))).toEqual({
      date: "2026-12-01",
      minutes: 13 * 60,
    });
  });

  it("reads the repeated hour after daylight time ends as standard time", () => {
    // 1:30am happens twice on 2026-11-01; 06:30Z is the second one.
    expect(newYorkClock(Date.parse("2026-11-01T06:30:00.000Z"))).toEqual({
      date: "2026-11-01",
      minutes: 90,
    });
  });

  it("says the time, or All day", () => {
    expect(dueTimeLabel(aTodoItem())).toBe("11:59pm");
    expect(dueTimeLabel(aTodoItem({ dueAt: "2026-10-02T17:00:00.000Z" }))).toBe(
      "1pm",
    );
    expect(dueTimeLabel(aTodoItem({ dueAt: null }))).toBe("All day");
  });

  it('says "ET" for a viewer on another clock, never on an all-day item', () => {
    expect(dueTimeLabel(aTodoItem(), { eastern: true })).toBe("11:59pm ET");
    expect(dueTimeLabel(aTodoItem({ dueAt: null }), { eastern: true })).toBe(
      "All day",
    );
  });
});

describe("days and weeks", () => {
  it("names days near today, and the rest by weekday and date", () => {
    expect(dayLabel(TODAY, TODAY)).toBe("Today");
    expect(dayLabel("2026-09-30", TODAY)).toBe("Tomorrow");
    expect(dayLabel("2026-09-28", TODAY)).toBe("Yesterday");
    expect(dayLabel("2026-10-02", TODAY)).toBe("Friday, Oct 2");
  });

  it("sorts by date, all-day first, then time, then title", () => {
    const late = aTodoItem({ uid: "a", title: "B", dueDate: TODAY });
    const allDay = aTodoItem({ uid: "b", dueAt: null, dueDate: TODAY });
    const early = aTodoItem({
      uid: "c",
      dueDate: TODAY,
      dueAt: "2026-09-29T14:00:00.000Z",
    });
    const sameTime = aTodoItem({ uid: "d", title: "A", dueDate: TODAY });
    const before = aTodoItem({ uid: "e", dueDate: "2026-09-28" });
    expect(
      [late, allDay, early, sameTime, before]
        .sort(compareItems)
        .map((i) => i.uid),
    ).toEqual(["e", "b", "c", "d", "a"]);
  });
});

describe("itemCourse", () => {
  const crossListed = aTodoItem({
    uid: "x",
    courseLabel: "CMSC216/ENEE222-0101: Computer Systems",
    courseCode: "CMSC216",
  });

  it("picks the code that's in the person's plans, else the first", () => {
    expect(itemCourse(crossListed, new Set(["ENEE222"]))).toBe("ENEE222");
    expect(itemCourse(crossListed, new Set())).toBe("CMSC216");
    expect(
      itemCourse({ courseLabel: "Advising", courseCode: null }, new Set()),
    ).toBeNull();
  });
});

describe("the sync's words", () => {
  const ago = (minutes: number) =>
    new Date(NOW - minutes * 60_000).toISOString();

  it("says when the feed was read", () => {
    expect(feedWords(null, NOW)).toEqual({
      synced: null,
      problem: null,
      stale: false,
    });
    expect(
      feedWords(
        aTodoFeedState({ lastSuccessAt: ago(14), lastFetchAt: ago(14) }),
        NOW,
      ),
    ).toEqual({
      synced: "ELMS synced 14 minutes ago",
      problem: null,
      stale: false,
    });
  });

  it("keeps the last read in view when a try fails, and says what's next", () => {
    expect(
      feedWords(
        aTodoFeedState({
          lastSuccessAt: ago(14),
          lastFetchAt: ago(0),
          lastError: "timeout",
        }),
        NOW,
      ),
    ).toEqual({
      synced: "ELMS last synced 14 minutes ago",
      problem: "ELMS didn't answer the last try. We'll keep trying.",
      stale: true,
    });
    expect(
      feedWords(
        aTodoFeedState({ lastSuccessAt: null, lastError: "network" }),
        NOW,
      ),
    ).toEqual({
      synced: null,
      problem: "ELMS didn't answer the last try. We'll keep trying.",
      stale: true,
    });
    // A failure from before the last success is over.
    expect(
      feedWords(
        aTodoFeedState({
          lastSuccessAt: ago(5),
          lastFetchAt: ago(5),
          lastError: "timeout",
        }),
        NOW,
      ).problem,
    ).toBeNull();
  });

  it("calls a read over two hours old stale, with nothing failed", () => {
    expect(
      feedWords(
        aTodoFeedState({ lastSuccessAt: ago(185), lastFetchAt: ago(185) }),
        NOW,
      ),
    ).toEqual({
      synced: "ELMS last synced 3 hours ago",
      problem: null,
      stale: true,
    });
  });

  it("says a broken feed needs a new link", () => {
    expect(feedWords(aTodoFeedState({ status: "broken" }), NOW)).toEqual({
      synced: null,
      problem: "ELMS stopped sharing your calendar. Paste a new link.",
      stale: true,
    });
  });

  it.each<[TodoFetchError, string]>([
    ["timeout", "ELMS didn't answer the last try. We'll keep trying."],
    ["http-503", "ELMS had trouble on the last try. We'll keep trying."],
    ["http-429", "ELMS asked us to slow down. We'll keep trying."],
    [
      "http-400",
      "ELMS didn't recognize your link on the last try. If you reset it in ELMS, paste the new one.",
    ],
    [
      "http-404",
      "ELMS didn't recognize your link on the last try. If you reset it in ELMS, paste the new one.",
    ],
    [
      "not-a-calendar",
      "ELMS didn't send your calendar on the last try. We'll keep trying. If it keeps happening, paste your link again.",
    ],
    [
      "too-large",
      "Your ELMS calendar has grown too big for us to read. Tell us with Feedback and we'll look into it.",
    ],
    ["key", "We couldn't open your saved link. Paste it again."],
    [
      "http-418",
      "ELMS answered with an error on the last try. We'll keep trying.",
    ],
  ])("says what %s means, never the link", (code, words) => {
    expect(fetchProblemWords(code)).toBe(words);
  });
});

describe("opening the list", () => {
  it("asks ELMS again on open when the last read is over 10 minutes old", () => {
    const at = (ms: number) => new Date(NOW - ms).toISOString();
    expect(isStale(null, NOW)).toBe(false);
    expect(isStale(aTodoFeedState({ status: "broken" }), NOW)).toBe(false);
    expect(isStale(aTodoFeedState({ lastSuccessAt: null }), NOW)).toBe(true);
    expect(
      isStale(aTodoFeedState({ lastSuccessAt: at(TODO_OPEN_REFRESH_MS) }), NOW),
    ).toBe(false);
    expect(
      isStale(
        aTodoFeedState({ lastSuccessAt: at(TODO_OPEN_REFRESH_MS + 1) }),
        NOW,
      ),
    ).toBe(true);
  });
});

describe("courseChatTerm", () => {
  const due = (dueDate: string) => aTodoItem({ dueDate });
  it("is the term the next item is due in", () => {
    expect(
      courseChatTerm([due("2026-10-02"), due("2026-09-20")], "2026-09-27"),
    ).toBe("202608");
    // Only past work: the latest of it.
    expect(
      courseChatTerm([due("2026-12-15"), due("2026-11-01")], "2027-02-10"),
    ).toBe("202608");
    expect(courseChatTerm([], "2026-09-27")).toBeNull();
  });

  it("counts January's first weeks as the spring they lead into", () => {
    expect(courseChatTerm([due("2027-01-20")], "2027-01-10")).toBe("202701");
  });

  it("is today's term for own tasks with no date", () => {
    expect(courseChatTerm([anOwnTask()], "2026-09-27")).toBe("202608");
    // A dated item still decides.
    expect(courseChatTerm([anOwnTask(), due("2027-01-20")], "2026-12-20")).toBe(
      "202701",
    );
  });
});

describe("own tasks with no date", () => {
  const undated = (uid: string, extra = {}) =>
    anOwnTask({ uid: `own-${uid}-0000`, title: uid, ...extra });

  it("sort after every dated item", () => {
    const later = item("later", "2026-12-01");
    expect(
      [undated("a"), later, item("soon", TODAY)]
        .sort(compareItems)
        .map((i) => i.title),
    ).toEqual(["soon", "later", "a"]);
  });

  it("say No date", () => {
    expect(dueWords(undated("x"), TODAY)).toBe("No date");
    expect(dueWords(item("x", "2026-10-02"), TODAY)).toBe(
      "Friday, Oct 2 · All day",
    );
  });
});
