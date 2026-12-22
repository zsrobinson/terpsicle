// The rest of the phone app: the tab bar between products, Reviews' search,
// the signed-out pages, Plan's and Todo's drawers, a Chat room, and the
// marketing page. Nothing here sends anything: a field is typed into and
// left. A Chat room and Todo's drawer need an account, so they run on test
// copies (a PR preview, the mock app), which have a test sign-in, and are
// skipped on production.

import {
  barDrift,
  biggestStep,
  type Check,
  type Probe,
  visibleBand,
} from "./checks";
import { expectation, type Lab, Skip, type Target } from "./lab";
import { FRAME_COLUMNS } from "./page-scripts";
import {
  DRAWER,
  edgeSwipeBack,
  GRABBER,
  keyboardUp,
  phoneBack,
  type Scenario,
  SETTLE,
  snapIs,
  snapTo,
  tabBarStepsAside,
  tool,
} from "./steps";

const TAB_BAR = "[data-tab-bar]";
const tabTo = (label: string): Target => ({
  selector: `${TAB_BAR} a`,
  text: label,
});

const REVIEWS_BOX: Target = {
  selector: 'main input[aria-label="Search instructors and courses"]',
};
const REVIEWS_RESULTS = '[data-slot="reviews-search-results"]';

/** The product at the bottom of the screen, whole, and only it marked. */
function tabBarAt(label: string | null) {
  return (p: Probe): Check[] => {
    const bar = p.tabBar;
    if (!bar?.rect || bar.hidden)
      return [expectation("tab-bar-shows", false, "no tab bar on the page")];
    return [
      expectation(
        "tab-bar-on-the-bottom",
        Math.abs(bar.rect.bottom - p.innerHeight) <= 1,
        `the bar ends at y ${bar.rect.bottom} of ${p.innerHeight}`,
      ),
      expectation(
        "right-tab-marked",
        label === null
          ? bar.current.length === 0
          : bar.current.length === 1 && bar.current[0] === label,
        `current: ${JSON.stringify(bar.current)}, expected ${label ?? "none"}`,
      ),
      // Between the pages too, frame by frame, not only where it lands.
      expectation(
        "tab-bar-never-jumps",
        barDrift(p.frames) <= 1,
        `the bar moved ${barDrift(p.frames)}px from the bottom on the way`,
      ),
    ];
  };
}

function atTop(p: Probe): Check[] {
  return [
    expectation(
      "lands-at-the-top",
      Math.abs(p.scrollY) < 1,
      `page scrolled to ${p.scrollY}`,
    ),
  ];
}

function onPage(path: string) {
  return (p: Probe): Check[] => {
    const { pathname } = new URL(p.url);
    return [
      expectation(
        "right-page",
        pathname === path || pathname.startsWith(`${path}/`),
        `at ${pathname}, expected ${path} ("${p.pageHeading}")`,
      ),
    ];
  };
}

/** What of a box shows above the keyboard and isn't under anything. */
interface Shown {
  top: number;
  bottom: number;
  clear: boolean;
}

/** Where elements are now, and whether each one's middle can be touched. */
async function boxes(lab: Lab, selector: string): Promise<Shown[]> {
  return lab.device.evaluate<Shown[]>(
    `[...document.querySelectorAll(${JSON.stringify(selector)})].map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), clear: !!hit && (hit === el || el.contains(hit)) };
    })`,
  );
}

function whole(b: Shown, p: Probe): boolean {
  const band = visibleBand(p);
  return b.clear && b.top >= band.top - 1 && b.bottom <= band.bottom + 1;
}

/** At least two rows to choose from above the keyboard: a list, not a sliver. */
function rowsShow(id: string, rows: Shown[], least = 2) {
  return (p: Probe): Check[] => {
    const shown = rows.filter((r) => whole(r, p)).length;
    const band = visibleBand(p);
    return [
      expectation(
        id,
        shown >= Math.min(least, Math.max(1, rows.length)),
        `${shown} of ${rows.length} rows whole in y ${Math.round(band.top)}–${Math.round(band.bottom)}`,
      ),
    ];
  };
}

/** The end of the page's words, clear of the tab bar once scrolled there. */
function endClearOfTheBar(end: Shown | undefined) {
  return (p: Probe): Check[] => {
    const bar = p.tabBar?.rect;
    if (!end || !bar) return [];
    return [
      expectation(
        "page-end-clear-of-the-tab-bar",
        end.bottom <= bar.y + 1,
        `the last line ends at y ${end.bottom}, the tab bar starts at ${bar.y}`,
      ),
    ];
  };
}

/** Scrolls down, a thumb at a time, until nothing more moves. */
async function scrollToEnd(lab: Lab, most = 8): Promise<void> {
  const where =
    "[scrollY, ...[...document.querySelectorAll('main, main *')].filter((el) => el.scrollTop > 0).map((el) => el.scrollTop)].join()";
  let last = "";
  for (let i = 0; i < most; i++) {
    const h = await lab.device.evaluate<number>("innerHeight");
    await lab.swipe({ x: 190, y: h * 0.7 }, { dy: -h * 0.45 }, 300, "scroll");
    await lab.wait(SETTLE);
    const now = await lab.device.evaluate<string>(where);
    if (now === last) return;
    last = now;
  }
}

