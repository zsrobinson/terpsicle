import { expect, type Page, type Route, test } from "@playwright/test";
import { QUERY_CACHE_DB_NAME } from "../src/core/schema/query-cache";
import { OPEN_VIEW } from "./sidebar";

// The draggable sidebar (owner decision 3, docs/UX-REVIEW.md §1.2): drag its
// edge between 320 and 480px, the calendar takes the rest, the width is
// remembered, a double-click resets it. Phones have the drawer instead, which
// makes room for the calendar when details open (UX-REVIEW §3.6).

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function open(page: Page) {
  await page.goto("/schedule?demo=1");
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible();
}

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" });
const handle = (page: Page) =>
  page.getByRole("separator", { name: "Sidebar width" });
const widthOf = async (page: Page) =>
  Math.round((await sidebar(page).boundingBox())?.width ?? 0);

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("drag the edge to resize, clamped; it's remembered; double-click resets", async ({
    page,
  }) => {
    await open(page);
    const calendar = page.getByRole("region", { name: "Week calendar" });
    const calendarBefore = (await calendar.boundingBox())?.width ?? 0;
    expect(await widthOf(page)).toBe(360);

    const box = await handle(page).boundingBox();
    if (!box) throw new Error("no resize handle");
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => widthOf(page)).toBe(420);
    expect((await calendar.boundingBox())?.width ?? 0).toBeCloseTo(
      calendarBefore - 60,
      -1,
    );

    // Past the limit stops at 480.
    await page.mouse.move(x + 60, y);
    await page.mouse.down();
    await page.mouse.move(x + 400, y, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => widthOf(page)).toBe(480);

    await page.reload();
    await expect(sidebar(page)).toBeVisible();
    expect(await widthOf(page)).toBe(480);

    await handle(page).dblclick();
    await expect.poll(() => widthOf(page)).toBe(360);
  });

  test("resize from the keyboard, and collapsing still works", async ({
    page,
  }) => {
    await open(page);
    await handle(page).focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => widthOf(page)).toBe(392);
    await expect(handle(page)).toHaveAttribute("aria-valuenow", "392");
    await page.keyboard.press("Home");
    await expect.poll(() => widthOf(page)).toBe(320);

    // Clicking the open tab still hides the sidebar, handle and all.
    const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
    await rail.getByRole("button", { name: "Courses" }).click();
    await expect(sidebar(page)).toBeHidden();
    await expect(handle(page)).toBeHidden();
  });

  test("on a tablet, the sidebar holds its minimum, a chosen width included, and the hint fits", async ({
    page,
  }) => {
    // An 820px iPad: at 360px the calendar was about 400px, and the hint
    // strip cut off mid-sentence.
    await page.setViewportSize({ width: 820, height: 1180 });
    await open(page);
    expect(await widthOf(page)).toBe(320);

    await page.keyboard.press("/");
    await page
      .getByRole("combobox", { name: "Search courses" })
      .fill("engl 101");
    await page.locator('[data-course-result="ENGL101"]').click();
    const hint = page.getByText(/^Showing every section of ENGL101/);
    await expect(hint).toBeVisible();
    // Not truncated: the whole sentence fits the strip.
    expect(await hint.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    // No edge to drag: it would move nothing.
    await expect(handle(page)).toHaveCount(0);

    // A width chosen on a wider screen is held to the minimum here (review
    // round 14: a saved 367px left a 768px window's days 54px), on a
    // reload's first paint too, and comes back on the wider screen.
    await page.setViewportSize({ width: 1280, height: 900 });
    await handle(page).focus();
    await page.keyboard.press("End");
    await expect.poll(() => widthOf(page)).toBe(480);
    await page.setViewportSize({ width: 820, height: 1180 });
    await expect.poll(() => widthOf(page)).toBe(320);
    await page.reload();
    await expect(sidebar(page)).toBeVisible();
    expect(await widthOf(page)).toBe(320);
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect.poll(() => widthOf(page)).toBe(480);
  });
});

test("phones have the drawer, not a resize handle", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  await open(page);
  await expect(handle(page)).toHaveCount(0);
});

test("on a phone, course details lower a full drawer to half, so the ghosts show", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "phone layout");
  await open(page);
  const drawer = page.locator("[data-snap]");
  // Peek → half → full.
  while ((await drawer.getAttribute("data-snap")) !== "full")
    await page.getByRole("button", { name: "Raise the panel" }).click();
  await page.getByTestId("course-row-CMSC351").click();
  await expect(page.locator(OPEN_VIEW)).toContainText("CMSC351");
  await expect(drawer).toHaveAttribute("data-snap", "half");
});

