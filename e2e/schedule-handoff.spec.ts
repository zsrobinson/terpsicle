import { expect, type Page, test } from "@playwright/test";
import { lowerPlanDrawer } from "./plan-drawer";

// Plan ↔ Schedule (docs/V3.md §2.12) on `pnpm dev:mock`: a four-year plan's
// next semester makes a scheduler plan with its courses bookmarked, the
// scheduler's Courses tab names the placeholder and links back, Plan counts
// what's placed, and a second "View schedule" opens the same plan without
// changing it. On desktop and a phone; nothing signs in.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // In Fall 2026, so Spring 2027 (the mock catalog's term) is next.
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Spring 2027's column; on a phone, picked from the strip first. */
async function spring(page: Page, isMobile: boolean) {
  if (isMobile) {
    await expect(page.locator("[data-workbench-drawer]")).toHaveAttribute(
      "data-snap",
      "peek",
    );
  }
  // A phone stacks every semester on the page, brought into view to use.
  const spring = page.getByRole("region", { name: "Spring 2027", exact: true });
  if (isMobile)
    await spring.evaluate((el) => el.scrollIntoView({ block: "start" }));
  return spring;
}

async function add(page: Page, isMobile: boolean, query: string, name: string) {
  const column = await spring(page, isMobile);
  await column
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  const search = page.getByRole("searchbox", { name: "Search courses" });
  await expect(search).toBeFocused();
  await search.fill(query);
  await page.getByRole("button", { name, exact: true }).click();
  // A placeholder reads in words where a course has its code.
  const row = query === "cmsc4xx" ? "Any CMSC 400-level" : query;
  await expect(column.getByText(row)).toBeVisible();
  if (isMobile) await lowerPlanDrawer(page);
}

test("View schedule makes Spring's plan, View four-year plan comes back, and the second trip opens the same plan", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  // It opens Search; a phone lowers the drawer onto the semesters.
  if (isMobile) await lowerPlanDrawer(page);
  await add(page, isMobile, "CMSC351", "Add CMSC351 to Spring 2027");
  await add(page, isMobile, "STAT400", "Add STAT400 to Spring 2027");
  await add(page, isMobile, "cmsc4xx", "Add CMSC4XX to Spring 2027");

  // Spring 2027, the term Testudo lists, hands off.
  const column = await spring(page, isMobile);
  const view = column.getByRole("link", { name: "View schedule" });
  await expect(view).toBeVisible();
  await view.click();

  await expect(page).toHaveURL(/\/schedule\/courses\?/);
  await expect(page).toHaveURL((url) => !url.searchParams.has("from"));
  await expect(
    page.getByText(
      "Schedule A has your 2 courses from your four-year plan. Pick sections for each.",
    ),
  ).toBeVisible();
  const saved = page.getByRole("list", { name: "Bookmarked" });
  await expect(saved.getByRole("button", { name: /^CMSC351/ })).toBeVisible();
  await expect(saved.getByRole("button", { name: /^STAT400/ })).toBeVisible();
  const line = page.getByTestId("four-year-line");
  await expect(line).toContainText(
    "CMSC4XX is a placeholder; pick a course in Search or Generate.",
  );
  await expect(line).not.toContainText("aren't here");

  // A phone's drawer opens far enough to show the bookmarks.
  if (isMobile)
    await expect(page.locator("[data-workbench-drawer]")).not.toHaveAttribute(
      "data-snap",
      "peek",
    );

  // Back to Plan, on Spring 2027: nothing placed yet.
  await page.getByRole("button", { name: "Actions for Schedule A" }).click();
  await page.getByRole("menuitem", { name: "View four-year plan" }).click();
  await expect(page).toHaveURL(/\/plan\?semester=202701/);
  const back = page.getByRole("region", { name: "Spring 2027", exact: true });
  // On a phone, the semesters over the drawer are scrolled to it.
  if (isMobile) await expect(back).toBeInViewport({ ratio: 0.9 });
  const again = back.getByRole("link", { name: "View schedule" });
  await expect(again).toHaveAccessibleDescription(
    "0 of 2 have sections in Schedule A",
  );

  // Again: the same plan, as it is.
  await again.click();
  await expect(page).toHaveURL(/\/schedule\/courses\?/);
  await expect(page).toHaveURL((url) => !url.searchParams.has("from"));
  await expect(saved.getByRole("listitem")).toHaveText([
    /^CMSC351/,
    /^STAT400/,
  ]);
  await expect(page.getByRole("heading", { name: "Schedule A" })).toBeVisible();
  await expect.poll(() => springPlanCount(page)).toBe(1);

  // The term's menu ends with the way back out, to the same semester (on a
  // phone, the term and plan's one control).
  await page
    .getByRole("banner")
    .getByRole("button", { name: /^Spring 2027(,|$)/ })
    .click();
  await page
    .getByRole("menu")
    .getByRole("menuitem", { name: "View four-year plan" })
    .click();
  await expect(page).toHaveURL(/\/plan\?semester=202701/);
  await expect(
    page.getByRole("region", { name: "Spring 2027", exact: true }),
  ).toBeVisible();
});

/** How many scheduler plans this browser has for Spring 2027. */
function springPlanCount(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const open = indexedDB.open("terpsicle");
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const request = open.result
            .transaction("plans")
            .objectStore("plans")
            .index("termId")
            .count("202701");
          request.onsuccess = () => {
            resolve(request.result);
            open.result.close();
          };
          request.onerror = () => reject(request.error);
        };
      }),
  );
}

test("a second visit in the same page fills the empty plan an earlier visit made, and it's saved", async ({
  page,
  isMobile,
}) => {
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  // It opens Search; a phone lowers the drawer onto the semesters.
  if (isMobile) await lowerPlanDrawer(page);
  await add(page, isMobile, "CMSC351", "Add CMSC351 to Spring 2027");
  await add(page, isMobile, "STAT400", "Add STAT400 to Spring 2027");

  // A look at the scheduler first: its first visit makes an empty Schedule A,
  // and its empty state offers what the four-year plan has.
  await page.goto("/schedule/courses?term=202701");
  const guide = page.getByTestId("first-visit");
  await expect(guide).toContainText("From your four-year plan");
  await expect(
    guide.getByRole("button", { name: "Add CMSC351 and STAT400" }),
  ).toBeVisible();
  // The panel says only that it's empty.
  await expect(page.getByTestId("four-year-line")).toHaveCount(0);
  await expect.poll(() => springPlanCount(page)).toBe(1);

  // Back to Plan, and View schedule from there: the scheduler mounts again
  // on the plan the first visit left.
  await page.goBack();
  await expect(page).toHaveURL(/\/plan/);
  await page
    .getByRole("region", { name: "Spring 2027", exact: true })
    .getByRole("link", { name: "View schedule" })
    .click();
  await expect(
    page.getByText(
      "Schedule A has your 2 courses from your four-year plan. Pick sections for each.",
    ),
  ).toBeVisible();

  // Saved, not just shown.
  await page.reload();
  const saved = page.getByRole("list", { name: "Bookmarked" });
  await expect(saved.getByRole("listitem")).toHaveText([
    /^CMSC351/,
    /^STAT400/,
  ]);
  await expect.poll(() => springPlanCount(page)).toBe(1);
});
