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
const tab = (page: Page, name: string) =>
  tabs(page).getByRole("link", { name, exact: true });

/** How wide a tab's name is drawn: 0 folded, its text's width open. */
const nameWidth = (link: Locator) =>
  link
    .locator("[data-tab-name]")
    .evaluate((el) => Math.round(el.getBoundingClientRect().width));

/** Where you are, from md (~/components/app-bar's `Crumb`). */
const crumb = (page: Page) => bar(page).locator("[data-crumb]");

/** The page's code is running: the account answers once /api/me does. */
async function hydrated(page: Page) {
  await pageHydrated(page);
  await expect(
    accountArea(page).getByRole("button", { name: /^(Sign in|Account: )/ }),
  ).toBeVisible();
}

async function openNames(page: Page) {
  const names: string[] = [];
  for (const name of ["Schedule", "Reviews", "Chat", "Todo"])
    if ((await nameWidth(tab(page, name))) > 0) names.push(name);
  return names;
}

/**
 * Moves the pointer to `point` and records, every frame for `ms`, which tab
 * is under it: the reveal must never slide another tab under the pointer.
 */
async function tabsUnder(
  page: Page,
  point: { x: number; y: number },
  ms = 700,
) {
  await page.evaluate(
    ({ x, y, ms }) => {
      const seen: string[] = [];
      (window as unknown as { seen: string[] }).seen = seen;
      const start = performance.now();
      const frame = () => {
        const el = document.elementFromPoint(x, y);
        // A product switch's view transition hits the root, not the page,
        // until its snapshots go: those frames have no tab to be under.
        if (el !== document.documentElement)
          seen.push(
            el?.closest<HTMLElement>("[data-product-tab]")?.dataset
              .productTab ?? "none",
          );
        if (performance.now() - start < ms) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    },
    { ...point, ms },
  );
  await page.mouse.move(point.x, point.y);
  await page.waitForTimeout(ms + 100);
  return page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

async function center(link: Locator) {
  const box = await link.boundingBox();
  if (!box) throw new Error("the tab isn't drawn");
  // Over the mark, nearer the tab's left edge, which never moves.
  return { x: box.x + 16, y: box.y + box.height / 2 };
}

test("every page marks its product in the bar and says where you are", async ({
  page,
}) => {
  for (const [path, current, where] of [
    ["/reviews", "Reviews", null],
    ["/chat", "Chat", null],
    ["/todo", "Todo", null],
    ["/schedule?demo=1", "Schedule", null],
    ["/home", null, "Home"],
    ["/settings", null, "Settings"],
    ["/settings/notifications", null, "SettingsNotifications"],
    ["/settings/travel-times", null, "SettingsTravel times"],
    ["/settings/your-data", null, "SettingsYour data"],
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
    if (where) await expect(crumb(page), path).toHaveText(where);
    else await expect(crumb(page), path).toHaveCount(0);
  }
});

test("the products are marks with their names in tooltips", async ({
  page,
}) => {
  await page.goto("/privacy");
  await hydrated(page);
  await page.mouse.move(700, 600);
  await expect.poll(() => openNames(page)).toEqual([]);
  await tab(page, "Chat").hover();
  await expect(page.getByRole("tooltip")).toHaveText("View chat");
});

test("hovering a tab opens only its name, and the tab under the pointer never changes", async ({
  page,
}) => {
  await page.goto("/privacy");
  await hydrated(page);

  const chat = await center(tab(page, "Chat"));
  expect(new Set(await tabsUnder(page, chat))).toEqual(new Set(["chat"]));
  expect(await openNames(page)).toEqual(["Chat"]);

  // On to the next one: Chat stays open while the pointer's on the tabs,
  // since closing it would slide Todo out from under the pointer.
  const todo = await center(tab(page, "Todo"));
  expect(new Set(await tabsUnder(page, todo))).toEqual(new Set(["todo"]));
  expect(await openNames(page)).toEqual(["Chat", "Todo"]);

  // Back to the left: the tabs to its right close, and it doesn't move.
  const schedule = await center(tab(page, "Schedule"));
  expect(new Set(await tabsUnder(page, schedule))).toEqual(
    new Set(["schedule"]),
  );
  expect(await openNames(page)).toEqual(["Schedule"]);

  // Off the tabs, none stays named: no product is current here.
  await page.mouse.move(700, 600);
  await expect.poll(() => openNames(page)).toEqual([]);
});

test("switching products from the bar leaves every product where it was", async ({
  page,
}) => {
  await page.goto("/reviews");
  await hydrated(page);
  const todo = tab(page, "Todo");
  const before = await todo.boundingBox();
  await todo.click();
  await expect(page).toHaveURL(/\/todo/);
  await expect(todo).toHaveAttribute("aria-current", "page");
  expect(await todo.boundingBox()).toEqual(before);
});

test("tabbing to a tab opens its name the same way", async ({ page }) => {
  await page.goto("/privacy");
  await hydrated(page);
  // The wordmark, which goes Home.
  await bar(page).locator('a[href="/home"]').first().focus();
  await page.keyboard.press("Tab");
  await expect(tab(page, "Schedule")).toBeFocused();
  await expect.poll(() => openNames(page)).toEqual(["Schedule"]);
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(tab(page, "Chat")).toBeFocused();
  await expect(tab(page, "Chat")).not.toHaveAttribute("aria-current");
  await expect.poll(() => openNames(page)).toEqual(["Chat"]);
});

test("with Reduce Motion, a name opens at once", async ({ page }) => {
  const duration = () =>
    tab(page, "Chat")
      .locator("[data-tab-name]")
      .evaluate((el) => getComputedStyle(el).transitionDuration);
  await page.goto("/privacy");
  await hydrated(page);
  expect(await duration()).not.toBe("0s");

  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await duration()).toBe("0s");
  await tab(page, "Chat").hover();
  await expect.poll(() => nameWidth(tab(page, "Chat"))).toBeGreaterThan(0);
  // One look, not a sweep: open is already its full width.
  const open = await nameWidth(tab(page, "Chat"));
  await page.waitForTimeout(300);
  expect(await nameWidth(tab(page, "Chat"))).toBe(open);
});

test("every page ends its bar the same way: the bell and the account", async ({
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
      expect(names, `${path} at ${width}px`).toEqual([
        expect.stringMatching(/^Notifications/),
        expect.stringMatching(/^Account: /),
      ]);
      // The last thing in the bar, whatever the page adds.
      const end = await cluster.evaluate(
        (el) => el.parentElement?.lastElementChild === el,
      );
      expect(end, path).toBe(true);
    }
  }
});
