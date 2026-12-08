import { expect, type Page } from "@playwright/test";
import { newYorkClock } from "../../src/core/todo/list";
import { TEST_FEED_TOKENS, testFeedLink } from "../../src/core/todo/test-feed";
import { demoPlanOnScreen } from "../schedule-calendar";

// Every screen Terpsicle has, in each state a person can meet it, for the
// quality gate (docs/QUALITY-GATE.md). e2e/screens/screens.spec.ts visits
// each state at a phone's and a desktop's size, in light and dark, saves a
// picture of it, and runs the gate's checks on it.
//
// To add a screen: add its states here. Each state is a fresh browser (a new
// device), on `pnpm dev:mock`'s fixtures; signed-in states sign in a fresh
// test-mode person, so nothing is shared between captures. Never real data.

export type Viewport = "phone" | "desktop";
export type Theme = "light" | "dark";

/** The checks, by the name findings and known failures use. */
export type CheckId =
  /** A text's box is mostly under another painted element. */
  | "covered"
  /** A text runs past an ancestor that hides overflow, untruncated. */
  | "clipped"
  /** More than one filled (primary) button in one view or popup. */
  | "primary"
  /** The page scrolls sideways. */
  | "hscroll"
  /** An axe rule (WCAG 2.2 AA and best practices, contrast included). */
  | "axe"
  /** The frame (top bar, tab bar) moved after it was painted. */
  | "frame-shift"
  /**
   * The bar, its start or its account cluster differs between first paint
   * and settled, or between products (docs/PRODUCT-MODEL.md §2.2).
   */
  | "frame-same"
  /** Cumulative layout shift over 0.02 from navigation to settled. */
  | "cls"
  /** Not exactly one level-1 heading. */
  | "h1"
  /**
   * A phone's workbench panel isn't one 48px header row over one scroll
   * area (docs/PRODUCT-MODEL.md §4 rule 17).
   */
  | "panel-anatomy"
  /** The state didn't come up (its content, hydration or data). */
  | "load";

export type StateKind =
  | "filled"
  | "empty"
  | "signed out"
  | "signed in"
  | "error"
  | "long names";

/**
 * The six states every route should declare (docs/PRODUCT-MODEL.md §4.4,
 * rule 10). The run's summary lists the ones a route doesn't; it reports
 * and never fails, until the model's PR 6 makes the rule hard.
 */
export const MODEL_STATES = [
  "empty",
  "loading",
  "error",
  "signed out",
  "offline",
  "full",
] as const;
export type ModelState = (typeof MODEL_STATES)[number];

/** The model state each kind declares ("long names" is the full state). */
const MODEL_STATE_OF: Partial<Record<StateKind, ModelState>> = {
  empty: "empty",
  error: "error",
  "signed out": "signed out",
  "long names": "full",
};

/** Each of `routes`' model states that none of its registry states declares. */
export function undeclaredStates(
  routes: Iterable<string>,
  screens: readonly ScreenState[] = SCREENS,
): { route: string; missing: ModelState[] }[] {
  return [...new Set(routes)].sort().flatMap((route) => {
    const declared = new Set(
      screens
        .filter((s) => s.route === route)
        .map((s) => MODEL_STATE_OF[s.kind]),
    );
    const missing = MODEL_STATES.filter((m) => !declared.has(m));
    return missing.length > 0 ? [{ route, missing }] : [];
  });
}

export type ScreenState = {
  /** The route, as in src/routes ("/schedule/search"). */
  route: string;
  /** This state's name: unique within its route. */
  state: string;
  kind: StateKind;
  /** The address the capture is of (and the measured navigation). */
  path: string;
  /** Signs a fresh test-mode person in first. */
  signedIn?: boolean;
  /** Date.now() for the page, where a state depends on the date. */
  clock?: string;
  /** A state that only exists at one size. */
  only?: Viewport;
  /**
   * Gets the device into the state before the capture's own navigation:
   * seeds data through the app or its API. It may navigate; the capture
   * then loads `path` afresh, so the measured page load is the state's.
   */
  setup?: (page: Page) => Promise<void>;
  /**
   * Requests to fail, for an error state (a glob, as `page.route` takes):
   * the page's own error handling is what's captured.
   */
  fail?: string;
  /** Waits for the state's own content, after the page settles. */
  ready?: (page: Page, viewport: Viewport) => Promise<void>;
};

