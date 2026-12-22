import { expect, type Page, test } from "@playwright/test";
import { accountArea, frameHydrated } from "./account";
import { scan } from "./axe";
import { withDemoPlans } from "./demo-plans";
import { keyboard } from "./phone-keyboard";
import { liveToasts } from "./toasts";

// The phone's tab bar (docs/decisions.md, "Phones get a tab bar"; CONTEXT.md,
// "Tab bar"): Home and the five products, six tabs from 320 points up, each a
// link 44px tall and, from 360, 44px wide; the one you're on is current, a
// pill with its name. The workbench drawer rests on it and covers it at full; the
// keyboard, while it's up, and a Chat room take its place; toasts sit above it and
// sheets cover it, wherever they open from. The
// phone's term and plan are one control in the family bar, opening one sheet.

test.skip(({ isMobile }) => !isMobile, "the tab bar is a phone's");

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const TABS = ["Home", "Schedule", "Reviews", "Chat", "Plan", "Todo"];

const tabBar = (page: Page) =>
  page.getByRole("navigation", { name: "Tab bar" });
const drawer = (page: Page) => page.locator("[data-workbench-drawer]");

/** The page's code is running: "Sign in" appears once /api/me answers. */
async function hydrated(page: Page) {
  await expect(
    accountArea(page).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
  await frameHydrated(page);
}

async function box(page: Page, selector: string) {
  const found = await page.locator(selector).first().boundingBox();
  if (!found) throw new Error(`no box for ${selector}`);
  return found;
}

// The widest current tab at the narrowest width: Schedule's name at 320.
for (const [width, path, name] of [
  [320, "/schedule/courses?demo=1", "Schedule"],
  [375, "/chat", "Chat"],
  [393, "/reviews", "Reviews"],
] as const)
  test(`six tabs at ${width}pt, none overlapping, where you are a pill with its name`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto(path);
    await hydrated(page);
    const links = tabBar(page).getByRole("link");
    // Every tab keeps its name for screen readers; only the current one
    // shows it.
    await expect(links).toHaveText(TABS);
    const here = tabBar(page).getByRole("link", { name });
    await expect(here).toHaveAttribute("aria-current", "page");
    await expect(tabBar(page).locator("[aria-current]")).toHaveCount(1);
    // Under 360 the tabs at rest give up a little width, never height.
    const least = width < 360 ? 36 : 44;

    const bar = await box(page, "[data-tab-bar]");
    expect(Math.round(bar.x)).toBe(0);
    expect(Math.round(bar.width)).toBe(width);
    let right = 0;
    for (const tab of TABS) {
      const link = tabBar(page).getByRole("link", { name: tab });
      const size = await link.boundingBox();
      expect(size?.height, tab).toBeGreaterThanOrEqual(44);
      expect(size?.width, tab).toBeGreaterThanOrEqual(least);
      // In order, side by side, all inside the screen.
      expect(size?.x ?? 0, tab).toBeGreaterThanOrEqual(right);
      right = (size?.x ?? 0) + (size?.width ?? 0);
      expect(right, tab).toBeLessThanOrEqual(width);
    }
    // The current tab's name shows whole, not "Sch…"; the others' don't show.
    const label = here.locator("[data-tab-label]");
    await expect
      .poll(() => label.evaluate((el) => el.scrollWidth <= el.clientWidth))
      .toBe(true);
    expect((await label.boundingBox())?.width ?? 0).toBeGreaterThan(0);
    const other = tabBar(page)
      .getByRole("link", { name: "Todo" })
      .locator("[data-tab-label]");
    await expect
      .poll(async () => (await other.boundingBox())?.width ?? 0)
      .toBe(0);
    // The product menu gave its place to the tab bar.
    await expect(
      page.getByRole("banner").getByRole("button", { name: /^Terpsicle/ }),
    ).toBeHidden();
    await scan(page, `tab bar at ${width}`);
  });

