import { expect, type Locator, type Page, test } from "@playwright/test";
import { accountArea, pageHydrated } from "./account";

// The top bar on every page (the owner, 2026-09-29, 2026-09-30 and
// 2026-12-07: docs/decisions.md "One top bar on every page"): the products
// are marks, and hovering or tabbing to a tab opens that one tab's name
// without moving the tab under the pointer. Then where you are: the
// product's name in its color and its context, or Home, or Settings ›
// Notifications. The same end on every page: the bell and the account.

let errors: string[] = [];

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone's tab bar moves between products");
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize({ width: 1440, height: 900 });
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const tabs = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Products" });

/** How wide a tab's name is drawn: 0 folded, its text's width open. */
const nameWidth = (link: Locator) =>
  link
    .locator("[data-tab-name]")
    .evaluate((el) => Math.round(el.getBoundingClientRect().width));

/** What's after the products: the page's context, never its name. */
const context = (page: Page) => bar(page).locator("[data-bar-context]");

/** The page's code is running: the account answers once /api/me does. */
async function hydrated(page: Page) {
  await pageHydrated(page);
  // Signed out, "Sign in" is a link to /signin and back (docs/AUTH.md).
  await expect(
    accountArea(page)
      .getByRole("link", { name: "Sign in" })
      .or(accountArea(page).getByRole("button", { name: /^Account: / })),
  ).toBeVisible();
}

test("every page marks its product in the bar, and a page of words says its own name", async ({
  page,
}) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const [path, current, title] of [
    ["/reviews", "Reviews", null],
    ["/chat", "Chat", null],
    ["/todo", "Todo", null],
    ["/schedule?demo=1", "Schedule", null],
    ["/home", null, /,/],
    ["/signin", null, "Sign in"],
    ["/privacy", null, /./],
    ["/settings", null, "Settings"],
  ] as const) {
    await page.goto(path);
    await hydrated(page);
    const marked = tabs(page).locator("[aria-current=page]");
    if (current) {
      await expect(marked, path).toHaveAttribute(
        "data-product-tab",
        current.toLowerCase(),
      );
      // Its tab names it, and nothing after the tabs says it again.
      await expect.poll(() => nameWidth(marked), path).toBeGreaterThan(20);
    } else await expect(marked, path).toHaveCount(0);
    if (!title) continue;
    // Its title is on screen, so the bar doesn't say it again.
    await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(
      title,
    );
    await expect(context(page), path).toHaveText("", { useInnerText: true });
    await expect(
      bar(page).locator("[data-bar-divider]").filter({ visible: true }),
      path,
    ).toHaveCount(0);
  }
});

test("a page's name joins the bar once its title has scrolled out of sight", async ({
  page,
}) => {
  test.slow();
  const name = bar(page).locator("[data-page-name]");
  const title = page.getByRole("heading", { level: 1 });
  const up = bar(page).getByRole("link", { name: "Settings", exact: true });
  const titleAt: (number | undefined)[] = [];
  // Short enough that every page scrolls.
  await page.setViewportSize({ width: 1440, height: 320 });
  for (const [path, said] of [
    ["/privacy", "Privacy"],
    ["/settings/travel-times", "Travel times"],
  ] as const) {
    await page.goto(path);
    await hydrated(page);
    const section = path.startsWith("/settings/");
    await expect(title).toHaveText(said === "Privacy" ? /./ : said);
    // "Settings ›", the way back up, is always there; the name isn't yet.
    await expect(up, path).toHaveCount(section ? 1 : 0);
    await expect(name, path).toHaveCount(0);
    titleAt.push((await title.boundingBox())?.y);
    const crumb = section ? await up.boundingBox() : null;
    await page.evaluate(() => window.scrollTo(0, 400));
    await expect(title).not.toBeInViewport();
    await expect(bar(page), path).toBeInViewport();
    await expect(name, path).toHaveText(said);
    if (section) expect(await up.boundingBox()).toEqual(crumb);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(name, path).toHaveCount(0);
  }
  // The section's one way back is the bar's, so its title starts where every
  // reading page's does, and the keyboard meets it right after the products.
  expect(titleAt[1]).toBe(titleAt[0]);
  await expect(page.getByRole("link", { name: "Settings" })).toHaveCount(1);
  await tabs(page).getByRole("link").last().focus();
  await page.keyboard.press("Tab");
  await expect(up).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/settings$/);
  await page.goBack();
  await expect(title).toHaveText("Travel times");
});

test("Sign in fits without a repeating tooltip, even at a phone's width", async ({
  page,
}) => {
  // A desktop at 400% zoom has a pointer and a phone's width.
  const signIn = accountArea(page).getByRole("link", { name: "Sign in" });
  const tooltip = page.getByRole("tooltip", { name: "Sign in" });
  await page.goto("/privacy");
  await hydrated(page);
  for (const width of [400, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.mouse.move(5, 400);
    await expect(tooltip).toHaveCount(0);
    await expect(signIn).toHaveText("Sign in", { useInnerText: true });
    await expect(signIn).toBeInViewport({ ratio: 1 });
    expect(
      await signIn.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    await signIn.hover();
    // Past the tooltip's own wait.
    await page.waitForTimeout(900);
    await expect(tooltip, `${width}px`).toHaveCount(0);
  }
});

test("every page ends its bar the same way: Feedback, the bell, Support and the account", async ({
  page,
}) => {
  // Seven bars, at two widths.
  test.setTimeout(150_000);
  await page.goto("/privacy");
  await page.evaluate(async () => {
    await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        userId: `e2ebar${Math.random().toString(36).slice(2, 8)}`,
        return: "/home",
      }),
    });
  });
  for (const [width, paths] of [
    [
      1280,
      [
        "/home",
        "/schedule?demo=1",
        "/reviews",
        "/chat",
        "/plan",
        "/todo",
        "/settings",
      ],
    ],
    [1536, ["/schedule?demo=1", "/plan"]],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    for (const path of paths) {
      await page.goto(path);
      const cluster = accountArea(page);
      await expect(
        cluster.getByRole("button", { name: /^Account: / }),
      ).toBeVisible();
      const names = await cluster
        .locator("button:visible")
        .evaluateAll((els) =>
          els.map(
            (el) =>
              el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "",
          ),
        );
      // Feedback, the bell, Support, then the account, last
      // (~/components/account-cluster; docs/PRODUCT-MODEL.md §2.2).
      expect(names, `${path} at ${width}px`).toEqual([
        expect.stringMatching(/^Feedback/),
        expect.stringMatching(/^Notifications/),
        expect.stringMatching(/^Support/),
        expect.stringMatching(/^Account: /),
      ]);
      // The last thing in the bar, whatever the page adds.
      const end = await cluster.evaluate(
        (el) =>
          ![...(el.parentElement?.children ?? [])].some(
            (other) =>
              other.getBoundingClientRect().left >
              el.getBoundingClientRect().left,
          ),
      );
      expect(end, path).toBe(true);
    }
  }
});
