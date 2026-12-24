import { expect, type Page } from "@playwright/test";
import { QUERY_CACHE_DB_NAME } from "../../src/core/schema/query-cache";
import { encodeShare } from "../../src/core/share/share";
import { newYorkClock } from "../../src/core/todo/list";
import { TEST_FEED_TOKENS, testFeedLink } from "../../src/core/todo/test-feed";
import { clearGenerateCourses } from "../generate-form";
import { keyboardFromTheStart } from "../phone-keyboard";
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
   * Something painted behind Google's mark: the button's fill isn't
   * Google's, or an element inside it has a fill or shadow of its own
   * (docs/PRODUCT-MODEL.md §4.4 rule 12).
   */
  | "brand-fill"
  /**
   * A phone's workbench panel isn't one 48px header row over one scroll
   * area (docs/PRODUCT-MODEL.md §4 rule 17).
   */
  | "panel-anatomy"
  /**
   * A figure of the student's shown twice in one capture: two visible
   * elements with the same `data-figure` label (docs/PRODUCT-MODEL.md §4.2
   * rule 5, "one number, one home").
   */
  | "repeat"
  /** On a phone, a field whose text is under 16px: focusing it zooms iOS. */
  | "field-size"
  /** Something you can press without the pointer cursor, or disabled with it. */
  | "cursor"
  /**
   * A Tab stop with no ring, or not drawn at all, or a list row's ring
   * anywhere but on the row (docs/RULES.md §8).
   */
  | "focus"
  /** The state didn't come up (its content, hydration or data). */
  | "load";

export type StateKind =
  | "filled"
  | "empty"
  | "loading"
  | "signed out"
  | "signed in"
  | "error"
  | "offline"
  | "long names";

/**
 * The six states every route declares (docs/PRODUCT-MODEL.md §4.4, rule
 * 10), or says why one can't occur (`STATE_WAIVERS`). Hard for the routes
 * in `SIX_STATES_REQUIRED` (scripts/screens-states.test.ts); the run's
 * summary lists what every other route still lacks.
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
  loading: "loading",
  error: "error",
  "signed out": "signed out",
  offline: "offline",
  "long names": "full",
};

/** Why a route has no capture of a model state: it can't occur there. */
export type StateWaivers = Readonly<
  Record<string, Partial<Record<ModelState, string>>>
>;

/** Schedule and Plan work fully signed out (rule 29): every state is. */
const NO_ACCOUNT = "works fully signed out: every other state here is";

/**
 * The model states a route can't be in, each with why. Only what can't
 * occur: a state that can but isn't captured yet is missing, not waived.
 */
export const STATE_WAIVERS: StateWaivers = {
  "/": {
    empty: "the front page has nothing of yours to be empty",
    loading: "it loads no data: everything on it comes with the page",
    error: "it loads no data, so nothing on it can fail to load",
    full: "the front page shows nothing of yours to run long",
  },
  "/signin": {
    empty: "a sign-in page has nothing of yours to be empty",
    loading: "nothing to load: its one button starts sign-in",
    full: "shows nothing of yours to run long",
  },
  "/schedule": { "signed out": NO_ACCOUNT },
  "/schedule/generate": { "signed out": NO_ACCOUNT },
  "/schedule/result/$resultId": {
    "signed out": NO_ACCOUNT,
    empty:
      "a generated plan always has its sections: one with none is never a result",
  },
  "/plan": { "signed out": NO_ACCOUNT },
  "/reviews/demo": {
    "signed out": NO_ACCOUNT,
    loading: "its data is in the app: a page shows once it's read",
    error: "its data is in the app, so nothing on it can fail to load",
    full: "its courses and its samples are fixed, and shown whole",
  },
};

/** The routes the six-state rule holds for: every product's front door. */
export const SIX_STATES_REQUIRED = [
  "/",
  "/home",
  "/signin",
  "/schedule",
  "/plan",
  "/todo",
  "/chat",
] as const;

/**
 * Each of `routes`' model states that none of its registry states
 * declares and no waiver explains.
 */
export function undeclaredStates(
  routes: Iterable<string>,
  screens: readonly ScreenState[] = SCREENS,
  waivers: StateWaivers = STATE_WAIVERS,
): { route: string; missing: ModelState[] }[] {
  return [...new Set(routes)].sort().flatMap((route) => {
    const declared = new Set(
      screens
        .filter((s) => s.route === route)
        .map((s) => MODEL_STATE_OF[s.kind]),
    );
    const waived = waivers[route] ?? {};
    const missing = MODEL_STATES.filter(
      (m) => !declared.has(m) && waived[m] === undefined,
    );
    return missing.length > 0 ? [{ route, missing }] : [];
  });
}

export type ScreenState = {
  /** The route, as in src/routes ("/schedule/search"). */
  route: string;
  /** This state's name: unique within its route. */
  state: string;
  kind: StateKind;
  /**
   * The address the capture is of (and the measured navigation). By size and
   * theme for a state that writes where another capture would see it.
   */
  path: string | ((viewport: Viewport, theme: Theme) => string);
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
  setup?: (page: Page, viewport: Viewport, theme: Theme) => Promise<void>;
  /**
   * Requests to fail, for an error state (a glob, as `page.route` takes):
   * the page's own error handling is what's captured.
   */
  fail?: string;
  /**
   * Requests that never answer, for a loading state (a glob): the page's
   * own loading look is what's captured, so its skeletons aren't waited
   * out.
   */
  hold?: string;
  /** Waits for the state's own content, after the page settles. */
  ready?: (page: Page, viewport: Viewport) => Promise<void>;
};

/** Where a state's capture is, at this size and in this theme. */
export const addressOf = (
  { path }: ScreenState,
  viewport: Viewport,
  theme: Theme,
) => (typeof path === "string" ? path : path(viewport, theme));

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

/** CMSC351's first section, at the foot of the panel. */
async function sectionRow(page: Page) {
  const row = page.locator('[data-section="0101"]');
  await expect(row).toBeVisible(LOAD);
  await row.evaluate((el) => el.scrollIntoView({ block: "end" }));
  return row;
}

/** That section's actions, the sheet a phone's tap opens. */
async function sectionActions(page: Page) {
  const row = await sectionRow(page);
  await row.getByRole("button", { name: "Actions for 0101" }).tap();
  await expect(page.getByRole("dialog", { name: "CMSC351 0101" })).toBeVisible(
    LOAD,
  );
}

/** A group of the open panel, scrolled to the panel's top. */
async function groupInSight(page: Page, name: string) {
  const group = page.getByRole("region", { name, exact: true });
  await expect(group).toBeVisible(LOAD);
  await group.evaluate((el) => el.scrollIntoView({ block: "start" }));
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

/** The demo plan's credits, at the head of Overview. */
const sampleCredits = (page: Page) =>
  expect(page.getByTestId("plan-credits")).toHaveText("104 of 120", LOAD);

/** The same, as Search says it beside the semester it adds to. */
const searchCredits = (page: Page) =>
  expect(
    page
      .getByText("104 of 120 credits", { exact: true })
      .filter({ visible: true })
      .first(),
  ).toBeVisible(LOAD);

/** The Computer Science demo plan (`/plan?demo=1`). */
async function samplePlan(page: Page) {
  await page.goto("/plan?demo=1");
  await sampleCredits(page);
}

/**
 * A phone's Plan drawer at rest: at peek, naming the tool (Overview) and the
 * plan's credits, which nothing else on screen says.
 */
async function drawerAtPeek(page: Page, viewport: Viewport) {
  if (viewport !== "phone") return;
  const drawer = page.locator("[data-workbench-drawer]");
  await expect(drawer).toHaveAttribute("data-snap", "peek", LOAD);
  await expect(page.locator("[data-drawer-peek]")).toHaveAccessibleName(
    "Overview, 104 of 120 credits. Raise the panel",
    LOAD,
  );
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

/** A synced plan in Spring 2027 (CMSC351 and CMSC330), for Chat's rooms. */
async function syncedPlan(
  page: Page,
  codes: readonly string[] = ["CMSC351", "CMSC330"],
) {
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
          name: "Schedule A",
          order: -Date.now(),
          createdAt: now,
          updatedAt: now,
          courses: codes.map((courseCode) => ({
            courseCode,
            sectionCode: "0101",
            snapshot,
          })),
        },
      },
    ],
  });
}

