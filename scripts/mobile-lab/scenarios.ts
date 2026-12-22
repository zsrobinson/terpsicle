// The scripted scenarios, in the order they run. Each starts from a fresh
// load of a page, the scheduler's unless it names another. There the drawer
// arrives at peek, one row on the tab bar, whatever the address
// (src/features/schedule/mobile-drawer.tsx). docs/MOBILE-TESTING.md lists
// what each covers.

import { type Check, drawerSlid, type Probe, visibleBand } from "./checks";
import { expectation, type Lab, Skip, type Target } from "./lab";
import { call } from "./page-scripts";
import { PRODUCT_SCENARIOS } from "./product-scenarios";
import {
  DRAWER,
  dropFrames,
  edgeSwipeBack,
  GRABBER,
  keyboardUp,
  phoneBack,
  type Scenario,
  SETTLE,
  type Snap,
  STRIP,
  snapIs,
  snapOf,
  snapTo,
  tabBarShows,
  tapField,
  tool,
} from "./steps";

const SEARCH_BOX: Target = { selector: 'input[aria-label="Search courses"]' };
const RESULTS: Target = { selector: "#search-results" };
const PANEL_BODY: Target = {
  selector: "#sidebar-panel > [data-layer][data-active] [data-panel-body]",
};
const CALENDAR: Target = { selector: "[data-calendar-scroll]" };
const TOOLS = ["Courses", "Search", "Generate", "Problems", "Register"];
/** A drill-in's Back, wherever it goes: it takes the strip's place. */
/** A product's tab in the phone's tab bar. */
const tabTo = (label: string): Target => ({
  selector: "[data-tab-bar] a",
  text: label,
});

const DRILL_BACK: Target = {
  selector: `${DRAWER} [data-panel-header="drill"] button`,
  text: "Back",
  visible: true,
};

/** Generate's own course field, a combobox. */
const COURSE_FIELD: Target = {
  selector: '[role="combobox"][aria-label="Add a course"]',
  visible: true,
};

/** Generate's first option in its results. */
const OPTION_1: Target = {
  selector: '[data-testid="generated-plan"] button[aria-label^="Option 1"]',
  visible: true,
};

/**
 * With a course typed in Generate's field: its suggestion picked, the
 * keyboard put away, and the schedules generated.
 */
async function generateFromSuggestion(lab: Lab): Promise<void> {
  await lab.tap({
    selector:
      '[role="listbox"][aria-label="Suggested courses"] [role="option"]',
    visible: true,
  });
  await lab.wait(SETTLE);
  await lab.hideKeyboard();
  await lab.wait(SETTLE);
  await lab.tap({
    selector: `${DRAWER} button`,
    text: "Generate schedules",
    exact: true,
    visible: true,
  });
  await lab.waitFor(
    "document.querySelector('[data-testid=\"generated-plan\"]')",
    45_000,
    "generated schedules",
  );
  await lab.wait(SETTLE);
}

/** Where a row's top is on the screen, in px (null: not there). */
function rowTop(lab: Lab, target: Target): Promise<number | null> {
  return lab.device.evaluate<number | null>(
    `(() => { const el = document.querySelector(${JSON.stringify(target.selector)}); return el ? Math.round(el.getBoundingClientRect().top) : null; })()`,
  );
}

/** A course with sections of its own times, for `message-at-rest`. */
const MESSAGE_COURSE = "/schedule/course/MATH240";
/** A section on the week that a tap adds (a merged one opens a menu). */
const GHOST: Target = {
  selector: "button[data-ghost]:not([aria-haspopup])",
  visible: true,
};
/** The resting drawer's row, whatever it says. */
const ROW: Target = { selector: `${DRAWER} [data-drawer-peek]` };
/** The row while it's a message, and the message's Undo. */
const MESSAGE: Target = { selector: `${DRAWER} [data-drawer-message]` };
const UNDO: Target = { selector: `${MESSAGE.selector} button`, text: "Undo" };

/** The section on the week, by the class block's own words. */
async function placed(lab: Lab): Promise<string | null> {
  return lab.device.evaluate<string | null>(
    `document.querySelector("button[data-course]")?.getAttribute("data-at")?.split("@")[0] ?? null`,
  );
}

/** How far from the screen's top and bottom a target must be to tap it. */
const EDGE = 48;

/**
 * Opens a tool as a person does: a resting drawer shows no tools, so first
 * its row, which raises it to half; then the strip. A course left open has
 * its Back in the strip's place: out of that first.
 */
async function openTool(lab: Lab, label: string): Promise<void> {
  if ((await snapOf(lab)) === "peek") {
    await lab.tap(GRABBER);
    await lab.wait(SETTLE);
  }
  for (let i = 0; i < 3 && (await lab.exists(DRILL_BACK)); i++) {
    await lab.tap(DRILL_BACK);
    await lab.wait(SETTLE);
  }
  await lab.tap(tool(label));
}

/** What the scenario started on: loaded, recorder installed. */
async function open(lab: Lab): Promise<void> {
  await lab.ready();
  // A drawer still off the screen after this is what the step's checks
  // report.
  await lab.waitFor(
    `(() => { const d = document.querySelector('${DRAWER}'); return d && d.getBoundingClientRect().top < innerHeight - 60; })()`,
    10_000,
    "the drawer on screen",
  );
  await lab.wait(1500);
  // The scenarios are about the week. A phone opens on Day while a term's
  // classes are on (src/features/calendar/phone-view.ts): Week, then.
  const day: Target = {
    selector: `${DRAWER} [aria-label="Calendar view"] [aria-label="Week"]:not([aria-checked="true"])`,
    visible: true,
  };
  if (await lab.exists(day)) {
    await lab.tap(day);
    await lab.wait(SETTLE);
  }
}

/** Types a search and waits for results. */
async function search(lab: Lab, query: string): Promise<void> {
  await openTool(lab, "Search");
  // The Search view is its own chunk: on a cold load its skeleton can
  // still be up after the settle, with no box to tap yet.
  await lab.waitFor(
    `document.querySelector('${SEARCH_BOX.selector}')`,
    15_000,
    "the search box",
  );
  await lab.wait(SETTLE);
  await lab.tap(SEARCH_BOX);
  await lab.wait(SETTLE);
  // Clear anything restored from last time, then type.
  await lab.device.evaluate(
    `(() => { const el = document.querySelector('input[aria-label="Search courses"]'); if (el && el.value) { el.select(); } return true; })()`,
  );
  await lab.type(query);
  await lab.waitFor(
    "document.querySelectorAll('[data-course-result]').length > 0",
    45_000,
    "search results",
  );
  await lab.wait(SETTLE);
}

