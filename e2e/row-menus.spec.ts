import { expect, type Locator, type Page, test } from "@playwright/test";

// A row keeps the highlight it shows under the pointer while its own menu is
// open, its ⋯ menu or its right-click menu (the `menu-open` variant in
// src/styles.css), as it did before menus were the kit's ActionMenu (#238).

test.skip(({ isMobile }) => isMobile, "a pointer's hover, on a desktop");

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

/**
 * Whether the row shows a fill, once its transitions have run: its own
 * (while its menu is open, the `menu-open` variant), or its list's gliding
 * fill resting under it (~/ui/glide: a hovered row's fill is the list's one
 * gliding fill, not its own background).
 */
function lit(el: Locator) {
  return el.evaluate(async (node) => {
    const group = node.closest("[data-glide]");
    const fill = group?.querySelector<HTMLElement>(
      ":scope > [data-glide-fill]",
    );
    const animations = [
      ...node.getAnimations(),
      ...(fill?.getAnimations() ?? []),
    ];
    await Promise.all(animations.map((a) => a.finished));
    const own = getComputedStyle(node).backgroundColor;
    if (own !== "rgba(0, 0, 0, 0)" && own !== "transparent") return true;
    if (!fill) return false;
    if (fill.dataset.shown !== "true") return false;
    const a = fill.getBoundingClientRect();
    const b = node.getBoundingClientRect();
    return Math.abs(a.top - b.top) < 2 && Math.abs(a.height - b.height) < 2;
  });
}

/**
 * A move of the pointer over the calendar, away from every row. (Measured up
 * front: a right-click menu hides the page from the accessibility tree.)
 */
async function awayFromRows(page: Page) {
  const box = await page
    .getByRole("region", { name: "Week calendar" })
    .boundingBox();
  if (!box) throw new Error("No calendar on the page");
  const x = box.x + box.width - 20;
  const y = box.y + box.height - 20;
  return () => page.mouse.move(x, y);
}

test("a Courses row stays lit while its menu is open", async ({ page }) => {
  await page.goto("/schedule?demo=1");
  const name = page.getByTestId("course-row-STAT400");
  await expect(name).toBeVisible({ timeout: 20_000 });
  // The ListRow: the first child of the row's <li>.
  const row = name.locator("xpath=ancestor::li[1]/*[1]");

  const away = await awayFromRows(page);
  await away();
  expect(await lit(row)).toBe(false);
  await row.hover();
  await expect.poll(() => lit(row)).toBe(true);

  // Its ⋯ menu, with the pointer gone from the row.
  await page.getByRole("button", { name: "Actions for STAT400" }).click();
  const menu = page.getByRole("menu", { name: "STAT400" });
  await expect(menu).toBeVisible();
  await away();
  await expect(menu).toBeVisible();
  await expect.poll(() => lit(row)).toBe(true);
  // Closed by the pointer (a press away only closes it): the keyboard's
  // Escape hands focus, and its ring and the list's fill, back to ⋯.
  await page.mouse.down();
  await page.mouse.up();
  await expect(menu).toBeHidden();
  await expect.poll(() => lit(row)).toBe(false);

  // Its right-click menu.
  await name.click({ button: "right" });
  await expect(menu).toBeVisible();
  await away();
  await expect.poll(() => lit(row)).toBe(true);
  // Closed by the pointer (a press away only closes it): the keyboard's
  // Escape hands focus, and its ring and the list's fill, back to ⋯.
  await page.mouse.down();
  await page.mouse.up();
  await expect(menu).toBeHidden();
  await expect.poll(() => lit(row)).toBe(false);

  // Another row stays as it was.
  const other = page
    .getByTestId("course-row-CMSC351")
    .locator("xpath=ancestor::li[1]/*[1]");
  await page.getByRole("button", { name: "Actions for STAT400" }).click();
  await expect(menu).toBeVisible();
  await away();
  await expect.poll(() => lit(other)).toBe(false);
  await page.keyboard.press("Escape");
});
