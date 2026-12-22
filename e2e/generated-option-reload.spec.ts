import { expect, test } from "@playwright/test";
import { raiseDrawer } from "./sidebar";

test("Reload finds the same option by its sections and keeps the result list", async ({
  page,
  isMobile,
}) => {
  await page.goto("/schedule/generate?demo=1");
  if (isMobile) await raiseDrawer(page);
  const courses = page.locator('[data-testid^="gen-course-"]');
  await expect(courses).toHaveCount(7);
  // The saved draft differs from the schedule's initial course list.
  await courses
    .first()
    .getByRole("button", { name: /^Remove / })
    .click();
  await expect(courses).toHaveCount(6);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await page.getByRole("button", { name: /^Option 2:/ }).click();
  const sections = page.getByRole("list", { name: "Courses and sections" });
  await expect(sections).toBeVisible();
  const url = page.url();
  const codes = await sections.locator(".ident").allTextContents();
  expect(codes.length).toBeGreaterThan(0);
  await page.reload();
  if (isMobile) {
    await expect(page.locator("[data-drawer-peek]")).toContainText("Option 2");
    await raiseDrawer(page);
  }
  await expect(sections).toBeVisible();
  await expect(page).toHaveURL(url);
  await expect(page).toHaveTitle(/^Option 2 /);
  await expect(
    page.locator("[data-layer][data-active] [aria-current=page]"),
  ).toHaveText("Option 2");
  await expect(sections.locator(".ident")).toHaveText(codes);
  await page.getByRole("button", { name: "Next schedule" }).click();
  await expect(page).not.toHaveURL(url);
  await page.goBack();
  await expect(
    page.getByRole("list", { name: "Generated schedules" }),
  ).toBeVisible();
});

test("A missing option explains the return to Generate and can be run again", async ({
  page,
  isMobile,
}) => {
  await page.goto("/schedule/result/CMSC351-9999?demo=1&tab=generate");
  // Restoring by section runs the generator before it can rule out a match.
  await expect(page).toHaveURL(/\/schedule\/generate\b/, { timeout: 20_000 });
  // Closing the unavailable details returns focus to Generate and raises
  // a phone's drawer. Its explanation must be visible without another tap.
  if (isMobile)
    await expect(page.locator("[data-workbench-drawer]")).toHaveAttribute(
      "data-snap",
      "half",
    );
  await expect(
    page.getByText("That option is no longer available.", { exact: true }),
  ).toBeInViewport();
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await expect(
    page.getByRole("list", { name: "Generated schedules" }),
  ).toBeVisible();
});
