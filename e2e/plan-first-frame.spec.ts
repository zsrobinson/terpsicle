import { expect, test } from "@playwright/test";

// Plan's Progress draws its figures and GenEd pips where they'll stay, from
// the first frame (docs/RULES.md, L2). Review round 20: on /plan, Earned's
// "0 cr" took the place of a 28px bar at 22px, and four GenEd rows' pips
// jumped 68px right at 0.81s, as a "Find" column that stood beside every
// category while the plan's courses loaded went away.

test("Progress's credits and pips paint where they stay", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");

  // Every frame's figures and pips, from the first, on a fresh load.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { frames: string[] }).frames = seen;
    const tick = () => {
      const credits = [
        ...document.querySelectorAll(
          '[aria-label="Credits by kind"] [data-glide-item] > .tnum',
        ),
      ].map((el) => {
        const r = el.getBoundingClientRect();
        return `${Math.round(r.left)}+${Math.round(r.width)}`;
      });
      const pips = [
        ...document.querySelectorAll('section[aria-label="GenEds"] li'),
      ].map((li) => {
        const pip = li.querySelector(".size-2");
        return pip ? Math.round(pip.getBoundingClientRect().left) : -1;
      });
      if (credits.length > 0 || pips.length > 0)
        seen.push(`credits ${credits.join(" ")} | pips ${pips.join(" ")}`);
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
