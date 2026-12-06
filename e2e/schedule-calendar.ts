import { expect, type Page } from "@playwright/test";

// The scheduler's calendar on `pnpm dev:mock`'s demo plan, in either view:
// the week's grid, or on a phone the day's agenda it opens on (Day is a
// phone's default since the hybrid; docs/design/hybrid.md §2).

/** The calendar in either view: the week, or a phone's day. */
export const scheduleCalendar = (page: Page) =>
  page.getByRole("region", { name: /^(Week calendar|\w+day's classes)$/ });

/**
 * The demo plan on screen: CMSC351 0301 on the week's grid, or on a phone
 * on Monday's agenda (the day opens on today; Monday is a day it meets).
 */
export async function demoPlanOnScreen(
  page: Page,
  timeout = 20_000,
): Promise<void> {
  await scheduleCalendar(page).waitFor({ timeout });
  const monday = page.getByRole("radio", { name: /^Monday/ });
  if (await monday.count()) await monday.click();
  await expect(
    scheduleCalendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  ).toBeVisible({ timeout });
}

/**
 * The week's grid, for what only it draws (blocks side by side, ghosts):
 * on a phone, after Day | Week.
 */
export async function showWeek(page: Page, isMobile: boolean): Promise<void> {
  if (isMobile)
    await page
      .getByRole("radiogroup", { name: "Calendar view" })
      .getByRole("radio", { name: "Week" })
      .click();
  await expect(page.getByRole("region", { name: "Week calendar" })).toBeVisible(
    { timeout: 20_000 },
  );
}
