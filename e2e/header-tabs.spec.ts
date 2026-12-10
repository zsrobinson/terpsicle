import { expect, type Page, test } from "@playwright/test";

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = 20_000;

// The family bar's tabs make room for the name you open, and never move a
// tab out from under the pointer (review rounds 3 and 4): a name opens to
// the right and the tabs after it slide out of its way, so nothing overlaps,
// the one hover fill grows with the name, and the term after the tabs is
// pushed, never covered. The scheduler's bar has nothing overlapping or cut
// off from a phone's width to a desktop's, and names the plan and its term
// in full; the sidebar's resize handle sits on its line; and the sidebar's
// header rule lines up with the calendar's.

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

/** The tabs, the glide fill and the term's slot, as boxes, in one read. */
const tabState = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element | null) => {
      const r = el?.getBoundingClientRect();
      return r ? { left: r.left, right: r.right, width: r.width } : null;
    };
    const fill = document.querySelector<HTMLElement>(
      '[data-slot="app-bar"] [data-glide-fill]',
    );
    return {
      tabs: [...document.querySelectorAll<HTMLElement>("[data-product-tab]")]
        .filter((el) => el.getBoundingClientRect().width > 0)
        .map((el) => ({ id: el.dataset.productTab ?? "", ...box(el) })),
      fill: fill?.dataset.shown === "true" ? box(fill) : null,
      term: box(
        document.querySelector('[data-slot="app-bar"] [data-term-slot]'),
      ),
    };
  });

type TabState = Awaited<ReturnType<typeof tabState>>;

/** Tabs that overlap each other or the term's slot, a half pixel's give. */
function overlaps({ tabs, term }: TabState): string[] {
  const out: string[] = [];
  const cross = (a: { left?: number; right?: number }, b: typeof a) =>
    Math.min(a.right ?? 0, b.right ?? 0) - Math.max(a.left ?? 0, b.left ?? 0);
  tabs.forEach((tab, i) => {
    for (const other of tabs.slice(i + 1))
      if (cross(tab, other) > 0.5) out.push(`${tab.id} over ${other.id}`);
    if (term && cross(tab, term) > 0.5) out.push(`${tab.id} over the term`);
  });
  return out;
}

test("a tab's name makes room as it opens, under a pointer that stays on it", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const tabs = bar(page).getByRole("navigation", { name: "Products" });
  await expect(tabs.getByRole("link")).toHaveCount(5);
  await expect(bar(page).locator("[data-term-slot]")).toBeVisible();
  // Off the bar, so every tab is at rest.
  await page.mouse.move(700, 600);
  const rest = await tabState(page);
  const first = rest.tabs[0];
  if (!first?.left) throw new Error("no product tabs");
  const y = (await tabs.getByRole("link").first().boundingBox())?.y ?? 0;

  // Left to right across every tab, then back: wherever the pointer is,
  // the tab it moved onto stays under it as names open and close.
  const xs: number[] = [];
  for (let x = first.left - 4; x <= first.left + 520; x += 8) xs.push(x);
  for (const x of [...xs, ...xs.slice().reverse()]) {
    const before = await tabState(page);
    const on = before.tabs.find(
      (t) =>
        t.left !== undefined &&
        t.right !== undefined &&
        x >= t.left + 1 &&
        x < t.right - 1,
    );
    await page.mouse.move(x, y + 16);
    // While the names slide, and once they've settled, nothing overlaps.
    for (const wait of [40, 120]) {
      await page.waitForTimeout(wait);
      expect(overlaps(await tabState(page)), `at x=${x}`).toEqual([]);
    }
    if (!on) continue;
    const hit = () =>
      page.evaluate(
        ([px, py]) =>
          document
            .elementFromPoint(px, py)
            ?.closest<HTMLElement>("[data-product-tab]")?.dataset.productTab ??
          null,
        [x, y + 16] as const,
      );
    await expect
      .poll(hit, { message: `the tab under the pointer at x=${x}` })
      .toBe(on.id);
  }
  await page.mouse.move(700, 600);
});

