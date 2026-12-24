import { expect, test } from "@playwright/test";

// On paper (src/styles/print.css): the page itself, whole, without the app
// around it. On screen both canvases scroll inside the window, and a printer
// got only what was in it.

test("a four-year plan prints every year, without the app around it", async ({
  page,
}) => {
  await page.goto("/plan");
  await page.getByRole("button", { name: "Start your plan" }).click();
  const years = page.locator("[data-year]");
  await expect(years).toHaveCount(4);
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
  // Shorter than four years, so the end is past the window.
  await page.setViewportSize({ width: 720, height: 300 });
  await expect(
    page.getByRole("main").getByText("My plan", { exact: true }),
  ).toBeVisible();
  await expect(page.locator('[data-slot="app-bar"]')).toBeHidden();
  await expect(page.locator("[data-rail]")).toBeHidden();
  await expect(page.locator("[data-tab-bar]")).toBeHidden();
  await expect(page.locator("[data-add-course]").first()).toBeHidden();
  const { paper, end } = await years.last().evaluate((year) => ({
    paper: document.documentElement.scrollHeight,
    end: year.getBoundingClientRect().bottom + window.scrollY,
  }));
  expect(end).toBeGreaterThan(300);
  expect(paper).toBeGreaterThanOrEqual(Math.floor(end));
});

test("a week prints under its name, in light colors, on one sheet", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  // Taller than a sheet: the week fits its window on screen.
  await page.setViewportSize({
    width: page.viewportSize()?.width ?? 1280,
    height: 1500,
  });
  await page.goto("/schedule?demo=1");
  const week = page.getByRole("region", { name: "Week calendar" });
  await expect(
    week.getByRole("button", { name: /^CMSC351 0301/ }).first(),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expect(page.locator('[data-slot="app-bar"]')).toBeHidden();
  await expect(
    page.getByRole("main").getByText(/· Spring 2027$/),
  ).toBeVisible();
  // A Letter sheet's height inside its margins, at 96dpi.
  expect((await week.boundingBox())?.height).toBeLessThan(965);
  await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
  await expect(page.locator("html")).toHaveClass(/dark/);
});
