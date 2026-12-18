import { describe, expect, it } from "vitest";
import { type HomeShapeFacts, homeShape } from "./shape";

// Home's shape (docs/PRODUCT-MODEL.md §3, "/home"): which parts show, the
// Set up group's order, the columns, and what waits under a part still
// loading. Decided from this device's facts and the last visit's counts,
// so whatever arrives after the first paint fills rows already held and
// moves nothing.

const NONE: ReadonlySet<string> = new Set();
const SEPTEMBER = "2026-09-28";

/** Signed in, Fall 2026 in session, Spring 2027 next and planned, every answer in. */
const SETTLED: HomeShapeFacts = {
  empty: false,
  nextPlanned: true,
  fourYear: true,
  week: { state: "connected" },
  chat: { rows: 1 },
  review: 2,
  callouts: {
    todo: { connected: true },
    chat: { active: true },
    plan: { hasPlan: true },
    nextTerm: { termId: "202701", planned: true },
    now: "202608",
  },
  account: { signedIn: true, signInOn: true },
  dismissed: NONE,
  ready: true,
  today: SEPTEMBER,
  remembered: {},
  decided: null,
};

/** Signed in, nothing set up but a plan for Fall 2026, before Todo and Chat answer. */
const LOADING: HomeShapeFacts = {
  ...SETTLED,
  nextPlanned: false,
  fourYear: false,
  week: { state: "loading" },
  chat: { rows: "loading" },
  review: "loading",
  callouts: {
    todo: { connected: null },
    chat: { active: null },
    plan: null,
    nextTerm: { termId: "202701", planned: true },
    now: "202608",
  },
};

describe("homeShape: the columns", () => {
  it("takes two when Next and beyond has two parts or more, one otherwise", () => {
    expect(homeShape(SETTLED).columns).toBe(2);
    // To review alone: one column.
    expect(
      homeShape({ ...SETTLED, nextPlanned: false, fourYear: false }).columns,
    ).toBe(1);
  });

  it("on a first visit, counts Set up's rows from what this device knows, before they settle", () => {
    // Signed out, no count remembered: signing in is a row, so To review
    // has company from the first paint (it used to paint one column and
    // then jump to two).
    const signedOut: HomeShapeFacts = {
      ...SETTLED,
      nextPlanned: false,
      fourYear: false,
      account: { signedIn: false, signInOn: true },
      callouts: { ...SETTLED.callouts, todo: null, chat: null, plan: null },
      dismissed: null,
      ready: false,
    };
    const shape = homeShape(signedOut);
    expect(shape.setup).toEqual([]);
    expect(shape.columns).toBe(2);
  });

  it("keeps the columns this visit chose, whatever arrives after", () => {
    // Only Todo's and Chat's rows: none at the first paint, then two, then
    // none once they turn out set up. The columns stay as they painted.
    const first = homeShape({ ...LOADING, remembered: { rows: { setup: 2 } } });
    expect(first.columns).toBe(2);
    const decided = first.columns;
    expect(homeShape({ ...LOADING, decided }).columns).toBe(2);
    expect(
      homeShape({
        ...LOADING,
        callouts: {
          ...LOADING.callouts,
          todo: { connected: true },
          chat: { active: true },
        },
        decided,
      }).columns,
    ).toBe(2);
    expect(homeShape({ ...SETTLED, decided: 1 }).columns).toBe(1);
  });

  it("paints with the last visit's columns, before the plans and the terms are read", () => {
    // A returning visit: at the first paint nothing says the next term is
    // planned or there's a four-year plan, so the count alone would say
    // one column and the plans' arrival two, moving the title over.
    const firstPaint: HomeShapeFacts = {
      ...LOADING,
      ready: false,
      remembered: { rows: { setup: 0 }, columns: 2 },
    };
    const first = homeShape(firstPaint);
    expect(first.columns).toBe(2);
    // Kept once painted, whatever the plans say.
    expect(
      homeShape({
        ...SETTLED,
        nextPlanned: false,
        fourYear: false,
        decided: first.columns,
      }).columns,
    ).toBe(2);
    // No visit before: what this device knows at the first paint.
    expect(
      homeShape({ ...firstPaint, remembered: { rows: { setup: 0 } } }).columns,
    ).toBe(1);
  });

  it("goes by the last visit's settled count over a guess", () => {
    expect(
      homeShape({ ...LOADING, remembered: { rows: { setup: 0 } } }).columns,
    ).toBe(1);
    expect(
      homeShape({ ...LOADING, remembered: { rows: { setup: 3 } } }).columns,
    ).toBe(2);
  });
});