const LOAD = { timeout: 30_000 };

const heading = (name: string | RegExp, level?: number) => (page: Page) =>
  expect(
    page.getByRole("heading", { name, ...(level ? { level } : {}) }).first(),
  ).toBeVisible(LOAD);

const text = (words: string | RegExp) => (page: Page) =>
  expect(page.getByText(words).first()).toBeVisible(LOAD);

/**
 * A phone's workbench drawer raised from peek to half, where every arrival
 * rests it: the panel is what the capture is about.
 */
async function raiseDrawer(page: Page, viewport: Viewport) {
  if (viewport !== "phone") return;
  const drawer = page.locator("[data-workbench-drawer]");
  await expect(drawer).toBeVisible(LOAD);
  if ((await drawer.getAttribute("data-snap")) !== "peek") return;
  await page.locator("[data-drawer-peek]").click();
  await expect(drawer).toHaveAttribute("data-snap", "half", LOAD);
  // The attribute changes as the slide starts; the capture waits for the
  // slide to end, when the panel's box ends above the tab bar. Mid-slide
  // its last rows were still under the bar, and read as covered.
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const panel = document.querySelector("[data-drawer-panel]");
          const bar = document.querySelector('nav[aria-label="Tab bar"]');
          if (!panel || !bar) return false;
          return (
            panel.getBoundingClientRect().bottom <=
            bar.getBoundingClientRect().top + 0.5
          );
        }),
      LOAD,
    )
    .toBe(true);
}

/**
 * A scheduler tab or drill-in: its layer is the active one, loaded, the
 * phone's drawer raised to show it.
 */
async function scheduleView(page: Page, viewport: Viewport) {
  await raiseDrawer(page, viewport);
  const layer = page.locator("[data-layer][data-active]").first();
  await expect(layer).toBeVisible(LOAD);
  await expect(layer.locator("[data-testid=panel-skeleton]")).toHaveCount(
    0,
    LOAD,
  );
}

/** The bar's save dot in one of its shapes (~/features/sync/save-dot). */
const saveDot = (page: Page, shape: "saved" | "saving" | "unsaved") =>
  page.locator(`[data-slot="app-bar"] [data-save-shape="${shape}"]`);

/** The signed-in account control's menu, open (a sheet on a phone). */
async function openAccountMenu(page: Page) {
  await page
    .locator('[data-slot="app-bar"]')
    .getByRole("button", { name: /^Account: / })
    .click();
  await expect(
    page.getByRole("menuitem", { name: /Sign out/ }).first(),
  ).toBeVisible(LOAD);
}

/** Plan's fixed day (as its specs use): Fall 2026, eight semesters ahead. */
const PLAN_CLOCK = "2026-09-26T16:00:00Z";

/** The Computer Science sample plan, added from the first visit. */
async function samplePlan(page: Page) {
  await page.goto("/plan");
  await page.getByRole("button", { name: "Start from a sample plan" }).click();
  const card = page.getByRole("region", { name: "Computer Science" });
  await card.getByRole("button", { name: "Add to My plan" }).click();
  await expect(page.getByText("104 of 120 credits").first()).toBeVisible(LOAD);
}

