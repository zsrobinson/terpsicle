import { expect, type Page, test } from "@playwright/test";
import { longPress } from "./plan-drawer";
import { OPEN_VIEW } from "./sidebar";

// Back, Forward and reload on `pnpm dev:mock?demo=1` (src/features/schedule/README.md,
// "URL state"): one Back in the sidebar that is the browser's Back, course
// to course without a trail, typing that never fills history, and a first
// entry that keeps Back in the app. The same on a phone, in the drawer.

let errors: string[] = [];
/**
 * Opens the demo and waits until it's ready for what the test does first:
 * by default the calendar's CMSC351, which needs the term's catalog too.
 */
async function open(
  page: Page,
  path = "/schedule?demo=1",
  ready: (page: Page) => Promise<void> = (p) =>
    expect(block(p, "CMSC351")).toBeVisible(),
) {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(path);
  await ready(page);
}
test.afterEach(() => {
  expect(errors).toEqual([]);
});
/** Reloads, and waits for the calendar as `open` does. */
async function reload(page: Page) {
  await page.reload();
  await expect(block(page, "CMSC351")).toBeVisible();
}

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });
/**
 * A class on the week. On a desktop a click opens its tool strip and a
 * double click its course (e2e/calendar.spec.ts); on a phone a tap opens
 * the course.
 */
const block = (page: Page, code: string) =>
  calendar(page)
    .getByRole("button", { name: new RegExp(`^${code} \\d{4}`) })
    .first();
const openView = (page: Page) => page.locator(OPEN_VIEW);
const back = (page: Page, to: string) =>
  page.getByRole("button", { name: `Back to ${to}` });
const historyLength = (page: Page) =>
  page.evaluate(() => window.history.length);
/** The course whose details the URL names (`/schedule/course/CMSC351`). */
const courseInUrl = (page: Page) =>
  new URL(page.url()).pathname.match(/^\/schedule\/course\/([^/]+)$/)?.[1] ??
  null;