/**
 * Signs in on a test copy of Terpsicle, or skips the scenario where there's
 * no test sign-in (production, always). The scenario's page is `/auth/test`.
 */
/** A class's room in Chat's list, and the finder for any course's. */
const ROOM_ROW = "[data-room-row]";
const FINDER = `input[aria-label="Find a course's chat"]`;
const FOUND = 'ul[aria-label="Courses"] button';

async function testSignIn(lab: Lab, landed: string): Promise<void> {
  const button: Target = {
    selector: "main button",
    text: "Sign in as Test Student",
  };
  await lab.arrive("main h1", "the test sign-in page");
  await lab.waitFor(
    `/Sign in as Test Student|only on test copies/.test(document.querySelector("main").textContent)`,
    20_000,
    "the test accounts",
  );
  if (!(await lab.exists(button)))
    throw new Skip(
      "it needs an account, and this deployment has no test sign-in: run it on a PR preview",
    );
  await lab.tap(button);
  await lab.arrive(landed, "the page after signing in");
  // The offer to put Terpsicle on the home screen comes once, over the page:
  // Chrome's has an answer to give, the others' only an end. On a real phone
  // it's waited for as long as the app waits for Chrome's word that it can
  // install (`requestInstallPromptSoon`, 10 s): it came after 2.5 s once.
  const real = lab.device.engine === "android" || lab.device.engine === "ios";
  const until = Date.now() + (real ? 12_000 : 2500);
  do {
    await lab.wait(500);
    for (const text of ["Not now", "Got it"]) {
      const close: Target = {
        selector: '[role="dialog"] button',
        text,
        visible: true,
      };
      if (!(await lab.exists(close))) continue;
      await lab.wait(SETTLE);
      await lab.tap(close);
      await lab.wait(SETTLE);
      return;
    }
  } while (Date.now() < until);
}

/**
 * A room in Chat's term for an account with no classes there: the test
 * account's schedule may be in another term, so it finds a course that runs
 * every term (Technical Writing) and opens its room, joining to write.
 */
async function findARoom(lab: Lab): Promise<void> {
  await lab.tap({
    selector: "main button",
    text: "Find a course",
    visible: true,
  });
  await lab.wait(SETTLE);
  await lab.tap({ selector: FINDER });
  await lab.type("ENGL393");
  const result = (index: number): Target => ({
    selector: FOUND,
    index,
  });
  if (
    !(await lab.waitFor(
      `document.querySelector(${JSON.stringify(FOUND)})`,
      15_000,
      "the courses found",
    ))
  )
    throw new Error("Find a course found nothing for ENGL393");
  await lab.hideKeyboard();
  await lab.wait(SETTLE);
  // One that isn't offered in Chat's term says so and stays: the next one.
  for (let i = 0; i < 4 && (await lab.exists(result(i))); i++) {
    await lab.tap(result(i));
    if (
      await lab.waitFor(
        `document.querySelector('[role="log"]')`,
        8000,
        "a room",
      )
    )
      break;
  }
  const join: Target = {
    selector: '[aria-label="Join this room"] button',
    text: "Join",
    visible: true,
  };
  if (
    await lab.waitFor(
      `document.querySelector('[aria-label="Join this room"] button, main textarea')`,
      20_000,
      "the room's composer or its Join",
    )
  ) {
    if (await lab.exists(join)) {
      await lab.tap(join);
      await lab.waitFor(
        `document.querySelector("main textarea")`,
        15_000,
        "the composer",
      );
    }
  }
  await lab.hideKeyboard();
  await lab.wait(SETTLE);
}

/** Where a room's parts are, in the layout viewport. */
interface Room {
  header: Shown | undefined;
  composer: Shown | undefined;
  last: Shown | undefined;
  /** The gap from the last message's foot to the end of the log's scroll. */
  fromEnd: number;
}

async function room(lab: Lab): Promise<Room> {
  const [header, composer, messages, fromEnd] = [
    await boxes(lab, 'main a[aria-label="Back to Your classes"]'),
    await boxes(lab, "main textarea"),
    await boxes(lab, "[data-message-id]"),
    await lab.device.evaluate<number>(
      `(() => { const l = document.querySelector('[role="log"]'); return l ? Math.round(l.scrollHeight - l.scrollTop - l.clientHeight) : 0; })()`,
    ),
  ];
  return {
    header: header[0],
    composer: composer[0],
    last: messages.at(-1),
    fromEnd,
  };
}

/** The most a composer's own foot (What's allowed) puts under its field. */
const COMPOSER_FOOT = 72;

