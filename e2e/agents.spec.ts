import { expect, type Page, test } from "@playwright/test";

// `/agents`' sample answers settle in as you reach them, once, and what's on
// screen when the page opens stays still (docs/PRODUCT-MODEL.md §5, row 12).

/** A page the dev server may still be compiling. */
const LOAD = { timeout: 30_000 };
const ANSWER = "[data-sample-answer]";
const answers = (page: Page) => page.locator(ANSWER);
const opacity = (page: Page, i: number) =>
  answers(page)
    .nth(i)
    .evaluate((el) => getComputedStyle(el).opacity);

/** Opens the page with its script running: what's below the fold waits. */
async function open(page: Page) {
  await page.goto("/agents");
  await expect(answers(page)).toHaveCount(6, LOAD);
  await expect.poll(() => opacity(page, 5), LOAD).toBe("0");
}

test("an answer is there as soon as its place is on screen", async ({
  page,
}) => {
  await open(page);
  // Its first 8px in the window, no further.
  await answers(page)
    .nth(2)
    .evaluate((el) =>
      window.scrollBy(0, el.getBoundingClientRect().top - innerHeight + 8),
    );
  await expect.poll(() => opacity(page, 2)).toBe("1");
  expect(await opacity(page, 5)).toBe("0");
});

// Terms of use, not a sample's own link into Schedule: Schedule keeps a Back of its
// own, and the page then opens at its top.
test("Back finds the answers on screen as you left them", async ({ page }) => {
  await open(page);
  const link = page
    .getByRole("main")
    .getByRole("link", { name: "terms of use" });
  await link.first().scrollIntoViewIfNeeded();
  await expect.poll(() => opacity(page, 5)).toBe("1");
  await expect(answers(page).nth(5)).toBeInViewport();
  const left = await page.evaluate(() => window.scrollY);
  await link.first().click();
  await expect(page).toHaveURL(/\/terms$/, LOAD);
  await expect(answers(page)).toHaveCount(0, LOAD);

  // Every frame from here: an answer on screen, and whether it's all there.
  await page.evaluate((selector) => {
    const seen = { frames: 0, unsettled: [] as string[] };
    const frame = () => {
      for (const el of document.querySelectorAll(selector)) {
        const box = el.getBoundingClientRect();
        if (box.bottom <= 0 || box.top >= innerHeight) continue;
        const { opacity, scale } = getComputedStyle(el);
        seen.frames++;
        if (opacity !== "1" || scale !== "none")
          seen.unsettled.push(`${opacity} at ${scale}`);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    Object.assign(window, { seen });
  }, ANSWER);
  const seen = () =>
    page.evaluate(
      () =>
        (window as unknown as { seen: { frames: number; unsettled: string[] } })
          .seen,
    );
  await page.goBack();
  await expect(answers(page)).toHaveCount(6, LOAD);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(left);
  // Long enough on screen for a settle to have started and shown.
  await expect.poll(async () => (await seen()).frames).toBeGreaterThan(30);
  expect((await seen()).unsettled).toEqual([]);
});
