import {
  type Browser,
  type BrowserContext,
  expect,
  type Page,
  test,
} from "@playwright/test";
import { accountArea } from "./account";

// Two devices a test, each a browser context with its own sign-in and pull:
// 15–18s locally, so the 30s default left CI's 2-core runners no room
// (shard failures on 95e85d1, 5cfe2a9 and ac9aaf3, each passing on re-run).
test.beforeEach(() => {
  test.slow();
});

// Plan sync in test mode (docs/V2.md §5, §4.6): the real /api/sync routes
// over the dev server's local D1, and two browser contexts signed in as the
// same person, as two devices would be. Each test signs in as its own
// throwaway person (`e2e…`, test mode only), so tests never share an account.

test.skip(({ isMobile }) => isMobile, "two devices, desktop interactions");

let errors: string[] = [];
const contexts: BrowserContext[] = [];

test.beforeEach(() => {
  errors = [];
});

test.afterEach(async () => {
  for (const context of contexts.splice(0)) await context.close();
  expect(errors).toEqual([]);
});

/** A fresh browser profile: its own IndexedDB, as another device has. */
async function device(browser: Browser, baseURL?: string): Promise<Page> {
  // Wide enough for every schedule's tab (review round 20: narrower, a tab
  // comes back after the bar's cheaper parts, behind "N more" till then).
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1920, height: 900 },
  });
  contexts.push(context);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  return page;
}

function newUser(): string {
  return `e2e${Math.random().toString(36).slice(2, 12)}`;
}

const planTabs = (page: Page) =>
  page.getByRole("navigation", { name: "Schedules" }).getByRole("listitem");
const syncStatus = (page: Page) =>
  page.getByRole("banner").locator("[data-sync-status]");
const accountButton = (page: Page) =>
  accountArea(page).getByRole("button", { name: /^Account: E2E / });

async function openScheduler(page: Page, path = "/schedule") {
  await page.goto(path);
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible();
}

/**
 * The demo's plans, saved in this browser while signed out: their rows in
 * Courses, not the calendar's blocks, which wait for the term's catalog too.
 * On a cold page the demo can take most of 5 s, so it's waited for as an
 * action would, not asserted.
 */
async function openDemo(page: Page) {
  await openScheduler(page, "/schedule?demo=1");
  await page.getByTestId("course-row-CMSC351").waitFor();
}

/**
 * Test sign-in, as /auth/test's button does it, then back to the scheduler,
 * its sync started. The engine is a chunk of its own that loads once /api/me
 * says who's here, and on a busy dev server that alone outlasts an
 * assertion's 5s: every CI failure here was `saved` still reading "off" on a
 * page it had just opened. So the engine's first pull is waited for, and
 * `saved` times only the saving. The 15s is that chunk, unbundled and cold,
 * then the first pull, on a 2-core CI runner (chat.spec.ts gives its first
 * list the same); it's how long someone who just signed in could watch the
 * dot before sync starts, so find what got slower before raising it.
 */
async function signIn(page: Page, userId: string) {
  if (!page.url().startsWith("http")) await openScheduler(page);
  const next = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/schedule" }),
    });
    const result: { status: string; return?: string } = await response.json();
    return result.return ?? "";
  }, userId);
  expect(next).toContain("/schedule");
  const pulled = page.waitForResponse(
    (response) => response.url().endsWith("/api/sync/pull") && response.ok(),
    { timeout: 15_000 },
  );
  await page.goto(next);
  await pulled;
  await expect(accountButton(page)).toBeVisible();
}

async function saved(page: Page) {
  await expect(syncStatus(page)).toHaveAttribute("data-sync-status", "saved");
}

/**
 * Checks with the account now, as the tab coming back to the front does
 * (the save dot offers "Try again" only when a save failed). Not a reload:
 * that waits on the sync engine's chunk and the account again, which a
 * busy dev server can take longer than an assertion's wait to give.
 */
async function pull(page: Page) {
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await saved(page);
}

async function removeCourse(page: Page, code: string) {
  await page.getByTestId(`course-row-${code}`).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Remove", exact: true }).click();
  await expect(page.getByTestId(`course-row-${code}`)).toHaveCount(0);
}

test("the first sign-in with plans here uploads them, and another device gets them", async ({
  browser,
  baseURL,
}) => {
  const user = newUser();
  const laptop = await device(browser, baseURL);
  await openDemo(laptop);
  await signIn(laptop, user);
  await expect(
    laptop.getByText("Your 3 schedules are saved to your account"),
  ).toBeVisible();
  await saved(laptop);
  await expect(planTabs(laptop)).toHaveText(["Schedule A", "Schedule B"]);

  const phone = await device(browser, baseURL);
  await openScheduler(phone);
  await signIn(phone, user);
  await saved(phone);
  // The app's own empty "Schedule A" gives way to the account's plans.
  await expect(planTabs(phone)).toHaveText(["Schedule A", "Schedule B"]);
  await expect(phone.getByTestId("course-row-ENGL393")).toBeVisible();
});

