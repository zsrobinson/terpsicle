import { expect, test } from "@playwright/test";

// Plan's Progress draws its credits and GenEd rows where they'll stay, from
// the first frame (docs/RULES.md, "Nothing moves"): a figure or a state that
// arrives with the catalog fills its place.

test("Progress's credits and GenEds paint where they stay", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/plan");
  await page.goto("/plan?demo=1");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");

  // Every frame's rows, from the first, on a fresh load.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { frames: string[] }).frames = seen;
    const tick = () => {
      const at = (selector: string) =>
        [...document.querySelectorAll(selector)]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return `${Math.round(r.right)},${Math.round(r.top)}`;
          })
          .join(" ");
      const rows = at('[aria-label="Credits by kind"] > li');
      const genEds = at('section[aria-label="GenEds"] li');
      if (rows || genEds) seen.push(`credits ${rows} | GenEds ${genEds}`);
      if (seen.length < 400) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto("/plan");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");
  await page.waitForTimeout(1500);
  const frames = await page.evaluate(
    () => (window as unknown as { frames: string[] }).frames,
  );
  expect(frames.length).toBeGreaterThan(0);
  const last = frames.at(-1);
  // Each different frame, in order: one, the last.
  const kinds = frames.filter((f, i) => i === 0 || f !== frames[i - 1]);
  expect(kinds, `${kinds.length} layouts`).toEqual([last]);
});
