import { expect, test } from "@playwright/test";

// docs/RULES.md, L2: Problems' Walks come in under its problems, and a
// tight walk is a problem too, worked out from the campus's routes. Until
// those are in, the panel keeps its one placeholder, so neither list lands
// first and is pushed down by the other.

test("Problems' walks land where they stay, with the problems over them", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the sidebar's panel, at 1280");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { __walkYs: number[] }).__walkYs = seen;
    const tick = () => {
      const walks = document.querySelector("section[aria-label=Walks]");
      if (walks) {
        const y = Math.round(walks.getBoundingClientRect().top);
        if (seen.at(-1) !== y) seen.push(y);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto("/schedule/problems?demo=1");
  const walks = page.getByRole("region", { name: "Walks" });
  await expect(walks.locator("li").first()).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("button", {
      name: "Tight connection from STAT400 to CMSC351",
    }),
  ).toBeVisible();
  await page.waitForTimeout(800);
  const ys = await page.evaluate(
    () => (window as unknown as { __walkYs: number[] }).__walkYs,
  );
  expect(ys, ys.join(" | ")).toHaveLength(1);
});
