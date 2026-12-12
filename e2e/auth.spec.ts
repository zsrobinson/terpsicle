import { expect, type Page, test } from "@playwright/test";
import { accountArea } from "./account";
import { OPEN_VIEW } from "./sidebar";

// Identity in test mode (docs/AUTH.md, V2.md §4.6): `pnpm dev:mock` runs the
// Worker with AUTH_TEST_MODE on localhost, so "Sign in" leads to /auth/test's
// fixture people instead of Google. Everything after that is the real code:
// the session cookie, POST /api/me, the account menu, sign-out, /settings.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function open(page: Page, path = "/schedule") {
  await page.goto(path);
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible();
}

const signInButton = (page: Page) =>
  accountArea(page).getByRole("link", { name: "Sign in" });
const accountButton = (page: Page, name: string) =>
  accountArea(page).getByRole("button", { name: `Account: ${name}` });

async function sessionCookie(page: Page) {
  const cookies = await page.context().cookies();
  return cookies.find((c) => c.name === "__Host-session");
}

test("sign in as a test person, see the account menu, and sign out", {
  tag: "@critical",
}, async ({ page }) => {
  // Somewhere in particular (a course open over Courses), so the sign-in has
  // a view to come back to.
  await open(page, "/schedule?course=CMSC351");
  // Once the term and the new plan are in it too: after the scheduler's
  // whole first load, so a load's budget.
  await expect(page).toHaveURL(
    /\/schedule\/course\/CMSC351\?term=\d+&planId=[^&]+&tab=courses$/,
    { timeout: 20_000 },
  );
  await expect(page.locator(OPEN_VIEW)).toHaveText("CMSC351");
  const here = new URL(page.url());
  const view = `${here.pathname}${here.search}`;
  // Signed out, Terpsicle sets no cookie at all.
  expect(await page.context().cookies()).toEqual([]);

  // Signed out, ⋯ beside "Sign in" holds the theme (docs/PRODUCT-MODEL.md
  // §2.5).
  await accountArea(page).getByRole("button", { name: "More" }).click();
  await expect(
    page.getByRole("menu").getByRole("menuitemradio", { name: "Dark" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");

  // "Sign in" goes to the sign-in page, and back to this view after.
  await signInButton(page).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/signin" && url.searchParams.get("return") === view,
  );
  await page.getByRole("link", { name: "Sign in (test mode)" }).click();

  // The return is the scheduler with its query: the view to come back to.
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/auth/test" && url.searchParams.get("return") === view,
  );
  await expect(
    page.getByRole("heading", { name: "Test sign-in" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Sign in as Test Student" }).click();

  // Back where we were, on the same view, signed in, with ?signed-in=1
  // already stripped.
  await expect(accountButton(page, "Test Student")).toBeVisible();
  await expect(page).toHaveURL(
    (url) => `${url.pathname}${url.search}` === view,
  );
  await expect(page.locator(OPEN_VIEW)).toHaveText("CMSC351");
  expect(await sessionCookie(page)).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: "Lax",
    path: "/",
  });

  await accountButton(page, "Test Student").click();
  const menu = page.getByRole("menu");
  await expect(menu.getByText("tstudent@terpmail.umd.edu")).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Settings" })).toBeVisible();
  await expect(menu.getByRole("menuitem", { name: "Admin" })).toHaveCount(0);
  await menu.getByRole("menuitem", { name: "Sign out", exact: true }).click();

  await expect(signInButton(page)).toBeVisible();
  expect(await sessionCookie(page)).toBeUndefined();
  // Still signed out after a reload: the session is gone on the server too.
  await open(page);
  await expect(signInButton(page)).toBeVisible();
});

// Settings says its name once: the bar's crumb, with the page's h1 for a
// screen reader; a title under the crumb said it twice (review round 12).
test("settings shows its title once", async ({ page }) => {
  await open(page, "/settings");
  await expect(page.getByRole("link", { name: /^Account/ })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Settings", level: 1 }),
  ).toHaveCount(1);
  const drawn =
    await page.evaluate(`[...document.querySelectorAll("body *")].filter((el) =>
    el.textContent.trim() === "Settings" &&
    ![...el.children].some((c) => c.textContent.trim() === "Settings") &&
    el.checkVisibility() &&
    el.getBoundingClientRect().width > 2 &&
    el.getBoundingClientRect().height > 2
  ).length`);
  expect(drawn).toBe(1);
});

// Review round 13 (docs/RULES.md, L3): the test people were three 528px
// pills with their words at the left; then centred, they sat apart from the
// heading and text above them, each its own width (review round 14). The
// kit's buttons, one width (the longest label's), at the heading's left.
test("the test sign-in buttons share the longest label's width, at the heading's left", async ({
  page,
}) => {
  await open(page, "/auth/test?return=%2Fsettings");
  const buttons = page.getByRole("button", { name: /^Sign in as / });
  await expect(buttons.first()).toBeVisible();
  const heading = await page
    .getByRole("heading", { name: "Test sign-in" })
    .evaluate((el) => {
      // The words' own left, not the heading box's.
      const range = document.createRange();
      range.selectNodeContents(el);
      return Math.round(range.getBoundingClientRect().left);
    });
  const boxes = await buttons.evaluateAll((els) =>
    els.map((el) => {
      const box = el.getBoundingClientRect();
      const column = (el.parentElement as HTMLElement).parentElement;
      return {
        left: Math.round(box.left),
        width: Math.round(box.width),
        // What the label alone needs: the button laid out at its words' width.
        own: (() => {
          const clone = el.cloneNode(true) as HTMLElement;
          clone.style.cssText = "position:absolute;width:max-content";
          el.parentElement?.appendChild(clone);
          const w = Math.round(clone.getBoundingClientRect().width);
          clone.remove();
          return w;
        })(),
        column: Math.round(column?.getBoundingClientRect().width ?? 0),
      };
    }),
  );
  expect(boxes.length).toBeGreaterThan(1);
  const longest = Math.max(...boxes.map((b) => b.own));
  for (const b of boxes) {
    expect(b.left, JSON.stringify(b)).toBe(heading);
    expect(b.width, JSON.stringify(b)).toBe(longest);
    expect(b.width, JSON.stringify(b)).toBeLessThan(b.column);
  }
});

test("settings shows the profile read-only; the test admin gets Admin", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the same page on phones; the flow above covers them");
  await open(page, "/auth/test?return=%2Fsettings");
  await page.getByRole("button", { name: "Sign in as Test Admin" }).click();

  await expect(page).toHaveURL(/\/settings$/);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  // The list says who's signed in under Account, which opens its page.
  const accountRow = page.getByRole("link", { name: /^Account/ });
  await expect(accountRow).toContainText("tadmin@terpmail.umd.edu");
  await accountRow.click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole("heading", { name: "Account" })).toBeVisible();
  await expect(page.getByText("tadmin@terpmail.umd.edu")).toBeVisible();
  await expect(
    page.getByText(/Your name comes from your Google account/),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: /Google Account/ }),
  ).toHaveAttribute("href", "https://myaccount.google.com/personal-info");
  // The site's frame: the products and your account, so any product is one
  // click back: at this 1280px desktop the product menu, "terpsicle /
  // Settings ⌄", stands for the products' tabs, which show only where they
  // fit named, from 1360px (review round 14).
  await expect(
    accountArea(page).getByRole("button", { name: "Account: Test Admin" }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole("navigation", { name: "Products" })).toBeHidden();
  await page.locator('[data-slot="app-bar"] [data-bar-menu] button').click();
  await page
    .getByRole("menu")
    .getByRole("menuitem", { name: /^Reviews/ })
    .click();
  await expect(page).toHaveURL(/\/reviews\/?$/);

  await open(page);
  await accountButton(page, "Test Admin").click();
  await expect(
    page.getByRole("menu").getByRole("menuitem", { name: "Admin" }),
  ).toBeVisible();
});

test("a sign-in error lands on /signin with plain words", async ({ page }) => {
  await open(page, "/signin?error=personal-account&return=%2F");
  await expect(
    page.getByText(
      "That's a personal Google account. Choose your @terpmail.umd.edu or @umd.edu account.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Back to Terpsicle" }),
  ).toHaveAttribute("href", "/");
});
