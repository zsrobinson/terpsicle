import { afterEach, describe, expect, it } from "vitest";
import {
  BOOT_ATTRS,
  bootEmpty,
  bootHintsInitScript,
  bootSidebarOpen,
  FLAGS_KEY,
  FRAME_KEY,
  frameSnapshotOf,
  readFrame,
  rememberFourYear,
  rememberFrame,
  SIGNED_IN_KEY,
} from "./boot-hints";

// The frame snapshot (docs/PRODUCT-MODEL.md §2.2): kept as the app changes,
// and painted by the head script before the page's code runs.

const root = () => document.documentElement;

/** The head script, as the document's head runs it. */
function runHeadScript() {
  new Function(bootHintsInitScript)();
}

afterEach(() => {
  localStorage.clear();
  for (const name of root().getAttributeNames())
    if (name.startsWith("data-boot-")) root().removeAttribute(name);
  root().removeAttribute("style");
  window.history.replaceState(null, "", "/");
  window.innerWidth = 1024;
});

describe("a page asked for with a session (src/routes/__root.tsx)", () => {
  it("is signed in from the first frame, whatever this browser kept", () => {
    for (const kept of [null, "0", "1"]) {
      if (kept === null) localStorage.removeItem(SIGNED_IN_KEY);
      else localStorage.setItem(SIGNED_IN_KEY, kept);
      root().setAttribute(BOOT_ATTRS.account, "in");
      runHeadScript();
      expect(root().getAttribute(BOOT_ATTRS.account)).toBe("in");
      expect(localStorage.getItem(SIGNED_IN_KEY)).toBe("1");
    }
  });

  it("loads Plan as a plan only where nothing's known of this browser", () => {
    root().setAttribute(BOOT_ATTRS.account, "in");
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.fourYear)).toBe(true);
    // Seen here before, and it had no plan then.
    root().removeAttribute(BOOT_ATTRS.fourYear);
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.fourYear)).toBe(false);
  });

  it("without one, is what this browser last saw", () => {
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.account)).toBe("out");
    expect(root().hasAttribute(BOOT_ATTRS.fourYear)).toBe(false);
  });
});

describe("rememberFrame", () => {
  it("keeps each part as it changes, and forgets one set to undefined", () => {
    rememberFrame({ initials: "TS" });
    rememberFrame({ term: { name: "Spring 2027", short: "Spring ’27" } });
    rememberFrame({ sidebar: "closed" });
    expect(readFrame()).toEqual({
      initials: "TS",
      term: { name: "Spring 2027", short: "Spring ’27" },
      sidebar: "closed",
    });
    rememberFrame({ initials: undefined, sidebar: undefined });
    expect(readFrame()).toEqual({
      term: { name: "Spring 2027", short: "Spring ’27" },
    });
  });

  it("leaves nothing in storage once it holds nothing", () => {
    rememberFrame({ sidebar: "closed" });
    rememberFrame({ sidebar: undefined });
    expect(localStorage.getItem(FRAME_KEY)).toBeNull();
  });

  it("never keeps words CSS could break out of", () => {
    rememberFrame({ initials: 'A"}' });
    rememberFrame({ term: { name: "Fall 2026", short: "x\\" } });
    expect(readFrame()).toEqual({});
  });
});

describe("frameSnapshotOf", () => {
  it("drops what the head script wouldn't paint", () => {
    expect(
      frameSnapshotOf({
        initials: "ABCD",
        term: { name: "Fall 2026" },
        sidebar: "open",
        name: "Test Student",
      }),
    ).toEqual({});
    expect(frameSnapshotOf("TS")).toEqual({});
    expect(frameSnapshotOf(null)).toEqual({});
  });

  it("keeps the week's hours only on the hour, in a day, in order", () => {
    expect(frameSnapshotOf({ hours: { start: 480, end: 1080 } })).toEqual({
      hours: { start: 480, end: 1080 },
    });
    // And whether the week had a section with no set time (review round
    // 18), only as true.
    expect(
      frameSnapshotOf({ hours: { start: 480, end: 1200, untimed: true } }),
    ).toEqual({ hours: { start: 480, end: 1200, untimed: true } });
    expect(
      frameSnapshotOf({ hours: { start: 480, end: 1200, untimed: "yes" } }),
    ).toEqual({ hours: { start: 480, end: 1200 } });
    for (const hours of [
      { start: 490, end: 1080 },
      { start: 1080, end: 480 },
      { start: 480, end: 1500 },
      { start: "480", end: 1080 },
    ])
      expect(frameSnapshotOf({ hours })).toEqual({});
  });
});

