import { expect, test } from "@playwright/test";

// A course's page (docs/decisions.md, "One page per course") on
// `pnpm dev:mock`: Courses › CMSC351, its facts, its four views as URLs,
// Add to plan landing in Schedule's plan, and a lowercase link.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

test("a course's page: facts, views, and Add to plan", async ({ page }) => {
  await page.goto("/courses/cmsc351");
  await expect(page).toHaveURL(/\/courses\/CMSC351$/);
  await page.getByRole("heading", { level: 1, name: /Algorithms/ }).waitFor();
  await expect(page.getByTestId("open-seats")).toBeVisible();
  await expect(page.getByTestId("usually-offered")).toContainText(
    "Fall and spring",
  );
  await expect(page.getByTestId("sections")).toBeVisible();

  const views = page.getByRole("navigation", { name: "Course views" });
  await views.getByRole("link", { name: "Grades" }).click();
  await expect(page).toHaveURL(/tab=grades/);
  await expect(page.getByTestId("grades")).toBeVisible();
  await views.getByRole("link", { name: "About" }).click();
  await expect(page.getByTestId("about-course")).toBeVisible();
  await views.getByRole("link", { name: "Instructors" }).click();
  await expect(page.getByTestId("course-instructors")).toBeVisible();

  await page.getByRole("button", { name: /^Add to / }).click();
  await expect(page.getByText(/^In /)).toBeVisible();
  await page.getByRole("link", { name: "Open in Schedule" }).click();
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC351/);
  await expect(
    page.getByRole("button", { name: "Bookmarked", exact: true }),
  ).toBeVisible();
});