/** A rail tab's own URL: `/schedule/problems?…`. */
const tabUrl = (tab: string) => new RegExp(`/schedule/${tab}\\?`);

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");
  test.beforeEach(({ page }) => open(page));

  test("course to course keeps one Back, to where you came from", async ({
    page,
  }) => {
    await block(page, "CMSC351").dblclick();
    await expect(openView(page)).toHaveText("CMSC351");
    await expect(back(page, "Courses")).toBeVisible();

    await block(page, "CMSC330").dblclick();
    await expect(openView(page)).toHaveText("CMSC330");
    // One course for another takes its place: Back goes where you came
    // from, not through every course you looked at (the owner, Dec 9).
    await expect(back(page, "Courses")).toBeVisible();
    await expect(back(page, "CMSC351")).toHaveCount(0);
    expect(courseInUrl(page)).toBe("CMSC330");

    await back(page, "Courses").click();
    await expect(openView(page)).toHaveCount(0);
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();
    expect(courseInUrl(page)).toBeNull();
  });

  test("the browser's Back and Forward match the app's Back", async ({
    page,
  }) => {
    await block(page, "CMSC351").dblclick();
    await block(page, "CMSC330").dblclick();
    await expect(openView(page)).toHaveText("CMSC330");

    await page.goBack();
    await expect(openView(page)).toHaveCount(0);
    await page.goForward();
    await expect(openView(page)).toHaveText("CMSC330");
    await expect(back(page, "Courses")).toBeVisible();

    // The app's Back is the browser's: Forward undoes it.
    await back(page, "Courses").click();
    await expect(openView(page)).toHaveCount(0);
    await page.goForward();
    await expect(openView(page)).toHaveText("CMSC330");

    // Esc is Back too.
    await page.keyboard.press("Escape");
    await expect(openView(page)).toHaveCount(0);
    await page.goForward();
    await expect(openView(page)).toHaveText("CMSC330");
  });

  test("the rail and plan tabs are places Back returns to", async ({
    page,
  }) => {
    const tabs = page.getByRole("navigation", { name: "Sidebar tabs" });
    await tabs.getByRole("button", { name: "Problems" }).click();
    await expect(page).toHaveURL(tabUrl("problems"));
    const plans = page.getByRole("navigation", { name: "Schedules" });
    await plans
      .getByRole("button", { name: "Schedule B", exact: true })
      .click();
    await expect(page).toHaveURL(/planId=plan_demo_b/);
    await expect(page).toHaveTitle("Problems · Schedule B · Terpsicle");

    await page.goBack();
    await expect(page).toHaveURL(/planId=plan_demo_a/);
    await expect(page).toHaveTitle("Problems · Schedule A · Terpsicle");
    await page.goBack();
    await expect(page).toHaveURL(tabUrl("courses"));
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();
  });

  test("a reload shows the same view, and Back still works", async ({
    page,
  }) => {
    await block(page, "CMSC351").dblclick();
    await block(page, "CMSC330").dblclick();
    await expect(openView(page)).toHaveText("CMSC330");

    await reload(page);
    await expect(openView(page)).toHaveText("CMSC330");
    await expect(
      page.getByText("Showing every section of CMSC330. Click one to switch."),
    ).toBeVisible();
    await expect(back(page, "Courses")).toBeVisible();
    await back(page, "Courses").click();
    await expect(openView(page)).toHaveCount(0);
  });

  test("typing in Search replaces the entry; opening a result pushes one", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    const box = page.getByRole("combobox", { name: "Search courses" });
    await expect(box).toBeFocused();
    await expect(page).toHaveURL(tabUrl("search"));
    const before = await historyLength(page);

    await box.pressSequentially("cmsc 351", { delay: 40 });
    await expect(page).toHaveURL(/q=cmsc(\+|%20)351/);
    expect(await historyLength(page)).toBe(before);

    await page.locator('[data-course-result="CMSC351"]').click();
    await expect(openView(page)).toHaveText("CMSC351");
    await expect(back(page, "Search")).toBeVisible();
    expect(await historyLength(page)).toBe(before + 1);

    // Back: the search as it was; Back again: the tab before Search, with
    // no stop for each letter typed.
    await page.goBack();
    await expect(openView(page)).toHaveCount(0);
    await expect(box).toHaveValue("cmsc 351");
    await page.goBack();
    await expect(page).toHaveURL(tabUrl("courses"));
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();
  });

  test("a filter chip is a place; a reload keeps the search", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
    await page.getByRole("button", { name: "Filters" }).click();
    await page.getByRole("menuitemcheckbox", { name: "Open seats" }).click();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/openSeats=1/);

    await reload(page);
    await expect(
      page.getByRole("combobox", { name: "Search courses" }),
    ).toHaveValue("cmsc");
    await expect(
      page.getByRole("button", { name: "Filters: Open seats" }),
    ).toBeVisible();

    await page.goBack();
    await expect(page).not.toHaveURL(/openSeats/);
    await expect(
      page.getByRole("button", { name: "Filters", exact: true }),
    ).toBeVisible();
  });

  test("a link straight to a course has the app under it, so Back stays in the app", async ({
    page,
  }) => {
    await open(page, "/schedule?demo=1&term=202701&course=CMSC330");
    await expect(openView(page)).toHaveText("CMSC330");
    await page.goBack();
    await expect(openView(page)).toHaveCount(0);
    await expect(page).toHaveURL(tabUrl("courses"));
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();
  });
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout");
  // Its first step needs the demo plan's rows in the drawer, not the
  // catalog's first paint on the calendar: on a cold WebKit page that paint
  // took 4.99 s of the assertion's 5 (CI, 2026-10-05), and once longer. The
  // calendar's blocks are waited for where the test clicks them. The rows
  // come with the demo, which on a cold page can itself take most of 5 s
  // (the app's modules, unbundled): they're waited for as the click on one
  // will, not asserted.
  test.beforeEach(({ page }) =>
    open(page, undefined, (p) =>
      p.getByTestId("course-row-CMSC351").waitFor({ state: "attached" }),
    ),
  );

  test("course to course in the drawer, with its Back and the browser's", {
    tag: "@phone",
  }, async ({ page }) => {
    const drawer = page.locator("[data-snap]");
    await page.getByRole("button", { name: "Raise the panel" }).click();
    await expect(drawer).toHaveAttribute("data-snap", "half");
    await page.getByTestId("course-row-CMSC351").click();
    await expect(openView(page)).toHaveText("CMSC351");
    await expect(
      drawer.getByRole("button", { name: "Back to Courses" }),
    ).toBeVisible();

    // A class no section of CMSC351's is drawn over, on a phone's narrow days.
    await block(page, "ECON200").click();
    await expect(openView(page)).toHaveText("ECON200");
    // It took CMSC351's place (the owner, Dec 9): Back is still to Courses.
    await expect(back(page, "Courses")).toBeVisible();
    await expect(back(page, "CMSC351")).toHaveCount(0);

    await page.goBack();
    await expect(openView(page)).toHaveCount(0);
    await page.goForward();
    await expect(openView(page)).toHaveText("ECON200");

    await back(page, "Courses").click();
    await expect(openView(page)).toHaveCount(0);
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();
    await expect(page).toHaveURL(tabUrl("courses"));
  });
});

