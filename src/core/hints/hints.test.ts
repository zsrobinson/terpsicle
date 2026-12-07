import { describe, expect, it } from "vitest";
import { aPlan, aPlanCourse, aProblem, aSavedCourse } from "~/fixtures";
import {
  chooseHint,
  DISMISSED_HINTS_MAX,
  dismissedHints,
  type HintFacts,
  hintsDone,
  REGISTER_HINT_COURSES,
  withHintsDismissed,
} from "./hints";

const NONE: ReadonlySet<string> = new Set();

/** One class on the week, nothing else going on. */
function facts(overrides: Partial<HintFacts> = {}): HintFacts {
  return {
    plan: aPlan(),
    readOnly: false,
    problems: [],
    classOnWeek: true,
    walkPill: false,
    canvasBusy: false,
    ...overrides,
  };
}

/** A plan with `n` placed courses. */
function planOf(n: number, registered: string[] = []) {
  return aPlan({
    courses: Array.from({ length: n }, (_, i) =>
      aPlanCourse({ courseCode: `CMSC${130 + i}` }),
    ),
    ...(registered.length > 0 ? { registered } : {}),
  });
}

describe("chooseHint", () => {
  it("says nothing beside the first visit's card", () => {
    expect(chooseHint(facts({ plan: aPlan({ courses: [] }) }), NONE)).toBe(
      null,
    );
    // Bookmarked only: the card still shows.
    expect(
      chooseHint(facts({ plan: aPlan({ courses: [aSavedCourse()] }) }), NONE),
    ).toBe(null);
  });

  it("points at a class once one is on the week", () => {
    expect(chooseHint(facts(), NONE)).toBe("class");
    // Online only: no class to click.
    expect(chooseHint(facts({ classOnWeek: false }), NONE)).toBe(null);
  });

  it("shows one hint, the most pressing", () => {
    const busy = facts({
      plan: planOf(REGISTER_HINT_COURSES),
      problems: [aProblem({ kind: "overlap" })],
      walkPill: true,
    });
    expect(chooseHint(busy, NONE)).toBe("overlap");
    expect(chooseHint(busy, new Set(["overlap"]))).toBe("walk");
    expect(chooseHint(busy, new Set(["overlap", "walk"]))).toBe("class");
    expect(chooseHint(busy, new Set(["overlap", "walk", "class"]))).toBe(
      "register",
    );
    expect(
      chooseHint(busy, new Set(["overlap", "walk", "class", "register"])),
    ).toBe(null);
  });

  it("only counts overlaps, not other problems", () => {
    const full = facts({ problems: [aProblem({ kind: "full" })] });
    expect(chooseHint(full, NONE)).toBe("class");
  });

  it("points at Register once a plan looks ready, until something's registered", () => {
    const seen = new Set(["class"]);
    expect(
      chooseHint(facts({ plan: planOf(REGISTER_HINT_COURSES - 1) }), seen),
    ).toBe(null);
    expect(
      chooseHint(facts({ plan: planOf(REGISTER_HINT_COURSES) }), seen),
    ).toBe("register");
    expect(
      chooseHint(
        facts({ plan: planOf(REGISTER_HINT_COURSES, ["CMSC130-0101"]) }),
        seen,
      ),
    ).toBe(null);
  });

  it("stays quiet while the canvas says something else, on a shared plan, and while problems are checked", () => {
    expect(chooseHint(facts({ canvasBusy: true }), NONE)).toBe(null);
    expect(chooseHint(facts({ readOnly: true }), NONE)).toBe(null);
    expect(chooseHint(facts({ problems: null }), NONE)).toBe(null);
  });
});

describe("hintsDone", () => {
  it("counts a hint's advice taken", () => {
    const plan = aPlan();
    expect(hintsDone({ tab: "courses", drill: null, plan })).toEqual([]);
    expect(hintsDone({ tab: "problems", drill: null, plan })).toEqual([
      "overlap",
    ]);
    expect(hintsDone({ tab: "courses", drill: "connection", plan })).toEqual([
      "walk",
    ]);
    expect(hintsDone({ tab: "register", drill: null, plan })).toEqual([
      "register",
    ]);
    expect(
      hintsDone({
        tab: "courses",
        drill: null,
        plan: planOf(1, ["CMSC130-0101"]),
      }),
    ).toEqual(["register"]);
    expect(hintsDone({ tab: "courses", drill: null, plan: null })).toEqual([]);
  });
});

describe("finished hints, as a synced pref", () => {
  it("adds hints once, keeping the other prefs", () => {
    const prefs = { home: { dismissed: ["todo"] } };
    const next = withHintsDismissed(prefs, ["class", "class"]);
    expect(next).toEqual({
      home: { dismissed: ["todo"] },
      hints: { dismissed: ["class"] },
    });
    expect(dismissedHints(next)).toEqual(new Set(["class"]));
    expect(dismissedHints({})).toEqual(new Set());
  });

  it("returns the same prefs when nothing changes, so nothing is saved", () => {
    const prefs = { hints: { dismissed: ["walk"] } };
    expect(withHintsDismissed(prefs, ["walk"])).toBe(prefs);
    expect(withHintsDismissed(prefs, [])).toBe(prefs);
  });

  it("keeps the newest when the list is full", () => {
    const prefs = {
      hints: {
        dismissed: Array.from(
          { length: DISMISSED_HINTS_MAX },
          (_, i) => `old-${i}`,
        ),
      },
    };
    const next = withHintsDismissed(prefs, ["overlap"]);
    expect(next.hints?.dismissed).toHaveLength(DISMISSED_HINTS_MAX);
    expect(next.hints?.dismissed.at(-1)).toBe("overlap");
  });
});
