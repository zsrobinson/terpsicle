import { expect, test } from "@playwright/test";

// Every time in Terpsicle is College Park's. To someone whose clock is
// somewhere else that's worth saying: once for the week, at the corner of its
// hours, and once a line in the panel. To everyone else it's noise
// (docs/RULES.md §7).

const COURSE = "/schedule/course/MATH240?demo=1";
const LOAD = { timeout: 20_000 };

test.describe("on a clock in California", () => {
  test.use({ timezoneId: "America/Los_Angeles" });

  test("the week says ET once, and a section's times say it", async ({
    page,
    isMobile,
  }) => {
    await page.goto(COURSE);
    const week = page.getByRole("region", { name: "Week calendar" });
    await expect(week.getByText("ET", { exact: true })).toHaveCount(1, LOAD);
    await expect(week.getByText("ET", { exact: true })).toBeVisible();
    if (isMobile) await page.locator("[data-drawer-peek]").tap();
    await expect(page.getByTestId("sections")).toContainText(
      /\d(am|pm)\sET/,
      LOAD,
    );
  });
});

test("on a clock in Maryland, nothing says ET", async ({ page, isMobile }) => {
  await page.goto(COURSE);
  if (isMobile) await page.locator("[data-drawer-peek]").tap(LOAD);
  await expect(page.getByTestId("sections")).toContainText(/\d(am|pm)/, LOAD);
  await expect(page.locator("body")).not.toContainText(/\bET\b/);
});