/** The first search result must be on screen above the keyboard. */
function resultsShow(p: Probe): Check[] {
  const band = visibleBand(p);
  const list = p.searchResults?.rect;
  if (!list || p.resultCount === 0)
    return [expectation("results-visible", false, "no results on the page")];
  // A result row is ~52px: the list must show at least one above the band's end.
  const room = Math.min(list.bottom, band.bottom) - Math.max(list.y, band.top);
  return [
    expectation(
      "results-visible",
      room >= 48,
      `${Math.round(room)}px of the results list is visible (list y ${list.y}–${list.bottom}, visible y ${Math.round(band.top)}–${Math.round(band.bottom)})`,
    ),
  ];
}

/** The drawer moved through in-between positions: it followed the finger. */
function followed(from: number, to: number) {
  return (p: Probe): Check[] => {
    const lo = Math.min(from, to) + 20;
    const hi = Math.max(from, to) - 20;
    const between = p.frames.filter((f) => {
      const top = f[1];
      return typeof top === "number" && top > lo && top < hi;
    }).length;
    return [
      expectation(
        "drawer-follows-finger",
        between >= 3,
        `${between} frame(s) with the drawer between ${Math.round(from)} and ${Math.round(to)}`,
        "warn",
      ),
    ];
  };
}

async function drawerTop(lab: Lab): Promise<number> {
  return lab.device.evaluate<number>(
    `document.querySelector('${DRAWER}').getBoundingClientRect().top`,
  );
}

/**
 * Whether the week shows the open option from its first class: every class
 * block between the day names and the drawer, or the earliest just under
 * the day names (src/features/calendar/calendar.tsx, `ScrollToOption`).
 */
async function optionInView(lab: Lab): Promise<Check> {
  const at = await lab.device.evaluate<{
    blocks: { top: number; bottom: number }[];
    daysBottom: number;
    drawerTop: number;
  } | null>(`(() => {
    const days = document.querySelector("[data-calendar-scroll] > .sticky");
    const drawer = document.querySelector('${DRAWER}');
    if (!days || !drawer) return null;
    return {
      blocks: [...document.querySelectorAll("[data-calendar-scroll] [data-at]")].map((b) => {
        const r = b.getBoundingClientRect();
        return { top: Math.round(r.top), bottom: Math.round(r.bottom) };
      }),
      daysBottom: Math.round(days.getBoundingClientRect().bottom),
      drawerTop: Math.round(drawer.getBoundingClientRect().top),
    };
  })()`);
  if (!at || at.blocks.length === 0)
    return expectation("option-in-view", false, "no week, drawer or classes");
  const inside = at.blocks.filter(
    (b) => b.top >= at.daysBottom - 1 && b.bottom <= at.drawerTop + 1,
  );
  const first = Math.min(...at.blocks.map((b) => b.top));
  // The week puts it 8px under the day names; a block is drawn 1px in.
  const under = first - at.daysBottom;
  return expectation(
    "option-in-view",
    inside.length === at.blocks.length || (under >= 0 && under <= 14),
    `${inside.length} of ${at.blocks.length} classes between the day names (y ${at.daysBottom}) and the drawer (y ${at.drawerTop}); the first starts ${under}px under the day names`,
  );
}

/** The tools the strip marks as the one you're on: its pressed buttons. */
async function currentTool(lab: Lab): Promise<string[]> {
  return lab.device.evaluate<string[]>(
    `[...document.querySelectorAll('${STRIP} button[aria-pressed="true"]')].map((b) => b.textContent.trim())`,
  );
}

/** docs/decisions.md, "The phone workbench: arrive at peek". */
function arrivesAtPeek(p: Probe): Check[] {
  return [
    expectation(
      "arrives-at-peek",
      p.drawer?.snap === "peek",
      `the drawer is at ${p.drawer?.snap}, on "${p.panel?.heading}"`,
    ),
  ];
}

/** The empty schedule's card, over the week. */
const EMPTY_CARD: Target = {
  selector: '[data-testid="first-visit"] button',
};

interface EmptyCard {
  card: { top: number; bottom: number };
  /** The day names' row, which the week keeps at its top. */
  daysBottom: number;
  buttons: { label: string; bottom: number; reachable: boolean }[];
}

/**
 * Where the card is once it holds still: it moves with the drawer, and
 * with a message that makes the drawer's row taller.
 */
async function emptyCard(lab: Lab): Promise<EmptyCard | null> {
  let last = "";
  for (let i = 0; i < 12; i++) {
    const at = await readEmptyCard(lab);
    const now = JSON.stringify(at);
    if (now === last) return at;
    last = now;
    await lab.wait(250);
  }
  return readEmptyCard(lab);
}

/** Where the card is, and whether each of its buttons can be pressed. */
async function readEmptyCard(lab: Lab): Promise<EmptyCard | null> {
  return lab.device.evaluate<EmptyCard | null>(`(() => {
    const card = document.querySelector('[data-testid="first-visit"]');
    const days = document.querySelector("[data-calendar-scroll] > .sticky");
    if (!card || !days) return null;
    const r = card.getBoundingClientRect();
    return {
      card: { top: Math.round(r.top), bottom: Math.round(r.bottom) },
      daysBottom: Math.round(days.getBoundingClientRect().bottom),
      buttons: [...card.querySelectorAll("button")].map((b) => {
        const q = b.getBoundingClientRect();
        // Its foot too, not its middle alone: a button cut in half reads as
        // cut off, whatever a tap on its top does.
        const hit = document.elementFromPoint(q.x + q.width / 2, q.bottom - 3);
        return { label: b.textContent.trim(), bottom: Math.round(q.bottom), reachable: !!hit && (hit === b || b.contains(hit)) };
      }),
    };
  })()`);
}

function emptyCardClear(at: EmptyCard | null): Check[] {
  if (!at) return [expectation("empty-card", false, "no empty card")];
  const cut = at.buttons.filter((b) => !b.reachable);
  return [
    expectation(
      "empty-card-clear-of-the-days",
      at.card.top >= at.daysBottom - 1,
      `card from y ${at.card.top}; the day names end at y ${at.daysBottom}`,
      "warn",
    ),
    // The drawer never covers an empty state (docs/PRODUCT-MODEL.md §2.3).
    expectation(
      "empty-card-buttons-whole",
      cut.length === 0,
      cut.length === 0
        ? "every button is whole and on top"
        : cut
            .map((b) => `"${b.label}" is cut off or covered at y ${b.bottom}`)
            .join("; "),
    ),
  ];
}

