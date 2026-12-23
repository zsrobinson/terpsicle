import { expect, test } from "@playwright/test";

// A phone on a slow line (review round 6, ~1.6 Mbps): from the first frame
// the page draws its loading state, never a blank canvas, and the bar never
// says "No problems" of a plan it hasn't checked yet.

// A wider window's first frame is the bar over an empty sheet, by design
// (RoutePending in src/features/site/route-states.tsx).
test.skip(({ isMobile }) => !isMobile, "a phone's first load");

test("a slow phone's first load shows the calendar's skeleton and never a false all-clear", {
  tag: "@phone",
}, async ({ page, browserName, context }) => {
  test.skip(browserName !== "chromium", "network throttling is Chromium's");
  // A cold dev server sends hundreds of modules: slow, on a busy runner.
  test.setTimeout(150_000);
  const cdp = await context.newCDPSession(page);
  // A slow phone on a slow line: the dev server sends its modules one by
  // one, so a little latency on each and a slower CPU stand in for its
  // bandwidth (150ms on each module took CI past a minute).
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 40,
    downloadThroughput: -1,
    uploadThroughput: -1,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 2 });
  // Every frame from the start: what the bar's problems button and the
  // canvas show.
  await page.addInitScript(`
    window.__frames = [];
    const look = () => {
      const bar = document.querySelector('[data-slot="app-bar"]');
      if (bar) {
        const allClear = [...bar.querySelectorAll("button[aria-label]")]
          .some((b) => b.getAttribute("aria-label") === "No problems" && b.offsetWidth > 0);
        // The route's loading frame or the calendar: its skeleton, or the week.
        const drawn = [...document.querySelectorAll("[data-week-skeleton], [data-calendar-scroll]")]
          .some((el) => el.getBoundingClientRect().height > 0);
        window.__frames.push({ allClear, drawn, t: Math.round(performance.now()) });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  `);
  // The demo's term is being planned: its calendar opens on the week.
  await page.clock.setFixedTime(new Date("2026-12-21T17:00:00Z"));
  await page.goto("/schedule?demo=1");
  await expect(
    page
      .getByRole("region", { name: "Week calendar" })
      .getByRole("button", { name: /^CMSC351/ })
      .first(),
  ).toBeVisible({ timeout: 120_000 });
  const frames = (await page.evaluate("window.__frames")) as {
    allClear: boolean;
    drawn: boolean;
    t: number;
  }[];
  expect(frames.length).toBeGreaterThan(0);
  // The demo plan has problems: "No problems" never shows on the way.
  expect(frames.filter((f) => f.allClear).map((f) => f.t)).toEqual([]);
  // Once the bar is drawn, the week is too: its skeleton, then its days.
  expect(frames.filter((f) => !f.drawn).map((f) => f.t)).toEqual([]);
});
