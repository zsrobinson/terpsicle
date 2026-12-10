import { expect, type Locator, type Page, test } from "@playwright/test";

// The arrow keys rove through every list with a gliding fill (~/ui/glide;
// docs/RULES.md, M1): focus goes from an item to the next one, the page and
// its panels don't scroll, and the fill follows focus as it follows the
// pointer. A course's row is reached at its own button, never the color dot
// or ⋯ beside it. Menus, listboxes and fields keep their own arrows.

const LOAD = 20_000;

test.beforeEach(async ({ isMobile }) => {
  test.skip(isMobile, "a desktop's keyboard, its rail and its bar");
});

/** Every scroll offset on the page: the window's and each scroller's. */
function scrolls(page: Page) {
  return page.evaluate(() => {
    const out: number[] = [window.scrollX, window.scrollY];
    for (const el of document.querySelectorAll("*"))
      if (el.scrollTop !== 0 || el.scrollLeft !== 0)
        out.push(el.scrollTop, el.scrollLeft);
    return out.join(",");
  });
}

/**
 * Focuses `first`, presses `key`, and checks focus is on `second`, nothing
 * scrolled, and the fill sits over `second`'s item.
 */
async function roves(
  page: Page,
  first: Locator,
  second: Locator,
  key: "ArrowDown" | "ArrowRight",
) {
  await expect(second).toBeVisible({ timeout: LOAD });
  await first.focus();
  const before = await scrolls(page);
  await page.keyboard.press(key);
  await expect(second).toBeFocused();
  expect(await scrolls(page), "nothing scrolled").toBe(before);
  // The fill lands on the item that holds focus (a row, a tab), within a
  // pixel, once its slide is done.
  await expect
    .poll(
      () =>
        second.evaluate((el) => {
          const group = el.closest("[data-glide]");
          const fill = group?.querySelector<HTMLElement>(
            ":scope > [data-glide-fill]",
          );
          if (fill?.dataset.shown !== "true") return "hidden";
          // The item: the outermost glide item around focus, or focus itself.
          let item: Element = el;
          for (
            let up = el.parentElement?.closest("[data-glide-item]");
            up && group?.contains(up);
            up = up.parentElement?.closest("[data-glide-item]")
          )
            item = up;
          const a = fill.getBoundingClientRect();
          const b = item.getBoundingClientRect();
          return Math.max(
            Math.abs(a.left - b.left),
            Math.abs(a.top - b.top),
            Math.abs(a.height - b.height),
          ) <= 1
            ? "over"
            : `off by ${Math.round(a.left - b.left)},${Math.round(a.top - b.top)}`;
        }),
      { timeout: 2_000 },
    )
    .toBe("over");
}

test.describe("arrow keys", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/schedule?demo=1");
    await expect(page.getByTestId(/^course-row-/).first()).toBeVisible({
      timeout: LOAD,
    });
  });

  test("move focus and the fill along the rail, the products and the plans", {
    tag: "@critical",
  }, async ({ page }) => {
    const rail = page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button");
    await roves(page, rail.nth(0), rail.nth(1), "ArrowDown");

    const products = page
      .getByRole("navigation", { name: "Products" })
      .locator("[data-product-tab]");
    await roves(page, products.nth(0), products.nth(1), "ArrowRight");

    const plans = page
      .getByRole("navigation", { name: "Plans" })
      .locator("li[data-glide-item]");
    await roves(
      page,
      plans.nth(0).getByRole("button").first(),
      plans.nth(1).getByRole("button").first(),
      "ArrowRight",
    );
  });

  test("move from course to course in Courses, and connection to connection in Travel", {
    tag: "@critical",
  }, async ({ page }) => {
    const courses = page.getByTestId(/^course-row-/);
    await roves(page, courses.nth(0), courses.nth(1), "ArrowDown");
    // From a row's color dot, the next row's own button, not its dot.
    await page
      .getByRole("button", { name: /color:/ })
      .first()
      .focus();
    await page.keyboard.press("ArrowDown");
    await expect(courses.nth(1)).toBeFocused();

    await page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: "Travel" })
      .click();
    const connections = page
      .getByRole("region", { name: "Connections" })
      .locator("li")
      .getByRole("button");
    await roves(page, connections.nth(0), connections.nth(1), "ArrowDown");
  });
});
