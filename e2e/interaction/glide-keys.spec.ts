import { expect, type Locator, type Page, test } from "@playwright/test";

// The arrow keys rove through every list with a gliding fill (~/ui/glide;
// docs/RULES.md §8): focus goes from an item to the next one, the page and
// its panels don't scroll, and the fill follows focus as it follows the
// pointer. A course's row is reached at its own button, never the color dot
// or ⋯ beside it. Menus, listboxes and fields keep their own arrows. The
// focus ring is on the item too, its own box, as the fill is.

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
          const ring = getComputedStyle(item);
          if (ring.outlineStyle !== "solid" || ring.boxShadow === "none")
            return "no ring on the item";
          if (item !== el && getComputedStyle(el).outlineStyle !== "none")
            return "a second ring, round its words";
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
    // Tall enough that every row used here is in view: focus brings a row cut
    // off by the window's edge into view, as it should.
    await page.setViewportSize({ width: 1920, height: 1200 });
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
      .getByRole("navigation", { name: "Schedules" })
      .locator("li[data-glide-item]");
    await roves(
      page,
      plans.nth(0).getByRole("button").first(),
      plans.nth(1).getByRole("button").first(),
      "ArrowRight",
    );
  });

  test("move from course to course in Courses, and connection to connection in Problems' Walks", {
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
      .getByRole("button", { name: "Problems" })
      .click();
    const connections = page
      .getByRole("region", { name: "Walks" })
      .locator("li")
      .getByRole("button");
    await roves(page, connections.nth(0), connections.nth(1), "ArrowDown");
  });
});

test("Generate's courses move with the arrows too, past the list each row's Required opens", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/schedule/generate?demo=1");
  const required = page.getByRole("combobox", { name: /: required$/ });
  await expect(required.nth(1)).toBeVisible({ timeout: LOAD });
  await required.nth(0).focus();
  await page.keyboard.press("ArrowDown");
  // To the next course itself, which Enter opens.
  const course = page
    .getByTestId(/^gen-course-/)
    .nth(1)
    .getByRole("button")
    .first();
  await expect(course).toBeFocused();
  const list = page.getByRole("listbox");
  await expect(list).toHaveCount(0);
  await required.nth(1).focus();
  // Enter, Space and Alt+Down open it, as they open any select
  // (docs/ACCESSIBILITY.md, "Focus").
  for (const key of ["Enter", "Space", "Alt+ArrowDown"]) {
    await page.keyboard.press(key);
    await expect(list, key).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(list, key).toHaveCount(0);
    await expect(required.nth(1), key).toBeFocused();
  }
});