// Owner, review round 15: "each must be at its final width and order on
// the first paint, from server render or a width read synchronously before
// paint, not after a client effect." Plan's board drew the window's width,
// then its sidebar came in at 340px and shoved it (CLS 0.21-0.31 at 1440).
// Every frame from the first, the sidebar and the board where they settle.
for (const width of [768, 1024, 1280, 1440])
  test(`Plan's sidebar and board hold still from the first frame, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/plan");
    await page
      .getByRole("button", { name: "Start from a sample", exact: true })
      .click({ timeout: 30_000 });
    await page
      .getByRole("button", { name: "Computer Science", exact: true })
      .click();
    await page.getByRole("button", { name: "Use this sample" }).click();
    await expect(page.locator("#plan-board")).toBeVisible({ timeout: 30_000 });
    await page.addInitScript(() => {
      const frames: string[] = [];
      (window as unknown as { frames_: string[] }).frames_ = frames;
      const box = (el: Element | null) => {
        if (!el) return "-";
        const r = el.getBoundingClientRect();
        return `${Math.round(r.left)},${Math.round(r.width)}`;
      };
      const tick = () => {
        const board = document.querySelector("#plan-board");
        if (board)
          frames.push(
            `board ${box(board)} sidebar ${box(document.querySelector('aside[aria-label="Sidebar"]'))}`,
          );
        if (frames.length < 400) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.reload();
    await expect(page.locator("#plan-board")).toBeVisible({ timeout: 30_000 });
    await page.waitForTimeout(2500);
    const frames = await page.evaluate(
      () => (window as unknown as { frames_: string[] }).frames_,
    );
    expect(frames.length).toBeGreaterThan(10);
    const last = frames[frames.length - 1];
    // A tablet's sidebar is held at its minimum (T8).
    if (width < 1024) expect(last).toMatch(/sidebar \d+,320$/);
    expect([...new Set(frames)], "every frame from the board's first").toEqual([
      last,
    ]);
  });

// Review round 15's Screens (CLS 0.042 to 0.061 on Plan at 1440): the
// semesters drew Fall 2026's "View schedule" as a guess, then took it back
// when the term list came (Year 1 shrank 32px); the summary line grew 3px
// while a figure was counted; and course details drew "Who taught it" as
// a 90px skeleton that grew to 274px, pushing Grades 248px down, as its
// facts regrouped. Whatever arrives late is decided before it's drawn.
/** Every frame's boxes of `selector` (by name), from the first that has `first`. */
async function framesOf(
  page: Page,
  path: string,
  first: string,
  selector: string,
): Promise<string[]> {
  await page.addInitScript(
    ([f, sel]) => {
      const frames: string[] = [];
      (window as unknown as { boxes_: string[] }).boxes_ = frames;
      const t0 = performance.now();
      const tick = () => {
        if (document.querySelector(f))
          frames.push(
            [...document.querySelectorAll(sel)]
              .map((el) => {
                const r = el.getBoundingClientRect();
                const name =
                  el.getAttribute("aria-label") ??
                  el.getAttribute("data-testid") ??
                  "";
                return `${name} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}`;
              })
              .join(" | "),
          );
        if (performance.now() - t0 < 6000) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    [first, selector] as const,
  );
  await page.goto(path);
  await page.waitForTimeout(6500);
  return page.evaluate(
    () => (window as unknown as { boxes_: string[] }).boxes_,
  );
}

/** The Computer Science sample, on Plan's clock (the Screens gate's). */
async function samplePlan(page: Page) {
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click({ timeout: 30_000 });
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(page.locator("#plan-board")).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1000);
}

test("Plan's summary and semesters hold still from their first frame", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop board");
  await page.setViewportSize({ width: 1440, height: 900 });
  await samplePlan(page);
  const frames = await framesOf(
    page,
    "/plan",
    '#plan-board section[aria-label^="Year 1"]',
    "#plan-board section[aria-label]",
  );
  expect(frames.length).toBeGreaterThan(10);
  expect([...new Set(frames)]).toEqual([frames[frames.length - 1]]);
});

for (const code of ["CMSC351", "GEOL204"])
  test(`Plan's course details hold still from their first frame: ${code}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width: 1440, height: 900 });
    await samplePlan(page);
    const frames = await framesOf(
      page,
      `/plan/course/${code}?tab=search`,
      '[data-testid="course-facts"]',
      'aside [data-testid="course-facts"], aside section[aria-label], aside [data-testid="course-ways-out"]',
    );
    expect(frames.length).toBeGreaterThan(10);
    expect([...new Set(frames)]).toEqual([frames[frames.length - 1]]);
  });

// Owner, review round 15: "keep the 2.5s cut-off, and make what happens
// after it obey L6." A section that hasn't come when course details is
// drawn waits behind one fixed line ("Who taught it · Loading", or
// "Couldn't load · Retry"); when it comes, the line offers Show, and only
// that press opens it. Its arrival moves nothing below.

/** Plan over HTTP with nothing saved, the instructor history held back. */
async function holdHistory(page: Page): Promise<Route[]> {
  await samplePlan(page);
  await page.goto("/privacy");
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
      }),
    QUERY_CACHE_DB_NAME,
  );
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  const held: Route[] = [];
  await page.route("**/data/history/dept/**", (route) => {
    held.push(route);
  });
  return held;
}