/** A same-origin POST from the page, as the app makes them. */
async function post(page: Page, name: string, body: unknown) {
  const status = await page.evaluate(
    async ([name, body]) => {
      const response = await fetch(`/api/${name}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      return response.status;
    },
    [name, body] as const,
  );
  expect(status, `POST /api/${name}`).toBe(200);
}

/** Todo connected to test mode's ELMS feed (src/core/todo/test-feed.ts). */
async function connectElms(page: Page) {
  await page.goto("/todo");
  await post(page, "todo/connect", {
    url: testFeedLink(TEST_FEED_TOKENS.calendar),
  });
}

/** Tomorrow in New York: the week with test mode's Project 2 in it. */
function tomorrow(): string {
  const next = new Date(`${newYorkClock(Date.now()).date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** A synced plan in Spring 2027 with CMSC351 and CMSC330, for Chat's rooms. */
async function syncedPlan(page: Page) {
  await page.goto("/privacy");
  const now = new Date().toISOString();
  const snapshot = { instructors: [], delivery: "f2f", meetings: [] };
  const id = `plan_screens_${Date.now().toString(36)}`;
  await post(page, "sync/push", {
    docs: [
      {
        kind: "plan",
        id,
        baseRev: 0,
        body: {
          id,
          termId: "202701",
          name: "Plan A",
          order: -Date.now(),
          createdAt: now,
          updatedAt: now,
          courses: ["CMSC351", "CMSC330"].map((courseCode) => ({
            courseCode,
            sectionCode: "0101",
            snapshot,
          })),
        },
      },
    ],
  });
}

/** A room, with its rules read once, as a returning person sees it. */
async function roomRead(page: Page) {
  await page.goto("/chat/CMSC131/everyone");
  await expect(page.getByRole("log", { name: "Messages" })).toBeVisible(LOAD);
  const gotIt = page.getByRole("button", { name: "Got it" });
  if (await gotIt.isVisible().catch(() => false)) await gotIt.click();
}

const SCHEDULE_TABS = [
  ["search", "Search"],
  ["problems", "Problems"],
  ["travel", "Travel"],
  ["blocks", "Blocks"],
  ["generate", "Generate"],
  ["register", "Register"],
  ["export", "Export"],
] as const;

const SETTINGS = [
  "account",
  "connected-apps",
  "notifications",
  "seat-alerts",
  "travel-times",
  "your-data",
] as const;

export const SCREENS: readonly ScreenState[] = [
  // The site
  {
    route: "/",
    state: "first visit",
    kind: "signed out",
    path: "/",
    ready: async (page) => {
      await expect(page.locator('[data-marketing="ready"]')).toBeAttached(LOAD);
    },
  },
  {
    route: "/home",
    state: "signed out",
    kind: "signed out",
    path: "/home",
    ready: heading(/^Good /, 1),
  },
  {
    route: "/home",
    state: "signed in",
    kind: "signed in",
    path: "/home",
    signedIn: true,
    ready: heading(/^Good /, 1),
  },
  // The account control (docs/PRODUCT-MODEL.md §2.5): signed in, its menu;
  // signed out, Sign in and ⋯'s menu. A phone's is a sheet.
  {
    route: "/home",
    state: "account menu signed in",
    kind: "signed in",
    path: "/home",
    signedIn: true,
    only: "desktop",
    ready: async (page) => {
      await heading(/^Good /, 1)(page);
      await openAccountMenu(page);
    },
  },
  {
    route: "/home",
    state: "account menu signed out",
    kind: "signed out",
    path: "/home",
    ready: async (page) => {
      await heading(/^Good /, 1)(page);
      await page
        .locator('[data-slot="app-bar"]')
        .getByRole("button", { name: "More" })
        .click();
      await expect(page.getByRole("menu").first()).toBeVisible(LOAD);
    },
  },
  {
    route: "/home",
    state: "account sheet",
    kind: "signed in",
    path: "/home",
    signedIn: true,
    only: "phone",
    ready: async (page) => {
      await heading(/^Good /, 1)(page);
      await openAccountMenu(page);
    },
  },
  {
    route: "/signin",
    state: "signed out",
    kind: "signed out",
    path: "/signin",
  },
  { route: "/privacy", state: "filled", kind: "filled", path: "/privacy" },
  { route: "/terms", state: "filled", kind: "filled", path: "/terms" },
  { route: "/agents", state: "filled", kind: "filled", path: "/agents" },

  // Schedule
  {
    route: "/schedule",
    state: "first visit",
    kind: "empty",
    path: "/schedule",
    ready: async (page) => {
      await expect(page.getByTestId("first-visit")).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/courses",
    state: "demo plan",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    ready: (page) => demoPlanOnScreen(page, LOAD.timeout),
  },
  {
    route: "/schedule/courses",
    state: "signed in",
    kind: "signed in",
    path: "/schedule/courses?demo=1",
    signedIn: true,
    ready: (page) => demoPlanOnScreen(page, LOAD.timeout),
  },
  // The save dot (docs/PRODUCT-MODEL.md §6.1): saved, saving and not saved
  // to your account yet, and its popover. A phone's saved dot keeps its
  // place unseen.
  {
    route: "/schedule/courses",
    state: "save dot saved",
    kind: "signed in",
    path: "/schedule/courses?demo=1",
    signedIn: true,
    ready: async (page) => {
      await demoPlanOnScreen(page, LOAD.timeout);
      await expect(saveDot(page, "saved")).toBeAttached(LOAD);
    },
  },
  {
    route: "/schedule/courses",
    state: "save dot saving",
    kind: "signed in",
    path: "/schedule/courses?demo=1",
    signedIn: true,
    // The account never answers, so the save stays under way.
    setup: async (page) => {
      await page.route("**/api/sync/**", () => new Promise(() => {}));
    },
    ready: async (page) => {
      await demoPlanOnScreen(page, LOAD.timeout);
      await expect(saveDot(page, "saving")).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/courses",
    state: "save dot offline",
    kind: "signed in",
    path: "/schedule/courses?demo=1",
    signedIn: true,
    ready: async (page) => {
      await demoPlanOnScreen(page, LOAD.timeout);
      await page.context().setOffline(true);
      await expect(saveDot(page, "unsaved")).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/courses",
    state: "save dot popover, couldn't save",
    kind: "error",
    path: "/schedule/courses?demo=1",
    signedIn: true,
    // The account answers every save with an error.
    setup: async (page) => {
      await page.route("**/api/sync/**", (route) =>
        route.fulfill({
          status: 500,
          contentType: "application/json",
          body: "{}",
        }),
      );
    },
    ready: async (page) => {
      await demoPlanOnScreen(page, LOAD.timeout);
      const dot = saveDot(page, "unsaved");
      await expect(dot).toBeVisible(LOAD);
      await dot.click();
      await expect(
        page.getByRole("dialog", { name: "Where your changes are" }),
      ).toBeVisible(LOAD);
    },
  },
  // Signed out, the popover offers Google's button. A phone shows no saved
  // dot to press: its account menu's line says it.
  {
    route: "/schedule/courses",
    state: "save dot popover, signed out",
    kind: "signed out",
    path: "/schedule/courses?demo=1",
    only: "desktop",
    ready: async (page) => {
      await demoPlanOnScreen(page, LOAD.timeout);
      await saveDot(page, "saved").click();
      await expect(
        page.getByRole("dialog", { name: "Where your changes are" }),
      ).toBeVisible(LOAD);
    },
  },
  ...SCHEDULE_TABS.map(
    ([tab]): ScreenState => ({
      route: `/schedule/${tab}`,
      state: "demo plan",
      kind: "filled",
      path: `/schedule/${tab}?demo=1`,
      ready: scheduleView,
    }),
  ),
  {
    route: "/schedule/search",
    state: "results",
    kind: "filled",
    path: "/schedule/search?demo=1&q=cmsc",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.locator("[data-course-result]").first()).toBeVisible(
        LOAD,
      );
    },
  },
  // ⌘K from another tool: Search, its box focused (docs/PRODUCT-MODEL.md
  // §2.4). Phones with a keyboard get it too.
  {
    route: "/schedule/search",
    state: "search focused by ⌘K",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.getByLabel("Search courses")).toBeFocused(LOAD);
      await scheduleView(page, viewport);
    },
  },
  {
    route: "/schedule/course/$code",
    state: "CMSC351",
    kind: "filled",
    path: "/schedule/course/CMSC351?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByTestId("sections")).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/course/$code",
    state: "long title",
    kind: "long names",
    // The mock catalog's longest title (111 characters).
    path: "/schedule/course/GEOL204?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByTestId("sections")).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/*",
    state: "not found",
    kind: "error",
    path: "/schedule/nowhere",
  },

  // Plan
  {
    route: "/plan",
    state: "first visit",
    kind: "empty",
    path: "/plan",
    clock: PLAN_CLOCK,
    ready: heading("Plan your four years"),
  },
  {
    route: "/plan",
    state: "sample plan",
    kind: "filled",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: text("104 of 120 credits"),
  },
  ...(["search", "problems", "samples", "import"] as const).map(
    (tab): ScreenState => ({
      route: `/plan/${tab}`,
      state: "sample plan",
      kind: "filled",
      path: `/plan/${tab}`,
      clock: PLAN_CLOCK,
      setup: samplePlan,
      ready: async (page, viewport) => {
        await text("104 of 120 credits")(page);
        await raiseDrawer(page, viewport);
      },
    }),
  ),
  // A course in Plan: course details in the sidebar, over Search.
  {
    route: "/plan/course/$code",
    state: "CMSC351",
    kind: "filled",
    path: "/plan/course/CMSC351?tab=search",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page, viewport) => {
      await raiseDrawer(page, viewport);
      await heading(/Algorithms/, 2)(page);
      await expect(page.getByTestId("who-taught-it")).toBeVisible(LOAD);
    },
  },
  {
    route: "/plan/course/$code",
    state: "long title",
    kind: "long names",
    // The mock catalog's longest title (111 characters).
    path: "/plan/course/GEOL204?tab=search",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page, viewport) => {
      await raiseDrawer(page, viewport);
      await heading(/Dinosaurs/, 2)(page);
    },
  },
  {
    route: "/plan/course/$code",
    state: "no such course",
    kind: "error",
    path: "/plan/course/ZZZZ999?tab=search",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page, viewport) => {
      await raiseDrawer(page, viewport);
      await text("ZZZZ999 isn't in Testudo's course list.")(page);
    },
  },
  {
    route: "/plan/search",
    state: "search focused by ⌘K",
    kind: "filled",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page) => {
      await text("104 of 120 credits")(page);
      await page.keyboard.press("ControlOrMeta+k");
      await expect(page.locator("#plan-search")).toBeFocused(LOAD);
    },
  },

  // Todo
  {
    route: "/todo",
    state: "signed out",
    kind: "signed out",
    path: "/todo",
    ready: heading("Your ELMS deadlines and your own tasks", 1),
  },
  {
    route: "/todo",
    state: "no ELMS yet",
    kind: "empty",
    path: "/todo",
    signedIn: true,
    ready: text(/^Connect ELMS to see what's due/),
  },
  {
    route: "/todo",
    state: "ELMS connected",
    kind: "filled",
    path: `/todo?date=${tomorrow()}`,
    signedIn: true,
    setup: connectElms,
    ready: async (page) => {
      await expect(
        page.getByRole("checkbox", { name: "Done: Project 2" }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/todo",
    state: "list fails",
    kind: "error",
    path: "/todo",
    signedIn: true,
    fail: "**/api/todo/list*",
  },
  {
    route: "/todo/connect",
    state: "signed out",
    kind: "signed out",
    path: "/todo/connect",
  },
  {
    route: "/todo/connect",
    state: "signed in",
    kind: "signed in",
    path: "/todo/connect",
    signedIn: true,
  },

  // Chat
  {
    route: "/chat",
    state: "signed out",
    kind: "signed out",
    path: "/chat",
    ready: heading("Chat rooms for your classes", 1),
  },
  {
    route: "/chat",
    state: "no classes",
    kind: "empty",
    path: "/chat",
    signedIn: true,
    ready: heading("No classes here yet"),
  },
  {
    route: "/chat",
    state: "with rooms",
    kind: "filled",
    path: "/chat",
    signedIn: true,
    setup: syncedPlan,
    ready: async (page) => {
      await expect(
        page
          .getByRole("navigation", { name: "Rooms" })
          .getByRole("listitem")
          .first(),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/chat/$course/$room",
    state: "empty room",
    kind: "empty",
    path: "/chat/CMSC131/everyone",
    signedIn: true,
    setup: roomRead,
    ready: async (page) => {
      await expect(
        page.getByRole("textbox", { name: /^Message CMSC131/ }),
      ).toBeVisible(LOAD);
    },
  },

  // Reviews
  {
    route: "/reviews",
    state: "signed out",
    kind: "signed out",
    path: "/reviews",
    ready: heading("Terpsicle Reviews", 1),
  },
  {
    route: "/reviews/$slug",
    state: "CMSC351",
    kind: "filled",
    path: "/reviews/cmsc351",
  },
  {
    route: "/reviews/mine",
    state: "signed in",
    kind: "signed in",
    path: "/reviews/mine",
    signedIn: true,
  },
  {
    route: "/reviews/policy",
    state: "filled",
    kind: "filled",
    path: "/reviews/policy",
  },

  // Settings
  {
    route: "/settings",
    state: "signed out",
    kind: "signed out",
    path: "/settings",
  },
  {
    route: "/settings",
    state: "signed in",
    kind: "signed in",
    path: "/settings",
    signedIn: true,
  },
  ...SETTINGS.flatMap((section): ScreenState[] => [
    {
      route: `/settings/${section}`,
      state: "signed out",
      kind: "signed out",
      path: `/settings/${section}`,
    },
    {
      route: `/settings/${section}`,
      state: "signed in",
      kind: "signed in",
      path: `/settings/${section}`,
      signedIn: true,
    },
  ]),
];

/**
 * Findings the gate knows about and doesn't fix yet. Each names the
 * capture it's for (anything left out matches every capture of that
 * route), the check, a piece of the finding's element, and why it waits.
 * Only for what this PR or a later one fixes on purpose: never to quiet a
 * check. A known failure that stops showing up is listed in the run's
 * summary; delete it then.
 */
export type KnownFailure = {
  route: string;
  state?: string;
  viewport?: Viewport;
  theme?: Theme;
  check: CheckId;
  /** A piece of the finding's element or detail ("Example"). */
  match?: string;
  reason: string;
};

/** The scheduler's routes with its workbench (not its not-found page). */
const SCHEDULER = [
  ...new Set(
    SCREENS.map((s) => s.route).filter(
      (r) => r.startsWith("/schedule") && r !== "/schedule/*",
    ),
  ),
];

/** Plan's routes. */
const PLAN = [
  ...new Set(SCREENS.map((s) => s.route).filter((r) => r.startsWith("/plan"))),
];

/** The empty Schedule's redesign waits on the owner (product model Q4). */
const EMPTY_SCHEDULE = "redesign pending owner's answer (product model Q4)";

export const KNOWN_FAILURES: readonly KnownFailure[] = [
  // The start card over the dashed example week, with two filled buttons
  // ("two equal ways to start"). (Its card half covered the "Example" label
  // too, until the kit kept the card clear of it.)
  {
    route: "/schedule",
    state: "first visit",
    check: "primary",
    reason: EMPTY_SCHEDULE,
  },
  // Plan's first visit: "Import your transcript" and "Start from a sample
  // plan", the kit's two equal paths (EmptyState's `equal`), both filled on
  // purpose. The kit and this check disagree; the owner picks which gives.
  {
    route: "/plan",
    state: "first visit",
    check: "primary",
    reason:
      "EmptyState's two equal paths are filled by design; kit or rule, the owner's call",
  },
  // The landing page's "View schedule" at the top and again at the end: one
  // action twice, a screen apart, not two competing ones.
  {
    route: "/",
    state: "first visit",
    check: "primary",
    match: "View schedule",
    reason:
      "the landing page repeats its one call to action at the end; the owner's layout",
  },
  // A sample's semesters your plan already fills are faded to 60%, which
  // takes their words under 4.5:1. Saying "stays as is" another way is a
  // design change, not a fix.
  {
    route: "/plan/samples",
    check: "axe",
    match: "opacity-60",
    reason:
      "faded kept semesters fail contrast; how to show them is a design call",
  },

  // What's left of layout shift after the first run's fixes: content that
  // arrives after the first paint and moves what's drawn. Each waits on its
  // own change. The frame itself paints once (docs/PRODUCT-MODEL.md §2.2):
  // its slots keep their widths from the first paint, so neither the
  // scheduler's bar nor Plan's lists a frame shift any more.

  // The scheduler's workbench settles as its data loads: the calendar moves
  // down 50px on a desktop, a phone's sheet and lists move as their rows
  // come (§6.8 row 6: the grid's fixed position and the phone drawer). The
  // phone workbench's PR rests the drawer at peek on arrival rather than
  // raising it as the page loads, which should clear the phone's half; it
  // stays listed until a run shows that (the summary lists it unseen).
  ...SCHEDULER.map(
    (route): KnownFailure => ({
      route,
      check: "cls",
      reason: "the scheduler's calendar and lists move as its data loads",
    }),
  ),
  // A phone's week draws a block narrower than a course code: "CMSC" loses
  // 9px. How a block shortens its words is the calendar's design.
  {
    route: "/schedule/course/$code",
    state: "long title",
    viewport: "phone",
    check: "clipped",
    reason: "a phone's week blocks are narrower than a course code",
  },
  // Plan: the sidebar opens after the page hydrates, pushing the board
  // 359px right on a desktop (Import's check step draws no board to push).
  ...PLAN.filter((route) => route !== "/plan/import").map(
    (route): KnownFailure => ({
      route,
      check: "cls",
      reason: "Plan's sidebar opens after hydrating and pushes the board",
    }),
  ),
  // Pages whose content arrives late and pushes what's below it.
  ...(
    [
      ["/home", "signed in", "Home's sections move up as its cards settle"],
      ["/home", "account sheet", "Home's sections move up as its cards settle"],
      [
        "/home",
        "account menu signed in",
        "Home's sections move up as its cards settle",
      ],
      ["/reviews", "signed out", "Reviews' list moves down as it loads"],
      [
        "/settings/notifications",
        "signed in",
        "the loading section gives way to the settings",
      ],
      ["/todo", "ELMS connected", "the week moves as its tasks arrive"],
      ["/todo", "no ELMS yet", "the connect card moves as the page loads"],
      ["/todo/connect", "signed in", "the steps move as the page loads"],
    ] as const
  ).map(
    ([route, state, why]): KnownFailure => ({
      route,
      state,
      check: "cls",
      reason: `${why}; its own fix`,
    }),
  ),
];

/** A capture's name, the same in test titles, findings and pictures. */
export function captureName(
  s: Pick<ScreenState, "route" | "state">,
  viewport: Viewport,
  theme: Theme,
): string {
  return `${s.route} · ${s.state} · ${viewport} · ${theme}`;
}

/** A file name for a capture: `schedule-search--demo-plan--phone--dark`. */
export function captureSlug(
  s: Pick<ScreenState, "route" | "state">,
  viewport: Viewport,
  theme: Theme,
): string {
  const part = (v: string) =>
    v
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "root";
  return [part(s.route), part(s.state), viewport, theme].join("--");
}

/** The known failure a finding is, if any. */
export function knownFailure(
  s: Pick<ScreenState, "route" | "state">,
  viewport: Viewport,
  theme: Theme,
  finding: { check: CheckId; element: string; detail: string },
): KnownFailure | undefined {
  return KNOWN_FAILURES.find(
    (k) =>
      k.route === s.route &&
      (k.state === undefined || k.state === s.state) &&
      (k.viewport === undefined || k.viewport === viewport) &&
      (k.theme === undefined || k.theme === theme) &&
      k.check === finding.check &&
      (k.match === undefined ||
        finding.element.includes(k.match) ||
        finding.detail.includes(k.match)),
  );
}