test("the menu's Theme row is a row to Up and Down, and a radio group to Left and Right", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 7: Left and Right did nothing, Down walked System, Light
  // and Dark as rows, and the fill left the menu while a segment had focus.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule?demo=1");
  const trigger = page.getByRole("button", { name: "More" });
  await expect(trigger).toBeVisible({ timeout: LOAD });
  await trigger.click();
  const menu = page.getByRole("menu");
  const row = menu.locator("[data-menu-segments]");
  const segment = (name: string) =>
    row.getByRole("menuitemradio", { name, exact: true });
  await expect(row).toBeVisible();
  const items = menu.locator("[role^=menuitem]");
  const names = await items.evaluateAll((els) =>
    els.map((el) => ({
      text: el.textContent?.trim() ?? "",
      inRow: el.closest("[data-menu-segments]") !== null,
    })),
  );
  const first = names.findIndex((n) => n.inRow);
  const above = names[first - 1]?.text;
  const below = names.find((n, i) => i > first && !n.inRow)?.text;
  if (!above || !below) throw new Error("the Theme row has no rows around it");

  /** The menu's fill: shown, and over the Theme row. */
  const fillOnRow = () =>
    row.evaluate((el) => {
      const group = el.closest("[data-glide]");
      const fill = group?.querySelector<HTMLElement>(
        ":scope > [data-glide-fill]",
      );
      if (fill?.dataset.shown !== "true") return "hidden";
      const a = fill.getBoundingClientRect();
      const b = el.getBoundingClientRect();
      return Math.abs(a.top - b.top) <= 1 && Math.abs(a.height - b.height) <= 1
        ? "on the row"
        : `at ${Math.round(a.top)}, the row at ${Math.round(b.top)}`;
    });

  await menu.getByRole("menuitem", { name: above }).focus();
  await page.keyboard.press("ArrowDown");
  // Into the row, on the chosen segment.
  await expect(segment("System")).toBeFocused();
  await expect.poll(fillOnRow).toBe("on the row");
  // Sideways picks, like a radio group, and the fill stays on the row.
  await page.keyboard.press("ArrowRight");
  await expect(segment("Light")).toBeFocused();
  await expect(segment("Light")).toHaveAttribute("aria-checked", "true");
  await expect.poll(fillOnRow).toBe("on the row");
  await page.keyboard.press("ArrowLeft");
  await expect(segment("System")).toBeFocused();
  await expect(segment("System")).toHaveAttribute("aria-checked", "true");
  // Down leaves the row for the item below, past the other segments.
  await page.keyboard.press("ArrowDown");
  await expect(menu.getByRole("menuitem", { name: below })).toBeFocused();
  // And Up comes back to the chosen segment.
  await page.keyboard.press("ArrowUp");
  await expect(segment("System")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  const link = menu.getByRole("menuitem", { name: above });
  await expect(link).toBeFocused();
  // It's a link, and like every item in a menu the fill alone marks it: no
  // ring, which a list's links do draw (docs/RULES.md §8).
  expect(await link.evaluate((el) => el.matches("a:focus-visible"))).toBe(true);
  await expect(link).toHaveCSS("outline-style", "none");
  await expect(link).toHaveCSS("box-shadow", "none");
});

// Generate's suggestions: what Enter adds is marked by the list's fill
// alone, so the two are never on different rows, wherever the pointer goes.
test("the fill is always on the suggestion Enter adds", async ({ page }) => {
  await page.goto("/schedule/generate?demo=1");
  const field = page.getByRole("combobox").first();
  const list = page.getByRole("listbox", { name: "Suggested courses" });
  const options = list.getByRole("option");
  const picked = () => list.locator("[aria-selected=true]");
  const offer = async () => {
    await field.fill("CMSC3");
    await expect(options.nth(2)).toBeVisible({ timeout: LOAD });
  };
  /** The fill is shown, and over the option that's picked: which one. */
  const marked = () =>
    list.evaluate((el) => {
      const fill = el.querySelector<HTMLElement>("[data-glide-fill]");
      const at = [...el.querySelectorAll("[role=option]")].findIndex(
        (o) => o.getAttribute("aria-selected") === "true",
      );
      const row = el.querySelectorAll("[role=option]")[at];
      if (!fill || !row || fill.dataset.shown !== "true") return "unmarked";
      const apart =
        fill.getBoundingClientRect().top - row.getBoundingClientRect().top;
      return Math.abs(apart) <= 1 ? at : `${at}, marked ${apart}px off`;
    });
  const point = async (i: number, dx = 0) => {
    const box = await options.nth(i).boundingBox();
    if (!box) throw new Error("not drawn");
    await page.mouse.move(box.x + 40 + dx, box.y + box.height / 2);
  };
  const added = async () => {
    const code = await picked().locator(".ident").innerText();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: `Remove ${code}`, exact: true }),
    ).toBeVisible();
  };

  await offer();
  await expect.poll(marked).toBe(0);
  // In, and out again: the row it was on stays picked, and marked.
  await point(2);
  await expect.poll(marked).toBe(2);
  await page.mouse.move(2, 300);
  await expect.poll(marked).toBe(2);
  await added();

  // An arrow moves it on; the pointer, moving where it was, takes it back.
  await offer();
  await point(1);
  await expect.poll(marked).toBe(1);
  await page.keyboard.press("ArrowDown");
  await expect.poll(marked).toBe(2);
  await point(1, 3);
  await expect.poll(marked).toBe(1);
  await added();
});
