import { expect, type Page, test } from "@playwright/test";

// Review r11 (docs/RULES.md, F1): clicking the Search tab left focus on the
// rail's button, so typing went nowhere. Opening Search, by mouse or by
// keyboard, focuses its field.

function rail(page: Page) {
  return page.getByRole("button", { name: "Search", exact: true });
}

function field(page: Page) {
  return page.getByRole("combobox", { name: "Search courses" });
}

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop's rail");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/courses?demo=1");
  await expect(rail(page)).toBeVisible({ timeout: 20_000 });
  // The rail is in the server's page: wait for React to have taken it over.
  await rail(page).evaluate(
    (el) =>
      new Promise<void>((done) => {
        const check = () =>
          Object.keys(el).some((k) => k.startsWith("__react"))
            ? done()
            : setTimeout(check, 50);
        check();
      }),
  );
});

test("a click on the Search tab focuses its field", async ({ page }) => {
  await rail(page).click();
  await expect(field(page)).toBeFocused();
  await page.keyboard.type("cmsc");
  await expect(field(page)).toHaveValue("cmsc");
});

test("Enter on the Search tab focuses its field", async ({ page }) => {
  await rail(page).focus();
  await page.keyboard.press("Enter");
  await expect(field(page)).toBeFocused();
});

test("Search's key focuses its field", async ({ page }) => {
  await page.locator("body").click({ position: { x: 5, y: 5 } });
  await page.keyboard.press("2");
  await expect(field(page)).toBeFocused();
});
