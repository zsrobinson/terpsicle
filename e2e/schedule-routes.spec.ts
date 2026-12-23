import { expect, type Page, test } from "@playwright/test";
import { OPEN_VIEW, openScheduleTool, scheduleTools } from "./sidebar";

// Each rail tab and drill-in is a route (src/features/schedule/README.md, "URL state") on
// `pnpm dev:mock?demo=1`: the scheduler's old-style URLs redirect to them,
// replacing the entry; Back and Forward are the router's history across
// tabs and drill-ins; a reload stays put; the router loads a tab's route on
// intent; and on a phone the drawer's views follow Back too.

let errors: string[] = [];
test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** The calendar: the week's grid, or on a phone the day's agenda. */
const calendar = (page: Page) =>
  page.getByRole("region", { name: /^(Week calendar|\w+day's classes)$/ });
/**
 * On a phone, the agenda on Monday, when CMSC351 (MWF) meets: it opens on
 * today, which a test can't count on.
 */
async function onMonday(page: Page) {
  const monday = page.getByRole("radio", { name: /^Monday/ });
  if (await monday.count()) await monday.click();
}
const block = (page: Page, code: string) =>
  calendar(page)
    .getByRole("button", { name: new RegExp(`^${code} \\d{4}`) })
    .first();
const openView = (page: Page) => page.locator(OPEN_VIEW);
const rail = (page: Page) =>
  page.getByRole("navigation", { name: "Sidebar tabs" });
const railTab = (page: Page, name: string) =>
  rail(page).getByRole("button", { name, exact: true });
const path = (page: Page) => new URL(page.url()).pathname;
const param = (page: Page, name: string) =>
  new URL(page.url()).searchParams.get(name);

/**
 * Opens `url` after another page, so Back shows whether it was replaced,
 * and waits for the demo plan's calendar (the Spring term's).
 */
async function arrive(page: Page, url: string, { spring = true } = {}) {
  await page.goto("/privacy");
  await page.goto(url);
  if (spring) {
    await calendar(page).waitFor({ timeout: 20_000 });
    await onMonday(page);
    await expect(block(page, "CMSC351")).toBeVisible({ timeout: 20_000 });
  }
}

test.describe("old-style URLs redirect to their routes, replacing the entry", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("?course= (a course link) opens course details over Courses", async ({
    page,
  }) => {
    await arrive(page, "/schedule?demo=1&course=cmsc330");
    await expect(page).toHaveURL(/\/schedule\/course\/CMSC330\?/);
    expect(param(page, "tab")).toBe("courses");
    await expect(openView(page)).toHaveText("CMSC330");
    // Under it, the tab's own view; under that, where we came from.
    await page.goBack();
    await expect(page).toHaveURL(/\/schedule\/courses\?/);
    await expect(openView(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("?tab=search&q= opens Search with its text", async ({ page }) => {
    await arrive(page, "/schedule?demo=1&tab=search&q=cmsc&openSeats=1");
    await expect(page).toHaveURL(/\/schedule\/search\?/);
    expect(param(page, "q")).toBe("cmsc");
    expect(param(page, "openSeats")).toBe("1");
    await expect(
      page.getByRole("combobox", { name: "Search courses" }),
    ).toHaveValue("cmsc");
    await expect(
      page.getByRole("button", { name: "Filters: Open seats" }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("?tab=generate opens Generate", async ({ page }) => {
    await arrive(page, "/schedule?demo=1&tab=generate");
    await expect(page).toHaveURL(/\/schedule\/generate\?/);
    await expect(railTab(page, "Generate")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await expect(
      page.getByRole("combobox", { name: "Add a course" }),
    ).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/privacy$/);
  });

  test("?result= (a generated plan, gone after a reload) opens Generate's form", async ({
    page,
  }) => {
    await arrive(page, "/schedule?demo=1&tab=generate&view=results&result=r1");
    await expect(page).toHaveURL(/\/schedule\/generate\?/);
    expect(param(page, "view")).toBeNull();
    await expect(openView(page)).toHaveCount(0);
    await expect(
      page.getByRole("combobox", { name: "Add a course" }),
    ).toBeVisible();
  });

  test("?connection= opens connection details over its tab", async ({
    page,
  }) => {
    const id = "M:STAT400-0101#0>CMSC351-0301#0";
    await arrive(
      page,
      `/schedule?demo=1&tab=travel&connection=${encodeURIComponent(id)}`,
    );
    await expect(openView(page)).toHaveText("Connection");
    expect(decodeURIComponent(path(page))).toBe(`/schedule/connection/${id}`);
    // Travel's walks are in Problems now.
    expect(param(page, "tab")).toBe("problems");
    await expect(railTab(page, "Problems")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/schedule\/problems\?/);
  });

  test("/schedule/travel and /schedule/blocks go where they moved, params kept", async ({
    page,
  }) => {
    // Two cold loads of the scheduler in one test.
    test.setTimeout(60_000);
    await page.goto("/privacy");
    for (const [old, now] of [
      ["travel", "problems"],
      ["blocks", "courses"],
    ] as const) {
      await page.goto(`/schedule/${old}?demo=1&term=202701`);
      await expect(page).toHaveURL(new RegExp(`/schedule/${now}\\?`), {
        timeout: 20_000,
      });
      expect(param(page, "term")).toBe("202701");
      await expect(
        railTab(page, now === "problems" ? "Problems" : "Courses"),
      ).toHaveAttribute("aria-pressed", "true");
      // Replaced, so Back leaves the app's old address behind.
      await page.goBack();
      await expect(page).toHaveURL(/\/privacy$/);
    }
  });

  test("?term= alone opens the saved view in that term", async ({ page }) => {
    await arrive(page, "/schedule?demo=1&term=202605", { spring: false });
    await expect(page).toHaveURL(/\/schedule\/courses\?/, {
      timeout: 20_000,
    });
    expect(param(page, "term")).toBe("202605");
    await expect(
      page.getByRole("button", { name: /Summer 2026/ }),
    ).toBeVisible();
  });

  test("a plain /schedule opens the saved view", async ({ page }) => {
    await arrive(page, "/schedule?demo=1");
    await railTab(page, "Problems").click();
    await expect(page).toHaveURL(/\/schedule\/problems\?/);
    // The tab shows (and is saved) inside its transition, a frame after
    // the URL moves.
    await expect(railTab(page, "Problems")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.goto("/schedule");
    await expect(page).toHaveURL(/\/schedule\/problems\?/);
    await expect(railTab(page, "Problems")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

test.describe("history", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");
  // Its walks open from their pills: a week tall enough to draw them
  // whole in their 10-minute gaps.
  test.use({ viewport: { width: 1280, height: 1300 } });

  test("Back and Forward go across tabs and drill-ins", async ({ page }) => {
    await arrive(page, "/schedule?demo=1");
    await railTab(page, "Problems").click();
    await expect(page).toHaveURL(/\/schedule\/problems\?/);
    await calendar(page)
      .locator('[data-day="M"] [data-verdict]')
      .first()
      .click();
    await expect(openView(page)).toHaveText("Connection");
    await expect(page).toHaveURL(/\/schedule\/connection\//);
    // A click opens a block's tool strip on a desktop; a double click, its
    // course (e2e/calendar.spec.ts).
    await block(page, "CMSC330").dblclick();
    await expect(openView(page)).toHaveText("CMSC330");
    await railTab(page, "Search").click();
    await expect(page).toHaveURL(/\/schedule\/search\?/);

    await page.goBack();
    await expect(openView(page)).toHaveText("CMSC330");
    await expect(
      page.getByRole("button", { name: "Back to Connection" }),
    ).toBeVisible();
    await page.goBack();
    await expect(openView(page)).toHaveText("Connection");
    await page.goBack();
    await expect(openView(page)).toHaveCount(0);
    await expect(railTab(page, "Problems")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.goBack();
    await expect(page).toHaveURL(/\/schedule\/courses\?/);
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();

    await page.goForward();
    await page.goForward();
    await expect(openView(page)).toHaveText("Connection");
    await page.goForward();
    await expect(openView(page)).toHaveText("CMSC330");
    await page.goForward();
    await expect(page).toHaveURL(/\/schedule\/search\?/);
    await expect(openView(page)).toHaveCount(0);
  });

  test("a reload on a drill-in shows it again, and Back still works", async ({
    page,
  }) => {
    await arrive(page, "/schedule?demo=1");
    await railTab(page, "Problems").click();
    await calendar(page)
      .locator('[data-day="M"] [data-verdict]')
      .first()
      .click();
    await expect(openView(page)).toHaveText("Connection");
    const before = page.url();

    await page.reload();
    await expect(openView(page)).toHaveText("Connection", { timeout: 20_000 });
    expect(page.url()).toBe(before);
    await expect(page.getByTestId("verdict")).toBeVisible();
    await page.getByRole("button", { name: "Back to Problems" }).click();
    await expect(openView(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/schedule\/problems\?/);
  });
});

test("a tab's route loads ahead of any hover, and a drill-in's on one", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the rail is desktop's");
  // A week tall enough to draw the demo's walk pills.
  await page.setViewportSize({ width: 1280, height: 1300 });
  // The tab's component, split out of its route file by the router: in dev,
  // the route file with `?tsr-split=component`; in a build, its own chunk.
  const problemsChunk =
    // (Vite adds `t=` before it to a file edited since the server started.)
    /schedule\.problems\.tsx\?(?:[^#\s]*&)?tsr-split=component|\/schedule\.problems-[\w-]+\.js/;
  const requested: string[] = [];
  page.on("request", (request) => requested.push(request.url()));
  await arrive(page, "/schedule?demo=1");
  // The pointer hasn't been near the rail: every tool comes once the term is
  // in (src/features/schedule/README.md, "Speed"), so a first tap has it too.
  await expect
    .poll(() => requested.some((url) => problemsChunk.test(url)))
    .toBe(true);
  await railTab(page, "Problems").click();
  await expect(page).toHaveURL(/\/schedule\/problems\?/);
  await expect(
    page.getByRole("complementary", { name: "Sidebar" }).getByRole("heading", {
      name: "Problems",
    }),
  ).toBeVisible();

  // Connection details load on hovering a travel pill, before its click.
  const connectionChunk =
    /schedule\.connection\.(\$|%24)connectionId\.tsx\?(?:[^#\s]*&)?tsr-split=component|\/schedule\.connection\._connectionId-[\w-]+\.js/;
  expect(requested.filter((url) => connectionChunk.test(url))).toEqual([]);
  const details = page.waitForRequest(connectionChunk);
  await calendar(page).locator('[data-day="M"] [data-verdict]').first().hover();
  await details;
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout");

  test("the strip's tools and drill-ins follow Back and Forward", async ({
    page,
  }) => {
    await arrive(page, "/schedule?demo=1");
    const drawer = page.locator("[data-snap]");
    await openScheduleTool(page, true, "Problems");
    await expect(page).toHaveURL(/\/schedule\/problems\?/);
    // A tool is a tab, not a pushed page: the drawer stays at half.
    await expect(drawer).toHaveAttribute("data-snap", "half");
    // Lowered, the calendar shows: a course read over Problems.
    await drawer.getByRole("button", { name: "Raise the panel" }).click();
    await expect(drawer).toHaveAttribute("data-snap", "full");
    await drawer.getByRole("button", { name: "Lower the panel" }).click();
    await expect(drawer).toHaveAttribute("data-snap", "peek");
    await onMonday(page);
    await block(page, "CMSC351").click();
    await expect(openView(page)).toHaveText("CMSC351");
    await expect(
      drawer.getByRole("button", { name: "Back to Problems" }),
    ).toBeVisible();
    // Back and the course's name are the one header row.
    await expect(scheduleTools(page)).toHaveCount(0);

    // The phone's back gesture is the browser's Back. The drawer rests
    // again, as it did before the class raised it.
    await page.goBack();
    await expect(openView(page)).toHaveCount(0);
    await expect(drawer).toHaveAttribute("data-snap", "peek");
    await expect(
      page.getByRole("button", { name: /^Problems\b.*Raise the panel$/ }),
    ).toBeVisible();
    await page.goForward();
    await expect(openView(page)).toHaveText("CMSC351");
    await expect(drawer).toHaveAttribute("data-snap", "half");
    await drawer.getByRole("button", { name: "Back to Problems" }).click();
    await expect(openView(page)).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/schedule\/courses\?/);
    await expect(page.getByTestId("course-row-CMSC351")).toBeVisible();
  });

  test("a link straight to a tool rests the drawer at peek, naming the tool", async ({
    page,
  }) => {
    await arrive(page, "/schedule/search?demo=1", { spring: false });
    const drawer = page.locator("[data-snap]");
    await expect(drawer).toHaveAttribute("data-snap", "peek");
    await page.getByRole("button", { name: "Search. Raise the panel" }).tap();
    await expect(drawer).toHaveAttribute("data-snap", "half");
    await expect(
      page.getByRole("combobox", { name: "Search courses" }),
    ).toBeInViewport();

    await arrive(page, "/schedule/problems?demo=1", { spring: false });
    await expect(drawer).toHaveAttribute("data-snap", "peek");

    // A plan with classes on Courses: the calendar is what you came for.
    await arrive(page, "/schedule/courses?demo=1");
    await expect(drawer).toHaveAttribute("data-snap", "peek");
  });

  test("a link to a search opens on its results", async ({ page }) => {
    await arrive(page, "/schedule/search?demo=1&q=CMSC330", { spring: false });
    await expect(page.locator("[data-snap]")).toHaveAttribute(
      "data-snap",
      "half",
    );
    await expect(
      page.getByRole("option", { name: /^CMSC330/ }).first(),
    ).toBeInViewport();
  });

  test("a link straight to a course rests at peek with its name", async ({
    page,
  }) => {
    await arrive(page, "/schedule?demo=1&course=CMSC330");
    await expect(openView(page)).toHaveText("CMSC330");
    const drawer = page.locator("[data-snap]");
    await expect(drawer).toHaveAttribute("data-snap", "peek");
    await page
      .getByRole("button", { name: /^CMSC330\b.*Raise the panel$/ })
      .tap();
    await expect(drawer).toHaveAttribute("data-snap", "half");
    await expect(
      page.getByRole("button", { name: "Back to Courses" }),
    ).toBeInViewport();
    await expect(scheduleTools(page)).toHaveCount(0);
  });
});
