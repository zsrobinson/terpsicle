import { expect, type Page, test } from "@playwright/test";
import { BOOTED_EVENT } from "~/lib/booted";
import { demoPlanOnScreen, openClassBlock } from "./schedule-calendar";

// The tab says where you are (docs/RULES.md §11): the page, what it's in,
// then Terpsicle. A route's own words come from its `head()`; the names only
// this browser knows (a schedule's, a plan's, a course's title) join once
// they're read. That every route sets one: src/routes/titles.test.ts.

test.skip(({ isMobile }) => isMobile, "one title at every width");

/** Pages that say the same to everyone, opened at their address. */
const PAGES: readonly (readonly [path: string, title: string])[] = [
  [
    "/?stay",
    "Terpsicle: the UMD class scheduler, with reviews, chats and more",
  ],
  ["/home", "Home · Terpsicle"],
  ["/todo", "Todo: ELMS due dates and your own tasks · Terpsicle"],
  ["/todo/connect", "ELMS link · Todo · Terpsicle"],
  ["/chat", "Chat · Terpsicle"],
  ["/chat/CMSC351/everyone", "CMSC351 chat · Terpsicle"],
  ["/reviews", "Reviews: UMD courses and instructors · Terpsicle"],
  ["/reviews/cmsc351", "CMSC351 Algorithms reviews and grades · Terpsicle"],
  ["/reviews/policy", "What's allowed · Reviews · Terpsicle"],
  ["/reviews/mine", "Your reviews · Reviews · Terpsicle"],
  ["/settings", "Settings · Terpsicle"],
  ["/settings/travel-times", "Travel times · Settings · Terpsicle"],
  ["/agents", "AI agents · Terpsicle"],
  ["/privacy", "Privacy · Terpsicle"],
  ["/terms", "Terms of use · Terpsicle"],
  ["/signin", "Sign in · Terpsicle"],
  ["/nothing-here", "Page not found · Terpsicle"],
  // A 404 thrown under a route that has a title of its own.
  ["/plan/course/nope", "Page not found · Terpsicle"],
];

for (const [path, title] of PAGES)
  test(`${path} is "${title}"`, async ({ page }) => {
    // The browser drew something else than the server did, among others:
    // React then draws the whole page again.
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript((booted) => {
      window.addEventListener(booted, () => {
        document.documentElement.dataset.booted = "";
      });
    }, BOOTED_EVENT);
    await page.goto(path);
    await expect(page.locator("html[data-booted]")).toBeAttached();
    await expect(page).toHaveTitle(title);
    expect(errors).toEqual([]);
  });

const rail = (page: Page, tool: string) =>
  page
    .getByRole("navigation", { name: /^(Sidebar tabs|Plan views)$/ })
    .getByRole("button", { name: tool });

/**
 * Every title the tab changes to from here on, in order. The one it has now,
 * written again as the page settles, is no change.
 */
async function keepTitles(page: Page): Promise<() => Promise<string[]>> {
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { titles: string[] }).titles = seen;
    let shown = document.title;
    new MutationObserver(() => {
      if (document.title === shown) return;
      shown = document.title;
      seen.push(shown);
    }).observe(document.head, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  });
  return () =>
    page.evaluate(() => (window as unknown as { titles: string[] }).titles);
}

test("Schedule names the schedule, the tool and the open course", {
  tag: "@critical",
}, async ({ page }) => {
  const week = "Schedule A · Spring 2027 · Terpsicle";
  const problems = "Problems · Schedule A · Terpsicle";
  const course = "CMSC351 Algorithms · Schedule · Terpsicle";
  await page.goto("/schedule/courses?demo=1");
  // The schedule's name joins once the plan is read, a while on a cold server.
  await demoPlanOnScreen(page);
  await expect(page).toHaveTitle(week);
  const titles = await keepTitles(page);

  for (const tool of ["Search", "Generate", "Register", "Problems"]) {
    await rail(page, tool).click();
    await expect(page).toHaveTitle(`${tool} · Schedule A · Terpsicle`);
  }
  await rail(page, "Courses").click();
  await expect(page).toHaveTitle(week);
  await openClassBlock(
    page,
    page
      .getByRole("region", { name: "Week calendar" })
      .getByRole("button", { name: /^CMSC351 \d{4}/ })
      .first(),
  );
  await expect(page).toHaveTitle(course);

  // Back and Forward put each entry's own title back.
  await page.goBack();
  await expect(page).toHaveTitle(week);
  await page.goBack();
  await expect(page).toHaveTitle(problems);
  await page.goForward();
  await page.goForward();
  await expect(page).toHaveTitle(course);

  // One title a move: the route's plainer one never shows first.
  expect(await titles()).toEqual([
    "Search · Schedule A · Terpsicle",
    "Generate · Schedule A · Terpsicle",
    "Register · Schedule A · Terpsicle",
    problems,
    week,
    course,
    week,
    problems,
    week,
    course,
  ]);
});

test("Schedule's other drill-ins name themselves", async ({ page }) => {
  await page.goto("/schedule/walk-settings?demo=1");
  await expect(page).toHaveTitle("Walk settings · Schedule · Terpsicle");
  await page.goto("/schedule/block/new?demo=1");
  await expect(page).toHaveTitle("New block · Schedule · Terpsicle");
});

test("Plan names the plan, its tools and the open course", async ({ page }) => {
  await page.goto("/plan");
  await expect(page).toHaveTitle("Plan · Terpsicle");
  await page.goto("/plan?demo=1");
  const plan = /^[^·]+ · Plan · Terpsicle$/;
  await expect(page).toHaveTitle(plan);
  const name = (await page.title()).split(" · ")[0];

  await rail(page, "Search").click();
  await expect(page).toHaveTitle(`Search · ${name} · Terpsicle`);
  await rail(page, "Overview").click();
  await expect(page).toHaveTitle(plan);
  await page.goBack();
  await expect(page).toHaveTitle(`Search · ${name} · Terpsicle`);

  await page.goto("/plan/course/cmsc351");
  await expect(page).toHaveTitle("CMSC351 Algorithms · Plan · Terpsicle");
  await page.goto("/plan/import");
  await expect(page).toHaveTitle("Import your transcript · Plan · Terpsicle");
});

test("moving between products changes the title with the page", async ({
  page,
}) => {
  await page.goto("/privacy");
  await page.getByRole("link", { name: "Chat", exact: true }).first().click();
  await expect(page).toHaveTitle("Chat · Terpsicle");
  await page.goBack();
  await expect(page).toHaveTitle("Privacy · Terpsicle");
});
