import { expect, type Locator, type Page, test } from "@playwright/test";
import { frameHydrated } from "../account";

// Review r11: at 390px with a finger, holding a tab bar
// item or a row of the More sheet showed no fill for 300ms: browsers hold
// `:active` back from a touch while they wait to see if it scrolls. The
// pressed fill shows on the first frame of a touch. A list's row and a block on
// the calendar sit on what a finger scrolls or drags, so theirs waits a moment
// and never shows under a finger that's moving on.

/** Nothing's moving: what slides or fades has got where it's going. */
async function still(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === "running" &&
                a.effect?.getComputedTiming().endTime !==
                  Number.POSITIVE_INFINITY,
            ).length,
      ),
    )
    .toBe(0);
}

/**
 * Puts a finger down on `target` and leaves it there; answers the fill of
 * `fill` (the target, or what inside it draws the press) on the next frame.
 */
async function fillOnFirstFrame(
  page: Page,
  target: Locator,
  fill: Locator,
): Promise<{ rest: string; pressed: string }> {
  const handle = await fill.elementHandle();
  if (!handle) throw new Error("no fill element");
  const rest = await fill.evaluate(
    (el) => getComputedStyle(el).backgroundColor,
  );
  await page.evaluate((el) => {
    const w = window as unknown as { __pressed?: string };
    w.__pressed = undefined;
    window.addEventListener(
      "pointerdown",
      () =>
        requestAnimationFrame(() => {
          w.__pressed = getComputedStyle(el).backgroundColor;
        }),
      { capture: true, once: true },
    );
  }, handle);
  const box = await target.boundingBox();
  if (!box) throw new Error("not drawn");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
  });
  let pressed = "";
  await expect
    .poll(async () => {
      pressed = await page.evaluate(
        () => (window as unknown as { __pressed?: string }).__pressed ?? "",
      );
      return pressed;
    })
    .not.toBe("");
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchCancel",
    touchPoints: [],
  });
  await cdp.detach();
  return { rest, pressed };
}

test("a finger's press fills a tab and a More sheet row on its first frame", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a finger, on a phone");
  await page.goto("/schedule?demo=1");
  const tab = page
    .getByRole("navigation", { name: "Tab bar" })
    .locator("a:not([aria-current])")
    .first();
  await expect(tab).toBeVisible({ timeout: 20_000 });
  // The tab bar is in the server's page; the press is marked once React runs.
  await frameHydrated(page);
  const tabPress = await fillOnFirstFrame(
    page,
    tab,
    tab.locator("[data-tab-pill]"),
  );
  expect(tabPress.pressed, "the tab's pill").not.toBe(tabPress.rest);

  await page
    .getByRole("banner")
    .getByRole("button", { name: /^More/ })
    .last()
    .tap();
  const row = page
    .locator('[data-slot="action-sheet"]')
    .getByRole("menuitem", { name: "Send feedback" });
  await expect(row).toBeVisible();
  // The sheet has finished sliding in.
  await still(page);
  const rowPress = await fillOnFirstFrame(page, row, row);
  expect(rowPress.pressed, "the sheet's row").not.toBe(rowPress.rest);
});

/** The fills seen since `fillsDuring` began. */
const fillsSoFar = (page: Page) =>
  page.evaluate(() =>
    // Nothing filled is transparent, however the browser writes it.
    [...(window as unknown as { __fills: Set<string> }).__fills].filter(
      (fill) => !/[ ,/]0\)$/.test(fill),
    ),
  );

/** Every fill `target` (or its `::after`) had on any frame of `gesture`. */
async function fillsDuring(
  target: Locator,
  pseudo: "" | "::after",
  gesture: () => Promise<void>,
): Promise<string[]> {
  await target.evaluate((el, pseudo) => {
    const w = window as unknown as { __fills: Set<string>; __watch: boolean };
    w.__fills = new Set();
    w.__watch = true;
    const look = () => {
      w.__fills.add(getComputedStyle(el, pseudo || null).backgroundColor);
      if (w.__watch) requestAnimationFrame(look);
    };
    look();
  }, pseudo);
  await gesture();
  await target.evaluate(() => {
    (window as unknown as { __watch: boolean }).__watch = false;
  });
  return fillsSoFar(target.page());
}

test("a finger that stays fills a course's row and its class on the week; one that scrolls or drags the drawer doesn't", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a finger, on a phone");
  await page.goto("/schedule?demo=1");
  const block = page.getByRole("button", { name: /^STAT400 0101, Monday/ });
  await expect(block).toBeVisible({ timeout: 20_000 });
  await frameHydrated(page);
  const cdp = await page.context().newCDPSession(page);
  const middle = async (target: Locator) => {
    const box = await target.boundingBox();
    if (!box) throw new Error("not drawn");
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const touch = (type: "touchStart" | "touchMove", x: number, y: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [{ x, y }] });
  const lift = (type: "touchEnd" | "touchCancel") =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: [] });
  const pressed = page.locator("[data-touch-press]");
  const hold = (target: Locator) => async () => {
    const { x, y } = await middle(target);
    await touch("touchStart", x, y);
    // Until the wait is over and it fills.
    await expect.poll(() => fillsSoFar(page)).not.toEqual([]);
    await lift("touchCancel");
    await expect(pressed).toHaveCount(0);
    await still(page);
  };
  const drag = (target: Locator, by: number) => async () => {
    const { x, y } = await middle(target);
    await touch("touchStart", x, y);
    for (let i = 1; i <= 15; i++)
      await touch("touchMove", x, y + (by * i) / 15);
    // Held at the end of the drag, where a press left on would fill.
    await expect(pressed).toHaveCount(0);
    await lift("touchEnd");
    await still(page);
  };

  expect(await fillsDuring(block, "::after", hold(block))).not.toEqual([]);
  expect(await fillsDuring(block, "::after", drag(block, -120))).toEqual([]);

  await page.getByRole("button", { name: /Raise the panel/ }).tap();
  const cover = page.getByTestId("course-row-CMSC351");
  const row = page.locator("[data-glide-item]", { has: cover });
  await expect(cover).toBeVisible();
  // The drawer has finished rising.
  await still(page);
  expect(await fillsDuring(row, "", hold(cover))).not.toEqual([]);
  expect(await fillsDuring(row, "", drag(cover, -200))).toEqual([]);
  await cdp.detach();
});
