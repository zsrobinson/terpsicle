import { expect, type Page } from "@playwright/test";

/**
 * Where the account is, with Feedback, the bell and Support: from md, the
 * desktop sidebar's foot (~/components/app-sidebar) on the pages that have
 * it; on a phone, and on pages without it (sign-in, /privacy), the bar.
 * Both are on the page at every width, one of them hidden: this is the one
 * showing.
 */
export const accountArea = (page: Page) =>
  page.locator('[data-slot="account-cluster"]:visible');

/**
 * The app's frame (the tab bar and the sidebar, ~/components/lazy-frame)
 * is React's, not the server's HTML still: a tap on a tab is the app's
 * then, not a page load. Its own chunk, so it can come after the page.
 */
export async function frameHydrated(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      // A page without the frame (sign-in, /privacy) has nothing to wait for.
      if (!document.querySelector("[data-app-sidebar-frame], [data-tab-bar]"))
        return true;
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
 * The page's own code is running: its bar's account has answered (from md
 * the sidebar's is the one showing, and the bar's is there but hidden),
 * and the frame around it is live too.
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
