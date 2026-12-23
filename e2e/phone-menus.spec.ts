import { expect, type Locator, type Page, test } from "@playwright/test";
import { raiseDrawer } from "./sidebar";
import { liveToasts } from "./toasts";

// Menus on a phone are sheets (docs/decisions.md, "Menus are ActionMenus"):
// a button's menu, a submenu inside one, and a row's long-press menu all open
// the same sheet, and the page scales back behind it, from inside the
// workbench drawer too. The kit's own page, then the scheduler's Courses tab.

test.skip(({ isMobile }) => !isMobile, "phones get sheets; desktops, menus");
test.describe.configure({ timeout: 90_000 });

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** A finger held on `target` past the long press, through touch input. */
async function longPress(page: Page, target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("nothing to press");
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [at],
  });
  await page.waitForTimeout(700);
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await cdp.detach();
}

/** How far the page behind is scaled: 1 at rest, 0.98 behind a sheet. */
const scale = (page: Page) =>
  page
    .locator("[data-sheet-indent]")
    .evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a);

/** The sheet's curve is 450ms. */
const settle = (page: Page) => page.waitForTimeout(600);

test("the kit's menu is a sheet, and its submenu takes the list's place", async ({
  page,
}) => {
  await page.goto(
    `/auth/test?return=${encodeURIComponent("/admin/kit?view=popups")}`,
  );
  await page.getByRole("button", { name: "Sign in as Test Admin" }).click();
  await page.locator("[data-kit-menu]").tap();
  const sheet = page.getByRole("dialog", { name: "Schedule A" });
  await expect(sheet).toHaveAttribute("data-slot", "action-sheet");
  await expect(
    sheet.getByRole("menuitemradio", { name: "Schedule A" }),
  ).toHaveAttribute("aria-checked", "true");

  await sheet.getByRole("menuitem", { name: "Move to…" }).tap();
  await expect(
    sheet.getByRole("menuitem", { name: "Fall 2026" }),
  ).toBeVisible();
  await expect(sheet.getByRole("menuitem", { name: "Rename" })).toBeHidden();
  await sheet.getByRole("menuitem", { name: /^Move to…\s*, back$/ }).tap();
  await expect(sheet.getByRole("menuitem", { name: "Rename" })).toBeVisible();
  await sheet.getByRole("menuitem", { name: "Rename" }).tap();
  await expect(sheet).toBeHidden();
});

test("a row's long press opens its menu as a sheet", async ({ page }) => {
  await page.goto(
    `/auth/test?return=${encodeURIComponent("/admin/kit?view=popups")}`,
  );
  await page.getByRole("button", { name: "Sign in as Test Admin" }).click();
  const row = page.locator("[data-kit-context]");
  await row.scrollIntoViewIfNeeded();
  await longPress(page, row);
  const sheet = page.getByRole("dialog", { name: "CMSC216" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("menu", { name: "CMSC216" })).toBeVisible();
  // Not the desktop's little menu at the finger as well.
  await expect(page.locator('[data-slot="action-menu"]')).toHaveCount(0);
  await settle(page);
  expect(await scale(page)).toBeCloseTo(0.98, 2);
  await sheet.getByRole("menuitem", { name: "Show all sections" }).tap();
  await expect(sheet).toBeHidden();
});

test("a sheet from inside the workbench drawer scales the page back too", {
  tag: "@phone",
}, async ({ page, browserName }) => {
  test.skip(browserName === "webkit", "a long press here is Chromium's CDP");
  await page.goto("/schedule?demo=1");
  const drawer = page.locator("[data-workbench-drawer]");
  await expect(drawer).toBeVisible({ timeout: 20_000 });
  if ((await drawer.getAttribute("data-snap")) === "peek") {
    await page.getByRole("button", { name: "Raise the panel" }).tap();
    await expect(drawer).toHaveAttribute("data-snap", "half");
  }
  // A block's tap opens its form, which removes it: no × of its own here.
  await expect(page.getByRole("button", { name: "Edit Work" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove Work" })).toBeHidden();
  // Nor a ⋯ on a course's row: a tap opens the course, which has its actions,
  // and a long press opens them here.
  const row = page.getByTestId("course-row-STAT400");
  await expect(row).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Actions for STAT400" }),
  ).toBeHidden();
  // The drawer comes to rest, so the press lands on the row.
  await settle(page);
  await longPress(page, row);
  const sheet = page.getByRole("dialog", { name: "STAT400" });
  await expect(sheet).toHaveAttribute("data-slot", "action-sheet");
  await expect(
    sheet.getByRole("menuitem", { name: "Remove", exact: true }),
  ).toBeVisible();
  await expect(page.locator("[data-sheet-indent]")).toHaveAttribute(
    "data-held",
  );
  await settle(page);
  expect(await scale(page)).toBeCloseTo(0.98, 2);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await settle(page);
  expect(await scale(page)).toBeCloseTo(1, 2);

  // The course a tap opens has them too.
  await row.tap();
  const details = page.getByTestId("sections");
  await expect(details).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Remove from Schedule A" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Bookmark instead" }),
  ).toBeVisible();
});

