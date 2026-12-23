import { expect, type Page } from "@playwright/test";

// Locators for the sidebar shared by the specs.

/** The name of the drill-in on screen ("CMSC351", "Connection", "Option 1"), beside its Back. */
export const OPEN_VIEW =
  "#sidebar-panel > [data-layer][data-active] [aria-current=page]";

/**
 * A phone's tool strip, the drawer's header once it's raised: every tool.
 */
export const scheduleTools = (page: Page) =>
  page.getByRole("navigation", { name: "Tools", exact: true });

/**
 * A phone's workbench drawer raised from peek to half, where an arrival
 * rests it: the strip and the panel show from there.
 */
export async function raiseDrawer(page: Page): Promise<void> {
  const drawer = page.locator("[data-workbench-drawer]");
  // It comes with the page's modules, which on a cold page can take most
  // of an assertion's 5 s: waited for as an action would.
  await drawer.waitFor();
  if ((await drawer.getAttribute("data-snap")) !== "peek") return;
  await page.locator("[data-drawer-peek]").tap();
  await expect(drawer).toHaveAttribute("data-snap", "half");
}

/**
 * Opens one of the scheduler's tools (Courses, Search, Problems, …): the
 * rail's button on a desktop; on a phone, the strip's button, with the
 * drawer raised from peek and any drill-in closed first.
 */
export async function openScheduleTool(
  page: Page,
  isMobile: boolean,
  name: string,
): Promise<void> {
  if (!isMobile) {
    const button = page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name });
    if ((await button.getAttribute("aria-pressed")) !== "true")
      await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    return;
  }
  await raiseDrawer(page);
  const strip = scheduleTools(page);
  // A drill-in (a block's form, a course) has the drawer's header to itself:
  // Back, where the strip was. Out of it first, as a person would go.
  const back = page
    .locator("[data-workbench-drawer]")
    .getByRole("button", { name: /^Back to / });
  await expect(async () => {
    if (await strip.isVisible()) return;
    await back.tap({ timeout: 2_000 });
    await expect(strip).toBeVisible({ timeout: 2_000 });
  }).toPass();
  // A tool's name, then any count after it (Problems' "3 to look at").
  const button = strip.getByRole("button", {
    name: new RegExp(`^${name}\\b`),
  });
  if ((await button.getAttribute("aria-pressed")) !== "true")
    await button.tap();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}

export interface Point {
  x: number;
  y: number;
}

/**
 * One finger from `from` to `to`, through the browser's real touch input
 * (so it scrolls, and cancels pointers, as a phone would). `held` runs
 * before the finger lifts.
 */
export async function drag(
  page: Page,
  from: Point,
  to: Point,
  held?: () => Promise<void>,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd",
    points: Point[],
  ) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });
  await touch("touchStart", [from]);
  const steps = 16;
  for (let i = 1; i <= steps; i++) {
    await touch("touchMove", [
      {
        x: from.x + ((to.x - from.x) * i) / steps,
        y: from.y + ((to.y - from.y) * i) / steps,
      },
    ]);
    // A frame per step, so it reads as a drag rather than a jump.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(resolve)),
    );
  }
  await held?.();
  await touch("touchEnd", []);
  await cdp.detach();
}
