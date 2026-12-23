import { expect, type Page, test } from "@playwright/test";
import { frameHydrated, pageHydrated } from "./account";

// A product's tab returns to where you were in it, its filters and scroll
// with it, and Back from there goes where the tab was tapped
// (docs/decisions.md, "A product's tab returns to where you were"). Tapped
// again, it goes to the product's own page, then to its top.

test.skip(({ isMobile }) => !isMobile, "the phone's tab bar");

/**
 * Opened, with the page's code running: a tab tapped before that is a
 * plain link, a new page that starts the visit over.
 */
async function visit(page: Page, path: string) {
  await page.goto(path);
  await frameHydrated(page);
}

const tab = (page: Page, name: string) =>
  page
    .locator("[data-tab-bar]")
    .getByRole("link", { name: new RegExp(`^${name}`) });

/** How far a page's own scroller (Plan's board) is down. */
const boardScroll = (page: Page) =>
  page.locator("main").evaluate((main) => main.scrollTop);

test("Schedule reopens its course, and Back goes where its tab was tapped", {
  tag: "@phone",
}, async ({ page }) => {
  await visit(page, "/schedule/course/CMSC330?demo=1");
  // The plan it's on, written into the address.
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC330\?.*planId=/);
  const planId = new URL(page.url()).searchParams.get("planId");

  await tab(page, "Chat").click();
  await expect(page).toHaveURL(/\/chat$/);
  await tab(page, "Schedule").click();
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC330\?/);
  // The same course on the same plan.
  expect(new URL(page.url()).searchParams.get("planId")).toBe(planId);
  // One entry: no Courses under it on this trip.
  await page.goBack();
  await expect(page).toHaveURL(/\/chat$/);

  // Its tab tapped again: the rail tab it's over, the course closed.
  await page.goForward();
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC330\?/);
  await tab(page, "Schedule").click();
  await expect(page).toHaveURL(/\/schedule\/courses\?/);
});

test("Plan returns to the semesters it was scrolled to", {
  tag: "@phone",
}, async ({ page }) => {
  await visit(page, "/plan?demo=1");
  await expect(
    page.getByRole("region", { name: "Fall 2026", exact: true }),
  ).toBeAttached({ timeout: 20_000 });
  await page.locator("main").evaluate((main) => main.scrollTo(0, 800));
  await expect.poll(() => boardScroll(page)).toBe(800);

  await tab(page, "Chat").click();
  await expect(page).toHaveURL(/\/chat$/);
  await tab(page, "Plan").click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect.poll(() => boardScroll(page)).toBe(800);

  // Tapped again where it is: the top.
  await tab(page, "Plan").click();
  await expect.poll(() => boardScroll(page)).toBe(0);
});

test("Plan's tab closes a course to the view under it", {
  tag: "@phone",
}, async ({ page }) => {
  await visit(page, "/plan/course/CMSC131?demo=1&tab=search");
  await expect(page).toHaveURL(/\/plan\/course\/CMSC131/);
  await tab(page, "Plan").click();
  await expect(page).toHaveURL(/\/plan\/search/);
  // On Plan's own page already: the tab stays, scrolling to the top.
  await tab(page, "Plan").click();
  await expect(page).toHaveURL(/\/plan\/search/);
});

test("Reviews returns to its page and its filter, scrolled where it was", {
  tag: "@phone",
}, async ({ page }) => {
  await visit(page, "/reviews/demo/cmsc351?rating=high");
  // The page's code comes after the frame's, and the router starts a page it
  // has just taken over at its top: a scroll before then is undone.
  await pageHydrated(page);
  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(600);

  await tab(page, "Todo").click();
  await expect(page).toHaveURL(/\/todo$/);
  await tab(page, "Reviews").click();
  await expect(page).toHaveURL(/\/reviews\/demo\/cmsc351\?rating=high$/);
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(600);

  // Tapped again: Reviews' own page, without the course's filter.
  await tab(page, "Reviews").click();
  await expect(page).toHaveURL(/\/reviews$/);
});

test("Todo returns to the course it was showing", { tag: "@phone" }, async ({
  page,
}) => {
  await visit(page, "/todo?course=CMSC330");
  await tab(page, "Reviews").click();
  await expect(page).toHaveURL(/\/reviews$/);
  await tab(page, "Todo").click();
  await expect(page).toHaveURL(/\/todo\?course=CMSC330$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/reviews$/);

  // Tapped again where it is: every course's week.
  await page.goForward();
  await expect(page).toHaveURL(/\/todo\?course=CMSC330$/);
  await tab(page, "Todo").click();
  await expect(page).toHaveURL(/\/todo$/);
});
