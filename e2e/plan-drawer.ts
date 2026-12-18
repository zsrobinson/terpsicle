import { expect, type Locator, type Page } from "@playwright/test";

// Plan's phone drawer, shared by the specs that add courses from Search.

/**
 * On a phone, Search raises the drawer over the semesters (all the way
 * while the keyboard is up; half after an add, QA P1): lower it, as a
 * person would, to pick one. The grabber steps half → full → peek.
 */
export async function lowerPlanDrawer(page: Page): Promise<void> {
  const drawer = page.locator("[data-workbench-drawer]");
  await expect(drawer).not.toHaveAttribute("data-snap", "peek");
  const grabber = page.getByRole("button", {
    name: /^(Lower|Raise) the panel$/,
  });
  for (let i = 0; i < 2; i++) {
    const before = await drawer.getAttribute("data-snap");
    if (before === "peek") break;
    await grabber.click();
    await expect(drawer).not.toHaveAttribute("data-snap", before ?? "");
  }
  await expect(drawer).toHaveAttribute("data-snap", "peek");
}

/**
 * The semesters, whatever the drawer is doing: an add leaves Search at
 * half, its toast over the middle of the page. Lowered as a person would,
 * unless it's down already (as an arrival rests it).
 */
export async function showPlanBoard(page: Page): Promise<void> {
  const snap = await page
    .locator("[data-workbench-drawer]")
    .getAttribute("data-snap");
  if (snap !== "peek") await lowerPlanDrawer(page);
}

/**
 * Opens a course row's menu as a finger does, with a long press: touch has
 * no ⋯ on a row. Real touch events, which the menu times itself.
 */
export async function longPress(page: Page, target: Locator): Promise<void> {
  await target.scrollIntoViewIfNeeded();
  const box = await target.boundingBox();
  if (!box) throw new Error("Nothing to press");
  const point = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const touch = await page.context().newCDPSession(page);
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [point],
  });
  await expect(page.getByRole("menu").first()).toBeVisible();
  await touch.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await touch.detach();
}
