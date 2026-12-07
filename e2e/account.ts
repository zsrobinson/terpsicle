import { expect, type Page } from "@playwright/test";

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
 * The page's own code is running: its bar's account has answered, and the
 * frame around it is live too.
 */
export async function pageHydrated(page: Page): Promise<void> {
  await expect(
    page
      .locator('[data-slot="app-bar"]')
      .getByRole("button", {
        name: /^(Sign in|Account: )/,
        includeHidden: true,
      })
      .first(),
  ).toBeAttached({ timeout: 20_000 });
  await frameHydrated(page);
}

/**
 * "Send feedback", from the account menu at the end of the bar (or, where
 * signing in is off, the More menu that stands in for it): the bar keeps
 * only the bell and the account (docs/decisions.md, "One top bar on every
 * page").
 */
export async function openFeedback(page: Page): Promise<void> {
  await accountArea(page).getByRole("button").last().click();
  await page.getByRole("menuitem", { name: "Send feedback" }).click();
}
