import { expect, type Page, test } from "@playwright/test";
import { signInNewUser } from "./test-user";

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = { timeout: 20_000 };

// Plan's Progress draws its credits and GenEd rows where they'll stay, from
// the first frame (docs/RULES.md §1): a figure or a state that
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

/** The first semester's box in every frame from here on, and frames with none. */
async function recordSemester(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { boxes: string[] };
    w.boxes = [];
    const tick = () => {
      // Once the bar is whole: the page's HTML arrives in pieces.
      const drawn = [
        ...document.querySelectorAll("[data-bar-end-done] , [data-app-shell]"),
      ].length;
      const cards = [
        ...document.querySelectorAll(
          '[data-term]:not([data-term="before"]), [data-skeleton-card]:not([data-skeleton-card="before"])',
        ),
      ].filter((el) => el.checkVisibility());
      if (drawn > 0) {
        const r = cards[0]?.getBoundingClientRect();
        const box = r
          ? [r.left, r.top, r.width, r.height].map(Math.round).join(",")
          : "blank";
        if (w.boxes.at(-1) !== box) w.boxes.push(box);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

test("the semesters' cards are there from the first frame, and stay put", {
  tag: "@phone",
}, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan?demo=1");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");
  await recordSemester(page);
  await page.goto("/plan");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");
  await expect(page.locator('[data-term="202608"]')).toBeVisible();
  const boxes = await page.evaluate(
    () => (window as unknown as { boxes: string[] }).boxes,
  );
  // One box all along: loading cards, then the semester's own, never a
  // blank canvas between them.
  expect(boxes).toHaveLength(1);
  expect(boxes).not.toContain("blank");
});

test("the phone's summary says its GenEds are planned, on one line", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a desktop's has room for the whole line");
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan?demo=1");
  const summary = page.getByRole("region", { name: "Plan summary" });
  await expect(summary.locator('[data-figure="GenEds"]')).toHaveText(
    "11 of 11 GenEds planned",
  );
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const line = await summary
      .locator('[data-figure="GenEds"]')
      .evaluate((el) => {
        const range = document.createRange();
        const last = [...el.childNodes].at(-1);
        if (!last) return null;
        range.selectNodeContents(last);
        const words = range.getBoundingClientRect();
        return {
          says: last.textContent,
          right: words.right,
          wide: words.width,
        };
      });
    expect(line?.says, `${width}`).toContain("planned");
    // Drawn, not only said to a screen reader, and inside the page's edge.
    expect(line?.wide, `${width}`).toBeGreaterThan(80);
    expect(line?.right, `${width}`).toBeLessThanOrEqual(width - 16);
  }
});

test("someone signed in is never offered Sign in, in a browser new to them", {
  tag: "@phone",
}, async ({ page }) => {
  test.slow();
  await signInNewUser(page, "/privacy");
  // The session's cookie and nothing else, on every page.
  await page.addInitScript(() => localStorage.clear());
  // Held per page: a page's own answer, never the last one's.
  let held = Promise.resolve();
  let answer = (): void => {};
  await page.route("**/api/me", async (route) => {
    await held;
    await route.continue();
  });
  const bar = page.locator('[data-slot="app-bar"]:visible').first();
  for (const path of [
    "/plan",
    "/schedule",
    "/todo",
    "/chat",
    "/reviews",
    "/home",
    "/settings",
  ]) {
    await test.step(path, async () => {
      held = new Promise((resolve) => {
        answer = resolve;
      });
      const asked = page.waitForRequest("**/api/me");
      await page.goto(path);
      await asked;
      const place = bar.getByTestId("account-placeholder").first();
      await expect(place).toBeVisible(LOAD);
      await expect(
        bar.getByText("Sign in", { exact: true }).filter({ visible: true }),
      ).toHaveCount(0);
      const before = await place.boundingBox();
      answer();
      const account = bar.getByRole("button", { name: /^Account: / });
      await expect(account).toBeVisible(LOAD);
      const box = await account.boundingBox();
      // The avatar's place, held to the pixel.
      expect(Math.round(box?.x ?? 0)).toBe(Math.round(before?.x ?? -1));
      expect(box?.width).toBe(before?.width);
    });
  }
});
