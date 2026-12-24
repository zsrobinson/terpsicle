import { expect, type Page, test } from "@playwright/test";
import { addDays } from "../src/core/ics/dates";
import { newYorkClock } from "../src/core/todo/list";
import { TEST_FEED_TOKENS, testFeedLink } from "../src/core/todo/test-feed";
import { longPress, lowerPlanDrawer, showPlanBoard } from "./plan-drawer";

// The "View …" links between products (docs/V3.md §1.2) on `pnpm dev:mock`,
// followed to where they lead: Plan → Reviews and Todo, and Todo → Chat and
// Schedule. Todo signs in as a throwaway person (`e2e…`), so parallel runs
// never share a feed.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("Plan links a course to its reviews, and the semester in progress to Todo", async ({
  page,
  isMobile,
}) => {
  // In Fall 2026.
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  // A phone stacks every semester on the page: its card, scrolled to the
  // top of the board, as a person would to use it.
  const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
  if (isMobile)
    await fall.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await fall.getByRole("button", { name: "Add a course to Fall 2026" }).click();
  await page.getByRole("searchbox", { name: "Search courses" }).fill("CMSC351");
  await page
    .getByRole("button", { name: "Add CMSC351 to Fall 2026", exact: true })
    .click();

  // On a phone, Search left the drawer up over the semesters.
  if (isMobile) await lowerPlanDrawer(page);
  // A phone's row has no ⋯: a long press opens the same menu.
  if (isMobile) await longPress(page, fall.getByText("CMSC351"));
  else await fall.getByRole("button", { name: "CMSC351 options" }).click();
  await page.getByRole("menuitem", { name: "View reviews" }).click();
  await expect(page).toHaveURL(/\/reviews\/cmsc351$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /CMSC351/ }),
  ).toBeVisible();

  await page.goBack();
  // Back is to Search; a phone's drawer arrives at peek, over nothing.
  if (isMobile) await showPlanBoard(page);
  const todos = fall.getByRole("link", { name: "View todos" });
  // The card's header, scrolled clear of a phone's resting drawer.
  if (isMobile)
    await todos.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await todos.click();
  await expect(page).toHaveURL(/\/todo$/);
  // Todo's front door says what it does before signing in.
  await expect(
    page.getByRole("heading", {
      level: 1,
      name: "See what's due",
    }),
  ).toBeVisible();
});

/** Test sign-in as a new throwaway person, then Todo. */
async function signIn(page: Page) {
  await page.goto("/todo");
  const userId = `e2e${Math.random().toString(36).slice(2, 12)}`;
  const next = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/todo" }),
    });
    const result: { return?: string } = await response.json();
    return result.return ?? "";
  }, userId);
  expect(next).toContain("/todo");
  await page.goto("/todo");
}

test("Todo links a course to its chat, and the week to its schedule", async ({
  page,
  isMobile,
}) => {
  await signIn(page);
  // The paste is in the bar's sync, by the bell.
  const elms = page.getByRole("banner");
  const sync = elms.getByRole("button", { name: "Sync" });
  await sync.click();
  const connect = page.getByRole("dialog", { name: "Sync" });
  await connect
    .getByLabel("ELMS calendar link")
    .fill(testFeedLink(TEST_FEED_TOKENS.calendar));
  await connect.getByRole("button", { name: "Connect ELMS" }).click();
  await expect(elms).toContainText(/(ELMS s|S)ynced /);
  // The dialog hands focus back as it goes, which closes a menu opened first.
  await expect(sync).toBeFocused();

  // The panel (a phone's drawer) links to the week's classes from its ⋯, and
  // each course to its chat room from its row's.
  const raise = async () => {
    if (isMobile) await page.locator("[data-drawer-peek]").tap();
  };
  await raise();
  await page.getByRole("button", { name: "Todo options" }).click();
  await page.getByRole("menuitem", { name: "View schedule" }).click();
  await expect(page).toHaveURL(/\/schedule\//);
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible();

  // Project 2 (CMSC216) is due tomorrow: the week it's in has CMSC216.
  const today = newYorkClock(Date.now()).date;
  await page.goto(`/todo?date=${addDays(today, 1)}`);
  await expect(elms).toContainText(/(ELMS s|S)ynced /);
  await raise();
  const course = page.getByRole("listitem", { name: "CMSC216", exact: true });
  await course.hover();
  await course.getByRole("button", { name: "CMSC216 options" }).click();
  await page.getByRole("menuitem", { name: "View chat" }).click();
  await expect(page).toHaveURL(/\/chat\/CMSC216\/everyone$/);
});