describe("the head script", () => {
  it("marks Schedule empty where nothing's kept, or it was left empty", () => {
    const marked = () => {
      root().removeAttribute(BOOT_ATTRS.empty);
      runHeadScript();
      return root().hasAttribute(BOOT_ATTRS.empty);
    };
    expect(marked()).toBe(true);
    // Been here, and never to Schedule since it was noted: nobody's told
    // theirs is empty on a guess.
    localStorage.setItem(SIGNED_IN_KEY, "0");
    expect(marked()).toBe(false);
    rememberFrame({ empty: "plan-a" });
    expect(marked()).toBe(true);
    expect(bootEmpty()).toBe(true);
    // A link to it, to another schedule, and to another term.
    for (const [search, empty] of [
      ["?term=202701&planId=plan-a", true],
      ["?term=202701&planId=plan-b", false],
      ["?term=202608", false],
    ] as const) {
      window.history.replaceState(null, "", `/schedule${search}`);
      expect(marked(), search).toBe(empty);
    }
    window.history.replaceState(null, "", "/schedule");
    // Its term is over: the next one's schedule could have classes.
    rememberFrame({
      term: { name: "Fall 2020", short: "Fall ’20", until: "2020-12-20" },
    });
    expect(marked()).toBe(false);
    rememberFrame({ term: undefined, fourYear: true });
    expect(marked()).toBe(true);
    expect(bootEmpty()).toBe(false);
    rememberFrame({ empty: undefined });
    expect(marked()).toBe(false);
  });

  it("paints the term, the initials and a closed sidebar from the snapshot", () => {
    localStorage.setItem(SIGNED_IN_KEY, "1");
    rememberFrame({
      initials: "TS",
      term: { name: "Spring 2027", short: "Spring ’27" },
      sidebar: "closed",
    });
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.account)).toBe("in");
    expect(root().style.getPropertyValue(BOOT_ATTRS.initials)).toBe('"TS"');
    expect(root().hasAttribute(BOOT_ATTRS.term)).toBe(true);
    expect(root().style.getPropertyValue(BOOT_ATTRS.termName)).toBe(
      '"Spring 2027"',
    );
    expect(root().style.getPropertyValue(BOOT_ATTRS.termShort)).toBe(
      '"Spring ’27"',
    );
    expect(bootSidebarOpen()).toBe(false);
  });

  it("says a phone's calendar was on the day, and nothing for the week", () => {
    rememberFrame({ phoneView: "day" });
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.phoneView)).toBe("day");
    root().removeAttribute(BOOT_ATTRS.phoneView);
    rememberFrame({ phoneView: undefined });
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.phoneView)).toBe(false);
  });

  it("marks a browser with a four-year plan, and only while it has one", () => {
    rememberFourYear({ before: 0, courses: [], grades: [] });
    expect(readFrame().fourYear).toBe(true);
    root().removeAttribute(BOOT_ATTRS.fourYear);
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.fourYear)).toBe(true);
    rememberFourYear(null);
    expect(readFrame()).toEqual({});
    expect(root().hasAttribute(BOOT_ATTRS.fourYear)).toBe(false);
  });

  it("gives Plan's loading cards the plan's own counts", () => {
    const shown = (name: string) => root().style.getPropertyValue(name);
    rememberFourYear({ before: 5, courses: [4, 5, 0], grades: [2, 1, 0] });
    // On this page, for the next time Plan opens in it, and at the next load.
    for (const paint of [() => {}, runHeadScript]) {
      paint();
      expect(shown(BOOT_ATTRS.beforeVar)).toBe("5");
      expect(shown(BOOT_ATTRS.beforePairsVar)).toBe("3");
      expect(shown(`${BOOT_ATTRS.semesterVar}1`)).toBe("5");
      expect(shown(`${BOOT_ATTRS.semesterVar}2`)).toBe("0");
      expect(shown(`${BOOT_ATTRS.semesterVar}3`)).toBe("");
      expect(shown(`${BOOT_ATTRS.gradesVar}0`)).toBe("2");
      expect(shown(`${BOOT_ATTRS.gradesVar}2`)).toBe("0");
      root().removeAttribute("style");
    }
    rememberFourYear(null);
    expect(shown(BOOT_ATTRS.beforeVar)).toBe("");
    // Counts that aren't, from storage anything here can write.
    expect(
      frameSnapshotOf({ semesters: { before: "9", courses: [4] } }),
    ).toEqual({});
    expect(
      frameSnapshotOf({ semesters: { before: 2, courses: [4, -1] } }),
    ).toEqual({ semesters: { before: 2, courses: [], grades: [] } });
  });

  it("paints the term picked, with its tag, or none (review round 9)", () => {
    rememberFrame({
      term: { name: "Spring 2027", short: "Spring ’27", tag: "next" },
    });
    expect(readFrame().term?.tag).toBe("next");
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.termTag)).toBe("next");
    root().removeAttribute(BOOT_ATTRS.termTag);
    rememberFrame({ term: { name: "Fall 2026", short: "Fall ’26" } });
    runHeadScript();
    expect(root().style.getPropertyValue(BOOT_ATTRS.termName)).toBe(
      '"Fall 2026"',
    );
    expect(root().hasAttribute(BOOT_ATTRS.termTag)).toBe(false);
  });

  it("doesn't paint a term that's over, unless the address asks for it", () => {
    const term = (until: string) =>
      rememberFrame({
        term: { name: "Fall 2026", short: "Fall ’26", until },
        widths: { "term-s": 80, "term-l": 107 },
      });
    const drawn = () => {
      for (const name of [BOOT_ATTRS.term, BOOT_ATTRS.termWidth])
        root().removeAttribute(name);
      runHeadScript();
      return [
        root().hasAttribute(BOOT_ATTRS.term),
        root().hasAttribute(BOOT_ATTRS.termWidth),
      ];
    };
    term("2999-12-31");
    expect(drawn()).toEqual([true, true]);
    term("2020-12-31");
    expect(drawn()).toEqual([false, false]);
    window.history.replaceState(null, "", "/schedule?term=202008");
    expect(drawn()).toEqual([true, true]);
  });

  it("draws no initials for someone signed out, and a first visit as most are", () => {
    rememberFrame({ initials: "TS" });
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.account)).toBe("out");
    expect(root().style.getPropertyValue(BOOT_ATTRS.initials)).toBe("");
    expect(root().hasAttribute(BOOT_ATTRS.term)).toBe(false);
    expect(bootSidebarOpen()).toBe(true);
  });

  it("marks seat alerts where they were last on, and nowhere else", () => {
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ seatAlerts: true }));
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.seatAlerts)).toBe(true);
    root().removeAttribute(BOOT_ATTRS.seatAlerts);
    localStorage.setItem(FLAGS_KEY, JSON.stringify({ seatAlerts: false }));
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.seatAlerts)).toBe(false);
  });

  it("holds the term picker and the tabs at the widths they last had", () => {
    rememberFrame({
      widths: { "term-l": 168, "term-s": 98.5, plans: 230, "plan-name": 74 },
    });
    // Its short name below 1360px, the whole from there up.
    window.innerWidth = 1024;
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.termWidth)).toBe(true);
    expect(root().style.getPropertyValue(BOOT_ATTRS.termWidthVar)).toBe(
      "98.5px",
    );
    expect(root().style.getPropertyValue(BOOT_ATTRS.plansVar)).toBe("230px");
    expect(root().style.getPropertyValue(BOOT_ATTRS.planNameVar)).toBe("74px");
    window.innerWidth = 1440;
    runHeadScript();
    expect(root().style.getPropertyValue(BOOT_ATTRS.termWidthVar)).toBe(
      "168px",
    );
  });

  it("doesn't hold this browser's term for a shared link's", () => {
    window.history.replaceState(null, "", "/schedule?plan=abc");
    rememberFrame({ widths: { "term-s": 98.5 } });
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.shared)).toBe(true);
    expect(root().hasAttribute(BOOT_ATTRS.termWidth)).toBe(false);
  });

  it("paints nothing from a snapshot something else wrote badly", () => {
    localStorage.setItem(SIGNED_IN_KEY, "1");
    localStorage.setItem(
      FRAME_KEY,
      JSON.stringify({
        initials: '"; background: red',
        term: { name: "Fall 2026", short: '") }' },
      }),
    );
    runHeadScript();
    expect(root().style.getPropertyValue(BOOT_ATTRS.initials)).toBe("");
    expect(root().hasAttribute(BOOT_ATTRS.term)).toBe(false);
  });
});