/**
 * A room for each capture of the reaction picker, which posts: captures run
 * at once, and a message arriving moves every other room it shows in.
 */
const PICKER_ROOMS = {
  phone: { light: "MATH140", dark: "MATH141" },
  desktop: { light: "PSYC100", dark: "PHIL140" },
} as const;

const pickerRoom = (viewport: Viewport, theme: Theme) =>
  `/chat/${PICKER_ROOMS[viewport][theme]}/everyone`;

/** The reaction picker open on a message of yours. */
async function reactionPicker(page: Page, viewport: Viewport) {
  const field = page.getByRole("textbox", { name: MESSAGE_FIELD });
  await expect(field).toBeVisible(LOAD);
  await field.fill("Anyone want to study for the midterm?");
  await field.press("Enter");
  const mine = page
    .getByRole("log", { name: "Messages" })
    .getByRole("article")
    .filter({ hasText: "Anyone want to study for the midterm?" })
    .last();
  await expect(mine).toBeVisible(LOAD);
  const react = mine.getByRole("button", { name: "React", exact: true });
  const menu = page.getByRole("dialog", { name: "Your message" });
  await expect(async () => {
    // A tap on a busy page can land as a long press, which opens the menu
    // over the message.
    if (await menu.isVisible()) {
      await page.keyboard.press("Escape");
      await expect(menu).toBeHidden({ timeout: 1_000 });
    }
    if (!(await react.isVisible())) {
      if (viewport === "phone") await mine.locator("[data-message-body]").tap();
      else await mine.hover();
    }
    await react.click({ timeout: 1_000 });
  }).toPass(LOAD);
  await expect(
    page
      .getByRole("dialog", { name: "Add a reaction" })
      .getByRole("option", { name: "Thumbs up", exact: true })
      .first(),
  ).toBeVisible(LOAD);
}

/** A room, its messages on the page. */
async function roomRead(page: Page, path = "/chat/CMSC131/everyone") {
  await page.goto(path);
  await expect(page.getByRole("log", { name: "Messages" })).toBeVisible(LOAD);
}

const MESSAGE_FIELD = /^Message [A-Z]{4}\d/;

/** A course's room once you've joined it from the bar where you'd write. */
async function roomJoined(page: Page, path?: string) {
  await roomRead(page, path);
  const join = page
    .getByRole("region", { name: "Join this room" })
    .getByRole("button", { name: "Join" });
  const field = page.getByRole("textbox", { name: MESSAGE_FIELD });
  await expect(join.or(field)).toBeVisible(LOAD);
  if (await join.isVisible()) await join.click();
  await expect(field).toBeVisible(LOAD);
}

/**
 * June 1, 2027: Spring 2027's classes ended May 11, so its rooms are
 * read-only and kept through July 20 (V2.md §8.4).
 */
const PAST_TERM_CLOCK = "2027-06-01T16:00:00Z";

/**
 * Chat after a term: the mock's terms with Fall 2027 listed too, so Chat
 * has moved on from Spring 2027, whose rooms (a synced Spring plan's) are
 * kept to read. The terms file comes over HTTP, with Fall 2027 added.
 */
async function pastTermKept(page: Page) {
  await forgetSavedData(page);
  await dataOverHttp(page);
  await page.route("**/data/catalog/terms.json*", async (route) => {
    const response = await route.fetch();
    const file = (await response.json()) as { terms: { id: string }[] };
    const [spring] = file.terms;
    await route.fulfill({
      response,
      json: {
        ...file,
        terms: [
          {
            ...spring,
            id: "202708",
            name: "Fall 2027",
            season: "fall",
            year: 2027,
          },
          ...file.terms,
        ],
      },
    });
  });
  await syncedPlan(page);
}

/**
 * Mock mode's data over HTTP (`MOCK_DATA_OVER_HTTP_KEY`,
 * src/state/data-source.ts), so a state's `hold` or `fail` reaches it.
 */
async function dataOverHttp(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
}

/**
 * Forgets the published files this browser saved (the query cache,
 * docs/DATA.md §5.5), so the capture's page fetches them again.
 */
async function forgetSavedData(page: Page) {
  await page.goto("/privacy");
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        // Done once the page that had it open is gone: the next one.
        request.onblocked = () => resolve();
      }),
    QUERY_CACHE_DB_NAME,
  );
}

/** A loading look on screen: a skeleton of any shape. */
async function loadingShown(page: Page) {
  await expect(
    page
      .locator(
        '[data-slot="skeleton"], [data-slot="row-skeleton"], [data-slot="page-skeleton"]',
      )
      .first(),
  ).toBeAttached(LOAD);
}

/**
 * The state's page, loaded, then the connection gone: what the page says
 * offline, and what it keeps showing.
 */
const offline =
  (ready?: ScreenState["ready"]): NonNullable<ScreenState["ready"]> =>
  async (page, viewport) => {
    await ready?.(page, viewport);
    await page.context().setOffline(true);
    await expect
      .poll(() => page.evaluate(() => navigator.onLine), LOAD)
      .toBe(false);
  };

/** Google's button (src/components/ui/google-button.tsx), on screen. */
async function googleButton(page: Page) {
  const button = page.locator('[data-slot="google-button"]').first();
  await expect(button).toBeVisible(LOAD);
  return button;
}

/** A new plan with a course whose title runs long (GEOL204). */
async function longTitlePlan(page: Page) {
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
  await fall.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await fall.getByRole("button", { name: "Add a course to Fall 2026" }).click();
  await page.getByRole("searchbox", { name: "Search courses" }).fill("geol204");
  await page
    .getByRole("button", { name: "Add GEOL204 to Fall 2026", exact: true })
    .click();
  await expect(fall.getByText("GEOL204")).toBeVisible(LOAD);
}

/** The mock catalog's longest course title (111 characters). */
const LONG_TITLE = /^Dinosaurs, Early Humans, Ancestors/;

/** Home's days: in Fall 2026 (Spring 2027 is next), and a Monday morning in Spring 2027. */
const HOME_FALL = "2026-09-28T13:00:00Z";
const HOME_SPRING = "2027-02-01T14:00:00Z";

/** Home's title, the date, on screen. */
const homeReady = heading(/^\w+day, \w+ \d{1,2}$/, 1);

/** The demo's plans (Spring 2027) saved on this device, where Home reads them. */
async function homeDemoPlans(page: Page) {
  await page.goto("/schedule/courses?demo=1");
  await demoPlanOnScreen(page, LOAD.timeout);
  // Saved to IndexedDB, which Home reads.
  await page.waitForTimeout(1000);
}

