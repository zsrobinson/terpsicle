import { expect, type Locator, type Page } from "@playwright/test";

// The scheduler's calendar on `pnpm dev:mock`'s demo plan, in either view:
// the week's grid, or on a phone the day's agenda. A phone opens on the week
// while its term is being planned and on the day while its classes are on
// (docs/decisions.md, "Schedule on a phone opens on the week, …"), so what a
// spec is about it picks (`showWeek`, `showDay`): the date isn't its to know.

/** The calendar in either view: the week, or a phone's day. */
export const scheduleCalendar = (page: Page) =>
  page.getByRole("region", { name: /^(Week calendar|\w+day's classes)$/ });

/**
 * The demo plan on screen: CMSC351 0301 on the week's grid, or on a phone's
 * day on Monday's agenda (it opens on today; Monday is a day it meets).
 */
export async function demoPlanOnScreen(
  page: Page,
  timeout = 20_000,
): Promise<void> {
  await scheduleCalendar(page).waitFor({ timeout });
  const monday = page.getByRole("radio", { name: /^Monday/ });
  const block = scheduleCalendar(page)
    .getByRole("button", { name: /^CMSC351 0301/ })
    .first();
  // Until the plan loads the calendar is an empty week, even on a phone,
  // so wait for what only a loaded plan shows: the phone's day picker, or
  // the class on the week's grid.
  await expect(monday.or(block).first()).toBeVisible({ timeout });
  if (!(await monday.count())) {
    await expect(block).toBeVisible({ timeout });
    return;
  }
  // The day opens on today. Monday is picked until the demo plan's classes
  // are on it: a tap while the plan was still loading didn't hold, and on
  // any day but Monday or a weekend the agenda stayed on today's classes.
  await expect(async () => {
    await monday.click({ timeout: 2_000 });
    await expect(block).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout });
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

/** A phone's day, for what only it draws: its agenda and its day picker. */
export async function showDay(page: Page): Promise<Locator> {
  const days = page.getByRole("radiogroup", { name: "Day" });
  const day = page
    .getByRole("radiogroup", { name: "Calendar view" })
    .getByRole("radio", { name: "Day" });
  // The smallest phones are the day's alone, with no switch.
  await expect(days.or(day).first()).toBeVisible({ timeout: 30_000 });
  if (!(await days.isVisible())) await day.click();
  await expect(days).toBeVisible();
  return days;
}

/**
 * The open course's sections are on the week: its details open first, and
 * the calendar draws them a moment after (schedule/README.md, "Speed").
 * Until then the week is the one before it: the arrows step through no
 * sections, and a click on empty time closes nothing.
 */
export async function ghostsDrawn(page: Page): Promise<void> {
  await expect(
    scheduleCalendar(page).locator("[data-ghost]").first(),
  ).toBeVisible();
}

/**
 * Opens a class's course from its block on the calendar: on a computer a
 * click pops the block's tool strip (8B), and Sections opens the course; on
 * a phone a tap opens it straight away.
 */
export async function openClassBlock(
  page: Page,
  block: Locator,
  via: "click" | "keyboard" = "click",
): Promise<void> {
  const strip = (await block.getAttribute("aria-haspopup")) === "dialog";
  if (via === "keyboard") {
    await block.focus();
    await page.keyboard.press("Enter");
  } else await block.click();
  if (!strip) return;
  const sections = page
    .getByRole("toolbar", { name: / tools$/ })
    .getByRole("button", { name: "Sections" });
  if (via === "keyboard") {
    await expect(sections).toBeFocused();
    await page.keyboard.press("Enter");
  } else await sections.click();
}

/**
 * The scheduler's address once it has settled: the open tool, and the plan
 * it shows. Bare `/schedule` only passes through (the saved tool replaces it
 * as soon as the code runs, then the plan's id joins it), so a check for it
 * depends on looking in time. The plan waits for the term list, which a cold
 * dev server on a busy runner takes a while to send.
 */
export async function settledOnSchedule(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/schedule\/courses\?(.+&)?planId=[^&]+$/, {
    timeout: 20_000,
  });
}