function roomWithKeyboard(lab: Lab, at: Room) {
  return (p: Probe): Check[] => {
    const band = visibleBand(p);
    const { header, composer, last } = at;
    const up = lab.steps.at(-1)?.keyboard === true;
    const checks: Check[] = [];
    if (!composer)
      return [expectation("composer-shows", false, "no composer in the room")];
    const gap = Math.round(band.bottom - composer.bottom);
    if (up)
      checks.push(
        expectation(
          "composer-sits-on-the-keyboard",
          gap >= -1 && gap <= COMPOSER_FOOT,
          `${gap}px between the composer and the keyboard`,
        ),
      );
    if (last)
      checks.push(
        expectation(
          "last-message-visible",
          last.bottom <= composer.top + 1 && last.bottom > band.top,
          `the last message ends at y ${last.bottom}, the composer starts at ${composer.top}; visible y ${Math.round(band.top)}–${Math.round(band.bottom)}`,
        ),
      );
    if (header)
      checks.push(
        // One scroll, the messages': the page itself hasn't slid up under
        // the browser, taking the room's name and its Back with it.
        expectation(
          "room-header-stays",
          header.top >= band.top - 1,
          `the room's Back is at y ${header.top}; visible from y ${Math.round(band.top)}`,
        ),
      );
    return checks;
  };
}

/**
 * A phone's room is pinned to what's visible: in every frame of the step,
 * its bar's top is the visible top (`vvPan`, which is right on iOS too,
 * where client coordinates move with the window), and the window hasn't
 * moved under it. Safari reports a scroll of its window a third of a second
 * before its visual viewport catches up, so a frame in between can look
 * lined up from the stale viewport alone: the room keeps the window at the
 * top, and any frame where it isn't counts as off. A room that slides under
 * a drag and catches up frames later isn't pinned either.
 */
function roomPinned(p: Probe): Check[] {
  const at = (column: (typeof FRAME_COLUMNS)[number]) =>
    FRAME_COLUMNS.indexOf(column) + 1;
  const off = p.frames.flatMap((f) => {
    const bar = f[at("watchedTop")];
    const top = f[at("vvPan")];
    const scrolled = f[at("scrollY")];
    return typeof bar === "number" && typeof top === "number"
      ? [Math.max(Math.abs(bar - top), Math.abs(Number(scrolled) || 0))]
      : [];
  });
  if (off.length === 0) return [];
  const late = off.filter((d) => d > 2).length;
  return [
    expectation(
      "room-pinned",
      late === 0,
      `the room's bar was off the visible top, or the window moved under it, in ${late} of ${off.length} frames, by up to ${Math.max(...off)}px`,
    ),
  ];
}

