import { expect, type Page, test } from "@playwright/test";

// Within one menu, every item has an icon or none does (docs/RULES.md, K5):
// each item's words start at the same x, so a menu reads as one column. This
// opens the app's menus and lists any whose labels start at two places.

test.use({ viewport: { width: 1440, height: 900 } });

/** In the open menu, the x where each item's words start, by item. */
function labelStarts(page: Page) {
  return page.evaluate(() => {
    const menu = [...document.querySelectorAll<HTMLElement>("[role=menu]")].at(
      -1,
    );
    if (!menu) return null;
    const items = [
      ...menu.querySelectorAll<HTMLElement>(
        "[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]",
      ),
    ].filter(
      // A segmented row's segments are one control, not items in the list.
      (el) => !el.closest("[data-menu-segments]") && el.offsetHeight > 0,
    );
    const firstWords = (el: HTMLElement) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (r.width > 0) return Math.round(r.left);
      }
      return null;
    };
    const out = items
      .map((el) => ({
        name: (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30),
        x: firstWords(el),
      }))
      .filter((i) => i.x !== null);
    // The menu's labels for the Theme row and group labels aren't items.
    const theme = menu.querySelector<HTMLElement>("[data-menu-segments] span");
    if (theme) out.push({ name: "Theme row", x: firstWords(theme) });
    return out;
  });
}

async function expectOneColumn(page: Page, menu: string) {
  await expect(page.getByRole("menu").last()).toBeVisible();
  const starts = await labelStarts(page);
  expect(starts, menu).not.toBeNull();
  const xs = new Set(starts?.map((s) => s.x));
  expect(
    xs.size,
    `${menu}: labels start at ${[...xs].join(", ")}: ${JSON.stringify(starts)}`,
  ).toBe(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

test("every menu in the scheduler is one column of labels", {
  tag: "@critical",
}, async ({ page }) => {
  await page.goto("/schedule?demo=1");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  const bar = page.locator('[data-slot="app-bar"]');
  for (const [name, open] of [
    ["More", () => bar.getByRole("button", { name: "More" }).click()],
    [
      "the term",
      () =>
        bar
          .getByRole("button", { name: /^Spring 2027/ })
          .first()
          .click(),
    ],
    [
      "a plan's options",
      () =>
        bar
          .getByRole("button", { name: "Plan A options" })
          .filter({ visible: true })
          .click(),
    ],
    ["New plan", () => bar.getByRole("button", { name: "New plan" }).click()],
    [
      "a course's actions",
      () => page.getByRole("button", { name: "Actions for CMSC351" }).click(),
    ],
  ] as const) {
    await open();
    await expectOneColumn(page, name);
  }
});

test("every menu in Plan is one column of labels", {
  tag: "@critical",
}, async ({ page }) => {
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  const bar = page.locator('[data-slot="app-bar"]');
  await bar
    .getByRole("button", { name: /My plan/ })
    .first()
    .click();
  await expectOneColumn(page, "My plan");
  const row = page.locator("li[data-entry-id]").first();
  await row.hover();
  await row.getByRole("button").last().click();
  await expectOneColumn(page, "a course's menu");
});