/** Taps a text field, then records the drawer and field as the keyboard comes. */
async function focusAndType(lab: Lab, field: Target, text: string) {
  await lab.tap(field);
  await lab.burst("tapped the search box", [150, 500, 1000, 2000]);
  await lab.type(text);
  await lab.waitFor(
    "document.querySelectorAll('[data-course-result]').length > 0",
    45_000,
    "search results",
  );
  await lab.wait(SETTLE);
  await lab.step(`typed "${text}"`, {
    expect: (p) => [...keyboardUp(lab, true)(p), ...resultsShow(p)],
  });
}

export const SCENARIOS: Scenario[] = [
  {
    id: "first-load",
    title: "First load: the drawer at rest, the empty schedule over the week",
    async run(lab) {
      await lab.ready();
      await lab.step("shell up");
      await lab.wait(2500);
      await lab.step("settled", {
        settled: true,
        statusBar: true,
        // Every arrival rests at peek (docs/PRODUCT-MODEL.md §2.3).
        expect: snapIs(["peek"]),
      });
    },
  },
  {
    id: "empty-schedule",
    title:
      "The empty schedule's card beside the drawer: at peek, at half, and on its side",
    async run(lab) {
      await open(lab);
      if (!(await lab.exists(EMPTY_CARD)))
        throw new Skip("this browser's schedule has courses already");
      for (const snap of ["peek", "half"] as const) {
        await snapTo(lab, snap);
        const card = await emptyCard(lab);
        await lab.step(`empty schedule at ${snap}`, {
          settled: true,
          expect: () => emptyCardClear(card),
        });
      }
      await snapTo(lab, "peek");
      await lab.rotate("landscape");
      // The layout changes with it, over 768px wide, and takes a moment.
      await lab.wait(4000);
      const card = await emptyCard(lab);
      await lab.step("empty schedule on its side", {
        expect: () => emptyCardClear(card),
      });
      await lab.rotate("portrait");
      await lab.wait(1500);
    },
  },
  {
    id: "first-search",
    title:
      "The empty schedule's Search for a course: the drawer comes up and the box can be typed in",
    async run(lab) {
      await open(lab);
      const button: Target = { ...EMPTY_CARD, text: "Search for a course" };
      if (!(await lab.exists(button)))
        throw new Skip("this browser's schedule has courses already");
      await emptyCard(lab);
      await lab.tap(button);
      await lab.burst("tapped Search for a course", [150, 500, 1000, 2000]);
      await lab.step("search open", {
        settled: true,
        expect: (p) => [
          ...snapIs(["half", "full"])(p),
          expectation(
            "search-open",
            p.panel?.heading === "Search",
            `panel heading "${p.panel?.heading}"`,
          ),
        ],
      });
      // iOS may not bring the keyboard for a field focused by code: then one
      // tap on the box, as a person would.
      if ((await lab.device.keyboardShown()) !== true) {
        await lab.tap(SEARCH_BOX);
        await lab.wait(SETTLE);
      }
      await lab.type("cmsc");
      await lab.waitFor(
        "document.querySelectorAll('[data-course-result]').length > 0",
        45_000,
        "search results",
      );
      await lab.wait(SETTLE);
      await lab.step('typed "cmsc"', {
        expect: (p) => [...keyboardUp(lab, true)(p), ...resultsShow(p)],
      });
    },
  },
  ...(["half", "full", "peek"] as const).map(
    (snap): Scenario => ({
      id: `keyboard-at-${snap}`,
      title: `Search with the on-screen keyboard from ${snap}: tap the box, type, scroll, put the keyboard away, open a result`,
      async run(lab) {
        await open(lab);
        await lab.step("loaded", { settled: true });
        await openTool(lab, "Search");
        await lab.wait(SETTLE);
        await snapTo(lab, snap);
        await lab.step(`Search at ${snap}`, {
          settled: true,
          expect: snapIs([snap]),
        });
        if (snap === "peek") {
          // At rest the drawer is one row and none of its panel: the way to
          // the box is the row, which brings it to half.
          await lab.tap(GRABBER);
          await lab.wait(SETTLE);
          await lab.step("tapped the resting row", {
            settled: true,
            expect: snapIs(["half"]),
          });
        }
        await focusAndType(lab, SEARCH_BOX, "cmsc");
        await lab.swipe(
          await lab.pointIn(RESULTS, 0.5, 0.8),
          { dy: -200 },
          500,
          "scroll",
        );
        await lab.wait(SETTLE);
        await lab.step("scrolled the results", {
          expect: (p) => [
            expectation(
              "results-scrolled",
              (p.searchResults?.scrollTop ?? 0) > 50,
              `results scrollTop ${p.searchResults?.scrollTop}`,
              "warn",
            ),
          ],
        });
        await lab.hideKeyboard();
        await lab.wait(SETTLE);
        await lab.step("put the keyboard away", {
          settled: true,
          expect: keyboardUp(lab, false),
        });
        await lab.tap({
          selector: "#search-results [data-course-result]",
          visible: true,
        });
        await lab.wait(1500);
        await lab.step("opened a result", {
          settled: true,
          expect: (p) => [
            expectation(
              "course-details-open",
              !!p.panel?.heading && p.panel.heading !== "Search",
              `panel heading "${p.panel?.heading}"`,
            ),
          ],
        });
      },
    }),
  ),
  {
    id: "tabs",
    title: "Tap each tool in the drawer's strip, then the open one again",
    async run(lab) {
      await open(lab);
      await lab.tap(GRABBER);
      await lab.wait(SETTLE);
      await lab.step("tapped the resting row", {
        settled: true,
        expect: snapIs(["half"]),
      });
      for (const label of [...TOOLS.slice(1), TOOLS[0] ?? "Courses"]) {
        await lab.tap(tool(label));
        await lab.wait(SETTLE);
        const current = await currentTool(lab);
        await lab.step(`${label}`, {
          settled: true,
          expect: (p) => [
            // A tool is a tab, not a push: the drawer stays where it is.
            ...snapIs(["half"])(p),
            expectation(
              "tool-is-current",
              current.length === 1 && (current[0]?.includes(label) ?? false),
              `current: ${JSON.stringify(current)}`,
            ),
          ],
        });
      }
      await lab.tap(tool("Courses"));
      await lab.wait(SETTLE);
      await lab.step("tapped the open tool", {
        settled: true,
        expect: snapIs(["half"]),
      });
    },
  },
  {
    id: "grabber-drag",
    title: "Drag the grabber peek → half → full → peek",
    skip: (engine) =>
      engine === "webkit"
        ? "Playwright can't send WebKit a touch drag, and Base UI's drawer takes no mouse drag that starts on a button (the grabber)"
        : null,
    async run(lab) {
      await open(lab);
      await snapTo(lab, "peek");
      await lab.step("peek", { settled: true });
      const h = await lab.device.evaluate<number>("innerHeight");
      const peek = await drawerTop(lab);
      const half = h - Math.round(h * 0.5);
      const full = 48;
      const legs: { to: Snap; dy: number }[] = [
        { to: "half", dy: half - peek },
        { to: "full", dy: full - half },
        { to: "peek", dy: peek - full },
      ];
      for (const leg of legs) {
        const from = await drawerTop(lab);
        await lab.swipe(GRABBER, { dy: leg.dy }, 900);
        await lab.wait(SETTLE);
        await lab.step(`dragged to ${leg.to}`, {
          settled: true,
          expect: (p) => [
            ...snapIs([leg.to])(p),
            ...followed(from, from + leg.dy)(p),
          ],
        });
      }
    },
  },
  {
    id: "pull-lists",
    title: "Pull down on a list at its top, at each snap",
    async run(lab) {
      await open(lab);
      await search(lab, "cmsc");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      for (const snap of ["full", "half", "peek"] as const) {
        await snapTo(lab, snap);
        await lab.device.evaluate(
          "document.querySelector('#search-results')?.scrollTo(0, 0) ?? true",
        );
        await lab.step(`results at ${snap}`, {
          settled: true,
          // The keyboard's away, so the bar is back wherever the drawer
          // leaves room for it.
          expect: snap === "full" ? undefined : tabBarShows,
        });
        const list = (await lab.exists({ ...RESULTS, visible: true }))
          ? RESULTS
          : GRABBER;
        const start = await lab.pointIn(list, 0.5, list === RESULTS ? 0 : 0.5);
        await lab.swipe({ x: start.x, y: start.y + 20 }, { dy: 300 }, 600);
        await lab.wait(1500);
        await lab.step(`pulled down at ${snap}`, { settled: true });
      }
      // The Courses tool's own list, at half.
      await openTool(lab, "Courses");
      await lab.wait(SETTLE);
      await snapTo(lab, "half");
      await lab.step("Courses at half", { settled: true });
      const body = await lab.pointIn(PANEL_BODY, 0.5, 0.1);
      await lab.swipe(body, { dy: 300 }, 600);
      await lab.wait(1500);
      await lab.step("pulled down on Courses at half", { settled: true });
    },
  },
  {
    id: "come-back",
    title:
      "Open a course, leave, and come back to /schedule: the drawer rests at peek",
    async run(lab) {
      await open(lab);
      await search(lab, "cmsc131");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await lab.tap({ selector: '[data-course-result="CMSC131"]' });
      await lab.wait(1500);
      await lab.step("a course open");
      await lab.navigate(lab.url);
      await lab.arrive("[data-calendar-scroll]", "the schedule");
      await lab.wait(3000);
      await lab.step("back on /schedule", {
        settled: true,
        expect: arrivesAtPeek,
      });
    },
  },
  {
    id: "message-at-rest",
    title:
      "A message on the resting drawer: a tap or a swipe on it still raises the drawer, and its Undo undoes",
    path: MESSAGE_COURSE,
    async run(lab) {
      await open(lab);
      await lab.waitFor(
        `document.querySelector('${GHOST.selector}')`,
        30_000,
        "a section on the week",
      );
      await lab.step("a course's sections, the drawer at rest", {
        settled: true,
        expect: arrivesAtPeek,
      });
      await snapTo(lab, "peek");
      const says = async (what: string) => {
        await lab.wait(SETTLE);
        await lab.step(`${what}: the row is the message`, {
          settled: true,
          expect: (p) => [
            ...snapIs(["peek"])(p),
            expectation(
              "message-is-the-row",
              !!p.drawer?.message,
              p.drawer?.message
                ? `"${p.drawer.message.text}", ${p.drawer.message.height}px tall`
                : "no message in the resting row",
            ),
          ],
        });
      };
      const nextMessage = async () => {
        await lab.tap(GHOST);
        await lab.wait(SETTLE);
      };
      // Whether the message was still up as the finger came: Undo is there
      // ten seconds, and a slow phone can take that long to be looked at.
      const raised = (up: boolean) => (p: Probe) => [
        expectation(
          "message-was-up",
          up,
          up ? "it was" : "it had gone before the touch",
          "warn",
        ),
        expectation(
          "message-raises-the-drawer",
          p.drawer?.snap === "half",
          `the drawer is at ${p.drawer?.snap}`,
        ),
      ];

      await lab.tap(GHOST);
      await says("added a section");
      // The look above can outlast it on a slow phone: then a new one.
      if (!(await lab.exists(MESSAGE))) await nextMessage();
      let up = await lab.exists(MESSAGE);
      await lab.tap(ROW);
      await lab.wait(SETTLE);
      await lab.step("tapped the message", {
        settled: true,
        expect: raised(up),
      });

      // (Playwright can't send WebKit a touch drag; see `grabber-drag`.)
      if (lab.device.engine !== "webkit") {
        await snapTo(lab, "peek");
        await nextMessage();
        up = await lab.exists(MESSAGE);
        // Up by half the screen, less the row it starts on.
        const h = await lab.device.evaluate<number>("innerHeight");
        await lab.swipe(ROW, { dy: -Math.round(h * 0.35) }, 500);
        await lab.wait(SETTLE);
        await lab.step("swiped up on the message", {
          settled: true,
          expect: raised(up),
        });
      }

      await snapTo(lab, "peek");
      await nextMessage();
      const before = await placed(lab);
      up = await lab.exists(UNDO);
      if (up) await lab.tap(UNDO);
      await lab.wait(SETTLE);
      const after = await placed(lab);
      await lab.step("tapped Undo in the message", {
        settled: true,
        expect: (p) => [
          expectation(
            "undo-was-up",
            up,
            up ? "it was" : "it had gone before the touch",
            "warn",
          ),
          expectation(
            "undo-undoes",
            !up || before !== after,
            `the class on the week: ${before} → ${after}`,
          ),
          ...snapIs(["peek"])(p),
        ],
      });
    },
  },
  {
    id: "back-restores-the-drawer",
    title:
      "Back returns each layer at the height it had, the same row under the same point, even after the layer above was lowered by hand: Search's results, then Generate's; and a course come back to by Schedule's tab is one step back",
    async run(lab) {
      const at = (snap: Snap) => (p: Probe) => [
        expectation(
          "back-restores-the-drawer",
          p.drawer?.snap === snap,
          `the drawer is at ${p.drawer?.snap}; it was at ${snap} before`,
        ),
      ];
      // A slow phone's Back can be a second or two coming, and the drawer
      // goes back after it.
      const wentBack = async (from = "/course/") => {
        await lab.waitFor(
          `!location.pathname.includes(${JSON.stringify(from)})`,
          10_000,
          "Back to land",
        );
        await lab.wait(2500);
      };
      // The layer at the height it had, and the row it was opened from
      // under the same point.
      const sameAsLeft =
        (snap: Snap | null, top: number | null, now: number | null) =>
        (p: Probe) => [
          expectation(
            "back-restores-the-drawer",
            snap !== null && p.drawer?.snap === snap,
            `the drawer is at ${p.drawer?.snap}; it was at ${snap} before`,
          ),
          expectation(
            "same-row-under-the-same-point",
            top !== null && now !== null && Math.abs(now - top) <= 2,
            `the row's top was at y ${top}, now ${now}`,
          ),
        ];
      await open(lab);
      await search(lab, "cmsc131");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await snapTo(lab, "full");
      await lab.step("results at full", {
        settled: true,
        expect: snapIs(["full"]),
      });
      const result: Target = { selector: '[data-course-result="CMSC131"]' };
      await lab.tap(result);
      await lab.wait(1500);
      await lab.step("opened a course: down to half", {
        settled: true,
        expect: snapIs(["half"]),
      });
      await phoneBack(lab);
      await wentBack();
      await lab.step("the phone's Back", { settled: true, expect: at("full") });

      await lab.tap(result);
      await lab.wait(1500);
      await lab.tap(DRILL_BACK);
      await wentBack();
      await lab.step("the drawer's own Back", {
        settled: true,
        expect: at("full"),
      });

      // Lowered by hand to see the week: that's the course's height, and
      // the results come back at theirs.
      const listed = await snapOf(lab);
      const listedTop = await rowTop(lab, result);
      await lab.tap(result);
      await lab.wait(1500);
      await snapTo(lab, "peek");
      await phoneBack(lab);
      await wentBack();
      await lab.step("Back after lowering it by hand", {
        settled: true,
        expect: sameAsLeft(listed, listedTop, await rowTop(lab, result)),
      });

      // Generate's results, then an option, lowered: the same.
      await openTool(lab, "Generate");
      await lab.waitFor(
        `document.querySelector('${COURSE_FIELD.selector}')`,
        15_000,
        "Generate's course field",
      );
      await tapField(lab, COURSE_FIELD);
      await lab.type("cmsc131");
      await lab.waitFor(
        `document.querySelector('[role="listbox"][aria-label="Suggested courses"] [role="option"]')`,
        20_000,
        "suggested courses",
      );
      await generateFromSuggestion(lab);
      const options = await snapOf(lab);
      const optionTop = await rowTop(lab, OPTION_1);
      await lab.tap(OPTION_1);
      await lab.wait(1500);
      await snapTo(lab, "peek");
      await phoneBack(lab);
      await wentBack("/result/");
      await lab.step("Back to Generate's results after lowering an option", {
        settled: true,
        expect: sameAsLeft(options, optionTop, await rowTop(lab, OPTION_1)),
      });

      // A course left for Chat and come back to by Schedule's tab is one
      // entry: Back goes to Chat, not to Courses under it.
      await snapTo(lab, "half");
      await search(lab, "cmsc131");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await snapTo(lab, "half");
      await lab.tap(result);
      await lab.wait(1500);
      await lab.tap(tabTo("Chat"));
      await lab.waitFor(
        `location.pathname === "/chat"`,
        10_000,
        "Chat to open",
      );
      await lab.wait(1500);
      await lab.tap(tabTo("Schedule"));
      await lab.waitFor(
        `location.pathname.includes("/course/CMSC131")`,
        10_000,
        "the course again",
      );
      await lab.wait(1500);
      await lab.step("Schedule's tab: the course again", {
        settled: true,
        expect: (p) => [
          expectation(
            "tab-returns-to-the-place",
            new URL(p.url).pathname.includes("/course/CMSC131"),
            `at ${new URL(p.url).pathname}`,
          ),
        ],
      });
      await phoneBack(lab);
      await wentBack();
      await lab.step("Back from it: Chat", {
        settled: true,
        expect: (p) => [
          expectation(
            "back-goes-where-the-tab-was-tapped",
            new URL(p.url).pathname === "/chat",
            `at ${new URL(p.url).pathname}, expected /chat`,
          ),
        ],
      });
    },
  },
  {
    id: "generate-option",
    title:
      "Generate: a course typed with the keyboard up, then an option's sideways swipe to the next, and (on iOS) Safari's edge swipe over it",
    async run(lab) {
      await open(lab);
      await openTool(lab, "Generate");
      await lab.wait(SETTLE);
      const current = await currentTool(lab);
      await lab.step("Generate open", {
        settled: true,
        expect: () => [
          expectation(
            "tool-is-current",
            current.some((t) => t.includes("Generate")),
            `current: ${JSON.stringify(current)}`,
          ),
        ],
      });
      await lab.waitFor(
        `document.querySelector('${COURSE_FIELD.selector}')`,
        15_000,
        "Generate's course field",
      );
      await tapField(lab, COURSE_FIELD);
      const focused = await lab.device.evaluate<string | null>(
        `(() => { const a = document.activeElement; return a && a !== document.body ? (a.matches('${COURSE_FIELD.selector}') ? "self" : (a.getAttribute("aria-label") || a.textContent.trim()).slice(0, 40)) : null; })()`,
      );
      await lab.step("tapped the course field", {
        expect: (p) => [
          // At half the tap raises the drawer as it ends; the field must
          // still be what it focuses, not what's under the finger after.
          expectation(
            "field-takes-the-tap",
            focused === "self",
            focused === "self"
              ? "the field has focus"
              : `focus went to ${JSON.stringify(focused)}, at ${p.drawer?.snap}`,
          ),
        ],
      });
      // Once more, as a person would, so the rest can be seen.
      if (focused !== "self") await tapField(lab, COURSE_FIELD);
      await lab.type("cmsc131");
      await lab.waitFor(
        `document.querySelector('[role="listbox"][aria-label="Suggested courses"] [role="option"]')`,
        20_000,
        "suggested courses",
      );
      await lab.wait(SETTLE);
      await lab.step('typed "cmsc131"', {
        expect: (p) => [
          ...keyboardUp(lab, true)(p),
          expectation(
            "suggestions-above-the-keyboard",
            (p.activeElement?.rect?.bottom ?? Number.POSITIVE_INFINITY) + 40 <=
              visibleBand(p).bottom,
            `the field ends at y ${p.activeElement?.rect?.bottom}; visible to y ${Math.round(visibleBand(p).bottom)}`,
          ),
        ],
      });
      await generateFromSuggestion(lab);
      await lab.step("schedules generated", { settled: true });
      await lab.tap(OPTION_1);
      await lab.wait(1500);
      const at = () =>
        lab.device.evaluate<string | null>(
          `[...document.querySelectorAll('${DRAWER} [role="status"]')].map((s) => s.textContent.trim()).find((t) => /^\\d+ of \\d+$/.test(t)) ?? null`,
        );
      const first = await at();
      const opened = await optionInView(lab);
      await lab.step("an option open", {
        settled: true,
        expect: (p) => [
          expectation(
            "option-open",
            first?.startsWith("1 of") ?? false,
            `the stepper says ${JSON.stringify(first)}`,
          ),
          ...(p.drawer?.snap === "full" ? [] : [opened]),
        ],
      });
      // A swipe needs a finger (pointerType "touch"), which Playwright
      // can't send WebKit (see `grabber-drag`).
      if (lab.device.engine === "webkit") return;
      // Right to left across the middle of the panel: the next one.
      const body = await lab.pointIn(PANEL_BODY, 0.75, 0.4);
      await lab.swipe(body, { dx: -180, dy: 0 }, 300, "scroll");
      await lab.wait(1500);
      const second = await at();
      const stepped = await optionInView(lab);
      await lab.step("swiped sideways", {
        settled: true,
        expect: (p) => [
          expectation(
            "swipe-steps-to-the-next",
            second?.startsWith("2 of") ?? false,
            `the stepper says ${JSON.stringify(second)}`,
          ),
          // At full the drawer covers the week: nothing to see either way.
          ...(p.drawer?.snap === "full" ? [] : [stepped]),
          ...snapIs(["half", "full"])(p),
        ],
      });
      if (lab.device.engine !== "ios") return;
      // From the screen's edge the swipe is Safari's Back, never a step.
      const { innerHeight } = await lab.device.evaluate<{
        innerHeight: number;
      }>("({ innerHeight })");
      const drawer = await drawerTop(lab);
      await lab.swipe(
        { x: 1, y: Math.round((drawer + innerHeight) / 2) },
        { dx: 280, dy: 0 },
        350,
        "edge",
      );
      await lab.wait(2000);
      const after = await at();
      await lab.step("swiped in from the edge", {
        settled: true,
        expect: () => [
          expectation(
            "edge-swipe-is-not-a-step",
            after === null || after.startsWith("2 of"),
            `the stepper says ${JSON.stringify(after)} (null: Back to the list)`,
          ),
        ],
      });
    },
  },
  {
    id: "scroll-list-back",
    title: "Scroll a long list down, then back up: the drawer stays",
    async run(lab) {
      await open(lab);
      await search(lab, "cmsc");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await snapTo(lab, "full");
      const list = await lab.pointIn(RESULTS, 0.5, 0.75);
      await lab.swipe(list, { dy: -350 }, 400, "scroll");
      await lab.wait(SETTLE);
      const down = await lab.step("scrolled down", { settled: true });
      const scrolled = down.probe?.searchResults?.scrollTop ?? 0;
      // Finger down on the scrolled list: the list scrolls back up. On
      // Android the drawer used to take the first moves and drop to half
      // or peek when the browser cancelled them.
      await lab.swipe(
        await lab.pointIn(RESULTS, 0.5, 0.3),
        { dy: 250 },
        400,
        "scroll",
      );
      await lab.wait(SETTLE);
      await lab.step("scrolled back up", {
        settled: true,
        expect: (p) => [
          expectation(
            "drawer-stays-while-a-list-scrolls",
            p.drawer?.snap === "full",
            `drawer at ${p.drawer?.snap} after scrolling the results back up`,
          ),
          expectation(
            "list-scrolled-back",
            (p.searchResults?.scrollTop ?? 0) < scrolled,
            `results scrollTop ${scrolled} → ${p.searchResults?.scrollTop}`,
            "warn",
          ),
        ],
      });
    },
  },
  {
    id: "calendar-pull",
    title: "Scroll the calendar, then pull down at its top",
    async run(lab) {
      await open(lab);
      await snapTo(lab, "peek");
      const cal = await lab.pointIn(CALENDAR, 0.5, 0.6);
      await lab.swipe(cal, { dy: -250 }, 500, "scroll");
      await lab.wait(SETTLE);
      await lab.step("scrolled the calendar down", {
        expect: (p) => [
          // (A calendar that fits has nothing to scroll.)
          expectation(
            "calendar-scrolled",
            !p.calendar ||
              p.calendar.scrollHeight <= p.calendar.clientHeight ||
              p.calendar.scrollTop > 0,
            `calendar scrollTop ${p.calendar?.scrollTop} of ${p.calendar?.scrollHeight} (${p.calendar?.clientHeight} tall)`,
            "warn",
          ),
        ],
      });
      const top = await lab.pointIn(CALENDAR, 0.5, 0.15);
      await lab.swipe(top, { dy: 350 }, 500, "scroll");
      await lab.wait(SETTLE);
      await lab.swipe(top, { dy: 350 }, 500, "scroll");
      await lab.wait(1500);
      await lab.step("pulled down at the top", {
        settled: true,
        expect: (p) => [
          expectation(
            "calendar-at-top",
            (p.calendar?.scrollTop ?? 0) === 0,
            `calendar scrollTop ${p.calendar?.scrollTop}`,
            "warn",
          ),
        ],
      });
    },
  },
  {
    id: "rotate",
    title: "Rotate to landscape and back",
    async run(lab) {
      await open(lab);
      await lab.step("portrait", { settled: true });
      await lab.rotate("landscape");
      await lab.wait(2000);
      await lab.step("landscape", { settled: true });
      // A wide phone on its side gets the desktop layout (over 768px), with
      // no drawer.
      if (await lab.exists({ selector: DRAWER })) {
        await snapTo(lab, "half");
        await lab.step("landscape, half", { settled: true });
      }
      await lab.rotate("portrait");
      await lab.wait(2000);
      await lab.step("portrait again", { settled: true });
    },
  },
  {
    id: "url-bar",
    title: "Scroll to collapse and expand the browser's toolbar",
    async run(lab) {
      await open(lab);
      await snapTo(lab, "peek");
      await lab.step("start", { settled: true });
      const cal = await lab.pointIn(CALENDAR, 0.5, 0.7);
      await lab.swipe(cal, { dy: -300 }, 400, "scroll");
      await lab.wait(SETTLE);
      await lab.step("scrolled the calendar up (toolbar may hide)");
      await lab.swipe(cal, { dy: 300 }, 400, "scroll");
      await lab.wait(SETTLE);
      await lab.step("scrolled it back (toolbar may show)");
      await search(lab, "cmsc");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await snapTo(lab, "full");
      const list = await lab.pointIn(RESULTS, 0.5, 0.8);
      await lab.swipe(list, { dy: -400 }, 400, "scroll");
      await lab.wait(SETTLE);
      await lab.step("scrolled the results", {
        settled: true,
        expect: bottomVisible,
      });
      await lab.swipe(list, { dy: 400 }, 400, "scroll");
      await lab.wait(SETTLE);
      await lab.step("scrolled them back", {
        settled: true,
        expect: bottomVisible,
      });
    },
  },
  {
    id: "long-course",
    title: "A long course (ENGL101, 90+ sections) scrolled to the bottom",
    async run(lab) {
      await open(lab);
      await search(lab, "engl101");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await lab.tap({ selector: '[data-course-result="ENGL101"]' });
      await lab.wait(2000);
      await lab.step("ENGL101", { settled: true });
      await snapTo(lab, "full");
      await lab.step("ENGL101 at full", { settled: true });
      for (let i = 0; i < 30; i++) {
        const done = await lab.device.evaluate<boolean>(
          `(() => { const b = document.querySelector('${PANEL_BODY.selector}'); return !b || b.scrollTop + b.clientHeight >= b.scrollHeight - 2; })()`,
        );
        if (done) break;
        const body = await lab.pointIn(PANEL_BODY, 0.5, 0.8);
        await lab.swipe(body, { dy: -450 }, 300, "scroll");
        await lab.wait(400);
      }
      await lab.wait(SETTLE);
      await lab.step("scrolled to the bottom", {
        settled: true,
        expect: (p) => [
          expectation(
            "reached-the-bottom",
            !!p.panel?.body &&
              p.panel.body.scrollTop + p.panel.body.clientHeight >=
                p.panel.body.scrollHeight - 2,
            `panel scrollTop ${p.panel?.body?.scrollTop} of ${p.panel?.body?.scrollHeight} (${p.panel?.body?.clientHeight} tall)`,
            "warn",
          ),
          ...bottomVisible(p),
        ],
      });
    },
  },
  {
    id: "open-results",
    title: "Search, scroll, put the keyboard away and open a result, six times",
    async run(lab) {
      await open(lab);
      await search(lab, "cmsc");
      for (let i = 0; i < 6; i++) {
        // What a person does between results: back in the box with the
        // keyboard, a scroll through the list, Done, then one tap.
        await snapTo(lab, "full");
        await tapField(lab, SEARCH_BOX);
        await lab.device.evaluate(
          "document.querySelector('#search-results')?.scrollTo(0, 0) ?? true",
        );
        await lab.swipe(
          await lab.pointIn(RESULTS, 0.5, 0.8),
          { dy: -160 },
          400,
          "scroll",
        );
        await lab.wait(SETTLE);
        await lab.hideKeyboard();
        await lab.wait(SETTLE);
        // One tap, as a person would; a result that needs a second tap
        // fails here.
        await lab.tap({
          selector: "#search-results [data-course-result]",
          visible: true,
        });
        await lab.wait(1500);
        const step = await lab.step(`opened a result (${i + 1})`, {
          expect: (p) => [
            expectation(
              "result-opens-on-one-tap",
              !!p.panel?.heading && p.panel.heading !== "Search",
              `panel heading "${p.panel?.heading}"`,
            ),
          ],
        });
        if (step.probe?.panel?.heading === "Search") continue;
        // The panel's one Back button ("Back to Search"; v2/navigation).
        await lab.tap({
          selector: "[data-workbench-drawer] [data-layer][data-active] button",
          text: "Back to Search",
          visible: true,
        });
        await lab.wait(SETTLE);
      }
    },
  },
  {
    id: "add-sections",
    title: "Add a section from course details, then switch it three times",
    async run(lab) {
      await open(lab);
      await search(lab, "cmsc131");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await lab.tap({ selector: '[data-course-result="CMSC131"]' });
      await lab.wait(2000);
      await snapTo(lab, "full");
      await dropFrames(lab);
      const current = () =>
        lab.device.evaluate<string | null>(
          `(() => { const row = [...document.querySelectorAll("[data-section], [data-pinned-section]")].find((r) => r.getAttribute("aria-current") === "true" || [...r.querySelectorAll("span")].some((x) => x.textContent === "Current")); return row ? row.getAttribute("data-section") || row.getAttribute("data-pinned-section") : null; })()`,
        );
      for (let i = 0; i < 4; i++) {
        // The top one on screen: "Added … Undo" covers the screen's foot.
        const button = {
          selector:
            '[data-section] button[aria-label^="Add "], [data-section] button[aria-label^="Switch to "]',
          visible: true,
          index: 0,
        };
        // Clear of the screen's edges: a tap on the last pixel rows goes to
        // the browser, not the button (a person would scroll first). When
        // none is clear, scroll the first one to the middle and look again.
        const pick = (scroll: boolean) =>
          lab.device.evaluate<string | null>(
            call(
              `(q) => { const clear = (b) => { const r = b.getBoundingClientRect(); if (r.top < ${EDGE} || r.bottom > innerHeight - ${EDGE}) return false; const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit && (hit === b || b.contains(hit)); }; const found = [...document.querySelectorAll(q.selector)]; if (q.scroll && !found.some(clear) && found[0]) found[0].scrollIntoView({ block: "center" }); const b = found.filter(clear)[q.index]; return b ? b.getAttribute("aria-label") : null; }`,
              { ...button, scroll },
            ),
          );
        let label = await pick(false);
        if (!label) {
          await pick(true);
          await lab.wait(SETTLE);
          label = await pick(false);
        }
        if (!label) {
          await lab.step("no section button on screen");
          break;
        }
        const section = label.replace(/^(Add|Switch to) /, "");
        // One tap, as a person would, on the button picked above.
        await lab.tap({ selector: button.selector, text: label, exact: true });
        await lab.wait(1500);
        const now = await current();
        await lab.step(`tapped ${label}`, {
          expect: () => [
            expectation(
              "section-button-works-on-one-tap",
              now?.endsWith(section) ?? false,
              `tapped "${label}"; the current section is ${now}`,
            ),
          ],
        });
      }
    },
  },
  {
    id: "swipe-back",
    title:
      "Open a course, then swipe back from the screen's left edge: the page moves once",
    async run(lab) {
      await open(lab);
      await search(lab, "cmsc131");
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await lab.tap({ selector: '[data-course-result="CMSC131"]' });
      await lab.wait(2000);
      const opened = await lab.step("CMSC131 open", {
        settled: true,
        expect: (p) => [
          expectation(
            "course-open",
            !!p.panel?.heading && p.panel.heading !== "Search",
            `panel heading "${p.panel?.heading}"`,
          ),
        ],
      });
      const openSnap = opened.probe?.drawer?.snap;
      const typed = await lab.device.evaluate<boolean>(MOTION_RECORDER);
      if (lab.device.engine === "ios") {
        // Safari's own Back gesture: a swipe in from the screen's left edge,
        // over the calendar (the drawer below has its own drags).
        const { innerHeight } = await lab.device.evaluate<{
          innerHeight: number;
        }>("({ innerHeight })");
        // Retried while still on the course, so the step says what a Back
        // does. Not by what the page felt: Safari hands the page the finger
        // even on a swipe it took.
        await edgeSwipeBack(lab, innerHeight * 0.3);
      } else {
        // No edge gesture to send here: the browser's Back, which it doesn't
        // animate, so our pop is the one move.
        await lab.device.evaluate("(history.back(), true)");
      }
      await lab.burst("swiping back", [100, 250]);
      await lab.wait(1500);
      const motion = await lab.device.evaluate<Motion | null>(
        "window.__labMotion ?? null",
      );
      await lab.step("swiped back", {
        settled: true,
        expect: (p) => [
          expectation(
            "went-back",
            p.panel?.heading === "Search",
            `panel heading "${p.panel?.heading}"`,
          ),
          ...movedOnce(motion, typed, p.drawer?.snap !== openSnap),
          expectation(
            "drawer-moves-with-back",
            !(motion?.ua.some(Boolean) && drawerSlid(motion.tops)),
            `the drawer's tops: ${JSON.stringify(motion?.tops.slice(0, 12))}`,
          ),
        ],
      });
    },
  },
  ...PRODUCT_SCENARIOS,
];