/** Home with today's classes listed. */
async function todayShown(page: Page) {
  await homeReady(page);
  await expect(
    page
      .getByRole("list", { name: "Today's classes" })
      .getByRole("listitem")
      .first(),
  ).toBeVisible(LOAD);
}

/**
 * Two weeks from today in New York: a week that holds none of the test
 * feed's items (days -2 to 6, src/core/todo/test-feed.ts). In tomorrow's
 * week, from Wednesday to Sunday, the feed's Lab 6 (two days ago) sits
 * above the day the page scrolls to, under the sticky bar, and axe counts
 * the bar as its neighbor: the capture would fail by weekday, not by page.
 */
function inTwoWeeks(): string {
  const next = new Date(`${newYorkClock(Date.now()).date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 14);
  return next.toISOString().slice(0, 10);
}

/** An own task with a long title, beside a short one, in a week of their own. */
async function longTask(page: Page) {
  await connectElms(page);
  const due = inTwoWeeks();
  await post(page, "todo/save-task", {
    uid: "own-screens-long-title",
    title:
      "Read chapters four through nine of the course reader, then write a two-page response comparing how each author treats the evidence, and bring two printed copies to discussion section",
    courseCode: null,
    dueDate: due,
    dueTime: null,
  });
  await post(page, "todo/save-task", {
    uid: "own-screens-short-title",
    title: "Problem set 4",
    courseCode: null,
    dueDate: due,
    dueTime: 17 * 60,
  });
}

/** Generate's form on screen, its course field ready. */
async function generateForm(page: Page, viewport: Viewport) {
  await scheduleView(page, viewport);
  await expect(
    page.getByRole("combobox", { name: "Add a course" }),
  ).toBeVisible(LOAD);
}

/** Generate's form, then Generate schedules pressed. */
async function pressGenerate(page: Page, viewport: Viewport) {
  await generateForm(page, viewport);
  await page.getByRole("button", { name: "Generate schedules" }).click();
}

/** Generate's form with one course in it: the mock catalog's longest title. */
async function longTitleForm(page: Page, viewport: Viewport) {
  await generateForm(page, viewport);
  await clearGenerateCourses(page);
  const field = page.getByRole("combobox", { name: "Add a course" });
  await field.fill("geol204");
  await expect(
    page
      .getByRole("listbox", { name: "Suggested courses" })
      .getByRole("option")
      .first(),
  ).toContainText("GEOL204", LOAD);
  await field.press("Enter");
  await expect(page.getByTestId("gen-course-GEOL204")).toBeVisible(LOAD);
}

/** Generate pressed with only `courses` in the form. */
async function generateOnly(
  page: Page,
  viewport: Viewport,
  courses: readonly string[],
) {
  await generateForm(page, viewport);
  await clearGenerateCourses(page);
  const field = page.getByRole("combobox", { name: "Add a course" });
  for (const course of courses) {
    await field.fill(course);
    await expect(
      page
        .getByRole("listbox", { name: "Suggested courses" })
        .getByRole("option")
        .first(),
    ).toContainText(course, LOAD);
    await field.press("Enter");
  }
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await generatedPlans(page);
}

/** The desktop sidebar at its narrowest, 320px. */
async function narrowSidebar(page: Page) {
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  await handle.focus();
  await page.keyboard.press("Home");
  await handle.blur();
}

/** Generated schedules, listed. */
const generatedPlans = (page: Page) =>
  expect(
    page
      .getByRole("list", { name: "Generated schedules" })
      .getByRole("listitem")
      .first(),
  ).toBeVisible(LOAD);

/** A result's details, opened from the list. */
async function openFirstResult(page: Page, viewport: Viewport) {
  await generatedPlans(page);
  await page
    .getByRole("list", { name: "Generated schedules" })
    .getByRole("button", { name: /^Option 1: / })
    .click();
  await scheduleView(page, viewport);
  await expect(
    page.getByRole("list", { name: "Courses and sections" }),
  ).toBeVisible(LOAD);
}

const SCHEDULE_TABS = [
  ["search", "Search"],
  ["problems", "Problems"],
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
    route: "/",
    state: "offline",
    kind: "offline",
    path: "/",
    ready: offline(async (page) => {
      await expect(page.locator('[data-marketing="ready"]')).toBeAttached(LOAD);
    }),
  },
  // Home (docs/PRODUCT-MODEL.md §3, "/home"): its shape is settled before
  // the first paint, so every state here is held to `cls` with the rest.
  {
    route: "/home",
    state: "empty",
    kind: "empty",
    path: "/home",
    // In Fall 2026: the term you'd build next is Spring 2027.
    clock: HOME_FALL,
    ready: async (page) => {
      await homeReady(page);
      await expect(
        page.getByRole("link", { name: "Build your schedule" }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/home",
    state: "signed out",
    kind: "signed out",
    path: "/home",
    // Monday morning in Spring 2027, the demo's term: a day of classes.
    clock: HOME_SPRING,
    setup: homeDemoPlans,
    ready: todayShown,
  },
  {
    route: "/home",
    state: "signed in",
    kind: "signed in",
    path: "/home",
    signedIn: true,
    setup: async (page) => {
      await homeDemoPlans(page);
      await connectElms(page);
    },
    ready: async (page) => {
      await homeReady(page);
      // This week's rows, from test mode's ELMS feed: it has something due
      // in every week it's read in (days -2 to 6, src/core/todo/test-feed.ts).
      await expect(page.locator("[data-home-class]").first()).toBeVisible(LOAD);
    },
  },
  // What isn't set up, a row each in one group at the end of the narrow
  // column: the ones only an answer adds (Todo's, Chat's) join its end, so
  // nothing above them moves.
  {
    route: "/home",
    state: "setup callout",
    kind: "signed in",
    path: "/home",
    signedIn: true,
    setup: homeDemoPlans,
    ready: async (page) => {
      await homeReady(page);
      await expect(page.locator("[data-home-callout]").first()).toBeVisible(
        LOAD,
      );
    },
  },
  {
    route: "/home",
    state: "loading",
    kind: "loading",
    path: "/home",
    signedIn: true,
    setup: homeDemoPlans,
    hold: "**/api/todo/list*",
    ready: async (page) => {
      await homeReady(page);
      await loadingShown(page);
    },
  },
  {
    route: "/home",
    state: "error",
    kind: "error",
    path: "/home",
    signedIn: true,
    setup: homeDemoPlans,
    fail: "**/api/todo/list*",
    ready: text("Couldn't load your deadlines."),
  },
  {
    route: "/home",
    state: "offline",
    kind: "offline",
    path: "/home",
    // In Fall 2026, so Spring 2027's plan, with its seats, leads.
    clock: HOME_FALL,
    setup: homeDemoPlans,
    ready: offline(async (page) => {
      await homeReady(page);
      await expect(
        page.getByRole("heading", { name: /^Spring 2027/ }),
      ).toBeVisible(LOAD);
    }),
  },
  // The mock catalog's longest title (GEOL204), in today's classes.
  {
    route: "/home",
    state: "long title",
    kind: "long names",
    path: "/home",
    clock: HOME_SPRING,
    setup: async (page) => {
      await page.goto(
        `/schedule?plan=${encodeShare({
          v: 1,
          termId: "202701",
          sections: ["GEOL204-0101", "CMSC351-0101"],
        })}`,
      );
      await page
        .getByRole("button", { name: "Save a copy" })
        .first()
        .click(LOAD);
      await expect(
        page.getByRole("button", { name: "Save a copy" }),
      ).toHaveCount(0, LOAD);
      // Saved to IndexedDB, which Home reads.
      await page.waitForTimeout(1000);
    },
    ready: async (page) => {
      await todayShown(page);
      await expect(page.getByText(LONG_TITLE).first()).toBeAttached(LOAD);
    },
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
      await homeReady(page);
      await openAccountMenu(page);
    },
  },
  {
    route: "/home",
    state: "account menu signed out",
    kind: "signed out",
    path: "/home",
    ready: async (page) => {
      await homeReady(page);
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
      await homeReady(page);
      await openAccountMenu(page);
    },
  },
  {
    route: "/signin",
    state: "signed out",
    kind: "signed out",
    path: "/signin",
  },
  // Google's button in each state it's drawn in: its fill is Google's in
  // all of them, with nothing behind the G (`brand-fill`). A phone has no
  // hover, and no keyboard to focus it with.
  {
    route: "/signin",
    state: "Google's button, hovered",
    kind: "signed out",
    path: "/signin",
    only: "desktop",
    ready: async (page) => {
      await (await googleButton(page)).hover();
    },
  },
  {
    route: "/signin",
    state: "Google's button, focused",
    kind: "signed out",
    path: "/signin",
    only: "desktop",
    ready: async (page) => {
      await (await googleButton(page)).focus();
    },
  },
  {
    route: "/signin",
    state: "Google's button, pressed",
    kind: "signed out",
    path: "/signin",
    ready: async (page) => {
      const box = await (await googleButton(page)).boundingBox();
      if (!box) throw new Error("Google's button isn't on screen");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      // Held down, not let go: letting go would start sign-in.
      await page.mouse.down();
    },
  },
  {
    route: "/signin",
    state: "sign-in failed",
    kind: "error",
    path: "/signin?error=personal-account",
    ready: async (page) => {
      await googleButton(page);
    },
  },
  {
    route: "/signin",
    state: "offline",
    kind: "offline",
    path: "/signin",
    ready: offline(async (page) => {
      await googleButton(page);
    }),
  },
  { route: "/privacy", state: "filled", kind: "filled", path: "/privacy" },
  { route: "/terms", state: "filled", kind: "filled", path: "/terms" },
  { route: "/agents", state: "filled", kind: "filled", path: "/agents" },

  // Schedule
  // A phone's Share, from the schedules' menu: the bar has no room for it.
  {
    route: "/schedule",
    state: "share sheet",
    kind: "filled",
    path: "/schedule?demo=1",
    only: "phone",
    ready: async (page) => {
      await page
        .getByRole("banner")
        .getByRole("button", { name: /^Spring 2027, Schedule A/ })
        .click(LOAD);
      await page
        .getByRole("menuitem", { name: /^Share Schedule A/ })
        .click(LOAD);
      await expect(
        page.getByRole("dialog", { name: "Share Schedule A" }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule",
    state: "first visit",
    kind: "empty",
    path: "/schedule",
    ready: async (page) => {
      await expect(page.getByTestId("first-visit")).toBeVisible(LOAD);
    },
  },
  // The catalog's terms file held back, then failing (nothing saved to
  // fall back on): the canvas waits, then says so in place.
  {
    route: "/schedule",
    state: "catalog loading",
    kind: "loading",
    path: "/schedule",
    setup: dataOverHttp,
    hold: "**/data/catalog/terms.json*",
    ready: loadingShown,
  },
  {
    route: "/schedule",
    state: "catalog fails",
    kind: "error",
    path: "/schedule",
    setup: dataOverHttp,
    fail: "**/data/catalog/terms.json*",
    ready: text(/^Couldn't reach terpsicle\.com to load the course catalog/),
  },
  {
    route: "/schedule",
    state: "offline",
    kind: "offline",
    path: "/schedule",
    ready: offline(async (page) => {
      await expect(page.getByTestId("first-visit")).toBeVisible(LOAD);
    }),
  },
  // `?`'s list, taller than a short window: its title at the top, Done in
  // reach at the foot.
  {
    route: "/schedule",
    state: "keyboard shortcuts",
    kind: "filled",
    path: "/schedule",
    // A desktop's window is tall enough for all of it: a laptop's isn't.
    setup: async (page) => {
      if ((page.viewportSize()?.width ?? 0) > 1024)
        await page.setViewportSize({ width: 1024, height: 768 });
    },
    ready: async (page) => {
      await expect(page.getByTestId("first-visit")).toBeVisible(LOAD);
      await page.keyboard.press("?");
      const list = page.getByRole("dialog", { name: "Keyboard shortcuts" });
      const done = list.getByRole("button", { name: "Done" });
      await expect(done).toBeFocused(LOAD);
      await expect(done).toBeInViewport();
    },
  },
  // A shared plan with the mock catalog's longest title, in the panel's row
  // and on the week.
  {
    route: "/schedule",
    state: "long title",
    kind: "long names",
    path: `/schedule?plan=${encodeShare({
      v: 1,
      termId: "202701",
      sections: ["GEOL204-0101", "CMSC351-0101"],
    })}`,
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByTestId("course-row-GEOL204")).toBeVisible(LOAD);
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
  // A term whose classes are on opens on the day; the ones above are weeks.
  {
    route: "/schedule/courses",
    state: "the day, while classes are on",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    only: "phone",
    clock: HOME_SPRING,
    ready: async (page) => {
      await demoPlanOnScreen(page, LOAD.timeout);
      await expect(page.getByRole("radiogroup", { name: "Day" })).toBeVisible();
    },
  },
  // What's left of the canvas over a raised drawer holds the way in.
  {
    route: "/schedule/courses",
    state: "empty, the drawer at half",
    kind: "empty",
    path: "/schedule/courses",
    only: "phone",
    ready: async (page, viewport) => {
      await expect(page.getByTestId("first-visit")).toBeVisible(LOAD);
      await raiseDrawer(page, viewport);
      await expect(page.locator("[data-snap]")).toHaveAttribute(
        "data-snap",
        "half",
      );
    },
  },
  // The save dot (docs/PRODUCT-MODEL.md §6.1): saved, saving and not saved
  // to your account yet, and its popover. A phone's shows only when not
  // saved, and takes no room otherwise.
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
      await expect(saveDot(page, "saving")).toBeAttached(LOAD);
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
  // The menus over it: the schedules (a phone's sheet, a tab's menu) and a
  // course's color.
  {
    route: "/schedule/courses",
    state: "schedules menu",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await page
        .getByRole("banner")
        .getByRole("button", {
          name: viewport === "phone" ? /Schedule A/ : "Schedule A options",
        })
        .filter({ visible: true })
        .click();
      await expect(page.getByRole("menu").first()).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/courses",
    state: "color picker",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await page.getByRole("button", { name: /^CMSC351 color/ }).click();
      await expect(
        page.getByRole("button", { name: "Green", exact: true }),
      ).toBeVisible(LOAD);
    },
  },
  // What Blocks and Travel, its tabs until December 2026, left in Courses
  // and Problems: each group in sight, and the views that drill in.
  {
    route: "/schedule/courses",
    state: "blocks",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await demoPlanOnScreen(page, LOAD.timeout);
      await groupInSight(page, "Blocks");
    },
  },
  {
    route: "/schedule/block/$blockId",
    state: "new block",
    kind: "empty",
    path: "/schedule/block/new?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByRole("form", { name: "Add block" })).toBeVisible(
        LOAD,
      );
    },
  },
  {
    route: "/schedule/block/$blockId",
    state: "the demo's block",
    kind: "filled",
    path: "/schedule/courses?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await page.getByRole("button", { name: "Edit Work" }).click();
      await expect(page.getByRole("form", { name: "Save" })).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/problems",
    state: "walks",
    kind: "filled",
    path: "/schedule/problems?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await groupInSight(page, "Walks");
    },
  },
  // A switch that solves a problem, with what it changes under it.
  {
    route: "/schedule/problems",
    state: "a fix",
    kind: "filled",
    path: "/schedule/problems?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      const fix = page.getByRole("button", { name: /^Switch .*to \d{4}/ });
      await expect(fix.first()).toBeVisible(LOAD);
      await fix.first().evaluate((el) => {
        el.scrollIntoView({ block: "center" });
      });
    },
  },
  {
    route: "/schedule/walk-settings",
    state: "demo plan",
    kind: "filled",
    path: "/schedule/walk-settings?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(
        page.getByRole("switch", { name: /Accessible routes/ }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/connection/$connectionId",
    state: "demo plan",
    kind: "filled",
    // CMSC330 in IRB → ECON200 in VMH, which has UMD's real route to draw.
    path: `/schedule/connection/${encodeURIComponent("Tu:CMSC330-0103#0>ECON200-0101#0")}?demo=1`,
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByTestId("route-drawing")).toBeVisible(LOAD);
    },
  },
  // Generate (docs/PRODUCT-MODEL.md §8 row 8): the form empty and filled
  // (the demo plan's, above), Generate schedules pressed with nothing to fit,
  // the run under way, the results, nothing fitting, a load that fails,
  // offline, and a long title in the list. Then a result's details.
  {
    route: "/schedule/generate",
    state: "empty",
    kind: "empty",
    path: "/schedule/generate",
    ready: generateForm,
  },
  {
    route: "/schedule/generate",
    state: "add a course first",
    kind: "empty",
    path: "/schedule/generate",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await expect(page.getByText("Add a course first")).toBeVisible(LOAD);
    },
  },
  // The departments held back: the run waits on them, counting in the
  // results' header with skeleton rows, the calendar left alone.
  {
    route: "/schedule/generate",
    state: "running",
    kind: "loading",
    path: "/schedule/generate?demo=1",
    setup: async (page) => {
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    hold: "**/data/courses/dept/**",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await heading("Generating")(page);
      await loadingShown(page);
    },
  },
  {
    route: "/schedule/generate",
    state: "results",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await generatedPlans(page);
    },
  },
  // Said once over the list, not on each row.
  {
    route: "/schedule/generate",
    state: "what every schedule shares",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await generateOnly(page, viewport, ["DSHS"]);
      await expect(page.getByTestId("results-shared")).toContainText(
        "All: ",
        LOAD,
      );
    },
  },
  {
    route: "/schedule/generate",
    state: "results, narrow sidebar",
    kind: "long names",
    only: "desktop",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await generatedPlans(page);
      await narrowSidebar(page);
    },
  },
  // No classes before 9pm (`start=1260`): nothing fits, and the loosenings
  // are rows.
  {
    route: "/schedule/generate",
    state: "no results",
    kind: "empty",
    path: "/schedule/generate?demo=1&start=1260",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await expect(page.getByTestId("nothing-fits")).toBeVisible(LOAD);
      await text(/^No schedule fits/)(page);
    },
  },
  // A wildcard among the suggestions.
  {
    route: "/schedule/generate",
    state: "suggestions",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      const field = page.getByRole("combobox", { name: "Add a course" });
      // Pressed first, as a person does: a phone's drawer rises for it.
      await field.click();
      await field.fill("CMSC4XX");
      await expect(
        page
          .getByRole("listbox", { name: "Suggested courses" })
          .getByRole("option")
          .first(),
      ).toContainText("Any CMSC 400-level", LOAD);
    },
  },
  // The term's manifest failing, with nothing saved: the run says so in
  // the form, with Try again.
  {
    route: "/schedule/generate",
    state: "run fails",
    kind: "error",
    path: "/schedule/generate?demo=1",
    setup: async (page) => {
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    fail: "**/data/catalog/*/manifest.json*",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await text(/^Couldn't/)(page);
    },
  },
  {
    route: "/schedule/generate",
    state: "offline",
    kind: "offline",
    path: "/schedule/generate?demo=1",
    ready: offline(async (page, viewport) => {
      await generateForm(page, viewport);
    }),
  },
  {
    route: "/schedule/generate",
    state: "long title",
    kind: "long names",
    path: "/schedule/generate?demo=1",
    ready: longTitleForm,
  },
  {
    route: "/schedule/result/$resultId",
    state: "restoring an option",
    kind: "loading",
    path: "/schedule/result/CMSC351-9999?demo=1&tab=generate",
    setup: async (page) => {
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    hold: "**/data/catalog/*/{dept/**,all.*}",
    ready: async (page, viewport) => {
      await raiseDrawer(page, viewport);
      await text("Finding this schedule…")(page);
    },
  },
  {
    route: "/schedule/result/$resultId",
    state: "option no longer available",
    kind: "error",
    path: "/schedule/result/CMSC351-9999?demo=1&tab=generate",
    ready: async (page, viewport) => {
      await text("That option is no longer available.")(page);
      await scheduleView(page, viewport);
    },
  },
  {
    route: "/schedule/result/$resultId",
    state: "Option 1",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await openFirstResult(page, viewport);
    },
  },
  // The next one in its place, by its Back row's arrow.
  {
    route: "/schedule/result/$resultId",
    state: "stepped to Option 2",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await pressGenerate(page, viewport);
      await openFirstResult(page, viewport);
      await page.getByRole("button", { name: "Next schedule" }).click();
      await expect(page.getByText(/^2 of \d+$/)).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/result/$resultId",
    state: "same week",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await generateOnly(page, viewport, ["ENGL101", "CMSC351"]);
      await openFirstResult(page, viewport);
      await expect(page.getByText("Same week")).toBeVisible(LOAD);
    },
  },
  // Few enough that they're outlined on the week.
  {
    route: "/schedule/result/$resultId",
    state: "some classes differ",
    kind: "filled",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await generateOnly(page, viewport, ["CMSC351", "STAT400"]);
      await openFirstResult(page, viewport);
      await expect(page.getByText(/Outlined classes are/)).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/result/$resultId",
    state: "offline",
    kind: "offline",
    path: "/schedule/generate?demo=1",
    ready: offline(async (page, viewport) => {
      await pressGenerate(page, viewport);
      await openFirstResult(page, viewport);
    }),
  },
  {
    route: "/schedule/result/$resultId",
    state: "long title",
    kind: "long names",
    path: "/schedule/generate?demo=1",
    ready: async (page, viewport) => {
      await longTitleForm(page, viewport);
      await page.getByRole("button", { name: "Generate schedules" }).click();
      await openFirstResult(page, viewport);
    },
  },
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
  {
    route: "/schedule/search",
    state: "empty",
    kind: "empty",
    path: "/schedule/search?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await heading("Find a course")(page);
    },
  },
  {
    route: "/schedule/search",
    state: "no results",
    kind: "empty",
    path: "/schedule/search?demo=1&q=zzqx&fits=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await heading(/^No courses match/)(page);
    },
  },
  // A phone's Filters: credits and levels as chips, and an action that says
  // what it'll show.
  {
    route: "/schedule/search",
    state: "filters sheet",
    kind: "filled",
    path: "/schedule/search?demo=1&q=cmsc&credits=3",
    only: "phone",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.locator("[data-course-result]").first()).toBeVisible(
        LOAD,
      );
      await page.getByRole("button", { name: /^Filters/ }).click();
      await expect(
        page.getByRole("button", { name: /^Show \d+ courses$/ }),
      ).toBeVisible(LOAD);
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
  // A section's actions and its watch, which open over the course: on a
  // phone the kit's sheet, then the watch in the sheet's place.
  {
    route: "/schedule/course/$code",
    state: "a section's actions",
    kind: "filled",
    path: "/schedule/course/CMSC351?demo=1",
    only: "phone",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await sectionActions(page);
    },
  },
  {
    route: "/schedule/course/$code",
    state: "watch for a seat, signed out",
    kind: "signed out",
    path: "/schedule/course/CMSC351?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      const phone = viewport === "phone";
      if (phone) await sectionActions(page);
      else await sectionRow(page);
      await page
        .getByRole(phone ? "menuitem" : "button", { name: /^Watch for a seat/ })
        .first()
        .click();
      await expect(
        page
          .getByRole(phone ? "menuitem" : "link", { name: /^Sign in/ })
          .last(),
      ).toBeVisible(LOAD);
    },
  },
  // On the calendar, the course's other sections as ghosts: the one
  // the keyboard is on.
  {
    route: "/schedule/course/$code",
    state: "a ghost focused",
    kind: "filled",
    path: "/schedule/course/CMSC351?demo=1",
    only: "desktop",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await page
        .getByRole("region", { name: "Week calendar" })
        .locator("[data-nav-key][tabindex='0']")
        .focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.locator(":focus")).toHaveAttribute(
        "data-ghost",
        /.+/,
        LOAD,
      );
    },
  },
  {
    route: "/schedule/course/$code",
    state: "description and grades open",
    kind: "filled",
    path: "/schedule/course/CMSC351?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await page.getByRole("button", { name: "Show more" }).click();
      await page.getByRole("button", { name: "Grades ↓" }).click();
      await expect(page.getByTestId("grade-bars")).toBeVisible(LOAD);
      // Back at the top: mid-scroll a row slides under the sticky Sections
      // bar, and axe counts its half-covered button as a small target.
      await page
        .locator("[data-layer][data-active] [data-panel-body]")
        .evaluate((el) => el.scrollTo(0, 0));
    },
  },
  // Not on the schedule: a phone's drawer says what tapping the week does.
  {
    route: "/schedule/course/$code",
    state: "to add",
    kind: "filled",
    path: "/schedule/course/MATH240?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByTestId("sections")).toBeVisible(LOAD);
    },
  },
  {
    route: "/schedule/course/$code",
    state: "picking among overlapping sections",
    clock: "2026-12-21T17:00:00Z",
    kind: "filled",
    path: "/schedule/course/CMSC330?demo=1",
    ready: async (page) => {
      await page.locator('[data-ghost][aria-label*="Friday 10am"]').click(LOAD);
      await expect(
        page
          .getByRole("dialog", { name: "Sections of CMSC330" })
          .getByRole("button", { name: /0302/ }),
      ).toContainText("Overlaps STAT400", LOAD);
    },
  },
  // A message at rest is the drawer's own row, Undo and all.
  {
    route: "/schedule/course/$code",
    state: "just added, the drawer at rest",
    kind: "filled",
    path: "/schedule/course/MATH240?demo=1",
    only: "phone",
    ready: async (page) => {
      await page
        .getByRole("region", { name: "Week calendar" })
        .getByRole("button", { name: /^Add 0101/ })
        .first()
        .click(LOAD);
      const undo = page
        .locator("[data-drawer-message]")
        .getByRole("button", { name: "Undo" });
      await expect(undo).toBeVisible(LOAD);
      // Focus holds a message past its ten seconds, for the capture's checks.
      await undo.focus();
    },
  },
  // Testudo has no times for it, so there's nothing on the week to pick.
  {
    route: "/schedule/course/$code",
    state: "no set times",
    kind: "filled",
    path: "/schedule/course/AGNR388?demo=1",
    ready: async (page, viewport) => {
      await scheduleView(page, viewport);
      await expect(page.getByRole("button", { name: /^Add 0101/ })).toBeVisible(
        LOAD,
      );
    },
  },
  // Past its title, which the header then says, cut at this width.
  {
    route: "/schedule/course/$code",
    state: "scrolled, narrow sidebar",
    kind: "long names",
    only: "desktop",
    path: "/schedule/course/CMSC330?demo=1",
    ready: async (page) => {
      await expect(page.getByTestId("sections")).toBeVisible(LOAD);
      await narrowSidebar(page);
      await page.getByTestId("sections").evaluate((el) => {
        el.scrollIntoView({ block: "start" });
      });
      await expect(page.locator("[data-scrolled-title]")).toBeVisible(LOAD);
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
  // The missing page (docs/PRODUCT-MODEL.md §3): every address no route
  // has, with what it most likely meant.
  {
    route: "/$",
    state: "no match",
    kind: "error",
    path: "/schedule/nowhere",
    ready: text("/schedule/nowhere"),
  },
  {
    route: "/$",
    state: "course match",
    kind: "filled",
    path: "/class/cmsc-351",
    ready: text(/Did you mean CMSC351/),
  },
  {
    route: "/$",
    state: "instructor match",
    kind: "filled",
    path: "/professor/ashdown-keiko",
    ready: text(/Did you mean .*Ashdown/),
  },
  {
    route: "/$",
    state: "offline",
    kind: "offline",
    path: "/class/cmsc-351",
    ready: offline(text(/Did you mean CMSC351/)),
  },
  {
    route: "/$",
    state: "long address",
    kind: "long names",
    path: `/old-links/${"a-very-long-address-segment-".repeat(6)}end`,
    ready: text(/a-very-long-address-segment/),
  },

  // Plan
  {
    route: "/plan",
    state: "first visit",
    kind: "empty",
    path: "/plan",
    clock: PLAN_CLOCK,
    ready: heading("Start your four-year plan"),
  },
  {
    route: "/plan",
    state: "demo plan",
    kind: "filled",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page, viewport) => {
      await sampleCredits(page);
      await drawerAtPeek(page, viewport);
    },
  },
  // Overview, the first tool, with the phone's drawer raised to show it.
  {
    route: "/plan",
    state: "Overview",
    kind: "filled",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page, viewport) => {
      await sampleCredits(page);
      await raiseDrawer(page, viewport);
      await expect(
        page.getByRole("list", { name: "Credits by kind" }),
      ).toBeVisible(LOAD);
    },
  },
  // The grade picker on a graded course: a popover by the row's grade, and a
  // sheet on a phone (docs/V3.md §2.5).
  {
    route: "/plan",
    state: "grade picker",
    kind: "filled",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page) => {
      await sampleCredits(page);
      await page
        .getByRole("button", { name: "Set a grade for MATH140" })
        .click();
      await page.getByRole("radio", { name: "A-", exact: true }).click();
      await page.getByRole("button", { name: "Grade for MATH140: A-" }).click();
      await expect(
        page
          .getByRole("dialog", { name: "Grade for MATH140" })
          .getByRole("radio", { name: "A-", exact: true }),
      ).toBeFocused(LOAD);
    },
  },
  // The plans not read yet, in a browser that has one: the sheet is already
  // past the rail, where the plan's will be.
  {
    route: "/plan",
    state: "plans loading",
    kind: "loading",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: async (page) => {
      await samplePlan(page);
      await page.addInitScript(() => {
        // A database that never opens: the plans stay unread. A bare object,
        // since a real request's handlers can't be set on a made-up one.
        IDBFactory.prototype.open = () => ({}) as IDBOpenDBRequest;
      });
    },
    ready: async (page, viewport) => {
      // The page's own loading state, once it stops waiting to read them.
      await expect(page.locator("#first-frame-end")).toHaveCount(0, LOAD);
      await expect(
        page.getByRole("status").filter({ visible: true }).first(),
      ).toBeAttached(LOAD);
      if (viewport === "desktop")
        await expect
          .poll(async () => {
            const sheet = page.locator("[data-sheet]:visible").first();
            return (await sheet.boundingBox())?.x;
          }, LOAD)
          .toBe(56);
    },
  },
  // The plan read, the term list held back: each semester's card stands
  // where it'll be, its rows loading, beside a sidebar that's already in.
  {
    route: "/plan",
    state: "semesters loading",
    kind: "loading",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: async (page) => {
      await samplePlan(page);
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    hold: "**/data/catalog/terms.json*",
    ready: async (page) => {
      await expect(
        page.getByRole("status", { name: "Loading your semesters" }),
      ).toBeVisible(LOAD);
    },
  },
  // The course list's departments held back, then failing, with nothing
  // saved to fall back on: the semesters' titles wait, then say so.
  {
    route: "/plan",
    state: "titles loading",
    kind: "loading",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: async (page) => {
      await samplePlan(page);
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    hold: "**/data/courses/dept/**",
    ready: loadingShown,
  },
  {
    route: "/plan",
    state: "titles fail",
    kind: "error",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: async (page) => {
      await samplePlan(page);
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    fail: "**/data/courses/dept/**",
    ready: text("Couldn't load its title"),
  },
  // What can't be said without those files, and Try again.
  {
    route: "/plan",
    state: "courses fail",
    kind: "error",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: async (page) => {
      await samplePlan(page);
      await forgetSavedData(page);
      await dataOverHttp(page);
    },
    fail: "**/data/courses/dept/**",
    ready: async (page, viewport) => {
      await text("Couldn't load its title")(page);
      await raiseDrawer(page, viewport);
      await text("so we can't total your credits or check the whole plan")(
        page,
      );
    },
  },
  {
    route: "/plan",
    state: "offline",
    kind: "offline",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: offline(sampleCredits),
  },
  {
    route: "/plan",
    state: "long title",
    kind: "long names",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: longTitlePlan,
    ready: text(LONG_TITLE),
  },
  {
    route: "/plan/search",
    state: "demo plan",
    kind: "filled",
    path: "/plan/search",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page, viewport) => {
      await searchCredits(page);
      await raiseDrawer(page, viewport);
    },
  },
  // A plan with nothing in it: every GenEd still needed, as Search's places
  // to start.
  {
    route: "/plan/search",
    state: "empty plan",
    kind: "empty",
    path: "/plan",
    clock: PLAN_CLOCK,
    ready: async (page) => {
      await page
        .getByRole("button", { name: "Start your plan", exact: true })
        .click();
      await expect(
        page
          .getByRole("list", { name: "GenEds you still need" })
          .getByRole("listitem"),
      ).toHaveCount(11, LOAD);
    },
  },
  // Search scoped to a semester, as its card's "Add a course" opens it.
  {
    route: "/plan/search",
    state: "scoped to a semester",
    kind: "filled",
    path: "/plan",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: async (page) => {
      await sampleCredits(page);
      const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
      await fall.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await fall
        .getByRole("button", { name: "Add a course to Fall 2026" })
        .click();
      await expect(
        page.getByRole("button", { name: "Adding to Fall 2026. Remove" }),
      ).toBeVisible(LOAD);
      await page.getByRole("searchbox", { name: "Search courses" }).blur();
    },
  },
  // Import, a reading page of steps: for a plan that has courses, and for
  // an empty one (the first visit's "Import your transcript", whose click
  // e2e/plan-import.spec.ts follows). Each opens at the page itself, so the
  // capture measures Import's layout, not Plan's on the way there.
  {
    route: "/plan/import",
    state: "demo plan",
    kind: "filled",
    path: "/plan/import",
    clock: PLAN_CLOCK,
    setup: samplePlan,
    ready: heading("Import your transcript", 1),
  },
  {
    route: "/plan/import",
    state: "first visit",
    kind: "empty",
    path: "/plan/import",
    clock: PLAN_CLOCK,
    ready: heading("Import your transcript", 1),
  },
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
      await sampleCredits(page);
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
    ready: heading("See what's due", 1),
  },
  {
    route: "/todo",
    state: "no ELMS yet",
    kind: "empty",
    path: "/todo",
    signedIn: true,
    ready: heading("See what's due"),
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
    route: "/todo",
    state: "list loading",
    kind: "loading",
    path: "/todo",
    signedIn: true,
    hold: "**/api/todo/list*",
    // The bar's line says it's loading, over cards where the week will be.
    ready: async (page) => {
      await expect(
        page.getByText(/^Loading( your deadlines)?…$/).first(),
      ).toBeAttached(LOAD);
    },
  },
  {
    route: "/todo",
    state: "offline",
    kind: "offline",
    path: `/todo?date=${tomorrow()}`,
    signedIn: true,
    setup: connectElms,
    ready: offline(async (page) => {
      await expect(
        page.getByRole("checkbox", { name: "Done: Project 2" }),
      ).toBeVisible(LOAD);
    }),
  },
  {
    route: "/todo",
    state: "adding a task",
    kind: "filled",
    path: `/todo?date=${tomorrow()}`,
    signedIn: true,
    setup: connectElms,
    // What was typed, how it was read, and on a desktop its card on the week.
    ready: async (page) => {
      await expect(
        page.getByRole("checkbox", { name: "Done: Project 2" }),
      ).toBeVisible(LOAD);
      await page.keyboard.press("q");
      const field = page.getByRole("textbox", { name: "New task" });
      await expect(field).toBeFocused();
      await field.fill("Buy a calculator tomorrow 3pm");
      await expect(page.getByRole("button", { name: /^Due: / })).toHaveText(
        /3pm/,
      );
    },
  },
  {
    route: "/todo",
    state: "long task title",
    kind: "long names",
    path: `/todo?date=${inTwoWeeks()}`,
    signedIn: true,
    setup: longTask,
    ready: text(/^Read chapters four through nine/),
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
    ready: heading(/classes yet$/),
  },
  {
    route: "/chat",
    state: "with rooms",
    kind: "filled",
    path: "/chat",
    signedIn: true,
    setup: (page) => syncedPlan(page),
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
    route: "/chat",
    state: "classes loading",
    kind: "loading",
    path: "/chat",
    signedIn: true,
    hold: "**/api/chat/unread*",
    ready: loadingShown,
  },
  {
    route: "/chat",
    state: "classes fail",
    kind: "error",
    path: "/chat",
    signedIn: true,
    fail: "**/api/chat/unread*",
    ready: text(/^We couldn't load your classes/),
  },
  {
    route: "/chat",
    state: "offline",
    kind: "offline",
    path: "/chat",
    signedIn: true,
    setup: (page) => syncedPlan(page),
    ready: offline(async (page) => {
      await expect(
        page
          .getByRole("navigation", { name: "Rooms" })
          .getByRole("listitem")
          .first(),
      ).toBeVisible(LOAD);
    }),
  },
  {
    route: "/chat",
    state: "a past term kept",
    kind: "empty",
    path: "/chat",
    signedIn: true,
    clock: PAST_TERM_CLOCK,
    setup: pastTermKept,
    ready: text("Spring 2027 · read-only until Jul 20"),
  },
  {
    route: "/chat",
    state: "a past term's rooms",
    kind: "filled",
    path: "/chat?term=202701",
    signedIn: true,
    clock: PAST_TERM_CLOCK,
    setup: pastTermKept,
    ready: async (page) => {
      await expect(
        page
          .getByRole("navigation", { name: "Rooms" })
          .getByRole("heading", { name: "Spring 2027" }),
      ).toBeVisible(LOAD);
      await expect(
        page
          .getByRole("navigation", { name: "Rooms" })
          .getByRole("listitem")
          .first(),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/chat",
    state: "long course title",
    kind: "long names",
    path: "/chat",
    signedIn: true,
    setup: (page) => syncedPlan(page, ["GEOL204", "CMSC351"]),
    ready: text(LONG_TITLE),
  },
  {
    route: "/chat/$course/$room",
    state: "empty room",
    kind: "empty",
    path: "/chat/CMSC131/everyone",
    signedIn: true,
    setup: (page) => roomJoined(page),
    ready: async (page) => {
      await expect(
        page.getByRole("textbox", { name: /^Message CMSC131/ }),
      ).toBeVisible(LOAD);
      await expect(
        // "You're the first one here", or who is: every test person joins it.
        page.getByRole("heading", { name: / here$/ }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/chat/$course/$room",
    state: "not joined",
    kind: "empty",
    path: "/chat/CMSC132/everyone",
    signedIn: true,
    ready: async (page) => {
      await expect(
        page
          .getByRole("region", { name: "Join this room" })
          .getByRole("button", { name: "Join" }),
      ).toBeVisible(LOAD);
      await expect(
        page.getByRole("heading", { name: / here( yet)?$/ }),
      ).toBeVisible(LOAD);
    },
  },
  // A past term's room, read after Chat moved on: where you'd write says
  // the term's over, and until when it can be read.
  {
    route: "/chat/$course/$room",
    state: "a past term's room",
    kind: "filled",
    path: "/chat/CMSC351/everyone?term=202701",
    signedIn: true,
    clock: PAST_TERM_CLOCK,
    setup: pastTermKept,
    ready: text("This term's over. The rooms stay readable until Jul 20."),
  },
  // Writing on a phone: the messages have the room the keyboard leaves.
  {
    route: "/chat/$course/$room",
    state: "writing on a phone",
    kind: "filled",
    path: "/chat/CMSC351/everyone",
    signedIn: true,
    only: "phone",
    // The keyboard is what writing is: up from the first paint, so the
    // picture is the room it leaves and nothing moves as it arrives.
    setup: async (page) => {
      await keyboardFromTheStart(page, 300);
      await roomJoined(page, "/chat/CMSC351/everyone");
    },
    ready: async (page) => {
      const field = page.getByRole("textbox", { name: /^Message CMSC351/ });
      await expect(field).toBeVisible(LOAD);
      await field.focus();
      await expect(page.locator("[data-room-bar]")).toBeVisible(LOAD);
    },
  },
  {
    route: "/chat/$course/$room",
    state: "reaction picker",
    kind: "filled",
    path: pickerRoom,
    signedIn: true,
    setup: (page, viewport, theme) =>
      roomJoined(page, pickerRoom(viewport, theme)),
    ready: reactionPicker,
  },

  // Reviews
  {
    route: "/reviews",
    state: "signed out",
    kind: "signed out",
    path: "/reviews",
    ready: heading("Reviews", 1),
  },
  // What production shows while our pages are off: the thin page in the
  // frame (the owner, Dec 9). Mock mode keeps the pages on, so /api/me
  // answers with them off here, as e2e/reviews-link-out.spec.ts does.
  {
    route: "/reviews",
    state: "thin page",
    kind: "filled",
    path: "/reviews",
    setup: async (page) => {
      await page.route("**/api/me", async (route) => {
        const response = await route.fetch().catch(() => route.fetch());
        const json = await response.json();
        json.flags.reviewsPages = false;
        await route.fulfill({ response, json });
      });
    },
    ready: async (page) => {
      await heading("Reviews", 1)(page);
      await expect(
        page.getByRole("list", { name: "Most reviewed" }),
      ).toBeVisible(LOAD);
    },
  },
  // The demo, up whatever the flags say: the same pages over its own data.
  {
    route: "/reviews/demo",
    state: "front page",
    kind: "filled",
    path: "/reviews/demo",
    ready: heading("Reviews", 1),
  },
  {
    route: "/reviews/demo/$slug",
    state: "a course",
    kind: "filled",
    path: "/reviews/demo/cmsc351",
    ready: heading(/Algorithms$/, 1),
  },
  {
    route: "/reviews/demo/$slug",
    state: "one term's grades",
    kind: "filled",
    path: "/reviews/demo/cmsc351?term=202508",
    ready: heading(/Algorithms$/, 1),
  },
  {
    route: "/reviews/demo/$slug",
    state: "an instructor",
    kind: "filled",
    path: "/reviews/demo/kruskal",
    ready: heading("Clyde Kruskal", 1),
  },
  {
    route: "/reviews/demo/$slug",
    state: "an instructor in a course",
    kind: "filled",
    path: "/reviews/demo/kruskal?course=CMSC351",
    ready: text("Everyone in CMSC351"),
  },
  {
    route: "/reviews/demo/$slug",
    state: "writing",
    kind: "filled",
    path: "/reviews/demo/cmsc351",
    ready: async (page) => {
      await page.getByRole("button", { name: "Write a review" }).click();
      await expect(
        page.getByRole("form", { name: "Write a review" }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/reviews/demo/$slug",
    state: "reporting",
    kind: "filled",
    path: "/reviews/demo/cmsc351",
    ready: async (page) => {
      await page
        .getByRole("button", { name: "More for this review" })
        .first()
        .click();
      await page.getByRole("menuitem", { name: "Report" }).click();
      await expect(
        page.getByRole("form", { name: "Report this review" }),
      ).toBeVisible(LOAD);
    },
  },
  {
    route: "/reviews/demo/$slug",
    state: "no reviews at this rating",
    kind: "empty",
    path: "/reviews/demo/cmsc351?rating=low",
    ready: text("No reviews rated under 3 stars."),
  },
  {
    route: "/reviews/demo/mine",
    state: "yours",
    kind: "filled",
    path: "/reviews/demo/mine",
    ready: async (page) => {
      await expect(page.locator("article[data-review]").first()).toBeVisible(
        LOAD,
      );
    },
  },
  {
    route: "/reviews/demo/policy",
    state: "filled",
    kind: "filled",
    path: "/reviews/demo/policy",
  },
  {
    route: "/reviews/$slug",
    state: "CMSC351",
    kind: "filled",
    path: "/reviews/cmsc351",
  },
  {
    route: "/reviews/$slug",
    state: "an instructor",
    kind: "filled",
    path: "/reviews/ashdown-keiko",
    ready: heading("Keiko Ashdown", 1),
  },
  {
    route: "/reviews/$slug",
    state: "an instructor nobody's reviewed",
    kind: "empty",
    path: "/reviews/dario-castellano?course=CMSC426",
    ready: heading("Dario Castellano", 1),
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

export const KNOWN_FAILURES: readonly KnownFailure[] = [
  // None: an entry here waits on the change that fixes it.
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
