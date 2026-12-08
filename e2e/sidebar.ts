import { expect, type Page } from "@playwright/test";

// Locators for the sidebar shared by the specs.

/** The name of the drill-in on screen ("CMSC351", "Connection", "Option 1"), beside its Back. */
export const OPEN_VIEW =
  "#sidebar-panel > [data-layer][data-active] [aria-current=page]";

/**
 * A phone's tool strip, the drawer's header once it's raised: every tool,
 * then More (Travel, Blocks, Undo and Redo).
 */
export const scheduleTools = (page: Page) =>
  page.getByRole("navigation", { name: "Tools", exact: true });

/** The tools a phone's strip keeps in its More menu. */
const MORE_TOOLS = new Set(["Travel", "Blocks"]);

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
 * rail's button on a desktop; on a phone, the strip's button, or its More
 * menu for Travel and Blocks, with the drawer raised from peek first.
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
  if (MORE_TOOLS.has(name)) {
    const more = strip.getByRole("button", { name: /More tools$/ });
    if ((await more.getAttribute("aria-label"))?.startsWith(`${name}.`)) return;
    await more.tap();
    await page.getByRole("menuitemradio", { name }).tap();
    await expect(more).toHaveAttribute("aria-label", `${name}. More tools`);
    return;
  }
  // A tool's name, then any count after it (Problems' "3 to look at").
  const button = strip.getByRole("button", {
    name: new RegExp(`^${name}\\b`),
  });
  if ((await button.getAttribute("aria-pressed")) !== "true")
    await button.tap();
  await expect(button).toHaveAttribute("aria-pressed", "true");
}
