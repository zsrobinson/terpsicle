import { expect, test } from "@playwright/test";

// One search from anywhere (docs/decisions.md, "One search from anywhere")
// on `pnpm dev:mock`: ⌘K (Ctrl K) or the bar's magnifier opens one box on
// any page; a course goes to its page, a page to the page, and Esc clears
// the box before it closes.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const mod = process.platform === "darwin" ? "Meta" : "Control";

test("⌘K finds a course from Plan and opens its page", async ({ page }) => {
  await page.goto("/plan");
  await page.getByTestId("search-everything").waitFor();
  await page.keyboard.press(`${mod}+k`);
  const box = page.getByRole("combobox", { name: "Search everything" });
  await expect(box).toBeFocused();
  await box.fill("cmsc351");
  const results = page.getByRole("listbox", { name: "Results" });
  await expect(
    results.getByRole("group", { name: "Courses" }).getByRole("option").first(),
  ).toContainText("CMSC351");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/courses\/CMSC351$/);
  await expect(page.getByTestId("palette")).toBeHidden();
});

test("the magnifier lists pages; Esc clears, then closes", async ({
  page,
}) => {
  await page.goto("/home");
  await page.getByTestId("search-everything").click();
  const results = page.getByRole("listbox", { name: "Results" });
  await expect(results.getByRole("option", { name: "Settings" })).toBeVisible();
  const box = page.getByRole("combobox", { name: "Search everything" });
  await box.fill("todo");
  await expect(
    results.getByRole("group", { name: "Pages" }).getByRole("option").first(),
  ).toContainText("Todo");
  await page.keyboard.press("Escape");
  await expect(box).toHaveValue("");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("palette")).toBeHidden();
});
