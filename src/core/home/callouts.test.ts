import { describe, expect, it } from "vitest";
import { SyncedPrefsSchema } from "../schema";
import {
  type CalloutFacts,
  calloutThisVisit,
  DISMISSED_CALLOUTS_MAX,
  dismissedCallouts,
  inRegistrationSeason,
  isSetupCallout,
  setupCallouts,
  showsSignIn,
  withCalloutDismissed,
} from "./callouts";

// Home's setup callouts (docs/PRODUCT-MODEL.md §3, "/home"): which products
// to suggest, in what order, one at a time, decided before paint or on the
// next visit; and remembering the ones you closed.

/** Nothing set up, signed in, in Fall 2026 with Spring 2027 next. */
const NEW_STUDENT: CalloutFacts = {
  todo: { connected: false },
  chat: { active: false },
  plan: { hasPlan: false },
  nextTerm: { termId: "202701", planned: false },
  now: "202608",
};

const NONE = new Set<string>();
const SEPTEMBER = "2026-09-28";
const OCTOBER = "2026-10-20";

describe("inRegistrationSeason", () => {
  it("is October on for a spring, March to August for a fall", () => {
    expect(inRegistrationSeason("2026-09-30", "202701")).toBe(false);
    expect(inRegistrationSeason("2026-10-01", "202701")).toBe(true);
    expect(inRegistrationSeason("2026-12-20", "202701")).toBe(true);
    expect(inRegistrationSeason("2027-02-15", "202708")).toBe(false);
    expect(inRegistrationSeason("2027-04-01", "202708")).toBe(true);
    expect(inRegistrationSeason("2027-08-20", "202708")).toBe(true);
  });
});

describe("setupCallouts", () => {
  it("puts ELMS first in a term, then Chat, then the plans", () => {
    expect(setupCallouts(NEW_STUDENT, NONE, SEPTEMBER)).toEqual([
      "todo",
      "chat",
      "next-term",
      "plan",
    ]);
  });

  it("puts the next term's plan first in registration season", () => {
    expect(setupCallouts(NEW_STUDENT, NONE, OCTOBER)[0]).toBe("next-term");
  });

  it("leaves out what you've closed, and the next one moves up", () => {
    expect(
      setupCallouts(NEW_STUDENT, new Set(["todo", "chat"]), SEPTEMBER),
    ).toEqual(["next-term", "plan"]);
  });

  it("suggests nothing that's set up, or that isn't known yet", () => {
    expect(
      setupCallouts(
        {
          ...NEW_STUDENT,
          todo: { connected: null },
          chat: { active: true },
          plan: { hasPlan: true },
          nextTerm: { termId: "202701", planned: true },
        },
        NONE,
        SEPTEMBER,
      ),
    ).toEqual([]);
  });

  it("leaves out a product that's off, or that needs an account signed out", () => {
    expect(
      setupCallouts(
        { ...NEW_STUDENT, todo: null, chat: null, plan: null },
        NONE,
        SEPTEMBER,
      ),
    ).toEqual(["next-term"]);
  });

  it("between terms, has no Chat to suggest and ELMS waits behind the plan", () => {
    expect(
      setupCallouts({ ...NEW_STUDENT, now: null }, NONE, "2026-08-10"),
    ).toEqual(["next-term", "todo", "plan"]);
  });
});

describe("showsSignIn", () => {
  it("stands in for the account's parts while signed out, unless closed", () => {
    const out = { signedIn: false, signInOn: true };
    expect(showsSignIn(out, NONE)).toBe(true);
    expect(showsSignIn(out, new Set(["sign-in"]))).toBe(false);
    expect(showsSignIn({ ...out, signInOn: false }, NONE)).toBe(false);
    expect(showsSignIn({ ...out, signedIn: true }, NONE)).toBe(false);
  });
});

describe("calloutThisVisit", () => {
  it("shows the last visit's choice at once, while the facts come in", () => {
    expect(calloutThisVisit("todo", null)).toBe("todo");
  });

  it("keeps it while it still applies, even when another now ranks first", () => {
    expect(calloutThisVisit("plan", ["next-term", "plan"])).toBe("plan");
  });

  it("drops it once it's set up or closed", () => {
    expect(calloutThisVisit("todo", ["plan"])).toBeNull();
    expect(calloutThisVisit("todo", [])).toBeNull();
  });

  it("leaves a callout that only now applies for the next visit", () => {
    expect(calloutThisVisit(null, ["todo"])).toBeNull();
    expect(calloutThisVisit(undefined, null)).toBeNull();
  });

  it("ignores anything stored that isn't a setup callout", () => {
    expect(calloutThisVisit("sign-in", null)).toBeNull();
    expect(calloutThisVisit("<b>", ["todo"])).toBeNull();
    expect(isSetupCallout("next-term")).toBe(true);
    expect(isSetupCallout(3)).toBe(false);
  });
});

describe("dismissed callouts, as a synced pref", () => {
  it("adds and removes one, keeping the rest of the prefs", () => {
    const prefs = { ai: { features: false } };
    const closed = withCalloutDismissed(prefs, "todo", true);
    expect(closed).toEqual({
      ai: { features: false },
      home: { dismissed: ["todo"] },
    });
    expect(dismissedCallouts(closed)).toEqual(new Set(["todo"]));
    expect(withCalloutDismissed(closed, "todo", false)).toEqual({
      ai: { features: false },
      home: { dismissed: [] },
    });
    expect(SyncedPrefsSchema.safeParse(closed).success).toBe(true);
  });

  it("returns the same prefs when nothing changes", () => {
    const prefs = { home: { dismissed: ["plan"] } };
    expect(withCalloutDismissed(prefs, "plan", true)).toBe(prefs);
    expect(withCalloutDismissed(prefs, "todo", false)).toBe(prefs);
    expect(dismissedCallouts({})).toEqual(new Set());
  });

  it("keeps the newest few", () => {
    const prefs = {
      home: {
        dismissed: Array.from(
          { length: DISMISSED_CALLOUTS_MAX },
          (_, i) => `old-${i}`,
        ),
      },
    };
    const next = withCalloutDismissed(prefs, "chat", true);
    expect(next.home?.dismissed).toHaveLength(DISMISSED_CALLOUTS_MAX);
    expect(next.home?.dismissed.at(-1)).toBe("chat");
    expect(SyncedPrefsSchema.safeParse(next).success).toBe(true);
  });
});