test("a section's row opens the same sheet, sign-in to watch it in its own pane", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/schedule/course/CMSC351?demo=1");
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  await raiseDrawer(page);
  const row = page.locator("[data-section='0101']");
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await row.getByRole("button", { name: "Actions for 0101" }).tap();
  const sheet = page.getByRole("dialog", { name: "CMSC351 0101" });
  await expect(sheet).toHaveAttribute("data-slot", "action-sheet");
  // When it meets, under its name.
  await expect(sheet).toContainText("MWF 10–10:50am");
  await settle(page);
  const rows = sheet.getByRole("menuitem").filter({ visible: true });
  // What changes the schedule first, then the rest; every one a full row.
  await expect(rows).toHaveText([
    /^Switch to 0101/,
    /^Copy section number/,
    /^Watch for a seat/,
  ]);
  const sizes = () =>
    rows.evaluateAll((els) =>
      els.map((el) => {
        const { width, height } = el.getBoundingClientRect();
        return { wide: width === window.innerWidth, tall: height >= 44 };
      }),
    );
  expect(await sizes()).toEqual(
    Array.from({ length: 3 }, () => ({ wide: true, tall: true })),
  );
  // Signed out: why, and the way in, where the list was; no popover over it.
  await rows.last().tap();
  await expect(sheet).toContainText(
    "Sign in and we'll let you know when one opens.",
  );
  await expect(sheet).not.toContainText("Find out when");
  await expect(rows).toHaveText([
    /^Watch for a seat/,
    /^Sign in \(test mode\)/,
  ]);
  expect(await sizes()).toEqual(
    Array.from({ length: 2 }, () => ({ wide: true, tall: true })),
  );
  await expect(page.getByRole("dialog")).toHaveCount(1);
  await rows.first().tap();
  await sheet.getByRole("menuitem", { name: "Switch to 0101" }).tap();
  await expect(sheet).toBeHidden();
  await expect(liveToasts(page)).toContainText("0101");
});

test("Back closes a menu a step at a time, and the page stays", {
  tag: "@phone",
}, async ({ page }) => {
  // The demo and the course in one address: WebKit gives an address written
  // as the page is left to the next page (./demo-plans.ts).
  await page.goto("/schedule/course/CMSC351?demo=1");
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  await raiseDrawer(page);
  const url = page.url();
  // The phone's gesture. `page.goBack()` waits for a page that never comes.
  const back = () => page.evaluate(() => history.back());
  const row = page.locator("[data-section='0101']");
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  await row.getByRole("button", { name: "Actions for 0101" }).tap();
  const sheet = page.getByRole("dialog", { name: "CMSC351 0101" });
  await settle(page);
  // The list's row, then the pane's own way back, which has the same words.
  const watch = sheet.getByRole("menuitem", { name: /^Watch for a seat/ });
  const signIn = sheet.getByRole("menuitem", { name: /^Sign in/ });
  await watch.tap();
  await expect(signIn).toBeVisible();
  // Out of the pane first, onto the row it opened from.
  await back();
  await expect(signIn).toBeHidden();
  await expect(watch).toBeFocused();
  await expect(sheet).toBeVisible();
  // Then out of the menu.
  await back();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("sections")).toBeVisible();
  expect(page.url()).toBe(url);
  // With nothing open it's the page's own Back again.
  await back();
  await expect(page).not.toHaveURL(url);
});

test("Back closes a sheet that isn't a menu, and the page stays", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/schedule?demo=1");
  await page.goto("/schedule/course/CMSC351");
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  const url = page.url();
  const back = () => page.evaluate(() => history.back());
  await page.getByRole("button", { name: /^Spring 2027, / }).tap();
  await page.getByRole("menuitem", { name: /^Share Schedule A/ }).tap();
  // The menu's sheet makes way for Share's own.
  const sheet = page.getByRole("dialog", { name: "Share Schedule A" });
  await expect(sheet).toHaveAttribute("data-slot", "sheet");
  await settle(page);
  await back();
  await expect(sheet).toBeHidden();
  await expect(page.getByTestId("sections")).toBeVisible();
  expect(page.url()).toBe(url);
  // One Back, one thing: the next is the page's own.
  await back();
  await expect(page).not.toHaveURL(url);
});

test("a term picked with a course open leaves the course behind", {
  tag: "@phone",
}, async ({ page }) => {
  // The demo and the course in one address: WebKit gives an address written
  // as the page is left to the next page (./demo-plans.ts).
  await page.goto("/schedule/course/CMSC351?demo=1");
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("button", { name: /^Spring 2027, / }).tap();
  const sheet = page.locator('[data-slot="action-sheet"]');
  await settle(page);
  await sheet
    .getByRole("menuitemradio", { name: /^Summer 2026/ })
    .tap({ timeout: 10_000 });
  await expect(
    page.getByRole("button", { name: /^Summer 2026/ }),
  ).toBeVisible();
  await expect(sheet).toBeHidden();
  await expect(page).toHaveURL(/term=202605/);
  await expect(page).not.toHaveURL(/CMSC351/);
});
