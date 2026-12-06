import { expect, type Page } from "@playwright/test";

// Locators for the sidebar shared by the specs.

/** The name of the drill-in on screen ("CMSC351", "Connection", "Option 1"), beside its Back. */
export const OPEN_VIEW =
  "#sidebar-panel > [data-layer][data-active] [aria-current=page]";

/** A phone's schedule strip, over its drawer: the tool you're in, and Search. */
export const scheduleTools = (page: Page) =>
  page.getByRole("navigation", { name: "Tools", exact: true });

/**
 * Opens one of the scheduler's tools (Courses, Search, Problems, …): the
 * rail's button on a desktop; on a phone, the strip's Tools menu, where a
 * tool other than Courses opens as a pushed page (the drawer at full).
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
  const trigger = scheduleTools(page).getByRole("button", {
    name: /Choose a tool$/,
  });
  if ((await trigger.getAttribute("aria-label"))?.startsWith(`${name}.`))
    return;
  await trigger.tap();
  // A tool's name, then any hint after it (Problems' "3 to look at").
  await page
    .getByRole("menuitemradio", { name: new RegExp(`^${name}\\b`) })
    .tap();
  await expect(trigger).toHaveAttribute(
    "aria-label",
    new RegExp(`^${name}[.,]`),
  );
}
