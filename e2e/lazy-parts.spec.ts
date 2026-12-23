import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";

// A part whose code doesn't arrive (offline, or a deploy replaced it) says so
// where it was asked for, and works on the next press. It once took the whole
// page with it ("This page didn't load").

/** Drops a lazy part's file, as the dev server and a build each name it. */
async function drop(page: Page, part: string) {
  const file = new RegExp(`/${part}(\\.tsx|-[\\w-]{8}\\.js)(\\?|$)`);
  let dropped = 0;
  await page.route(file, (route) => {
    dropped++;
    return route.abort("internetdisconnected");
  });
  return { dropped: () => dropped, letThrough: () => page.unroute(file) };
}

const MISSING = "Share didn't load. Check your connection and try again.";

/** The page is still there, not the router's failure state. */
async function pageStands(page: Page) {
  await expect(page.locator("#calendar")).toBeVisible();
  await expect(page.getByText("This page didn't load")).toHaveCount(0);
}

test("a phone's Share says its sheet didn't load, and opens on the next press", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a desktop's Share is a popover, there from the start");
  const sheetCode = await drop(page, "share-sheet");
  await page.goto("/schedule?demo=1");
  await pageHydrated(page);
  const plans = page
    .locator('[data-slot="app-bar"]')
    .getByRole("button", { name: /^Spring 2027, / });
  const share = async () => {
    await plans.tap();
    await page.getByRole("menuitem", { name: /^Share Schedule A/ }).tap();
  };
  await share();
  // The resting drawer says a toast's words in its own strip.
  await expect(
    page.locator("[data-workbench-drawer]").getByText(MISSING),
  ).toBeVisible();
  expect(sheetCode.dropped()).toBeGreaterThan(0);
  await pageStands(page);

  await sheetCode.letThrough();
  await share();
  const sheet = page.getByRole("dialog", { name: "Share Schedule A" });
  await expect(sheet.getByRole("textbox", { name: "Share link" })).toHaveValue(
    /\/schedule\?/,
  );
});

test("Share's link still works when the picture's code doesn't load, and the picture comes with the next opening", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's Share is a sheet, above");
  const weekCode = await drop(page, "week-share");
  await page.goto("/schedule?demo=1");
  await pageHydrated(page);
  const button = page.getByRole("button", { name: "Share", exact: true });
  await button.click();
  const popover = page.getByRole("dialog", { name: "Share Schedule A" });
  await expect(
    popover.getByText("The picture and calendar file didn't load."),
  ).toBeVisible();
  expect(weekCode.dropped()).toBeGreaterThan(0);
  await expect(
    popover.getByRole("textbox", { name: "Share link" }),
  ).toHaveValue(/\/schedule\?/);
  await pageStands(page);

  await weekCode.letThrough();
  await page.keyboard.press("Escape");
  await expect(popover).toBeHidden();
  await button.click();
  await expect(
    popover.getByRole("button", { name: "Copy picture" }),
  ).toBeVisible();
});