test("edits on one device show on the other after a pull", async ({
  browser,
  baseURL,
}) => {
  const user = newUser();
  const a = await device(browser, baseURL);
  await openDemo(a);
  await signIn(a, user);
  await saved(a);
  const b = await device(browser, baseURL);
  await signIn(b, user);
  await expect(b.getByTestId("course-row-ENGL393")).toBeVisible();

  await removeCourse(a, "ENGL393");
  await saved(a);
  await pull(b);
  await expect(b.getByTestId("course-row-ENGL393")).toHaveCount(0);
  await expect(b.getByTestId("course-row-CMSC351")).toBeVisible();
});

test("the same plan changed on two devices, one offline, keeps both", {
  tag: "@critical",
}, async ({ browser, baseURL }) => {
  const user = newUser();
  const a = await device(browser, baseURL);
  await openDemo(a);
  await signIn(a, user);
  await saved(a);
  const b = await device(browser, baseURL);
  await signIn(b, user);
  await saved(b);

  await b.context().setOffline(true);
  await removeCourse(b, "CMSC351");
  await expect(syncStatus(b)).toHaveAttribute("data-sync-status", "offline");
  // The dot's hollow ring; its tooltip and the account menu say it in full.
  await expect(syncStatus(b)).toHaveAttribute("data-save-shape", "unsaved");
  await expect(syncStatus(b)).toHaveAccessibleName(
    "Offline. Changes stay on this device and save when you're back.",
  );

  await removeCourse(a, "ENGL393");
  await saved(a);

  await b.context().setOffline(false);
  await expect(
    b.getByText("Your changes are kept as Schedule A (copy)"),
  ).toBeVisible();
  await saved(b);
  await expect(planTabs(b)).toHaveText([
    "Schedule A",
    "Schedule B",
    "Schedule A (copy)",
  ]);
  // The plan itself is the other device's version.
  await planTabs(b)
    .filter({ hasText: /^Schedule A$/ })
    .click();
  await expect(b.getByTestId("course-row-ENGL393")).toHaveCount(0);
  await expect(b.getByTestId("course-row-CMSC351")).toBeVisible();

  await pull(a);
  await expect(planTabs(a)).toHaveText([
    "Schedule A",
    "Schedule B",
    "Schedule A (copy)",
  ]);
});

test("signing out keeps this device's plans", async ({ browser, baseURL }) => {
  const page = await device(browser, baseURL);
  await openDemo(page);
  await signIn(page, newUser());
  await saved(page);

  await accountButton(page).click();
  await page.getByRole("menuitem", { name: "Sign out", exact: true }).click();
  await expect(
    accountArea(page).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
  // Signed out, the dot says where the plans are now.
  await expect(syncStatus(page)).toHaveAccessibleName("Saved in this browser");
  await expect(page.getByTestId("course-row-ENGL393")).toBeVisible();

  await openScheduler(page);
  await expect(planTabs(page)).toHaveText(["Schedule A", "Schedule B"]);
  await expect(page.getByTestId("course-row-ENGL393")).toBeVisible();
});

test("signing out and removing clears this device, and the account keeps everything", {
  tag: "@critical",
}, async ({ browser, baseURL }) => {
  const user = newUser();
  const page = await device(browser, baseURL);
  await openDemo(page);
  await signIn(page, user);
  await saved(page);
  await removeCourse(page, "ENGL393");

  await accountButton(page).click();
  await page
    .getByRole("menuitem", {
      name: "Sign out and remove plans from this device",
    })
    .click();
  // Saved first, then cleared: the front page, as for a first visit.
  await expect(page).toHaveURL(/\/$/);
  expect(
    await page.evaluate(() => localStorage.getItem("terpsicle:returning")),
  ).toBeNull();
  await openScheduler(page);
  await expect(page.getByTestId("first-visit")).toBeVisible();
  await expect(planTabs(page)).toHaveText(["Schedule A"]);

  // Nothing was lost: the account has the change made just before.
  const other = await device(browser, baseURL);
  await signIn(other, user);
  await expect(planTabs(other)).toHaveText(["Schedule A", "Schedule B"]);
  await expect(other.getByTestId("course-row-CMSC351")).toBeVisible();
  await expect(other.getByTestId("course-row-ENGL393")).toHaveCount(0);
});
