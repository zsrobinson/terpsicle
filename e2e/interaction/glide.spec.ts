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
