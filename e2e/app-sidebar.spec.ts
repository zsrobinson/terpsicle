import { expect, type Page, test } from "@playwright/test";
import { frameHydrated, pageHydrated } from "./account";
import { scan } from "./axe";
import { signInNewUser } from "./test-user";

// The desktop sidebar (docs/design/hybrid.md §2) and a frame that doesn't
// move as the page loads: from md, Home and the five products with their
// marks, the account and what was the bar's end at its foot, folding to a
// rail of marks that stays folded; on a phone, a tab bar that draws Plan
// from its first paint (~/lib/boot-hints).

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Terpsicle" });

/**
 * A reload with nothing cached, as a visit days later: the web font comes
 * over the network again, so a swap from the fallback would show. The
 * frame's marks on <html> stay, as they do between visits.
 */
async function coldReload(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.clearBrowserCache");
  await cdp.detach();
  await page.reload();
}

/** Where the page's own content starts: after the sidebar's width. */
const pageStart = (page: Page) =>
  page
    .locator("[data-sheet-indent]")
    .evaluate((el) => Number.parseFloat(getComputedStyle(el).paddingLeft));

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

test.describe("on a desktop", () => {
  test.skip(({ isMobile }) => isMobile, "A phone has the tab bar");

  test("has Home and the products, the one you're in marked, and the account at its foot", async ({
    page,
  }) => {
    await page.goto("/schedule?demo=1");
    const nav = sidebar(page).getByRole("navigation", { name: "Products" });
    await expect(nav.getByRole("link")).toHaveText([
      "Home",
      "Schedule",
      "Reviews",
      "Chat",
      "Plan",
      "Todo",
    ]);
    await expect(nav.getByRole("link", { name: "Schedule" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    // What the bar's end held: Feedback and the account (signed out, Sign
    // in), now at the sidebar's foot and nowhere in the bar.
    await expect(sidebar(page).getByTestId("feedback-button")).toBeVisible();
    await expect(
      sidebar(page).getByRole("button", { name: /^Sign in/ }),
    ).toBeVisible();
    await expect(
      page.getByRole("banner").getByRole("button", { name: /^Sign in/ }),
    ).toHaveCount(0);
    await expect(
      page.getByRole("banner").getByRole("navigation", { name: "Products" }),
    ).toHaveCount(0);
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      await scan(page, `the sidebar (${colorScheme})`);
    }
  });

  test("folds to its marks, keeps their names, and stays folded", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1452, height: 900 });
    await page.goto("/home");
    await pageHydrated(page);
    const width = async () =>
      Math.round((await sidebar(page).boundingBox())?.width ?? 0);
    await expect.poll(width).toBe(224);
    await sidebar(page)
      .getByRole("button", { name: "Fold the sidebar to its marks" })
      .click();
    await expect.poll(width).toBe(48);
    // Its marks keep their names for a screen reader and a tooltip.
    const chat = sidebar(page).getByRole("link", { name: "Chat" });
    await expect(chat).toBeVisible();
    await chat.hover();
    await expect(page.getByRole("tooltip")).toHaveText("View chat");
    // The page makes room by it: it starts where the sidebar ends.
    await expect.poll(() => pageStart(page)).toBe(48);
    // As it was left, from the next page's first paint.
    const shifts = await recordShifts(page, "[data-app-sidebar-frame]");
    await page.reload();
    await expect.poll(width).toBe(48);
    expect(await shifts()).toEqual([]);
    await sidebar(page)
      .getByRole("button", { name: "Open the sidebar" })
      .click();
    await expect.poll(width).toBe(224);
  });

  test("signed in, its foot is one row that doesn't move as the account answers", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1452, height: 900 });
    await signInNewUser(page, "/todo");
    const foot = sidebar(page).locator('[data-slot="account-cluster"]');
    const controls = [
      foot.getByTestId("feedback-button"),
      foot.getByRole("button", { name: /^Notifications/ }),
      foot.getByTestId("coffee-button"),
      foot.getByRole("button", { name: /^Account: / }),
    ];
    // Before React and after it: the bell's place and the avatar's are
    // kept from the first paint (~/lib/boot-hints).
    const shifts = await recordShifts(page, "[data-app-sidebar-frame]");
    await page.reload();
    for (const control of controls) await expect(control).toBeVisible();
    await pageHydrated(page);
    expect(await shifts()).toEqual([]);
    // One row, in that order, the account at the end.
    const boxes = await Promise.all(controls.map((c) => c.boundingBox()));
    // Their middles: the avatar's button is shorter than the others.
    const middles = boxes.map((box) =>
      Math.round((box?.y ?? -100) + (box?.height ?? 0) / 2),
    );
    expect(new Set(middles).size, `rows at ${middles}`).toBe(1);
    const xs = boxes.map((box) => box?.x ?? -1);
    expect(xs).toEqual([...xs].sort((a, b) => a - b));
  });

  test("is folded by default where a workbench needs the room", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 900, height: 800 });
    await page.goto("/schedule?demo=1");
    await expect
      .poll(async () =>
        Math.round((await sidebar(page).boundingBox())?.width ?? 0),
      )
      .toBe(48);
  });

  test("is the keyboard's first stop, before the page", async ({ page }) => {
    await page.goto("/home");
    await expect(sidebar(page)).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(
      sidebar(page).getByRole("link", { name: /Terpsicle/ }),
    ).toBeFocused();
  });

  test("a page that changes before the frame arrives gets a new frame, not a broken one", async ({
    page,
  }) => {
    // The frame's chunks held back, as on a slow phone: the page moves on
    // while the sidebar and the tab bar are still the server's HTML.
    const hydration: string[] = [];
    page.on("console", (message) => {
      if (message.type() === "error" && /hydrat/i.test(message.text()))
        hydration.push(message.text().slice(0, 200));
    });
    await page.route(
      /\/(app-sidebar|tab-bar)[^/]*\.(tsx|js)(\?|$)/,
      async (route) => {
        await new Promise((resolve) => setTimeout(resolve, 3000));
        await route.continue();
      },
    );
    await page.setViewportSize({ width: 1452, height: 900 });
    // From Home to another product, Schedule, by a link in the page.
    await page.goto("/home");
    const row = page.locator('main a[href^="/schedule"]').first();
    await expect(row).toBeVisible();
    await expect(
      page
        .locator('[data-slot="app-bar"]')
        .getByRole("button", { name: /^Sign in/, includeHidden: true }),
    ).toBeAttached({ timeout: 20_000 });
    await row.click();
    await expect(page).toHaveURL(/\/schedule/);
    // The new page's frame, drawn for it: Schedule current.
    const products = sidebar(page).getByRole("navigation", {
      name: "Products",
    });
    await expect(products.getByRole("link")).toHaveCount(6, {
      timeout: 20_000,
    });
    await expect(
      products.getByRole("link", { name: "Schedule" }),
    ).toHaveAttribute("aria-current", "page");
    // The page kept its place beside the sidebar all along.
    expect(await pageStart(page)).toBe(224);
    expect(hydration).toEqual([]);
  });

  test("a frame whose code doesn't arrive leaves the page standing, and comes back online", async ({
    page,
    context,
  }) => {
    // The tab bar's code cut off, as offline before it loaded.
    const cut = /\/(tab-bar|ui\/tab-bar-item)[^/]*\.(tsx|js)(\?|$)/;
    await page.route(cut, (route) => route.abort("internetdisconnected"));
    await page.setViewportSize({ width: 1452, height: 900 });
    await page.goto("/home");
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toBeVisible();
    // The page's own code is running (its bar's account has answered).
    await expect(
      page
        .locator('[data-slot="app-bar"]')
        .getByRole("button", { name: /^Sign in/, includeHidden: true }),
    ).toBeAttached({ timeout: 20_000 });
    // The page stands, not the router's failure state, and the frame is
    // the server's still: its links work as links.
    await expect(page.getByText("This page didn't load")).toHaveCount(0);
    await expect(
      sidebar(page)
        .getByRole("navigation", { name: "Products" })
        .getByRole("link"),
    ).toHaveCount(6);
    expect(await pageStart(page)).toBe(224);
    // Back online, the frame is asked for again and comes alive.
    await page.unroute(cut);
    await context.setOffline(true);
    await context.setOffline(false);
    await frameHydrated(page);
    await expect(heading).toBeVisible();
    await expect(page.getByText("This page didn't load")).toHaveCount(0);
  });

  test("sends Reviews to PlanetTerp while our pages are off", async ({
    page,
  }) => {
    await page.route("**/api/me", async (route) => {
      const response = await route.fetch();
      const json = await response.json();
      json.flags.reviewsPages = false;
      await route.fulfill({ response, json });
    });
    await page.goto("/home");
    const reviews = sidebar(page).getByRole("link", { name: /^Reviews/ });
    await expect(reviews).toHaveAttribute("href", /planetterp\.com/);
    await expect(reviews).toHaveAttribute("target", "_blank");
  });
});

test.describe("on a phone", () => {
  test.skip(({ isMobile }) => !isMobile, "A desktop has the sidebar");

  test("the tab bar draws Plan from its first paint, and the account's place too", async ({
    page,
  }) => {
    // The first visit learns what's on; the next draws it before React does.
    await page.goto("/home");
    await expect(
      page.getByRole("navigation", { name: "Tab bar" }).getByRole("link"),
    ).toHaveCount(5);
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
    await expect(sidebar(page)).toBeHidden();
  });
});
