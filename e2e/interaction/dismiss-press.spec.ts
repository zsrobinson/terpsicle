import { expect, type Page, test } from "@playwright/test";

// Review r11: a click outside Feedback to close it also
// landed on the calendar under it, which closed the open course
// (/schedule/course/CMSC351 went to /schedule/courses). A press outside a
// popover or menu only closes it; the next press acts as usual.

const COURSE = /\/schedule\/course\/CMSC351(\?|$)/;

/** An empty spot on the calendar's grid, clear of every popup here. */
const EMPTY: [number, number] = [600, 760];

async function openPopups(page: Page): Promise<number> {
  return page
    .locator(
      '[data-slot="popover-content"][data-open], [data-slot="action-menu"][data-open]',
    )
    .count();
}

const POPUPS: [string, (page: Page) => Promise<void>][] = [
  [
    "Feedback",
    async (page) => {
      const button = page.getByTestId("feedback-button");
      // Loaded, so it opens at once (its sheet loads on first hover).
      await button.hover();
      await page.waitForTimeout(800);
      await button.click();
    },
  ],
  [
    "More",
    async (page) => {
      await page
        .getByRole("banner")
        .getByRole("button", { name: /^More/ })
        .last()
        .click();
    },
  ],
  [
    "a block's tools",
    async (page) => {
      await page
        .getByRole("region", { name: "Week calendar" })
        .locator('[aria-haspopup="dialog"]')
        .first()
        .click();
    },
  ],
];

for (const [name, open] of POPUPS)
  test(`${name}: a click outside only closes it`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop's popovers and menus, by mouse");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/course/CMSC351?demo=1");
    await expect(page.getByTestId("feedback-button")).toBeVisible({
      timeout: 20_000,
    });
    await expect(page).toHaveURL(COURSE);
    // The bar is there while the page loads; the click under test needs the
    // calendar.
    await expect(
      page.getByRole("region", { name: "Week calendar" }),
    ).toBeVisible();
    await open(page);
    await expect.poll(() => openPopups(page)).toBe(1);

    await page.mouse.click(...EMPTY);
    await expect.poll(() => openPopups(page)).toBe(0);
    // The calendar under the click never saw it: the course stays open.
    await page.waitForTimeout(400);
    await expect(page).toHaveURL(COURSE);

    // The next click acts as usual: on the empty calendar, it closes the
    // course.
    await page.mouse.click(...EMPTY);
    await expect(page).not.toHaveURL(COURSE);
  });
