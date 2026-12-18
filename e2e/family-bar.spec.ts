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
    ["/settings/notifications", null, "Notifications"],
    ["/settings/your-data", null, "Your data"],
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
    // Its title is on the page, and the bar doesn't say it again.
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