test("the one hover fill grows with the name it's under", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const tabs = bar(page).getByRole("navigation", { name: "Products" });
  await expect(tabs.getByRole("link")).toHaveCount(5);
  for (const id of ["reviews", "chat", "plan", "todo"]) {
    const tab = tabs.locator(`[data-product-tab=${id}]`);
    const box = await tab.boundingBox();
    if (!box) throw new Error(`no ${id} tab`);
    await page.mouse.move(box.x + 8, box.y + box.height / 2);
    await expect(tab).toHaveAttribute("data-open", "");
    // Settled: the name is open and the fill is the tab's width.
    await expect
      .poll(
        async () => {
          const { tabs: all, fill } = await tabState(page);
          const open = all.find((t) => t.id === id);
          if (!fill || !open?.width) return "no fill";
          return Math.abs(fill.width - open.width) <= 1 && open.width > 50
            ? "matches"
            : `fill ${fill.width}px under a ${open.width}px tab`;
        },
        { message: `the fill under ${id}` },
      )
      .toBe("matches");
    // One layer: the tab draws no hover fill of its own.
    expect(
      await tab.evaluate(
        (el) =>
          [el, ...el.querySelectorAll("*")].filter((e) =>
            /(^|\s|:)bg-hover/.test(e.getAttribute("class") ?? ""),
          ).length,
      ),
    ).toBe(0);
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
  for (const width of [320, 390, 768, 1024, 1440])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/schedule?demo=1");
      // The plan is in: the phone's menu or the tab names it. A cold page
      // in CI takes longer than the default 5s to load its modules.
      await expect(
        bar(page)
          .getByRole("button", { name: /Plan A/ })
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: LOAD });
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(width / 2, 600);
      expect(await barFaults(page), `${width}px, ${colorScheme}`).toEqual([]);
      // Below 1024px one control holds the plan and its term: both read in
      // full, never "Pl…" (review round 4).
      if (width < 1024)
        for (const part of ["data-plan-name", "data-term-name"]) {
          const text = bar(page).locator(`[${part}]`).filter({ visible: true });
          await expect(text, `${part} at ${width}px`).toHaveCount(1);
          expect(
            await text.evaluate((el) => ({
              text: el.textContent,
              clipped: el.scrollWidth > el.clientWidth,
            })),
            `${part} at ${width}px, ${colorScheme}`,
          ).toMatchObject({ clipped: false });
        }
    }
});

test("the sidebar's resize handle sits on its line, all handle, over the calendar", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  await expect(handle).toBeVisible();
  const { misses, line } = await handle.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const aside = el.closest("aside")?.getBoundingClientRect();
    const out: string[] = [];
    const xs: number[] = [];
    for (let x = Math.floor(r.left); x < Math.ceil(r.right); x++) xs.push(x);
    // The sidebar's line: its last pixel.
    const line = aside ? Math.round(aside.right) - 1 : Number.NaN;
    for (const x of [...xs, line])
      for (const y of [r.top + 100, (r.top + r.bottom) / 2, r.bottom - 20]) {
        const hit = document.elementFromPoint(x + 0.5, y);
        const cursor = hit ? getComputedStyle(hit).cursor : "none";
        if (!hit || !el.contains(hit) || cursor !== "col-resize")
          out.push(`x=${x} y=${Math.round(y)}: ${hit?.tagName} (${cursor})`);
      }
    // Centred on the line: as much handle either side of it, a pixel's give.
    if (Math.abs(line + 0.5 - (r.left + r.right) / 2) > 1)
      out.push(`the handle ${r.left}–${r.right} is off the line at ${line}`);
    return { misses: out, line };
  });
  expect(misses).toEqual([]);

  // A drag from the line itself resizes and selects nothing.
  const box = await handle.boundingBox();
  if (!box) throw new Error("no resize handle");
  const before = Number(await handle.getAttribute("aria-valuenow"));
  const x = line + 0.5;
  await page.mouse.move(x, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(x + 40, box.y + 300, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", String(before + 40));
  expect(await page.evaluate(() => String(getSelection()))).toBe("");
});

test("the sidebar's header rule lines up with the calendar's, tab and detail", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  /** Where each rule's bottom is: the sidebar's header's, the day names'. */
  const rules = () =>
    page.evaluate(() => {
      const header = [
        ...document.querySelectorAll<HTMLElement>("aside [data-panel-header]"),
      ].find((el) => el.checkVisibility() && el.offsetHeight > 0);
      const days = document.querySelector<HTMLElement>(
        "[data-calendar-scroll] > [aria-hidden=true].sticky",
      );
      return {
        sidebar: header?.getBoundingClientRect().bottom ?? Number.NaN,
        calendar: days?.getBoundingClientRect().bottom ?? Number.NaN,
      };
    });
  const lined = async () => {
    const { sidebar: a, calendar: b } = await rules();
    return Math.abs(a - b) <= 1 ? "lined up" : `sidebar ${a}, calendar ${b}`;
  };
  await expect(sidebar.getByRole("heading", { name: /^Plan A/ })).toBeVisible({
    timeout: LOAD,
  });
  await expect.poll(lined, { message: "on the Courses tab" }).toBe("lined up");
  const tab = await rules();

  // A course's detail: the same rule, so nothing moves going in.
  await page.goto("/schedule/course/CMSC351?demo=1");
  await expect(sidebar.locator('[data-panel-header="drill"]')).toBeVisible();
  await expect
    .poll(lined, { message: "on a course's detail" })
    .toBe("lined up");
  expect(Math.abs((await rules()).sidebar - tab.sidebar)).toBeLessThanOrEqual(
    1,
  );
});
