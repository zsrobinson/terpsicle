import { expect, type Locator, test } from "@playwright/test";

// Review round 13 (docs/RULES.md, C3; the owner): selected has two looks
// only. Navigation (the product tabs, the rail, the phone's tab bar) marks
// where you are with the hover's own fill and medium words: no product's
// tint (the Schedule tab was rgb(255,225,213), the tab bar's pill each
// product's soft color) and no bar at the rail's edge. Tabs inside a page
// and segmented controls keep Rhea's raised pill (C4).

/**
 * `el`'s background beside the hover's own fill (`bg-hover-weak`) painted
 * on a probe in the same place, its words' weight, and whether a `::before`
 * draws anything (the rail's old edge bar).
 */
async function looks(el: Locator, words?: Locator) {
  return el.evaluate(
    (node, wordsNode) => {
      const probe = document.createElement("span");
      probe.className = "bg-hover-weak";
      node.parentElement?.append(probe);
      const fill = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const before = getComputedStyle(node, "::before");
      return {
        background: getComputedStyle(node).backgroundColor,
        fill,
        weight: getComputedStyle(wordsNode ?? node).fontWeight,
        edgeBar: before.content !== "none" && before.content !== "normal",
      };
    },
    words ? await words.elementHandle() : null,
  );
}

test.describe("navigation's current item: the hover's fill and medium words", () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, "the bar's product tabs and the rail, on a desktop");
  });

  for (const product of [
    { path: "/schedule/courses?demo=1", name: "Schedule" },
    { path: "/chat", name: "Chat" },
    { path: "/todo", name: "Todo" },
  ])
    test(`the product tab: ${product.name}`, async ({ page }) => {
      // Where every bar has room for its product tabs (review round 20:
      // the scheduler's demo bar brings them back last, past 1700px).
      await page.setViewportSize({ width: 1920, height: 900 });
      await page.goto(product.path);
      const tab = page
        .getByRole("banner")
        .getByRole("link", { name: product.name, exact: true })
        .first();
      await expect(tab).toHaveAttribute("aria-current", "page", {
        timeout: 20_000,
      });
      await page.mouse.move(0, 0);
      const look = await looks(tab);
      expect(look.background).toBe(look.fill);
      expect(look.weight).toBe("500");
    });

  test("the rail's open tab", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/schedule/generate?demo=1");
    const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
    const tab = rail.getByRole("button", { name: /^Generate/, pressed: true });
    await expect(tab).toBeVisible({ timeout: 20_000 });
    await page.mouse.move(0, 0);
    await page.waitForTimeout(300);
    const look = await looks(tab, tab.getByText("Generate", { exact: true }));
    expect(look).toEqual({
      background: look.fill,
      fill: look.fill,
      weight: "500",
      edgeBar: false,
    });
  });
});

test("the phone's tab bar: the hover's fill and medium words", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the tab bar, on a phone");
  await page.goto("/schedule?demo=1");
  const tab = page
    .getByRole("navigation", { name: "Tab bar" })
    .locator("a[aria-current='page']");
  await expect(tab).toBeVisible({ timeout: 20_000 });
  const pill = tab.locator("[data-tab-pill]");
  const look = await looks(pill, pill.locator("[data-tab-label]"));
  expect(look.background).toBe(look.fill);
  expect(look.weight).toBe("500");
});

for (const scheme of ["light", "dark"] as const)
  test(`a course's placed section reads apart from a hovered one, ${scheme}`, async ({
    page,
    isMobile,
  }) => {
    // Review round 20: CMSC330's placed row had the hover's fill and its
    // code at 400, like the row under the pointer: only the small check
    // told them apart. The placed code is in ink at 500, every other
    // row's muted at 400, hovered or not, as the rail's tabs (C3).
    test.skip(isMobile, "a pointer's hover, on a desktop");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/course/CMSC330?demo=1");
    const placed = page.locator("[data-section][aria-current='true']").first();
    await expect(placed).toBeVisible({ timeout: 20_000 });
    const other = page
      .locator("[data-section]:not([aria-current='true'])")
      .first();
    await other.hover();
    await page.waitForTimeout(300);
    const code = (row: Locator) =>
      row.locator("[data-section-code]").evaluate((el) => ({
        color: getComputedStyle(el).color,
        weight: getComputedStyle(el).fontWeight,
      }));
    const mine = await code(placed);
    const hovered = await code(other);
    expect(mine.weight).toBe("500");
    expect(hovered.weight).toBe("400");
    expect(mine.color).not.toBe(hovered.color);
  });
