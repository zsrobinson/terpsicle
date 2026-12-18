import { expect, test } from "@playwright/test";

// Review r11 (docs/RULES.md, L2): every Schedule load showed the Courses
// tab's generic placeholder, rows at y96 46px apart, for ~200ms before the
// courses landed at y124 108px apart. The placeholder is the shape of what
// loads: the header's line, then rows of a course's height, from the same y.
// Every frame's rows, from the first. A course with a problem is a line
// taller, which nothing knows until the courses are read.

const RECORD = `(() => {
  const seen = { placeholder: [], loaded: [] };
  window.__rows = seen;
  const box = (el) => {
    const r = el.getBoundingClientRect();
    return Math.round(r.y) + ":" + Math.round(r.height);
  };
  const tick = () => {
    const held = [...document.querySelectorAll("[data-courses-skeleton=row]")];
    const rows = [...document.querySelectorAll('ul[aria-label^="Courses in"] > li')];
    if (held.length > 0) seen.placeholder.push(held.map(box).join(","));
    if (rows.length > 0 && seen.loaded.length < 60)
      seen.loaded.push(rows.map(box).join(","));
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;

test("the Courses tab's placeholder has its rows where the courses land", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the sidebar's panel, at 1280");
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  // A saved schedule, opened again as a returning visit opens it.
  await page.goto("/schedule/courses?demo=1");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  await page.addInitScript(RECORD);
  // Four times slower, so the placeholder is up for frames enough to see.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await page.goto("/schedule/courses");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(500);
  const { placeholder, loaded } = (await page.evaluate("window.__rows")) as {
    placeholder: string[];
    loaded: string[];
  };
  expect(placeholder.length, "the placeholder showed").toBeGreaterThan(0);
  const rows = (loaded.at(-1) ?? "").split(",");
  // A course with no problem: the placeholder's shape.
  const plain = await page
    .getByTestId("course-row-ECON200")
    .locator("xpath=ancestor::li[1]")
    .evaluate((row) => Math.round(row.getBoundingClientRect().height));
  for (const frame of new Set(placeholder)) {
    const held = frame.split(",").map((row) => row.split(":").map(Number));
    // Three before the schedule is read, then one for each of its courses
    // while their problems are worked out.
    expect([3, rows.length]).toContain(held.length);
    // The first lands where the first course does, and each is a course's
    // height (within its hairline).
    expect(`${held[0]?.[0]}`, `placeholder ${frame}`).toBe(
      rows[0]?.split(":")[0],
    );
    for (const [, height] of held)
      expect(
        Math.abs((height ?? 0) - plain),
        `placeholder ${frame}; a course ${plain}`,
      ).toBeLessThanOrEqual(1);
  }
});
