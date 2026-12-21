import type { Locator, Page } from "@playwright/test";

/**
 * The toasts on screen, not one on its way out. A toast shown again right
 * after Undo slides in while the undone one slides out, so for a moment the
 * same words are there twice (~/ui/toast). Over a phone's resting drawer the
 * drawer's own row is the message, and the toast behind it is unseen.
 */
export function liveToasts(page: Page): Locator {
  return page.locator(
    '[data-drawer-message], :root:not([data-drawer-snap="peek"]) [data-sonner-toast]:not([data-removed="true"])',
  );
}