// Chrome on Android gives Back to the newest close watcher before history.
// Only what a person sees and can dismiss may hold one: a watcher on
// something that refuses to close (the workbench drawer, always open) eats
// a press and leaves the page where it was. Android's Back here is that
// order: the newest live watcher's close request, else history's Back.
/** Chrome's CloseWatcher, which TypeScript's DOM types don't have yet. */
interface Watcher extends EventTarget {
  requestClose(): void;
  destroy(): void;
}
type WatcherWindow = Window & {
  CloseWatcher?: new () => Watcher;
  /** The watchers live now, oldest first (the spec's own record). */
  __closeWatchers?: Watcher[];
};

test.describe("Android's Back", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout");
  // Close watchers and Android are Chrome's (the long press is a CDP touch):
  // the Chromium phone project, not WebKit's.
  test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Android's Back is Chrome's",
  );
  test.use({
    userAgent:
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  });
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as WatcherWindow;
      const live: Watcher[] = [];
      w.__closeWatchers = live;
      const Real = w.CloseWatcher;
      if (!Real) return;
      w.CloseWatcher = class extends Real {
        constructor() {
          super();
          live.push(this);
          const gone = () => {
            const at = live.indexOf(this);
            if (at >= 0) live.splice(at, 1);
          };
          this.addEventListener("close", gone);
          const destroy = this.destroy.bind(this);
          this.destroy = () => {
            gone();
            destroy();
          };
        }
      };
    });
  });
  const watchers = (page: Page) =>
    page.evaluate(() => (window as WatcherWindow).__closeWatchers?.length ?? 0);
  const androidBack = (page: Page) =>
    page.evaluate(() => {
      const newest = (window as WatcherWindow).__closeWatchers?.at(-1);
      if (newest) newest.requestClose();
      else history.back();
    });

  test("one press leaves a course; a sheet it closes first", {
    tag: "@phone",
  }, async ({ page }) => {
    await open(page, undefined, (p) =>
      p.getByTestId("course-row-CMSC351").waitFor({ state: "attached" }),
    );
    expect(await watchers(page)).toBe(0);
    await page.getByRole("button", { name: "Raise the panel" }).click();
    await page.getByTestId("course-row-CMSC351").click();
    await expect(openView(page)).toHaveText("CMSC351");
    expect(await watchers(page)).toBe(0);
    await androidBack(page);
    await expect(openView(page)).toHaveCount(0);
    await expect(page).toHaveURL(tabUrl("courses"));

    // A row's long press opens its actions in a sheet: Back closes that,
    // and nothing else, once.
    const row = page.getByTestId("course-row-STAT400");
    // The pop is over and the row holds still, so the press lands on it.
    await expect(page.locator("html[data-vt-type]")).toHaveCount(0);
    await expect
      .poll(() =>
        row.evaluate(
          (el) =>
            new Promise<boolean>((done) => {
              const top = el.getBoundingClientRect().top;
              requestAnimationFrame(() =>
                requestAnimationFrame(() =>
                  done(el.getBoundingClientRect().top === top),
                ),
              );
            }),
        ),
      )
      .toBe(true);
    await longPress(page, row);
    const sheet = page.getByRole("dialog", { name: "STAT400" });
    await expect(sheet).toBeVisible();
    const url = page.url();
    await androidBack(page);
    await expect(sheet).toBeHidden();
    expect(page.url()).toBe(url);
    await expect.poll(() => watchers(page)).toBe(0);
  });
});
