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

// Review r11 (docs/RULES.md, L2): at 1280 every Schedule load painted 9am
// at y200 and 12pm at y422, then ~0.5s later 192 and 393: the loading week
// drew 8am–5pm at its own hour height, and the plan's fitted hours came in
// with the catalog. The first frame takes the plan's hours. 9am's and
// 12pm's y, every frame, on Courses, a course's details and Problems, first
// visit and reload.
const HOUR_YS = `(() => {
  const seen = [];
  window.__hourYs = seen;
  const tick = () => {
    const grid = document.querySelector("[data-hour-height]");
    if (grid) {
      const y = (label) => {
        const span = [...grid.querySelectorAll("span")].find(
          (s) => s.textContent === label,
        );
        return span ? Math.round(span.getBoundingClientRect().top) : "-";
      };
      const key = y("9am") + "/" + y("12pm");
      if (seen[seen.length - 1] !== key) seen.push(key);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

for (const [name, path] of [
  ["Courses", "/schedule/courses"],
  ["a course's details", "/schedule/course/MATH240"],
  ["Problems", "/schedule/problems"],
] as const)
  test(`the hour lines paint where they stay: ${name}, opened and reloaded`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the week's grid on a desktop");
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const week = page.getByRole("region", { name: "Week calendar" });
    // The demo's Schedule A with ECON200 in 0201, Monday 4–5:15pm: its
    // hours run 8am–6pm, not the loading week's 8–5.
    await page.goto("/schedule/course/ECON200?demo=1");
    await page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("button", { name: /^Switch to 0201/ })
      .click();
    await expect(week.getByText(/^ECON200/).first()).toBeVisible();
    await expect(week.locator("[data-hour-height]")).toContainText("5pm");
    await page.waitForTimeout(800);
    await page.addInitScript(HOUR_YS);
    for (const visit of ["opened", "reloaded"]) {
      if (visit === "opened") await page.goto(path);
      else await page.reload();
      await expect(week.locator("button[data-course]").first()).toBeVisible({
        timeout: 30_000,
      });
      await page.waitForTimeout(1500);
      const seen = (await page.evaluate("window.__hourYs")) as string[];
      expect(seen, `${visit}: ${seen.join(" | ")}`).toHaveLength(1);
    }
  });
