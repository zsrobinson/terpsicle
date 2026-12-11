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

// Review r10 (docs/RULES.md, L2): a course opened from its address
// (/schedule/course/ENGL101) drew the week at 85px an hour, then its
// sections came in with their department, ran to 8pm, and every hour
// shrank to 64px: the hour lines moved 7-30px at 1.5s. The hours fit the
// plan's own classes; a section past them makes the grid longer, not the
// hours shorter. Every frame's hour height and the first lines' y.
const HOURS = `(() => {
  const seen = [];
  window.__hours = seen;
  const tick = () => {
    const grid = document.querySelector("[data-hour-height]");
    if (grid) {
      const lines = [...grid.querySelectorAll(".border-t")]
        .slice(0, 4)
        .map((l) => Math.round(l.getBoundingClientRect().top));
      const key = grid.getAttribute("data-hour-height") + " " + lines.join(",");
      if (seen[seen.length - 1] !== key) seen.push(key);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

for (const course of ["ENGL101", "ECON200"])
  test(`the hour lines hold still as ${course}'s sections come in`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the week's grid on a desktop");
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(HOURS);
    await page.goto(`/schedule/course/${course}?demo=1`);
    const week = page.getByRole("region", { name: "Week calendar" });
    // Its sections are on the week.
    await expect(week.getByText(new RegExp(`^${course}`)).first()).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(1500);
    const seen = (await page.evaluate("window.__hours")) as string[];
    expect(seen, seen.join(" | ")).toHaveLength(1);
  });