describe("homeShape: what it remembers", () => {
  it("remembers Set up's count only once every row it could have is known", () => {
    // Todo and Chat still loading: the in-between count isn't stored.
    const early = homeShape({
      ...LOADING,
      callouts: { ...LOADING.callouts, plan: { hasPlan: false } },
    });
    expect(early.setup).toEqual(["plan"]);
    expect(early.remember.setup).toBeNull();

    const settled = homeShape({
      ...LOADING,
      callouts: {
        ...LOADING.callouts,
        todo: { connected: false },
        chat: { active: false },
        plan: { hasPlan: false },
      },
    });
    expect(settled.setup).toEqual(["plan", "todo", "chat"]);
    expect(settled.remember.setup).toBe(3);
  });

  it("remembers the columns every part asked for, once everything has answered", () => {
    // Painted in one, but two parts turned up: the next visit paints two.
    expect(homeShape({ ...SETTLED, decided: 1 }).remember.columns).toBe(2);
    expect(
      homeShape({ ...SETTLED, nextPlanned: false, fourYear: false }).remember
        .columns,
    ).toBe(1);
    // The terms or the account still out (`ready`), or Todo and Chat: not yet.
    expect(homeShape({ ...SETTLED, ready: false }).remember.columns).toBeNull();
    expect(homeShape(LOADING).remember.columns).toBeNull();
  });

  it("remembers nothing until the closed rows are read and the account has answered", () => {
    expect(
      homeShape({ ...SETTLED, dismissed: null }).remember.setup,
    ).toBeNull();
    expect(homeShape({ ...SETTLED, ready: false }).remember.setup).toBeNull();
    expect(homeShape(SETTLED).remember.setup).toBe(0);
  });
});

describe("homeShape: Set up's order", () => {
  it("leads with signing in, then what's known at the first paint, and Todo's and Chat's last", () => {
    const shape = homeShape({
      ...SETTLED,
      fourYear: false,
      account: { signedIn: false, signInOn: true },
      callouts: {
        todo: { connected: false },
        chat: { active: false },
        plan: { hasPlan: false },
        nextTerm: { termId: "202701", planned: false },
        now: "202608",
      },
    });
    // setupCallouts ranks Todo first in a term; it still joins the end.
    expect(shape.setup).toEqual([
      "sign-in",
      "next-term",
      "plan",
      "todo",
      "chat",
    ]);
  });

  it("leaves out the next term's row with no plan anywhere, and what you've closed", () => {
    const shape = homeShape({
      ...SETTLED,
      empty: true,
      callouts: {
        ...SETTLED.callouts,
        plan: { hasPlan: false },
        nextTerm: { termId: "202701", planned: false },
      },
      dismissed: new Set(["plan"]),
    });
    expect(shape.setup).toEqual([]);
  });
});

describe("homeShape: which parts show", () => {
  it("always shows To review, the phone's way to Reviews", () => {
    expect(homeShape({ ...SETTLED, review: 0 }).next.reviews).toBe(true);
    expect(
      homeShape({ ...LOADING, remembered: { rows: { review: 0 } } }).next
        .reviews,
    ).toBe(true);
  });

  it("shows This week once ELMS is connected, and while loading unless the last visit had none", () => {
    expect(homeShape(SETTLED).now.week).toBe(true);
    expect(homeShape({ ...SETTLED, week: { state: "none" } }).now.week).toBe(
      false,
    );
    expect(homeShape({ ...SETTLED, week: null }).now.week).toBe(false);
    expect(homeShape(LOADING).now.week).toBe(true);
    expect(
      homeShape({ ...LOADING, remembered: { rows: { week: 0 } } }).now.week,
    ).toBe(false);
  });

  it("shows This week and unread chat when they fail to load, whatever the last visit had", () => {
    const failed = homeShape({
      ...LOADING,
      week: { state: "failed" },
      chat: { rows: "failed" },
      remembered: { rows: { week: 0, chat: 0 } },
    });
    expect(failed.now).toEqual({ week: true, chat: true });
    expect(
      homeShape({
        ...LOADING,
        week: { state: "failed" },
        chat: { rows: "failed" },
      }).now,
    ).toEqual({ week: true, chat: true });
  });

  it("lists unread chat while it loads, unless the last visit had none", () => {
    expect(homeShape(LOADING).now.chat).toBe(true);
    expect(
      homeShape({ ...LOADING, remembered: { rows: { chat: 0 } } }).now.chat,
    ).toBe(false);
    expect(
      homeShape({
        ...LOADING,
        chat: { rows: 1 },
        remembered: { rows: { chat: 0 } },
      }).now.chat,
    ).toBe(true);
    expect(homeShape({ ...SETTLED, chat: null }).now.chat).toBe(false);
  });
});

describe("homeShape: what waits", () => {
  it("holds what's under a loading part no visit remembered rows for", () => {
    const shape = homeShape(LOADING);
    expect(shape.unsettled).toEqual({ week: true, chat: true, review: true });
  });

  it("holds what's under a loading part remembered as empty, which would push it on arriving", () => {
    const shape = homeShape({
      ...LOADING,
      remembered: { rows: { week: 0, chat: 0, review: 0 } },
    });
    expect(shape.unsettled).toEqual({ week: true, chat: true, review: true });
  });

  it("holds nothing under a part whose rows are held, or that has answered", () => {
    expect(
      homeShape({
        ...LOADING,
        remembered: { rows: { week: 2, chat: 1, review: 3 } },
      }).unsettled,
    ).toEqual({ week: false, chat: false, review: false });
    expect(homeShape(SETTLED).unsettled).toEqual({
      week: false,
      chat: false,
      review: false,
    });
    expect(
      homeShape({
        ...LOADING,
        week: { state: "failed" },
        chat: { rows: "failed" },
        review: "failed",
      }).unsettled,
    ).toEqual({ week: false, chat: false, review: false });
  });
});
