import { expect, type Locator, type Page, test } from "@playwright/test";
import { frameHydrated } from "../account";

// Review r11 (docs/RULES.md, P6): at 390px with a finger, holding a tab bar
// item or a row of the More sheet showed no fill for 300ms: browsers hold
// `:active` back from a touch while they wait to see if it scrolls. The
// pressed fill shows on the first frame of a touch.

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
  await page.waitForTimeout(600);
  const rowPress = await fillOnFirstFrame(page, row, row);
  expect(rowPress.pressed, "the sheet's row").not.toBe(rowPress.rest);
});