// One page load per test, then only taps: a second `page.goto` while the
// first page's lazy chunks are still importing makes WebKit report
// "Importing a module script failed" as the old page unloads.
test("a tap goes there; the tab you're on goes back to the top", {
  tag: "@phone",
}, async ({ page }) => {
  // A short screen, so Home, which scrolls as a page (the window), runs
  // past it once its parts have rendered: until then it's exactly the
  // screen's height, and a scroll would do nothing.
  await page.setViewportSize({ width: 390, height: 480 });
  // A plan on this device: an empty one's Home is one screen's empty state.
  await withDemoPlans(page);
  await page.goto("/home");
  await hydrated(page);
  const home = tabBar(page).getByRole("link", { name: "Home" });
  await expect(home).toHaveAttribute("aria-current", "page");
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollHeight - window.innerHeight,
      ),
    )
    .toBeGreaterThan(200);
  await page.evaluate(() => window.scrollTo(0, 200));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(200);
  await home.tap();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(page).toHaveURL(/\/home$/);

  await tabBar(page).getByRole("link", { name: "Chat" }).tap();
  await expect(page).toHaveURL(/\/chat\/?$/);
  await expect(
    tabBar(page).getByRole("link", { name: "Chat" }),
  ).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    /^Chat rooms/,
  );
});

