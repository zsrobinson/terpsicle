import { expect, type Page, test } from "@playwright/test";

// The family bar holds still under the pointer and fits at every width
// (review round 3, items 9–11): a product's name opens over the tabs after
// it instead of pushing them, so a pointer aimed at Todo never lands on
// Chat; the scheduler's bar has nothing overlapping or cut off from a
// phone's width to a desktop's; and the sidebar's resize handle is all
// handle, on top of what's beside it.

let errors: string[] = [];

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop's bar, sized by hand below");
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');

/** Every product tab's link box, by product. */
const tabRects = (page: Page) =>
  page.evaluate(() =>
    Object.fromEntries(
      [...document.querySelectorAll<HTMLElement>("[data-product-tab]")].map(
        (el) => {
          const r = el.getBoundingClientRect();
          return [
            el.dataset.productTab ?? "",
            { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
          ];
        },
      ),
    ),
  );

test("the product tabs never move under a pointer sweeping across them", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const tabs = bar(page).getByRole("navigation", { name: "Products" });
  await expect(tabs.getByRole("link")).toHaveCount(5);
  // Off the bar, so every tab is at rest.
  await page.mouse.move(700, 600);
  await expect
    .poll(async () =>
      Object.values(await tabRects(page)).every((r) => r.right > r.left),
    )
    .toBe(true);
  const before = await tabRects(page);
  const ids = Object.keys(before);
  const first = before[ids[0] ?? ""];
  const last = before[ids[ids.length - 1] ?? ""];
  if (!first || !last) throw new Error("no product tabs");
  const y = (first.top + first.bottom) / 2;

  // The tab the pointer is on, by where the tabs were at rest; in the gap
  // between two, the one it was last on.
  let on: string | null = null;
  for (let x = first.left - 4; x <= last.right + 6; x += 6) {
    await page.mouse.move(x, y);
    const at = ids.find((id) => {
      const r = before[id];
      return r !== undefined && x >= r.left && x < r.right;
    });
    if (at) on = at;
    // What's under the pointer is the tab that was there at rest.
    const hit = await page.evaluate(
      ([px, py]) =>
        document
          .elementFromPoint(px, py)
          ?.closest<HTMLElement>("[data-product-tab]")?.dataset.productTab ??
        null,
      [x, y] as const,
    );
    expect(hit, `under the pointer at x=${x}`).toBe(at ?? null);
    // Every other tab is where it was (a name that just closed may take a
    // moment to fold back, but never moves its tab).
    await expect
      .poll(
        async () => {
          const now = await tabRects(page);
          return ids
            .filter((id) => id !== on)
            .filter(
              (id) => JSON.stringify(now[id]) !== JSON.stringify(before[id]),
            );
        },
        { message: `tabs that moved with the pointer at x=${x}` },
      )
      .toEqual([]);
  }
});

/**
 * Pairs of the bar's visible controls that overlap, and controls that run
 * past the bar's box, a pixel's give either way.
 */
function barFaults(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-slot="app-bar"]');
    if (!header) return ["no bar"];
    const box = header.getBoundingClientRect();
    const SELECTOR =
      "a[href], button, input, select, [role=button], [role=tab], [tabindex]:not([tabindex='-1'])";
    const controls = [...header.querySelectorAll<HTMLElement>(SELECTOR)]
      // A control inside another is the outer one's.
      .filter((el) => !el.parentElement?.closest(SELECTOR))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          el.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          })
        );
      });
    const name = (el: HTMLElement) =>
      (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 30);
    const faults: string[] = [];
    const rects = controls.map((el) => el.getBoundingClientRect());
    controls.forEach((el, i) => {
      const r = rects[i];
      if (!r) return;
      const at = `${Math.round(r.left)}–${Math.round(r.right)} × ${Math.round(r.top)}–${Math.round(r.bottom)}`;
      if (
        r.left < box.left - 1 ||
        r.right > box.right + 1 ||
        r.top < box.top - 1 ||
        r.bottom > box.bottom + 1
      )
        faults.push(`"${name(el)}" (${at}) runs past the bar`);
      for (let j = i + 1; j < controls.length; j++) {
        const o = rects[j];
        const other = controls[j];
        if (!o || !other) continue;
        const w = Math.min(r.right, o.right) - Math.max(r.left, o.left);
        const h = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
        if (w > 1 && h > 1)
          faults.push(
            `"${name(el)}" (${at}) and "${name(other)}" overlap by ${Math.round(w)}px`,
          );
      }
    });
    return faults;
  });
}

test("the scheduler's bar has nothing overlapping or cut off, phone to desktop", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(120_000);
  for (const width of [320, 768, 1024, 1440])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/schedule?demo=1");
      // The plan is in: the phone's menu or the tab names it.
      await expect(
        bar(page)
          .getByRole("button", { name: /Plan A/ })
          .filter({ visible: true })
          .first(),
      ).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(width / 2, 600);
      expect(await barFaults(page), `${width}px, ${colorScheme}`).toEqual([]);
    }
});

test("the sidebar's resize handle is all handle, on top of the calendar", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  await expect(handle).toBeVisible();
  const misses = await handle.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const out: string[] = [];
    for (let x = Math.floor(r.left); x < Math.ceil(r.right); x++)
      for (const y of [r.top + 100, (r.top + r.bottom) / 2, r.bottom - 20]) {
        const hit = document.elementFromPoint(x + 0.5, y);
        const cursor = hit ? getComputedStyle(hit).cursor : "none";
        if (!hit || !el.contains(hit) || cursor !== "col-resize")
          out.push(`x=${x} y=${Math.round(y)}: ${hit?.tagName} (${cursor})`);
      }
    return out;
  });
  expect(misses).toEqual([]);

  // A drag from its rightmost pixel, beside the sidebar's line, resizes and
  // selects nothing.
  const box = await handle.boundingBox();
  if (!box) throw new Error("no resize handle");
  const before = Number(await handle.getAttribute("aria-valuenow"));
  const x = box.x + box.width - 0.5;
  await page.mouse.move(x, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(x + 40, box.y + 300, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", String(before + 40));
  expect(await page.evaluate(() => String(getSelection()))).toBe("");
});
