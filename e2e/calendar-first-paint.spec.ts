import { expect, type Page, test } from "@playwright/test";

// Review r9 (docs/RULES.md, R-A): Schedule's grid painted at y96 and dropped
// to y132 500-800ms later on every load, even with an empty schedule: the
// loading week held no room for the canvas's hint, the loaded one did. Then
// a hint with a button (38px) outgrew the 34px room held for one line and
// moved it 4px more. The grid's top, every frame from the first, with the
// CPU four times slower: it paints in place and never moves.

const RECORD = `(() => {
  const tops = [];
  window.__gridTops = tops;
  const tick = () => {
    const grid = document.querySelector("[data-hour-height]");
    if (grid) {
      const top = Math.round(grid.getBoundingClientRect().top);
      if (tops[tops.length - 1] !== top) tops.push(top);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

async function tops(page: Page) {
  return (await page.evaluate("window.__gridTops")) as number[];
}

/** Waits until the week has settled: its hint (if any) is in, then a beat. */
async function settle(page: Page, filled: boolean) {
  const week = page.getByRole("region", { name: "Week calendar" });
  if (filled)
    await expect(week.locator("[data-canvas-hint]")).toBeVisible({
      timeout: 30_000,
    });
  else
    await expect(week.locator("[data-hour-height]")).toBeVisible({
      timeout: 30_000,
    });
  await page.waitForTimeout(1500);
}

for (const filled of [false, true])
  test(`the week's grid paints in place: ${filled ? "a filled" : "an empty"} schedule, first visit and reload`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the week's grid on a desktop");
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(RECORD);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await page.goto(filled ? "/schedule/courses?demo=1" : "/schedule");
    await settle(page, filled);
    expect(await tops(page), "first visit").toHaveLength(1);
    await page.reload();
    await settle(page, filled);
    expect(await tops(page), "reload").toHaveLength(1);
  });