test("the tab you're on scrolls a workbench's own scroller back to the top", {
  tag: "@phone",
}, async ({ page }) => {
  // Todo is a workbench: the page doesn't scroll, its week does, inside
  // <main>. Signed out, the week is the sample one, longer than this screen.
  await page.setViewportSize({ width: 390, height: 480 });
  await page.goto("/todo");
  await hydrated(page);
  // Whatever scrolls inside <main>, as the tab finds it: waited for until
  // the week has rendered and runs 200px past it.
  const week = (
    await page.waitForFunction(() =>
      [...document.querySelectorAll("main, main *")].find((el) => {
        const { overflowY } = getComputedStyle(el);
        return (
          /auto|scroll/.test(overflowY) &&
          el.scrollHeight - el.clientHeight > 200
        );
      }),
    )
  ).asElement();
  if (!week) throw new Error("nothing scrolls inside <main>");
  await week.evaluate((el) => {
    el.scrollTop = 200;
  });
  await expect.poll(() => week.evaluate((el) => el.scrollTop)).toBe(200);
  await tabBar(page).getByRole("link", { name: "Todo" }).tap();
  await expect.poll(() => week.evaluate((el) => el.scrollTop)).toBe(0);
  // The page itself never moved.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

test("Home leads to Reviews, whose tab is current on its pages", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/home");
  await hydrated(page);
  await page
    .getByRole("main")
    .getByRole("link", { name: "View reviews" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Reviews", level: 1 }),
  ).toBeVisible();
  await expect(tabBar(page)).toBeVisible();
  await expect(tabBar(page).getByRole("link")).toHaveText(TABS);
  await expect(
    tabBar(page).getByRole("link", { name: "Reviews" }),
  ).toHaveAttribute("aria-current", "page");
});

for (const path of ["/nowhere", "/schedule/nowhere"]) {
  test(`a missing page keeps the bar with no tab current, at ${path}`, {
    tag: "@phone",
  }, async ({ page }) => {
    await page.goto(path);
    await hydrated(page);
    await expect(
      page.getByRole("heading", { name: "Nothing's at this address" }),
    ).toBeVisible();
    await expect(tabBar(page)).toBeVisible();
    await expect(tabBar(page).getByRole("link")).toHaveText(TABS);
    await expect(tabBar(page).locator("[aria-current]")).toHaveCount(0);
  });
}

test("the site's own pages keep their own bar, not the tab bar", {
  tag: "@phone",
}, async ({ page }) => {
  // docs/decisions.md
  await page.goto("/privacy");
  await hydrated(page);
  await expect(tabBar(page)).toHaveCount(0);
});

test("the drawer rests on the tab bar, and pulled all the way up covers it", async ({
  page,
}) => {
  await page.goto("/schedule/courses?demo=1");
  await expect(drawer(page)).toBeVisible();
  await expect(tabBar(page)).toBeVisible();
  // The demo's plan has classes: the drawer rests at peek.
  await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
  await expect(page.locator("html")).toHaveAttribute(
    "data-drawer-snap",
    "peek",
  );
  // At peek, one 56px row sits on the bar: the tool and its status, with
  // no strip and none of the panel.
  const bar = await box(page, "[data-tab-bar]");
  const peek = page.locator("[data-drawer-peek]");
  await expect
    .poll(async () => {
      const row = await peek.boundingBox();
      return row ? Math.round(bar.y - (row.y + row.height)) : null;
    })
    .toBeGreaterThanOrEqual(0);
  expect(Math.round((await peek.boundingBox())?.height ?? 0)).toBe(56);
  await expect(
    page.getByRole("navigation", { name: "Tools", exact: true }),
  ).toHaveCount(0);

  // At full, the tab bar steps aside; any lower snap brings it back.
  await page.getByRole("button", { name: "Raise the panel" }).tap();
  await expect(drawer(page)).toHaveAttribute("data-snap", "half");
  await expect(tabBar(page)).toBeVisible();
  await page.getByRole("button", { name: "Raise the panel" }).tap();
  await expect(drawer(page)).toHaveAttribute("data-snap", "full");
  await expect(tabBar(page)).toBeHidden();
  await page.getByRole("button", { name: "Lower the panel" }).tap();
  await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
  await expect(tabBar(page)).toBeVisible();
});

test("a sheet covers it, even one opened from inside the drawer", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/schedule/course/CMSC351?demo=1");
  // Playwright can't give the page real safe areas; an iPhone's, by name.
  await page.addStyleTag({
    content: ":root { --safe-top: 47px; --safe-bottom: 34px; }",
  });
  await expect(tabBar(page)).toBeVisible();
  // A link rests the drawer at peek: raised, the course shows.
  await page.locator("[data-drawer-peek]").tap();
  await expect(drawer(page)).toHaveAttribute("data-snap", "half");
  // Course details' Reviews preview: a sheet opened inside the workbench
  // drawer, which Base UI would nest under the tab bar.
  await drawer(page)
    .getByRole("button", { name: /^\d+ reviews? of / })
    .first()
    .tap();
  const sheet = page.locator("[data-slot=sheet]");
  const read = sheet.getByRole("link", { name: "View reviews" });
  await expect(read).toBeVisible();
  await expect(sheet).not.toHaveAttribute("data-starting-style");
  // Its last line is above the home indicator, and nothing lies over it.
  await expect
    .poll(async () => {
      const link = await read.boundingBox();
      return link ? Math.round(844 - 34 - (link.y + link.height)) : null;
    })
    .toBeGreaterThanOrEqual(0);
  expect(
    await read.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const top = document.elementFromPoint(
        r.x + r.width / 2,
        r.y + r.height / 2,
      );
      return top !== null && el.contains(top);
    }),
  ).toBe(true);
  // The tab bar is behind the sheet's backdrop, not over it.
  const bar = await box(page, "[data-tab-bar]");
  expect(
    await page.evaluate(
      ({ x, y }) =>
        Boolean(document.elementFromPoint(x, y)?.closest("[data-tab-bar]")),
      { x: bar.x + bar.width / 2, y: bar.y + bar.height / 2 },
    ),
  ).toBe(false);
  await read.tap();
  await expect(page).toHaveURL(/\/reviews\/[^/?]+\?course=CMSC351$/);
});

test("it steps aside for the keyboard and is back once it goes, focus or no", async ({
  page,
}) => {
  await page.goto("/reviews");
  await hydrated(page);
  const field = page.getByPlaceholder(/^Search instructors and courses/);
  // From the tap: the keyboard is on its way.
  await field.tap();
  await expect(field).toBeFocused();
  await expect(tabBar(page)).toBeHidden();
  await keyboard(page, 300);
  await expect(tabBar(page)).toBeHidden();
  // Android's Back puts the keyboard away and leaves the field focused.
  await keyboard(page, 0);
  await expect(tabBar(page)).toBeVisible();
  await expect(field).toBeFocused();
  // A tap on the field brings it back; iOS's ✓ lets go of the field.
  await keyboard(page, 300);
  await expect(tabBar(page)).toBeHidden();
  await field.blur();
  await keyboard(page, 0);
  await expect(tabBar(page)).toBeVisible();
  // A field whose keyboard never comes (a hardware keyboard) gives it back.
  await field.tap();
  await expect(tabBar(page)).toBeHidden();
  await expect(tabBar(page)).toBeVisible();
  await expect(field).toBeFocused();
});