/** What's below "Who taught it": its boxes, top to bottom. */
const below = (page: Page) =>
  page.evaluate(() =>
    [
      ...document.querySelectorAll(
        'aside section[aria-label="Grades"], aside [data-testid="course-ways-out"]',
      ),
    ]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return `${el.getAttribute("aria-label") ?? el.getAttribute("data-testid")} ${Math.round(r.top)}+${Math.round(r.height)}`;
      })
      .join(" | "),
  );

test("a section that comes after course details is drawn waits behind its line, and opens on Show", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await page.setViewportSize({ width: 1440, height: 900 });
  const held = await holdHistory(page);
  await page.goto("/plan/course/GEOL204?tab=search");
  const line = page.locator('aside section[aria-label="Who taught it"]');
  // Past the 2.5s wait: the panel's drawn, the history a line.
  await expect(line).toContainText("Loading", { timeout: 10_000 });
  await expect(line).toHaveAttribute("data-late", "loading");
  const lineBox = await line.boundingBox();
  const before = await below(page);
  // Every frame from here, as the history arrives.
  await page.evaluate(() => {
    const frames: string[] = [];
    (window as unknown as { after_: string[] }).after_ = frames;
    const t0 = performance.now();
    const tick = () => {
      frames.push(
        [
          ...document.querySelectorAll(
            'aside section[aria-label="Who taught it"], aside section[aria-label="Grades"], aside [data-testid="course-ways-out"]',
          ),
        ]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return `${Math.round(r.top)}+${Math.round(r.height)}`;
          })
          .join(" | "),
      );
      if (performance.now() - t0 < 2500) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  expect(held.length).toBeGreaterThan(0);
  for (const route of held.splice(0)) await route.continue();
  await page.unroute("**/data/history/dept/**");
  await expect(line.getByRole("button", { name: "Show" })).toBeVisible();
  await page.waitForTimeout(2700);
  const frames = await page.evaluate(
    () => (window as unknown as { after_: string[] }).after_,
  );
  expect(new Set(frames).size, frames.join("\n")).toBe(1);
  expect(await below(page)).toBe(before);
  expect(await line.boundingBox()).toEqual(lineBox);
  // Show is the person's own press: the section opens, and may move.
  await line.getByRole("button", { name: "Show" }).click();
  const section = page.locator('aside [data-testid="who-taught-it"]');
  await expect(section).toBeVisible();
  await expect(section.locator("dl")).toBeVisible();
});

test("a section that can't load says so on its line, and Retry asks again", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await page.setViewportSize({ width: 1440, height: 900 });
  const held = await holdHistory(page);
  await page.goto("/plan/course/GEOL204?tab=search");
  const line = page.locator('aside section[aria-label="Who taught it"]');
  await expect(line).toContainText("Loading", { timeout: 10_000 });
  // The source fails: its line says so. The held requests fail first, then
  // any it asks again (`unroute` would let the held ones through).
  for (const route of held.splice(0)) await route.abort("failed");
  await page.unroute("**/data/history/dept/**");
  await page.route("**/data/history/dept/**", (route) => route.abort("failed"));
  await expect(line).toContainText("Couldn't load", { timeout: 30_000 });
  const retry = line.getByRole("button", { name: "Retry" });
  await expect(retry).toBeVisible();
  // Back: Retry asks for just that again, and it comes.
  await page.unroute("**/data/history/dept/**");
  await retry.click();
  await expect(line.getByRole("button", { name: "Show" })).toBeVisible({
    timeout: 10_000,
  });
  await line.getByRole("button", { name: "Show" }).click();
  await expect(
    page.locator('aside [data-testid="who-taught-it"] dl'),
  ).toBeVisible();
});

test("Plan's credits hold their width as the catalog comes", async ({
  page,
  isMobile,
}) => {
  // Review round 18: signed in at 1280 each course's credits drew as a 32px
  // bar, then "4 cr" at 22px, 10px moving at 1.04s (3.99s at 4x CPU).
  test.skip(isMobile, "the desktop board");
  await page.setViewportSize({ width: 1280, height: 900 });
  await samplePlan(page);
  // Nothing kept of the catalog: it comes over HTTP, held a while.
  await page.goto("/privacy");
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        request.onblocked = () => resolve();
      }),
    QUERY_CACHE_DB_NAME,
  );
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  await page.route("**/data/**", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  const frames = await framesOf(
    page,
    "/plan",
    "#plan-board",
    "#plan-board li span.tnum.shrink-0",
  );
  const widths = frames.map((f) =>
    f
      .split(" | ")
      .map((box) => box.split(" ").at(-1)?.split("x")[0])
      .join(","),
  );
  expect(widths.filter((w) => w !== "").length).toBeGreaterThan(10);
  expect([...new Set(widths.filter((w) => w !== ""))]).toHaveLength(1);
});