export const PRODUCT_SCENARIOS: Scenario[] = [
  {
    id: "tab-bar",
    title:
      "The tab bar: Home, Schedule, Chat, Plan, Todo, Home, then Back through them",
    path: "/home",
    async run(lab) {
      await lab.arrive(`${TAB_BAR} a[aria-current="page"]`, "the tab bar");
      await lab.wait(1500);
      await lab.step("Home", {
        pageScrolls: true,
        statusBar: true,
        expect: tabBarAt("Home"),
      });
      const stops: [string, string][] = [
        ["Schedule", "/schedule"],
        ["Chat", "/chat"],
        ["Plan", "/plan"],
        ["Todo", "/todo"],
        ["Home", "/home"],
      ];
      for (const [label, path] of stops) {
        await lab.tap(tabTo(label));
        // The first look is early: a bar that blinks out or a page that
        // comes in blank shows here.
        await lab.wait(200);
        await lab.step(`tapped ${label} (+200 ms)`, {
          pageScrolls: true,
          expect: tabBarAt(label),
        });
        await lab.wait(1500);
        await lab.step(label, {
          pageScrolls: true,
          settled: true,
          // Every product's root, on paper up to the status bar.
          statusBar: true,
          expect: (p) => [
            ...tabBarAt(label)(p),
            ...onPage(path)(p),
            ...atTop(p),
          ],
        });
      }
      for (const [label, path] of [
        ["Todo", "/todo"],
        ["Plan", "/plan"],
      ] as const) {
        await phoneBack(lab);
        await lab.wait(1500);
        await lab.step(`Back to ${label}`, {
          pageScrolls: true,
          settled: true,
          expect: (p) => [...tabBarAt(label)(p), ...onPage(path)(p)],
        });
      }
    },
  },
  {
    id: "tab-bar-scroll",
    title:
      "Leave a scrolled page by the tab bar, come Back to the same place, and tap the tab you're on for the top",
    path: "/reviews",
    async run(lab) {
      await lab.arrive(REVIEWS_BOX.selector, "Reviews");
      await lab.wait(1500);
      await lab.step("Reviews", {
        pageScrolls: true,
        expect: (p) => [...tabBarAt("Reviews")(p), ...atTop(p)],
      });
      await lab.swipe({ x: 190, y: 420 }, { dy: -200 }, 400, "scroll");
      await lab.wait(1500);
      const left = await lab.step("scrolled down", {
        pageScrolls: true,
        expect: (p) => [
          ...tabBarAt("Reviews")(p),
          expectation(
            "page-scrolled",
            p.scrollY > 50,
            `page scrolled to ${p.scrollY}`,
          ),
        ],
      });
      const place = left.probe?.scrollY ?? 0;
      await lab.tap(tabTo("Chat"));
      await lab.wait(1500);
      await lab.step("tapped Chat", {
        pageScrolls: true,
        expect: (p) => [
          ...tabBarAt("Chat")(p),
          ...onPage("/chat")(p),
          ...atTop(p),
        ],
      });
      await phoneBack(lab);
      await lab.wait(2000);
      await lab.step("Back to Reviews", {
        pageScrolls: true,
        expect: (p) => [
          ...tabBarAt("Reviews")(p),
          ...onPage("/reviews")(p),
          expectation(
            "back-to-the-same-place",
            Math.abs(p.scrollY - place) <= 4,
            `left at ${place}, back at ${p.scrollY}`,
          ),
        ],
      });
      await lab.tap(tabTo("Chat"));
      await lab.wait(1500);
      await lab.swipe({ x: 190, y: 420 }, { dy: -200 }, 400, "scroll");
      await lab.wait(1000);
      await lab.tap(tabTo("Chat"));
      await lab.wait(1200);
      await lab.step("tapped the tab it's on", {
        pageScrolls: true,
        expect: (p) => [...tabBarAt("Chat")(p), ...atTop(p)],
      });
    },
  },
  {
    id: "reviews-search",
    title: "Reviews: search with the keyboard up, then put it away",
    path: "/reviews",
    async run(lab) {
      await lab.arrive(REVIEWS_BOX.selector, "Reviews");
      await lab.wait(1500);
      await lab.tap(REVIEWS_BOX);
      for (const delay of [150, 850, 1000]) {
        await lab.wait(delay);
        await lab.step(`tapped the search box (+${delay} ms)`, {
          pageScrolls: true,
        });
      }
      await lab.type("cmsc");
      const row = `${REVIEWS_RESULTS} [role="option"]`;
      await lab.waitFor(
        `document.querySelectorAll('${row}').length > 0`,
        30_000,
        "Reviews' results",
      );
      await lab.wait(SETTLE);
      const rows = await boxes(lab, row);
      await lab.step('typed "cmsc"', {
        pageScrolls: true,
        expect: (p) => [
          ...keyboardUp(lab, true)(p),
          ...rowsShow("results-above-the-keyboard", rows)(p),
          ...tabBarStepsAside(lab, "while typing")(p),
        ],
      });
      // Reaching the results the keyboard covers: the list scrolls in its
      // own box, and the page and the field hold still.
      const list: Target = { selector: REVIEWS_RESULTS };
      await lab.swipe(
        await lab.pointIn(list, 0.5, 0.4),
        { dy: -120 },
        500,
        "scroll",
      );
      await lab.wait(SETTLE);
      const scrolled = await lab.device.evaluate<{
        top: number;
        room: number;
      }>(
        `(() => { const l = document.querySelector('${REVIEWS_RESULTS}'); return { top: l ? Math.round(l.scrollTop) : 0, room: l ? l.scrollHeight - l.clientHeight : 0 }; })()`,
      );
      await lab.step("scrolled the results", {
        pageScrolls: true,
        expect: () => [
          expectation(
            "results-scroll",
            scrolled.top > 20 || scrolled.room <= 1,
            `results scrolled to ${scrolled.top} of ${scrolled.room}`,
            "warn",
          ),
        ],
      });
      await lab.hideKeyboard();
      await lab.wait(1200);
      await lab.step("put the keyboard away", {
        pageScrolls: true,
        expect: (p) => [
          ...keyboardUp(lab, false)(p),
          ...tabBarAt("Reviews")(p).filter(
            (c) => c.id !== "tab-bar-never-jumps",
          ),
        ],
      });
    },
  },
  {
    id: "reviews-demo",
    title:
      "Reviews' sample course: open it from a scrolled page, read it to the end, and come Back to the same place",
    path: "/reviews",
    async run(lab) {
      const demo: Target = { selector: 'main a[href="/reviews/demo"]' };
      await lab.arrive(REVIEWS_BOX.selector, "Reviews");
      await lab.wait(1500);
      // Our course pages are off on production (they go to PlanetTerp), so
      // the sample page is the one a reader can open and come back from.
      if (!(await lab.exists(demo)))
        throw new Skip("this deployment has no sample page to open");
      await lab.swipe({ x: 190, y: 420 }, { dy: -60 }, 400, "scroll");
      await lab.wait(1200);
      const place = await lab.device.evaluate<number>("scrollY");
      await lab.tap(demo);
      await lab.wait(2500);
      await lab.step("opened the sample", {
        pageScrolls: true,
        expect: (p) => [
          ...onPage("/reviews/demo")(p),
          ...atTop(p),
          ...tabBarAt("Reviews")(p),
        ],
      });
      await scrollToEnd(lab, 6);
      await lab.step("read down", {
        pageScrolls: true,
        expect: tabBarAt("Reviews"),
      });
      await phoneBack(lab);
      await lab.wait(2000);
      await lab.step("Back to Reviews", {
        pageScrolls: true,
        expect: (p) => [
          ...onPage("/reviews")(p),
          expectation(
            "back-to-the-same-place",
            Math.abs(p.scrollY - place) <= 4,
            `left at ${Math.round(place)}, back at ${p.scrollY}`,
          ),
        ],
      });

      // Left for Todo from down the sample, Reviews' tab comes back to it,
      // at the same place; tapped again, to Reviews' own page.
      await lab.tap(demo);
      await lab.wait(2500);
      await lab.swipe({ x: 190, y: 520 }, { dy: -240 }, 400, "scroll");
      await lab.wait(1200);
      const read = await lab.device.evaluate<number>("scrollY");
      await lab.tap(tabTo("Todo"));
      await lab.waitFor(`location.pathname === "/todo"`, 10_000, "Todo");
      await lab.wait(1500);
      await lab.tap(tabTo("Reviews"));
      await lab.waitFor(
        `location.pathname === "/reviews/demo"`,
        10_000,
        "the sample again",
      );
      await lab.wait(1500);
      await lab.step("Reviews' tab: the sample, where it was", {
        pageScrolls: true,
        expect: (p) => [
          ...onPage("/reviews/demo")(p),
          expectation(
            "tab-returns-to-the-place",
            read > 20 && Math.abs(p.scrollY - read) <= 4,
            `left at ${Math.round(read)}, back at ${p.scrollY}`,
          ),
        ],
      });
      await lab.tap(tabTo("Reviews"));
      await lab.waitFor(`location.pathname === "/reviews"`, 10_000, "Reviews");
      await lab.wait(1500);
      await lab.step("tapped again: Reviews' own page", {
        pageScrolls: true,
        expect: (p) => [
          expectation(
            "tab-again-goes-to-the-top-level",
            new URL(p.url).pathname === "/reviews",
            `at ${new URL(p.url).pathname}`,
          ),
        ],
      });
    },
  },
  ...(
    [
      ["chat", "Chat"],
      ["todo", "Todo"],
    ] as const
  ).map(
    ([id, label]): Scenario => ({
      id: `${id}-signed-out`,
      title: `${label} signed out: the way in on the first screen, and the page read to its end`,
      path: `/${id}`,
      async run(lab) {
        const signIn = 'main a[href^="/api/auth/google"]';
        await lab.arrive("main h1", label);
        await lab.wait(2000);
        if (!(await lab.exists({ selector: signIn })))
          throw new Skip("this browser is signed in");
        const button = (await boxes(lab, signIn))[0];
        await lab.step("first screen", {
          pageScrolls: true,
          statusBar: true,
          expect: (p) => [
            ...tabBarAt(label)(p),
            ...atTop(p),
            expectation(
              "way-in-on-the-first-screen",
              !!button && whole(button, p),
              `Sign in at y ${button?.top}–${button?.bottom}`,
            ),
          ],
        });
        await scrollToEnd(lab);
        const last = (await boxes(lab, "main a, main p, main li")).at(-1);
        await lab.step("scrolled to the end", {
          pageScrolls: true,
          expect: (p) => [...tabBarAt(label)(p), ...endClearOfTheBar(last)(p)],
        });
      },
    }),
  ),
  {
    id: "plan-drawer",
    title:
      "Plan signed out: start a plan, then its drawer at each snap and its search with the keyboard up",
    path: "/plan",
    async run(lab) {
      await lab.arrive("main button", "Plan");
      await lab.wait(2000);
      const start: Target = {
        selector: "main button",
        text: "Start your plan",
      };
      const fresh = await lab.exists(start);
      if (fresh) {
        await lab.step("first visit", {
          pageScrolls: true,
          expect: tabBarAt("Plan"),
        });
        // Signed out, the plan is this browser's own: nothing is sent.
        await lab.tap(start);
      }
      await lab.waitFor(
        `document.querySelector('${DRAWER}')`,
        15_000,
        "Plan's drawer",
      );
      await lab.wait(2000);
      // A new plan opens on Search, its drawer up (the first visit's way in);
      // any other arrival rests at peek.
      await lab.step(fresh ? "a new plan, on Search" : "the plan", {
        settled: true,
        expect: (p) => [
          ...snapIs([fresh ? "half" : "peek"])(p),
          ...tabBarAt("Plan")(p),
        ],
      });
      await snapTo(lab, "half");
      await lab.step("raised to half", {
        settled: true,
        expect: snapIs(["half"]),
      });
      await lab.tap(tool("Search"));
      await lab.wait(1500);
      const box: Target = {
        selector: `${DRAWER} input[aria-label="Search courses"]`,
      };
      await lab.tap(box);
      await lab.burst("tapped Plan's search box", [150, 500, 1000, 2000]);
      await lab.type("cmsc");
      const add = `${DRAWER} button[aria-label^="Add CMSC"]`;
      await lab.waitFor(
        `document.querySelectorAll('${add}').length > 0`,
        45_000,
        "Plan's results",
      );
      await lab.wait(SETTLE);
      const rows = await boxes(lab, add);
      await lab.step('typed "cmsc"', {
        expect: (p) => [
          ...keyboardUp(lab, true)(p),
          ...rowsShow("results-above-the-keyboard", rows)(p),
        ],
      });
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await lab.step("put the keyboard away", {
        settled: true,
        expect: keyboardUp(lab, false),
      });
      await snapTo(lab, "full");
      await lab.step("at full", {
        settled: true,
        expect: (p) => [
          ...snapIs(["full"])(p),
          expectation(
            "tab-bar-steps-aside",
            p.tabBar?.hidden !== false,
            `tab bar ${p.tabBar?.hidden ? "hidden" : "showing"} at full`,
          ),
        ],
      });
      await lab.tap(GRABBER);
      await lab.wait(SETTLE);
      await lab.step("back at rest", {
        settled: true,
        expect: (p) => [
          ...snapIs(["peek"])(p),
          ...tabBarAt("Plan")(p).filter((c) => c.id !== "tab-bar-never-jumps"),
        ],
      });

      // Scrolled down the semesters and left for Reviews, Plan's tab comes
      // back to the same place; tapped again, on one of Plan's views with
      // nothing open over it, to the top.
      const boardTop = () =>
        lab.device.evaluate<number>(
          `document.querySelector("main")?.scrollTop ?? 0`,
        );
      await lab.swipe({ x: 190, y: 420 }, { dy: -240 }, 400, "scroll");
      await lab.wait(1200);
      const scrolled = await boardTop();
      await lab.tap(tabTo("Reviews"));
      await lab.waitFor(`location.pathname === "/reviews"`, 10_000, "Reviews");
      await lab.wait(1500);
      await lab.tap(tabTo("Plan"));
      // Back to Plan's last place: its Search, as left.
      await lab.waitFor(
        `location.pathname.startsWith("/plan")`,
        10_000,
        "Plan",
      );
      await lab.wait(2000);
      const back = await boardTop();
      await lab.step("Plan's tab: the semesters where they were", {
        settled: true,
        expect: () => [
          expectation(
            "tab-returns-to-the-place",
            scrolled > 20 && Math.abs(back - scrolled) <= 4,
            `left at ${Math.round(scrolled)}, back at ${Math.round(back)}`,
          ),
        ],
      });
      await lab.tap(tabTo("Plan"));
      await lab.wait(1500);
      const top = await boardTop();
      await lab.step("tapped again: the top", {
        settled: true,
        expect: () => [
          expectation(
            "tab-again-goes-to-the-top",
            top < 1,
            `scrolled to ${Math.round(top)}`,
          ),
        ],
      });
    },
  },
  {
    id: "marketing",
    title:
      "The marketing page: down through the story, a sideways push, then View schedule",
    // `stay`: someone who has used the app would be sent to Home.
    path: "/?stay",
    async run(lab) {
      const SCREEN = ".mk-screen";
      await lab.arrive('[data-marketing="ready"]', "the marketing page");
      await lab.watch(SCREEN);
      await lab.wait(1500);
      await lab.step("top", { pageScrolls: true, expect: atTop });
      await lab.swipe({ x: 300, y: 300 }, { dx: -220, dy: 0 }, 300);
      await lab.wait(SETTLE);
      await lab.step("pushed sideways", { pageScrolls: true });
      const state = () =>
        lab.device.evaluate<{ stuck: boolean; stage: string | null }>(
          `(() => { const s = document.querySelector("${SCREEN}"); const story = document.querySelector(".mk-story"); const r = s.getBoundingClientRect(); return { stuck: r.top <= 1 && story.getBoundingClientRect().bottom > r.height + 4, stage: s.dataset.stage ?? null }; })()`,
        );
      const stages = new Set<string | null>();
      let before = await state();
      for (let i = 1; i <= 14; i++) {
        const h = await lab.device.evaluate<number>("innerHeight");
        await lab.swipe(
          { x: 190, y: h * 0.85 },
          { dy: -h * 0.4 },
          // Slow enough not to fling Safari past a whole product.
          800,
          "scroll",
        );
        await lab.wait(SETTLE);
        const now = await state();
        stages.add(now.stage);
        const held = before.stuck && now.stuck;
        before = now;
        await lab.step(`down ${i}, stage ${now.stage}`, {
          pageScrolls: true,
          expect: (p) => {
            // The sample screen is stuck to the top at both ends of this
            // scroll: it held still all the way, toolbar or no toolbar.
            const jump = biggestStep(p.frames);
            return held
              ? [
                  expectation(
                    "sticky-screen-holds",
                    jump.px <= 2,
                    `the stuck screen moved ${jump.px}px in one frame`,
                  ),
                ]
              : [];
          },
        });
        const ended = await lab.device.evaluate<boolean>(
          "scrollY + innerHeight >= document.documentElement.scrollHeight - 4",
        );
        if (ended) break;
      }
      await lab.step("the end", {
        pageScrolls: true,
        expect: () => [
          expectation(
            "every-product-had-its-stage",
            ["1", "2", "3", "4", "5"].every((s) => stages.has(s)),
            `stages seen: ${[...stages].join(", ")}`,
            "warn",
          ),
        ],
      });
      const link: Target = {
        selector: 'main a[href="/schedule"]',
        text: "View schedule",
        visible: true,
      };
      for (let i = 0; i < 3 && !(await lab.exists(link)); i++) {
        await lab.swipe({ x: 190, y: 300 }, { dy: 200 }, 350, "scroll");
        await lab.wait(SETTLE);
      }
      await lab.tap(link);
      // The app opens in place, or by a page load where its code isn't here
      // yet (src/features/marketing/app-link.tsx): either is right.
      await lab.arrive(DRAWER, "the schedule");
      await lab.wait(2000);
      await lab.step("View schedule", {
        settled: true,
        expect: (p) => [
          ...onPage("/schedule")(p),
          ...tabBarAt("Schedule")(p),
          ...snapIs(["peek"])(p),
        ],
      });
    },
  },
  {
    id: "marketing-chat",
    title: "The marketing page's sample room: its field with the keyboard up",
    path: "/?stay",
    async run(lab) {
      await lab.arrive('[data-marketing="ready"]', "the marketing page");
      await lab.wait(1500);
      const field: Target = {
        selector: 'input[aria-label="Message CMSC351 0301"]',
        visible: true,
      };
      const step: Target = { selector: ".mk-stepper button", text: "Chat" };
      for (
        let i = 0;
        i < 4 && !(await lab.exists({ ...step, visible: true }));
        i++
      ) {
        await lab.swipe({ x: 190, y: 420 }, { dy: -160 }, 350, "scroll");
        await lab.wait(SETTLE);
      }
      await lab.tap(step);
      await lab.wait(2500);
      const picked = await lab.exists({
        selector: '.mk-stepper button[aria-pressed="true"]',
        text: "Chat",
      });
      await lab.step("Chat's stage", {
        pageScrolls: true,
        expect: () => [
          expectation(
            "step-taken-on-the-first-tap",
            picked,
            `tapped Chat in the steps; it's ${picked ? "" : "not "}the one picked`,
          ),
        ],
      });
      // A second tap, as a person would, for the rest of the scenario.
      if (!picked) {
        await lab.tap(step);
        await lab.wait(2500);
      }
      if (!(await lab.exists(field)))
        throw new Error("the sample room's field isn't on screen");
      await lab.tap(field);
      for (const delay of [150, 850, 1000]) {
        await lab.wait(delay);
        await lab.step(`tapped the sample field (+${delay} ms)`, {
          pageScrolls: true,
        });
      }
      // Typed and left: nothing is sent, not even to the sample.
      await lab.type("hi");
      await lab.wait(SETTLE);
      await lab.step('typed "hi"', {
        pageScrolls: true,
        expect: keyboardUp(lab, true),
      });
      await lab.hideKeyboard();
      await lab.wait(1200);
      await lab.step("put the keyboard away", {
        pageScrolls: true,
        expect: keyboardUp(lab, false),
      });
    },
  },
  {
    id: "chat-room",
    title:
      "A Chat room: open it, write with the keyboard up, put it away, and go Back (on iOS, by Safari's edge swipe)",
    path: "/auth/test?return=/chat",
    async run(lab) {
      await testSignIn(lab, `${ROOM_ROW}, main [data-slot="empty-state"]`);
      await lab.step("your classes", {
        pageScrolls: true,
        expect: tabBarAt("Chat"),
      });
      const row: Target = { selector: ROOM_ROW, visible: true };
      if (await lab.exists(row)) await lab.tap(row);
      else await findARoom(lab);
      await lab.waitFor(
        `document.querySelector('[role="log"][aria-busy="false"]')`,
        20_000,
        "the room's messages",
      );
      await lab.wait(1200);
      // Chat is on one term only, and its rooms stop taking messages 10 days
      // after the term's last day of classes (~/core/chat/retention), days
      // before Chat moves on to the next term: then no room takes one.
      if (
        !(await lab.exists({ selector: "main textarea" })) &&
        (await lab.exists({ selector: "main", text: "read-only" }))
      )
        throw new Error(
          "the room is read-only: Chat's term has closed its rooms, so there's no composer to type in until Chat moves on to the next term",
        );
      const quiet = await room(lab);
      await lab.step("room open", {
        expect: (p) => [
          ...roomWithKeyboard(lab, quiet)(p),
          expectation(
            "tab-bar-steps-aside",
            p.tabBar?.hidden !== false,
            `tab bar ${p.tabBar?.hidden ? "hidden" : "showing"} in a room`,
          ),
        ],
      });
      const field: Target = { selector: "main textarea" };
      // Safari scrolls the window to a field it measured under its keyboard;
      // the room puts it back (roomPinned), so no step lets the page scroll.
      await lab.watch("[data-room-bar]");
      await lab.tap(field);
      for (const delay of [150, 350, 500, 1000]) {
        await lab.wait(delay);
        const now = await room(lab);
        await lab.step(`tapped the composer (+${delay} ms)`, {
          expect: (p) => [
            ...(delay === 1000 ? roomWithKeyboard(lab, now)(p) : []),
            ...roomPinned(p),
          ],
        });
      }
      // Never sent: typed, and left as a draft.
      await lab.type("hello");
      await lab.wait(SETTLE);
      const typed = await room(lab);
      await lab.step('typed "hello"', {
        expect: (p) => [
          ...keyboardUp(lab, true)(p),
          ...roomWithKeyboard(lab, typed)(p),
          ...roomPinned(p),
        ],
      });
      // Reading back while writing: the messages scroll, not the page.
      await lab.swipe(
        await lab.pointIn({ selector: '[role="log"]' }, 0.5, 0.6),
        { dy: 120 },
        400,
        "scroll",
      );
      await lab.wait(SETTLE);
      const reading = await room(lab);
      await lab.step("scrolled the messages", {
        expect: (p) => [
          ...roomWithKeyboard(
            lab,
            reading,
          )(p).filter((c) => c.id !== "last-message-visible"),
          ...roomPinned(p),
        ],
      });
      await lab.hideKeyboard();
      await lab.wait(1200);
      const after = await room(lab);
      await lab.step("put the keyboard away", {
        expect: (p) => [
          ...keyboardUp(lab, false)(p),
          expectation(
            "composer-back-where-it-was",
            !!after.composer &&
              !!quiet.composer &&
              Math.abs(after.composer.bottom - quiet.composer.bottom) <= 2,
            `composer's foot was at y ${quiet.composer?.bottom}, now ${after.composer?.bottom}`,
          ),
        ],
      });
      // The posting note is there the first time only: once more without it,
      // as every later visit is.
      const gotIt: Target = {
        selector: "main button",
        text: "Got it",
        visible: true,
      };
      if (await lab.exists(gotIt)) {
        await lab.tap(gotIt);
        await lab.wait(SETTLE);
        await lab.tap(field);
        await lab.wait(2000);
        const plain = await room(lab);
        await lab.step("the composer again, the posting note gone", {
          expect: (p) => [
            ...keyboardUp(lab, true)(p),
            ...roomWithKeyboard(lab, plain)(p),
          ],
        });
        await lab.hideKeyboard();
        await lab.wait(1200);
      }
      if (lab.device.engine === "ios") {
        // Safari's edge swipe back, over the messages, with a thumb's drift
        // down: the room holds only drags more up and down than sideways.
        const { innerHeight } = await lab.device.evaluate<{
          innerHeight: number;
        }>("({ innerHeight })");
        if (!(await edgeSwipeBack(lab, innerHeight * 0.5, 8))) {
          await lab.step("the edge swipe left the room where it was", {
            expect: () => [
              expectation(
                "edge-swipe-back",
                false,
                "four swipes in from the left edge, and still in the room",
              ),
            ],
          });
          await lab.back();
        }
      } else await phoneBack(lab);
      await lab.wait(1500);
      await lab.step("Back to your classes", {
        pageScrolls: true,
        expect: (p) => [
          ...tabBarAt("Chat")(p).filter((c) => c.id !== "tab-bar-never-jumps"),
          ...atTop(p),
        ],
      });
    },
  },
  {
    id: "todo-drawer",
    title:
      "Todo's drawer: at rest, + for a new task with the keyboard up, then each snap",
    path: "/auth/test?return=/todo",
    async run(lab) {
      await testSignIn(lab, TAB_BAR);
      if (
        !(await lab.waitFor(
          `document.querySelector('${DRAWER}')`,
          15_000,
          "Todo's drawer",
        ))
      )
        throw new Skip("this account's Todo has no list yet");
      await lab.wait(1500);
      await lab.step("the week, the drawer at rest", {
        settled: true,
        expect: (p) => [...snapIs(["peek"])(p), ...tabBarAt("Todo")(p)],
      });
      await lab.tap({
        selector: `${DRAWER} button[aria-label="Add a task"]`,
        visible: true,
      });
      await lab.burst("tapped +", [150, 500, 1000, 2000]);
      const field: Target = {
        selector: `${DRAWER} input[placeholder^="Add a task"]`,
      };
      if ((await lab.device.keyboardShown()) !== true) {
        await lab.tap(field);
        await lab.wait(SETTLE);
      }
      // Never added: typed, and left.
      await lab.type("essay fri");
      await lab.wait(SETTLE);
      await lab.step('typed "essay fri"', { expect: keyboardUp(lab, true) });
      await lab.hideKeyboard();
      await lab.wait(SETTLE);
      await lab.step("put the keyboard away", {
        settled: true,
        expect: keyboardUp(lab, false),
      });
      for (const snap of ["full", "peek", "half"] as const) {
        await snapTo(lab, snap);
        await lab.step(`at ${snap}`, { settled: true, expect: snapIs([snap]) });
      }
    },
  },
];
