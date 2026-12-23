import { describe, expect, it } from "vitest";
import { type HomeShapeFacts, homeShape } from "./shape";

// Home's shape (docs/PRODUCT-MODEL.md §3, "/home"): which parts show, the
// Set up group's order, and what waits under a part still loading. Decided from this device's facts and the last visit's counts,
// so whatever arrives after the first paint fills rows already held and
// moves nothing.

const NONE: ReadonlySet<string> = new Set();
const SEPTEMBER = "2026-09-28";

/** Signed in, Fall 2026 in session, Spring 2027 next and planned, every answer in. */
const SETTLED: HomeShapeFacts = {
  nextLeads: false,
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

describe("homeShape: Set up's order", () => {
  it("leads with signing in, then what's known at the first paint, and Todo's and Chat's last", () => {
    const shape = homeShape({
      ...SETTLED,
      // Registration season: the next term is one of them.
      today: "2026-10-20",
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

  it("leaves out the next term's row where the page leads with it, and what you've closed", () => {
    const shape = homeShape({
      ...SETTLED,
      today: "2026-12-22",
      nextLeads: true,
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
  it("shows the next term beside today's, and not twice where it leads", () => {
    expect(homeShape(SETTLED).next.nextTerm).toBe(true);
    expect(homeShape({ ...SETTLED, nextLeads: true }).next.nextTerm).toBe(
      false,
    );
  });

  it("shows To review while there's someone to, and holds its rows only where the last visit had some", () => {
    expect(homeShape(SETTLED).next.reviews).toBe(true);
    expect(homeShape({ ...SETTLED, review: 0 }).next.reviews).toBe(false);
    expect(homeShape({ ...SETTLED, review: "failed" }).next.reviews).toBe(true);
    expect(homeShape(LOADING).next.reviews).toBe(false);
    expect(
      homeShape({ ...LOADING, remembered: { rows: { review: 2 } } }).next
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
