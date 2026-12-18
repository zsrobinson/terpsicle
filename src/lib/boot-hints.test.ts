import { afterEach, describe, expect, it } from "vitest";
import {
  BOOT_ATTRS,
  barPageOf,
  bootHintsInitScript,
  bootSidebarOpen,
  FLAGS_KEY,
  FRAME_KEY,
  frameSnapshotOf,
  readFrame,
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

/** Every step a scheduler route has under `/schedule`, from its file. */
const SCHEDULE_STEPS = Object.keys(
  import.meta.glob("/src/routes/schedule.*.tsx"),
)
  .map((file) => file.split("/schedule.")[1]?.split(".")[0] ?? "")
  .filter((step) => step !== "index");

afterEach(() => {
  localStorage.clear();
  for (const name of root().getAttributeNames())
    if (name.startsWith("data-boot-")) root().removeAttribute(name);
  root().removeAttribute("style");
  root().removeAttribute(BOOT_ATTRS.crowd);
  root().removeAttribute(BOOT_ATTRS.termFold);
  window.history.replaceState(null, "", "/");
  window.innerWidth = 1024;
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

  it("holds a phone's problem count at its own width, and the tabs' placeholder at theirs", () => {
    window.innerWidth = 390;
    rememberFrame({
      widths: { "problems-c": 56, "problems-s": 34, plans: 230 },
    });
    runHeadScript();
    expect(root().style.getPropertyValue(BOOT_ATTRS.problemsVar)).toBe("56px");
    expect(root().style.getPropertyValue(BOOT_ATTRS.plansVar)).toBe("230px");
  });

  it("holds the problem count's place on every first visit: it's never blank (review round 14)", () => {
    const at = (url: string) => {
      window.history.replaceState(null, "", url);
      runHeadScript();
      const mark = root().getAttribute(BOOT_ATTRS.problems);
      root().removeAttribute(BOOT_ATTRS.problems);
      return mark;
    };
    // A new, empty plan: the room of its quiet "No problems"; the demo or
    // a shared link, a count's.
    expect(at("/schedule")).toBe("empty");
    expect(at("/schedule?demo=1")).toBe("first");
    expect(at("/schedule?plan=abc")).toBe("first");
    localStorage.setItem(SIGNED_IN_KEY, "1");
    expect(at("/schedule")).toBe("empty");
    // The width it last had wins, once there is one: at 1024px, the bar
    // not folded, the words' shape (round 18: the words fold with the
    // chip, fold 2, not at a width).
    // (A first visit's bar folds the words at 1024px, review round 20's
    // FIRST_BAR: its glyph's shape then.)
    rememberFrame({ widths: { "problems-l": 60, "problems-s": 48 } });
    expect(at("/schedule")).toBe("w");
    // An older visit's 0, from when an empty schedule held nothing: a
    // first visit's room.
    rememberFrame({ widths: { "problems-s": 0 } });
    expect(at("/schedule?demo=1")).toBe("first");
    window.history.replaceState(null, "", "/");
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

  it("draws the scheduler's bar at the level it settled on at this width, each level named", () => {
    // 1440px is band "n": levels 1 and 2 below 1500, 3 below 1450.
    window.innerWidth = 1440;
    window.history.replaceState(null, "", "/schedule/courses");
    rememberFrame({
      bar: {
        "schedule:n": [1500, 1500, 1450, 1400, 1300, 1300, 1300, 1460, 0],
      },
    });
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("1 2 3");
    // The term's first fold below 1460, its second never.
    expect(root().getAttribute(BOOT_ATTRS.termFold)).toBe("1");
  });

  it("draws each page's bar at its own level, never another page's", () => {
    // The owner, review round 16: a page without the scheduler's tabs has
    // the room for its products' names.
    window.innerWidth = 1200;
    rememberFrame({
      bar: {
        "schedule:m": [1500, 1500, 1500, 1500, 0, 0, 0, 0, 0],
        "chat:m": [0, 0, 0, 0, 0, 0, 0, 0, 0],
      },
    });
    window.history.replaceState(null, "", "/chat");
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.crowd)).toBe(false);
    window.history.replaceState(null, "", "/schedule");
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("1 2 3 4");
  });

  it("draws a missing page under the scheduler's address as its own, and a phone's bar as a tablet's at 768px", () => {
    // Review round 16, Screens: /schedule/nowhere drew the scheduler's
    // level (its chip folded at 1440px), and a phone's Reviews a wide
    // bar's (its product menu shown, then gone).
    window.innerWidth = 1440;
    window.history.replaceState(null, "", "/schedule/nowhere");
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.crowd)).toBe(false);
    // A phone's folds what a tablet's does at 768px, so a wider window
    // never shows less (review round 20): Reviews' product tabs, which a
    // phone draws as its menu anyway, and nothing a wide bar folds.
    window.innerWidth = 390;
    window.history.replaceState(null, "", "/reviews");
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("3");
  });

  it("draws a signed-in bar from what it settled on signed in, never a signed-out visit's (review round 17)", () => {
    // /todo at 1280 signed in: the chip went and the bar moved 81px at
    // 0.84s, drawn first at the level a signed-out visit had kept.
    window.innerWidth = 1280;
    window.history.replaceState(null, "", "/todo");
    rememberFrame({
      bar: {
        "todo:l": [0, 0, 0, 0, 0, 0, 0, 0, 0],
        "todo.in:l": [0, 1300, 0, 0, 0, 0, 0, 0, 0],
      },
    });
    localStorage.setItem(SIGNED_IN_KEY, "1");
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("2");
    localStorage.removeItem(SIGNED_IN_KEY);
    root().removeAttribute(BOOT_ATTRS.crowd);
    runHeadScript();
    expect(root().hasAttribute(BOOT_ATTRS.crowd)).toBe(false);
  });

  it("keeps a signed-in page's bar under its own key, and reads it back", () => {
    expect(
      frameSnapshotOf({ bar: { "todo.in:l": [0, 0, 0, 0, 0, 0, 0, 0, 0] } })
        .bar,
    ).toEqual({ "todo.in:l": [0, 0, 0, 0, 0, 0, 0, 0, 0] });
  });

  it("folds each part below its own width, an earlier part back where it came back", () => {
    // Part 3 folds below 1500; parts 1 and 2 only below 1200 (brought back).
    window.innerWidth = 1440;
    window.history.replaceState(null, "", "/chat");
    rememberFrame({ bar: { "chat:n": [1200, 1200, 1500, 0, 0, 0, 0, 0, 0] } });
    runHeadScript();
    expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("3");
  });

  it("draws a first visit's bar at the level a new browser's settles on", () => {
    // Nothing kept: FIRST_BAR's, so the first paint is the level it keeps.
    window.innerWidth = 1200;
    window.history.replaceState(null, "", "/schedule");
    runHeadScript();
    // The plan tabs folded, the credits and the chip back beside them
    // (review round 17: each part folds on its own).
    expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("3");
  });

  it("holds the bar's slots at the widths they last had", () => {
    window.innerWidth = 1440;
    rememberFrame({
      bar: { "home:n": [1500, 1500, 1500, 1500, 1500, 1300, 1300, 1500, 1500] },
      widths: {
        "term-s": 125.3,
        "term-s5": 98.5,
        "problems-s": 0,
        "problems-l": 111.8,
        credits: 70,
      },
    });
    runHeadScript();
    // The term's second fold: short, without its tag.
    expect(root().hasAttribute(BOOT_ATTRS.termWidth)).toBe(true);
    expect(root().style.getPropertyValue(BOOT_ATTRS.termWidthVar)).toBe(
      "98.5px",
    );
    // The glyph's shape below 1536px, which held nothing on an older
    // visit: a first visit's room (never blank).
    expect(root().getAttribute(BOOT_ATTRS.problems)).toBe("empty");
    // The credits' too, though they show only from 1680px: a window made
    // wider finds their slot fitting them.
    expect(root().getAttribute(BOOT_ATTRS.credits)).toBe("w");
    expect(root().style.getPropertyValue(BOOT_ATTRS.creditsVar)).toBe("70px");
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

describe("the scheduler's routes", () => {
  // Both copies of the list: a route missing from one draws the missing
  // page's bar first, then folds into the scheduler's.
  it.each(SCHEDULE_STEPS)("/schedule/%s draws the scheduler's bar", (step) => {
    expect(barPageOf(`/schedule/${step}`)).toBe("schedule");

    const width = window.innerWidth;
    window.innerWidth = 1440;
    try {
      window.history.replaceState(null, "", `/schedule/${step}`);
      rememberFrame({
        bar: {
          "schedule:n": [1500, 0, 0, 0, 0, 0, 0, 0, 0],
          "missing:n": [0, 1500, 0, 0, 0, 0, 0, 0, 0],
        },
      });
      runHeadScript();
      expect(root().getAttribute(BOOT_ATTRS.crowd)).toBe("1");
    } finally {
      window.innerWidth = width;
    }
  });
});
