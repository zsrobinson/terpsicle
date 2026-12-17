import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "../sidebar";

// A row's hover is the list's gliding fill at the row's corner, inset in
// the panel (docs/RULES.md, R2 and M1), never a square band from edge to
// edge (review round 7: Travel's "Typical pace… Change" row and Register's
// "Copy all…" and "Add to your calendar" rows). This hovers every row-like
// control in each of the scheduler's sidebar tabs and lists any fill the
// hover paints that is square and as wide as the panel.

test.use({ viewport: { width: 1280, height: 800 } });

const ACTIVE = "#sidebar-panel > [data-layer][data-active]";

/** The row-like controls in the open tab: as wide as most of the panel. */
function rowControls(page: Page) {
  return page.evaluate((active) => {
    const layer = document.querySelector<HTMLElement>(active);
    if (!layer) return [];
    const panel = layer.getBoundingClientRect();
    const out: { x: number; y: number; name: string }[] = [];
    for (const el of layer.querySelectorAll<HTMLElement>(
      "button, a[href], [role=option], [data-glide-item]",
    )) {
      const r = el.getBoundingClientRect();
      if (r.width < panel.width * 0.7 || r.height < 16) continue;
      if (r.top < panel.top || r.bottom > Math.min(panel.bottom, innerHeight))
        continue;
      if (!el.checkVisibility({ visibilityProperty: true })) continue;
      out.push({
        x: r.left + r.width / 2,
        y: r.top + r.height / 2,
        name: (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 40),
      });
    }
    return out;
  }, ACTIVE);
}

/** Every element's own background in the open tab, by its index. */
function fills(page: Page) {
  return page.evaluate((active) => {
    const layer = document.querySelector<HTMLElement>(active);
    if (!layer) return [];
    return [layer, ...layer.querySelectorAll<HTMLElement>("*")].map(
      (el) => getComputedStyle(el).backgroundColor,
    );
  }, ACTIVE);
}

/** Fills that changed since `before`, square and as wide as the panel. */
function squareBands(page: Page, before: string[]) {
  return page.evaluate(
    ({ active, before }) => {
      const layer = document.querySelector<HTMLElement>(active);
      if (!layer) return [];
      const panel = layer.getBoundingClientRect();
      const out: string[] = [];
      [layer, ...layer.querySelectorAll<HTMLElement>("*")].forEach((el, i) => {
        const style = getComputedStyle(el);
        const bg = style.backgroundColor;
        if (
          bg === before[i] ||
          /rgba\(.*, 0\)$/.test(bg) ||
          bg === "transparent"
        )
          return;
        const r = el.getBoundingClientRect();
        const square = Number.parseFloat(style.borderTopLeftRadius) === 0;
        if (square && r.width >= panel.width - 2)
          out.push(
            `${el.tagName} ${Math.round(r.left)}–${Math.round(r.right)} ${bg}`,
          );
      });
      return out;
    },
    { active: ACTIVE, before },
  );
}

test("no row in the sidebar hovers as a square band across the panel", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar at 1280");
  // It hovers every row in seven tabs, one at a time: ~31s on a quiet
  // machine, more on a busy CI runner, past the default 30s.
  test.setTimeout(120_000);
  await page.goto("/schedule?demo=1");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  const found: string[] = [];
  for (const tab of [
    "Courses",
    "Search",
    "Problems",
    "Travel",
    "Blocks",
    "Register",
    "Generate",
  ]) {
    await openScheduleTool(page, false, tab);
    await expect(page.locator("[data-slot=row-skeleton]")).toHaveCount(0, {
      timeout: 20_000,
    });
    if (tab === "Search") {
      await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
      await expect(page.locator("[data-course-result]").nth(3)).toBeVisible();
    }
    const controls = await rowControls(page);
    for (const control of controls) {
      // Off everything first, so the hover is this row's alone.
      await page.mouse.move(2, 790);
      await page.waitForTimeout(150);
      const before = await fills(page);
      await page.mouse.move(control.x, control.y);
      // Past a hover's colour transition (--dur-quick).
      await page.waitForTimeout(250);
      for (const band of await squareBands(page, before))
        found.push(`${tab}: "${control.name}": ${band}`);
    }
    expect(controls.length, `${tab} has rows to hover`).toBeGreaterThan(0);
  }
  expect(found).toEqual([]);
});