/**
 * Records, in the page, how each navigation moved it: the view transition
 * types the app ran (`<html data-vt-type>`) and whether the browser
 * animated a Back itself (`hasUAVisualTransition` on the popstate).
 */
const MOTION_RECORDER = `(() => {
  const r = { types: [], ua: [], tops: [] };
  window.__labMotion = r;
  // The drawer's top each frame it changes, for 5 s: a slide passes through
  // places between where it was and where it rests; a move at once doesn't.
  const until = performance.now() + 5000;
  const sample = () => {
    const d = document.querySelector("[data-workbench-drawer]");
    const top = d ? Math.round(d.getBoundingClientRect().top) : null;
    if (top !== null && top !== r.tops[r.tops.length - 1]) r.tops.push(top);
    if (performance.now() < until) requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  new MutationObserver(() => {
    const t = document.documentElement.dataset.vtType;
    if (t) r.types.push(t);
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-vt-type"] });
  addEventListener("popstate", (e) => r.ua.push(e.hasUAVisualTransition === true), { capture: true });
  return CSS.supports("selector(:active-view-transition-type(a))");
})()`;

interface Motion {
  types: string[];
  ua: boolean[];
  /** The drawer's top, each time it changed. */
  tops: number[];
}

/** The page moved once for a Back: Safari's own swipe, or our pop, never both. */
function movedOnce(
  motion: Motion | null,
  typed: boolean,
  drawerMoved: boolean,
): Check[] {
  if (!motion) return [expectation("moved-once", false, "no motion record")];
  const ua = motion.ua.some(Boolean);
  // Where Back moves the drawer, its slide is the move, and no view
  // transition starts (src/lib/view-transition.ts, since #491). After
  // Safari's own slide it lands at once, where the slide showed it: not a
  // second move.
  const slid = drawerMoved && drawerSlid(motion.tops);
  const ours = motion.types.length || (slid ? 1 : 0);
  const detail = `browser animated: ${ua}; our transitions: ${JSON.stringify(motion.types)}; the drawer ${slid ? "slid" : drawerMoved ? "landed at once" : "stayed"}`;
  return [
    // Safari's own slide and one of our view transitions both.
    expectation(
      "moved-once-not-twice",
      !(ua && motion.types.length > 0),
      detail,
    ),
    // Without transition types (older engines) nothing of ours runs.
    expectation(
      "moved-once",
      (ua ? 1 : 0) + ours === 1 || (!typed && !ua && ours === 0),
      detail,
      "warn",
    ),
  ];
}

/** The open panel's list ends on screen, not under a toolbar or the edge. */
function bottomVisible(p: Probe): Check[] {
  const body = p.panel?.body?.rect ?? p.searchResults?.rect;
  const band = visibleBand(p);
  // A list the lowered drawer hides (no height, or below the screen) has no
  // end to see.
  if (!body || body.height < 1 || body.y >= band.bottom) return [];
  return [
    expectation(
      "list-bottom-on-screen",
      body.bottom <= band.bottom + 2,
      `list ends at y ${body.bottom}; the screen shows to y ${Math.round(band.bottom)}`,
    ),
  ];
}
