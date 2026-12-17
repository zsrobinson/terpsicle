import { expect, type Page, test } from "@playwright/test";
import { raiseDrawer } from "./sidebar";

// A course opens in the workbench that can act on it (docs/PRODUCT-MODEL.md
// §2.6), on `pnpm dev:mock`: an old `/courses/$code` link lands in
// Schedule's drill-in over Search, where `?view=` says where in the one
// scrolling panel; Plan opens its own drill-in; Back stays in each.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const back = (page: Page, to: string) =>
  page.getByRole("button", { name: `Back to ${to}` }).first();

test("an old course link opens Schedule's drill-in over Search", async ({
  page,
  isMobile,
}) => {
  await page.goto("/courses/cmsc351");
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC351\?/);
  // A phone's drawer rests at peek on arrival (docs/decisions.md).
  if (isMobile) await raiseDrawer(page);
  const url = new URL(page.url());
  expect(url.searchParams.get("tab")).toBe("search");
  // The term students are registering for.
  expect(url.searchParams.get("term")).toMatch(/^\d{6}$/);
  await expect(
    page.getByRole("heading", { level: 2, name: /Algorithms/ }),
  ).toBeVisible();
  await expect(page.getByTestId("course-facts")).toBeVisible();
  await expect(page.getByTestId("sections")).toBeVisible();
  const out = page.getByTestId("course-ways-out");
  await expect(out.getByRole("link", { name: /On Testudo/ })).toBeVisible();
  await expect(out.getByRole("link", { name: /On PlanetTerp/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /Course page/ })).toHaveCount(0);

  // Back stays in Schedule: Search was put under it.
  await back(page, "Search").click();
  await expect(page).toHaveURL(/\/schedule\/search/);
});

test("an old link's view is where the panel lands", async ({
  page,
  isMobile,
}) => {
  await page.goto("/courses/CMSC351?view=grades");
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC351\?/);
  if (isMobile) await raiseDrawer(page);
  await expect(page.getByTestId("grades")).toBeInViewport();

  // The course page's own `?tab=` still works; About opens in place.
  await page.goto("/courses/CMSC351?tab=about");
  await expect(page.getByTestId("about-course")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Less about this course" }),
  ).toBeVisible();
});

test("a code that isn't a course is not found", async ({ page }) => {
  const response = await page.goto("/courses/not-a-course");
  expect(response?.status()).toBe(404);
});

test("a course in Plan opens in Plan's drill-in, and Back returns", async ({
  page,
  isMobile,
}) => {
  // The drawer's drill-in is Plan's phone layout, covered by its own specs.
  test.skip(isMobile, "desktop only");
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Empty semesters", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  const spring = page.getByRole("region", { name: "Spring 2027", exact: true });
  await spring
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  await page.getByRole("searchbox", { name: "Search courses" }).fill("CMSC351");
  await page
    .getByRole("button", { name: "Add CMSC351 to Spring 2027", exact: true })
    .click();
  await expect(spring.getByText("Algorithms")).toBeVisible();

  await spring.getByRole("button", { name: "CMSC351 options" }).click();
  await page.getByRole("menuitem", { name: "About CMSC351" }).click();
  await expect(page).toHaveURL(/\/plan\/course\/CMSC351\?.*tab=search/);
  const drill = page.getByRole("region", { name: "About CMSC351" });
  await expect(
    drill.getByRole("heading", { level: 2, name: /Algorithms/ }),
  ).toBeVisible();
  await expect(drill.getByTestId("course-facts")).toBeVisible();
  await expect(drill.getByText("In your four-year plan")).toBeVisible();
  await expect(drill.getByTestId("who-taught-it")).toBeVisible();
  await expect(
    drill.getByTestId("course-ways-out").getByRole("link", {
      name: /On PlanetTerp/,
    }),
  ).toBeVisible();

  await back(page, "Search").click();
  await expect(page).toHaveURL(/\/plan\/search/);
  await expect(page).not.toHaveURL(/\/plan\/course\//);
});
