import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";
import { scan } from "./axe";
import { signInNewUser } from "./test-user";

// One top bar on every page (docs/decisions.md "One top bar on every page")
// and a frame that doesn't move as the page loads: from md, the wordmark
// (Home), the products as marks whose names slide open, where you are, and
// at its end only the bell and the account; on a phone, a tab bar that
// draws Plan from its first paint (~/lib/boot-hints).

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const products = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Products" });

/**
 * A reload with nothing cached, as a visit days later: the web font comes
 * over the network again, so a swap from the fallback would show. The
 * frame's marks on <html> stay, as they do between visits.
 */
async function coldReload(page: Page) {
  // Any route turns the page's HTTP cache off, in every browser (WebKit
  // has no CDP to clear it with), so the font comes over the network again.
  // The font's alone: passing every module script through a route made
  // WebKit fail one ("Importing a module script failed", review round 10).
  await page.route("**/*.woff2", (route) => route.continue());
  await page.reload();
}

/**
 * Every layout shift whose moved nodes are inside `selector`, from the
 * first paint on: recorded by an observer the page starts with.
 */
async function recordShifts(page: Page, selector: string) {
  await page.addInitScript((within) => {
    const shifts: string[] = [];
    (window as unknown as { shifts: string[] }).shifts = shifts;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        sources?: { node?: Node | null }[];
      })[])
        for (const source of entry.sources ?? []) {
          const node = source.node;
          if (node instanceof Element && node.closest(within))
            shifts.push(`${node.tagName} ${node.className}`);
        }
    }).observe({ type: "layout-shift", buffered: true });
  }, selector);
  return () =>
    page.evaluate(() => (window as unknown as { shifts: string[] }).shifts);
}