test("a Chat room takes the bottom for its composer", async ({ page }) => {
  await page.goto(`/auth/test?return=${encodeURIComponent("/chat")}`);
  await page.getByRole("button", { name: "Sign in as Test Student" }).click();
  await page.waitForURL((url) => url.pathname.startsWith("/chat"));
  // The first room of the first class, whatever the account's plans hold.
  const room = page
    .getByRole("list", { name: "Your classes" })
    .getByRole("listitem")
    .first()
    .getByRole("button")
    .first();
  await expect(room).toBeVisible({ timeout: 20_000 });
  await expect(tabBar(page)).toBeVisible();
  await room.tap();
  await expect(page).toHaveURL(/\/chat\/[A-Z0-9]+\/[^/?]+/);
  await expect(tabBar(page)).toBeHidden();
  await page
    .getByRole("link", { name: "Your classes" })
    .or(page.getByRole("button", { name: "Your classes" }))
    .tap();
  await expect(page).toHaveURL(/\/chat$/);
  await expect(tabBar(page)).toBeVisible();
});

test("toasts sit above it", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  // A plan on this device, so Home lists what isn't set up, each closable.
  await withDemoPlans(page);
  await page.goto("/home");
  await hydrated(page);
  const close = page
    .locator("[data-home-callout]")
    .first()
    .getByRole("button", { name: /^Close/ });
  await close.tap();
  const toast = liveToasts(page).first();
  await expect(toast).toBeVisible();
  const bar = await box(page, "[data-tab-bar]");
  await expect
    .poll(async () => {
      const t = await toast.boundingBox();
      return t ? Math.round(bar.y - (t.y + t.height)) : null;
    })
    .toBeGreaterThanOrEqual(0);
});

test("the term and the plan are one control, opening the plans sheet", async ({
  page,
}) => {
  await page.goto("/schedule/courses?demo=1");
  const bar = page.getByRole("banner");
  const plans = bar.getByRole("button", { name: /Schedule A/ });
  await expect(plans).toBeVisible();
  // No plan tabs and no second term control on a phone.
  await expect(page.getByRole("navigation", { name: "Schedules" })).toHaveCount(
    0,
  );
  await plans.tap();
  const sheet = page.getByRole("dialog", { name: "Schedules" });
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Spring 2027");
  await expect(
    sheet.getByRole("menuitemradio", { name: /^Schedule A/ }),
  ).toHaveAttribute("aria-checked", "true");
  for (const name of [
    /^New schedule/,
    /^Duplicate Schedule A/,
    /^Delete Schedule A/,
  ])
    await expect(sheet.getByRole("menuitem", { name })).toBeVisible();
  await expect(
    sheet.getByRole("menuitemradio", { name: /^Spring 2027/ }),
  ).toBeVisible();
  await scan(page, "plans sheet");

  await sheet.getByRole("menuitemradio", { name: /^Schedule B/ }).tap();
  await expect(sheet).toBeHidden();
  await expect(bar.getByRole("button", { name: /Schedule B/ })).toBeVisible();

  // A new plan opens, and Delete (pressed twice) has Undo.
  await bar.getByRole("button", { name: /Schedule B/ }).tap();
  await page.getByRole("menuitem", { name: /^New schedule/ }).tap();
  await expect(bar.getByRole("button", { name: /Schedule C/ })).toBeVisible();
  await bar.getByRole("button", { name: /Schedule C/ }).tap();
  // Press twice: the first tap asks in place.
  await page.getByRole("menuitem", { name: /^Delete Schedule C/ }).tap();
  await page.getByRole("menuitem", { name: "Delete Schedule C?" }).tap();
  await expect(bar.getByRole("button", { name: /Schedule C/ })).toHaveCount(0);
  await expect(
    liveToasts(page).getByRole("button", { name: "Undo" }),
  ).toBeVisible();
});
