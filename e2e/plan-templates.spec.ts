import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";

// Terpsicle Plan's sample plans (docs/V3.md §2.11, docs/PRODUCT-MODEL.md
// §3) on `pnpm dev:mock`: from the first visit, pick the Computer Science
// sample, see it previewed on the semesters as ghosts, use it in one step,
// and undo it.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // Fall 2026: a plan started now counts its eight semesters from here.
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function axe(page: Page, what: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await scan(page, `${what} (${colorScheme})`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/**
 * A semester's card. A phone stacks every semester on the page
 * (docs/design/hybrid.md §2): it's brought into view, as a person scrolls.
 */
async function semester(page: Page, isMobile: boolean, name: string) {
  const region = page.getByRole("region", { name, exact: true });
  // To the top of the board, as a person scrolls a semester up to use it:
  // low on the screen, its Add would sit under the drawer's resting strip.
  if (isMobile)
    await region.evaluate((el) => el.scrollIntoView({ block: "start" }));
  return region;
}

test("adds the Computer Science sample plan in one step, and undoes it", async ({
  page,
  isMobile,
}) => {
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await expect(page).toHaveURL(/\/plan\/samples/);

  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await expect(page).toHaveURL(/sample=cmsc-2026/);
  await expect(
    page.getByText("Fills 8 empty semesters, from Fall 2026."),
  ).toBeVisible();
  await expect(
    page
      .getByRole("region", { name: "Computer Science" })
      .getByRole("link", { name: "See the source" }),
  ).toHaveAttribute("href", /^https:\/\//);
  // Previewed on the semesters as ghosts, before anything changes.
  const previewed = await semester(page, isMobile, "Fall 2026");
  await expect(previewed.locator("[data-ghost]").first()).toBeVisible();
  await expect(page.getByTestId("plan-credits")).toHaveText("0 of 120");
  await axe(page, "Samples, previewing a sample");

  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(
    page.getByText("Added the Computer Science sample plan to 8 semesters"),
  ).toBeVisible();
  await expect(page).not.toHaveURL(/\/plan\/samples/);
  // Placeholders count at once, courses once their departments load.
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");
  const first = await semester(page, isMobile, "Fall 2026");
  await expect(first.getByText("MATH140")).toBeVisible();
  await expect(first.getByText("CMSC131")).toBeVisible();
  const last = await semester(page, isMobile, "Spring 2030");
  await expect(last.getByText("Any DVCC course")).toBeVisible();
  await axe(page, "a plan from a sample");

  // One step: Undo takes the whole sample back.
  await page.getByRole("button", { name: "Undo" }).first().click();
  await expect(page.getByTestId("plan-credits")).toHaveText("0 of 120");
  const emptied = await semester(page, isMobile, "Fall 2026");
  await expect(emptied.getByText("MATH140")).toHaveCount(0);
});