test.describe("on a desktop", { tag: "@critical" }, () => {
  test.skip(({ isMobile }) => isMobile, "A phone has the tab bar");

  test("has the products as marks, says where you are, and ends with the account", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/schedule?demo=1");
    await expect(products(page).getByRole("link")).toHaveText([
      "Schedule",
      /^Reviews/,
      "Chat",
      "Plan",
      "Todo",
    ]);
    await expect(
      products(page).getByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("aria-current", "page");
    // The wordmark is Home.
    await expect(
      bar(page)
        .getByRole("link", { name: /Terpsicle/ })
        .first(),
    ).toHaveAttribute("href", "/home");
    // Where you are: the product's tab names it, and no label repeats it.
    await expect(
      products(page)
        .getByRole("link", { name: "Schedule" })
        .locator("[data-tab-name]"),
    ).toBeVisible();
    // The bar's end: Feedback, then the account (signed out, "Sign in"
    // and its More menu), and there's no sidebar.
    const end = [
      page.getByTestId("feedback-button").filter({ visible: true }),
      bar(page).getByRole("link", { name: /^Sign in/ }),
      bar(page).getByRole("button", { name: "More" }),
    ];
    for (const control of end) await expect(control).toBeVisible();
    const xs = await Promise.all(
      end.map(async (c) => (await c.boundingBox())?.x ?? -1),
    );
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
    await expect(
      page.getByRole("complementary", { name: "Terpsicle" }),
    ).toHaveCount(0);
    // The page under it, not its loading frame, which has no heading yet.
    await expect(
      page.getByRole("region", { name: "Week calendar" }),
    ).toBeVisible();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await scan(page, `the top bar (${colorScheme})`);
    }
  });

  test("at a tablet's width, a product's mark goes to it", async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto("/schedule");
    await pageHydrated(page);
    await products(page)
      .getByRole("link", { name: /^Reviews/ })
      .click();
    await expect(
      page.getByRole("heading", { name: "Reviews", level: 1 }),
    ).toBeVisible();
    await expect(
      products(page).getByRole("link", { name: /^Reviews/ }),
    ).toHaveAttribute("aria-current", "page");
  });

  test("off the products, the page says its name and the bar marks no product", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/settings/notifications");
    await expect(
      page.getByRole("heading", { name: "Notifications", level: 1 }),
    ).toBeVisible();
    // The way back up leads; the name waits for its title to scroll away.
    await expect(
      bar(page).getByRole("link", { name: "Settings", exact: true }),
    ).toHaveAttribute("href", "/settings");
    await expect(bar(page)).not.toContainText("Notifications");
    await expect(
      products(page).getByRole("link", { name: "Schedule" }),
    ).not.toHaveAttribute("aria-current", "page");
  });

  test("signed in, its end is one row that doesn't move as the account answers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1452, height: 900 });
    await signInNewUser(page, "/todo");
    const end = bar(page).locator('[data-slot="account-cluster"]');
    const controls = [
      end.getByRole("button", { name: /^Notifications/ }),
      end.getByRole("button", { name: /^Account: / }),
    ];
    // Before React and after it: the bell's place and the avatar's are
    // kept from the first paint (~/lib/boot-hints).
    const shifts = await recordShifts(page, '[data-slot="app-bar"]');
    await page.reload();
    for (const control of controls) await expect(control).toBeVisible();
    await pageHydrated(page);
    expect(await shifts()).toEqual([]);
    const boxes = await Promise.all(controls.map((c) => c.boundingBox()));
    const middles = boxes.map((box) =>
      Math.round((box?.y ?? -100) + (box?.height ?? 0) / 2),
    );
    expect(new Set(middles).size, `rows at ${middles}`).toBe(1);
    const xs = boxes.map((box) => box?.x ?? -1);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  test("is the keyboard's first stop, before the page", async ({ page }) => {
    await page.goto("/home");
    // Until the page's code is in, the bar is its loading placeholder,
    // which takes no focus (~/features/site/route-states): a menu opened
    // there would vanish as the page's own bar takes its place.
    await pageHydrated(page);
    await page.keyboard.press("Tab");
    await expect(
      bar(page)
        .getByRole("link", { name: /Terpsicle/ })
        .filter({ visible: true })
        .first(),
    ).toBeFocused();
    // The first control in the bar's order.
    expect(
      await bar(page).evaluate((header) => {
        const first = [
          ...header.querySelectorAll<HTMLElement>("a[href], button"),
        ].find((el) => el.checkVisibility() && el.tabIndex >= 0);
        return first === document.activeElement;
      }),
    ).toBe(true);
  });

  test("a page that changes before the tab bar's code arrives keeps its frame whole", async ({
    page,
  }) => {
    // The tab bar's chunk held back, as on a slow phone: the page moves on
    // while its HTML is still the server's.
    const hydration: string[] = [];
    page.on("console", (message) => {
      // A build's React says it by number (react.dev/errors).
      if (
        message.type() === "error" &&
        /hydrat|React error #(418|421|422|423|425)\b/i.test(message.text())
      )
        hydration.push(message.text().slice(0, 200));
    });
    await page.route(/\/tab-bar[^/]*\.(tsx|js)(\?|$)/, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      await route.continue();
    });
    await page.setViewportSize({ width: 1452, height: 900 });
    await page.goto("/home");
    const row = page.locator('main a[href^="/schedule"]').first();
    await expect(row).toBeVisible();
    await expect(
      bar(page).getByRole("link", { name: /^Sign in/, includeHidden: true }),
    ).toBeAttached({ timeout: 20_000 });
    await row.click();
    await expect(page).toHaveURL(/\/schedule/);
    await expect(
      products(page).getByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("aria-current", "page", { timeout: 20_000 });
    expect(hydration).toEqual([]);
  });

  test("a tab bar whose code doesn't arrive leaves the page standing, its tabs plain links that still go", async ({
    page,
    context,
  }) => {
    const cut = /\/(tab-bar|ui\/tab-bar-item)[^/]*\.(tsx|js)(\?|$)/;
    // Once the code has been asked for and failed: before, "online" could
    // fire while the first request was still on its way, on a cold server
    // (CI), and the test was of nothing (review round 10).
    let failed: () => void = () => {};
    const asked = new Promise<void>((resolve) => {
      failed = resolve;
    });
    await page.route(cut, async (route) => {
      await route.abort("internetdisconnected");
      failed();
    });
    await page.setViewportSize({ width: 1452, height: 900 });
    await page.goto("/home");
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    await expect(
      bar(page).getByRole("link", { name: /^Sign in/, includeHidden: true }),
    ).toBeAttached({ timeout: 20_000 });
    // The page stands, not the router's failure state, with its products.
    await expect(page.getByText("This page didn't load")).toHaveCount(0);
    await expect(products(page).getByRole("link")).toHaveCount(5);
    // Back online, the page still stands, and its tabs still go where they
    // say, as plain links if need be. The frame is asked for again, but a
    // browser may keep the failed fetch for the page's life (Chromium 153
    // does), so nothing here waits on it coming alive: no reload to force
    // it, which could lose what's being typed (owner, review round 10;
    // docs/decisions.md, "A frame whose code didn't arrive stays as served").
    await asked;
    await page.unroute(cut);
    await context.setOffline(true);
    await context.setOffline(false);
    await expect(heading).toBeVisible();
    await expect(page.getByText("This page didn't load")).toHaveCount(0);
    await products(page).getByRole("link", { name: "Schedule" }).click();
    await expect(page).toHaveURL(/\/schedule/);
    await expect(
      products(page).getByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("aria-current", "page", { timeout: 20_000 });
  });

  test("keeps Reviews in the app while our pages are off: the thin page", async ({
    page,
  }) => {
    await page.route("**/api/me", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.flags.reviewsPages = false;
      await route.fulfill({ response, json });
    });
    // No tab leaves the app (the owner, Dec 9: "Make Reviews a thin page
    // inside Terpsicle").
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/home");
    const reviews = products(page).getByRole("link", { name: /^Reviews/ });
    await expect(reviews).toHaveAttribute("href", "/reviews");
    await expect(reviews).not.toHaveAttribute("target", "_blank");
  });
});

test.describe("on a phone", { tag: "@phone" }, () => {
  test.skip(
    ({ isMobile }) => !isMobile,
    "A desktop has the top bar's products",
  );

  test("the tab bar draws Plan from its first paint, and the account's place too", async ({
    page,
  }) => {
    // The first visit learns what's on; the next draws it before React does.
    await page.goto("/home");
    await expect(
      page.getByRole("navigation", { name: "Tab bar" }).getByRole("link"),
    ).toHaveCount(6);
    // The first visit's whole load first, its frame included: a reload
    // that cuts its module graph short makes WebKit report the dev
    // client's import as failed ("Importing a module script failed",
    // review round 11 CI), an error of the page being left, not this one.
    await pageHydrated(page);
    const tabShifts = await recordShifts(page, "[data-tab-bar]");
    // The bar too: its "Sign in" kept its width as the web font came in.
    const barShifts = await recordShifts(page, '[data-slot="app-bar"]');
    await coldReload(page);
    await expect(
      page.getByRole("navigation", { name: "Tab bar" }).getByRole("link", {
        name: /^Plan/,
      }),
    ).toBeVisible();
    // Settled: the account has answered.
    await expect(page.getByTestId("account-placeholder")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
    expect(await tabShifts()).toEqual([]);
    expect(await barShifts()).toEqual([]);
    await expect(products(page)).toBeHidden();
  });
});
