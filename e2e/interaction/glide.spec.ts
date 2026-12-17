import { expect, type Page, test } from "@playwright/test";

// The gliding hover fill clears within one frame of the pointer leaving its
// list, on every surface that has one (docs/RULES.md, R-B): a 1-jump leave
// and a 24-step one, from each visible glide group's first item. The fill
// once stuck on the top bar's tabs until a reload.

/** The visible glide groups' boxes and first items' centres. */
function groups(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-glide]")]
      .filter((g) => g.checkVisibility() && g.offsetHeight > 0)
      .map((g, index) => {
        g.dataset.glideTest = String(index);
        const item = g.querySelector<HTMLElement>(
          "button:not(:disabled), a[href], [data-glide-item]",
        );
        const box = g.getBoundingClientRect();
        const r = item?.getBoundingClientRect();
        return r && r.width > 0
          ? {
              index,
              x: r.left + r.width / 2,
              y: r.top + r.height / 2,
              box: { left: box.left, top: box.top, bottom: box.bottom },
            }
          : null;
      })
      .filter((g) => g !== null),
  );
}

/** The fill's `data-shown` one animation frame from now. */
function shownNextFrame(page: Page, index: number) {
  return page.evaluate(
    (i) =>
      new Promise<string | undefined>((done) =>
        requestAnimationFrame(() =>
          done(
            document.querySelector<HTMLElement>(
              `[data-glide-test="${i}"] > [data-glide-fill]`,
            )?.dataset.shown,
          ),
        ),
      ),
    index,
  );
}

for (const path of ["/schedule?demo=1", "/plan", "/settings"])
  test(`every hover fill on ${path} clears the frame the pointer leaves`, {
    tag: "@critical",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    await expect(page.locator("[data-glide]").first()).toBeAttached({
      timeout: 20_000,
    });
    await page.waitForTimeout(500);
    const found = await groups(page);
    expect(found.length, "lists with a gliding fill").toBeGreaterThan(0);
    const stuck: string[] = [];
    for (const group of found)
      for (const steps of [1, 24]) {
        await page.mouse.move(group.x, group.y);
        await page.waitForTimeout(150);
        // Out above the list, clear of it: the page's corner.
        await page.mouse.move(2, 2, { steps });
        const shown = await shownNextFrame(page, group.index);
        if (shown === "true")
          stuck.push(
            `group ${group.index} at y ${Math.round(group.box.top)}, ${steps}-step leave`,
          );
      }
    expect(stuck).toEqual([]);
  });

test("the bar's start is one list: the fill slides across it, never fading between its parts", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 7: the fill faded out between the term and the plan tabs
  // (two lists 25px apart), and the wordmark had none (docs/RULES.md, M1).
  // Where the product tabs show, the wordmark a link of its own (review
  // round 20: the tabs come back last, past 1700px on the demo's bar).
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule?demo=1");
  const start = page.locator('[data-slot="app-bar"]');
  const plans = start.getByRole("navigation", { name: "Schedules" });
  await expect(plans.locator("li")).toHaveCount(2, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  const centre = async (locator: ReturnType<typeof page.locator>) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error("not drawn");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const home = await centre(start.getByRole("link", { name: "Terpsicle" }));
  const newPlan = await centre(
    plans.getByRole("button", { name: "New schedule" }),
  );
  // Whether a fill shows anywhere before the bar's status (one list or
  // several: the bar once had four).
  const fillShown = () =>
    start.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>("[data-glide-fill]")].some(
        (fill) =>
          !fill.closest("[data-bar-end]") && fill.dataset.shown === "true",
      )
        ? "true"
        : "false",
    );

  // From the wordmark to New schedule, a step at a time: it never hides.
  await page.mouse.move(home.x, home.y);
  await expect.poll(fillShown).toBe("true");
  const steps = 80;
  const hidden: number[] = [];
  for (let i = 1; i <= steps; i++) {
    const x = home.x + ((newPlan.x - home.x) * i) / steps;
    await page.mouse.move(x, home.y);
    if ((await fillShown()) !== "true") hidden.push(Math.round(x));
  }
  expect(hidden, "x where the fill hid").toEqual([]);

  // Between neighbours across a divider, it lands within 1px under 120ms.
  const term = start.locator("[data-term-slot] button").first();
  const pairs = [
    [start.locator("[data-product-tab=todo]"), term],
    [term, plans.locator("li:not([data-state=current])").first()],
  ] as const;
  for (const [from, to] of pairs) {
    const a = await centre(from);
    const b = await centre(to);
    await page.mouse.move(a.x, a.y);
    await page.waitForTimeout(300);
    const target = await to.evaluate((el) => {
      let item: Element = el;
      for (
        let up = el.parentElement?.closest("[data-glide-item]");
        up?.closest('[data-slot="app-bar"]');
        up = up.parentElement?.closest("[data-glide-item]")
      )
        item = up;
      return item.getBoundingClientRect().left;
    });
    await to.evaluate((el, left) => {
      // The fill of the list the neighbour is in.
      const fill = el
        .closest("[data-glide]")
        ?.querySelector<HTMLElement>(":scope > [data-glide-fill]");
      const w = window as unknown as { landed?: number; moved?: number };
      w.landed = undefined;
      w.moved = undefined;
      document.addEventListener(
        "pointermove",
        () => {
          w.moved = performance.now();
        },
        { once: true, capture: true },
      );
      const frame = () => {
        const at = fill?.getBoundingClientRect().left ?? -1;
        if (w.moved !== undefined && Math.abs(at - left) <= 1) {
          w.landed = performance.now() - w.moved;
          return;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }, target);
    await page.mouse.move(b.x, b.y);
    await expect
      .poll(() =>
        page.evaluate(
          () => (window as unknown as { landed?: number }).landed ?? null,
        ),
      )
      .not.toBeNull();
    const landed = await page.evaluate(
      () => (window as unknown as { landed?: number }).landed ?? 0,
    );
    expect(landed, "ms to land on the neighbour").toBeLessThan(120);
    expect(await fillShown()).toBe("true");
  }
});
