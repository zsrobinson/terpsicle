import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Where the account is, with the bell: the end of the bar on every page
 * (~/components/account-cluster). Feedback and Support are its menu's.
 */
export const accountArea = (page: Page) =>
  page.locator('[data-slot="account-cluster"]:visible');

/**
 * The app's frame (the phone's tab bar, ~/components/lazy-frame)
 * is React's, not the server's HTML still: a tap on a tab is the app's
 * then, not a page load. Its own chunk, so it can come after the page.
 */
export async function frameHydrated(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      // A page without the frame (sign-in, /privacy) has nothing to wait for.
      if (!document.querySelector("[data-tab-bar]")) return true;
      const bar = document.querySelector("[data-tab-bar]");
      return (
        bar !== null && Object.keys(bar).some((k) => k.startsWith("__react"))
      );
    },
    null,
    { timeout: 20_000 },
  );
}

/**
 * A control is React's: a press on the server's HTML of it, before the
 * page's code is in, goes nowhere.
 */
export async function live(control: Locator): Promise<void> {
  await expect
    .poll(
      () =>
        control.evaluate((el) =>
          Object.keys(el).some((k) => k.startsWith("__react")),
        ),
      { timeout: 20_000 },
    )
    .toBe(true);
}

/**
 * The page's own code is running: its bar's account control is React's
 * (the server's HTML has only its placeholder), and the frame around it is
 * live too.
 */
export async function pageHydrated(page: Page): Promise<void> {
  await expect(
    page.locator('[data-slot="app-bar"] [data-account-entry]').first(),
  ).toBeAttached({ timeout: 20_000 });
  await frameHydrated(page);
}

/**
 * "Send feedback": the bar's own button from md (docs/PRODUCT-MODEL.md
 * §2.2's cluster), a row of the account menu on a phone (or of ⋯ where
 * you're signed out), whose bar has no room for it.
 */
export async function openFeedback(page: Page): Promise<void> {
  // The server's page draws the button before React takes it over, and a
  // click before then goes nowhere (/reviews hydrates ~1s after it shows on
  // a loaded dev server).
  await pageHydrated(page);
  const button = page.locator(
    '[data-slot="app-bar"] [data-testid="feedback-button"]:visible',
  );
  if ((await button.count()) > 0) {
    await button.first().click();
    return;
  }
  await accountArea(page).getByRole("button").last().click();
  await page.getByRole("menuitem", { name: "Send feedback" }).click();
}
