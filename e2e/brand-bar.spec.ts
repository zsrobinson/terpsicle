import { expect, type Page, test } from "@playwright/test";
import { accountArea, pageHydrated } from "./account";
import { haveTextFace } from "./text-face";

// The brand pieces (the owner, 2026-09-28): the "Beta" chip (first "Early
// access") and its note, "Buy Terpsicle a coffee" in the account menu (at every width since
// the top bar came back: docs/decisions.md "One top bar on every page"),
// the ink monogram, and `/`'s header, which never says "Sign in" to someone
// who's signed in.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // These compare places from page to page: in one face throughout.
  await haveTextFace(page);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const NOTE = "Terpsicle's still in active development, so things may change.";

/** The page's code is running: "Sign in" appears once /api/me answers. */
async function hydrated(page: Page) {
  await pageHydrated(page);
  await expect(
    accountArea(page).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
}

async function signIn(page: Page, path: string) {
  await page.goto(`/auth/test?return=${encodeURIComponent(path)}`);
  await page.getByRole("button", { name: "Sign in as Test Student" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/auth"));
}

test("the account menu says the app's in beta", async ({ page }) => {
  await page.goto("/reviews");
  await hydrated(page);
  await accountArea(page).getByRole("button", { name: "More" }).click();
  const note = page.getByRole("menu").getByText(NOTE);
  await expect(note).toBeVisible();
  await expect(note).toHaveText(`Beta: ${NOTE}`);
});

test("the menu is as wide as its rows, and the note wraps under them", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's menu is a sheet, as wide as the screen");
  await page.goto("/reviews");
  await hydrated(page);
  await accountArea(page).getByRole("button", { name: "More" }).click();
  const menu = page.getByRole("menu");
  await expect(menu.getByText(NOTE)).toBeVisible();
  const width = () => menu.evaluate((el) => (el as HTMLElement).offsetWidth);
  const withNote = await width();
  await menu.getByText(NOTE).evaluate((el) => {
    el.style.display = "none";
  });
  // On one line the note made the menu 430px wide for 300px of rows.
  expect(await width()).toBe(withNote);
});

test("Feedback and Support are the bar's from md, the account menu's on a phone", async ({
  page,
  isMobile,
}) => {
  await page.goto("/schedule?demo=1");
  await hydrated(page);
  // The cluster (docs/PRODUCT-MODEL.md §2.2): Feedback, the bell (signed
  // in), Support, then the account, at every desktop width.
  for (const width of isMobile ? [390] : [900, 1280, 1600]) {
    if (!isMobile) await page.setViewportSize({ width, height: 900 });
    await expect(
      page.getByTestId("coffee-button").filter({ visible: true }),
    ).toHaveCount(isMobile ? 0 : 1);
    await expect(
      page.getByTestId("feedback-button").filter({ visible: true }),
    ).toHaveCount(isMobile ? 0 : 1);
  }
  if (!isMobile) return;
  await accountArea(page).getByRole("button", { name: "More" }).click();
  await expect(
    page.getByRole("menuitem", { name: "Send feedback" }),
  ).toBeVisible();
  const link = page.getByRole("menuitem", { name: "Buy Terpsicle a coffee" });
  await expect(link).toHaveAttribute(
    "href",
    "https://buymeacoffee.com/zsrobinson",
  );
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", /noopener/);
});

test("the bar's product marks sit in the same place on every product", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has the tab bar");
  // Eighteen page loads, each waited for till it's the app's.
  test.setTimeout(120_000);
  const productsAt = async () => {
    const box = await bar(page)
      .getByRole("navigation", { name: "Products" })
      .boundingBox();
    return `${box?.x},${box?.y}`;
  };
  for (const width of [1280, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    const places = new Set<string>();
    for (const path of [
      "/schedule?demo=1",
      "/reviews",
      "/plan",
      "/todo",
      "/home",
      "/settings",
    ]) {
      await page.goto(path);
      await hydrated(page);
      places.add(await productsAt());
    }
    expect(places.size, `products at ${width}px: ${[...places]}`).toBe(1);
  }
});

test("signed in, / offers the account and the way back, never Sign in", async ({
  page,
}) => {
  await page.goto("/?stay");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Sign in" })).toBeVisible();

  await signIn(page, "/?stay");
  await expect(
    header.getByRole("link", { name: "Open Terpsicle" }),
  ).toBeVisible();
  await expect(
    header.getByRole("button", { name: "Account: Test Student" }),
  ).toBeVisible();
  await expect(header.getByText("Sign in", { exact: true })).toHaveCount(0);
});

test("the monogram is ink: black in light, paper in dark", async ({ page }) => {
  await signIn(page, "/reviews");
  const monogram = accountArea(page)
    .getByRole("button", { name: /^Account: / })
    .locator("span", { hasText: /^TS$/ });
  await expect(monogram).toBeVisible();
  const colors = () =>
    monogram.evaluate((el) => {
      const style = getComputedStyle(el);
      return { bg: style.backgroundColor, fg: style.color };
    });
  expect(await colors()).toEqual({
    bg: "rgb(16, 15, 15)",
    fg: "rgb(255, 252, 240)",
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect
    .poll(colors)
    .toEqual({ bg: "rgb(255, 252, 240)", fg: "rgb(16, 15, 15)" });
});

test("every phone bar leads with a title, at rest", async ({
  page,
  isMobile,
}) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  test.skip(!isMobile, "phones only");
  // The left side is never empty (docs/DESIGN.md §7.8): the product's
  // context where it has one, its name or the wordmark otherwise, before
  // any scroll. Reviews' is below: its page has the name.
  const leading = () =>
    bar(page).evaluate((el) => {
      const half = el.getBoundingClientRect().width / 2;
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      const words: string[] = [];
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const text = n.textContent?.trim() ?? "";
        if (!text || !n.parentElement) continue;
        const style = getComputedStyle(n.parentElement);
        if (style.visibility === "hidden" || Number(style.opacity) === 0)
          continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const box = range.getBoundingClientRect();
        if (box.width > 0 && box.left < half) words.push(text);
      }
      return words.join(" ");
    });
  for (const path of [
    "/home",
    "/schedule?demo=1",
    "/chat",
    "/plan",
    "/todo",
    "/settings",
    "/settings/travel-times",
  ]) {
    await page.goto(path);
    await expect.poll(leading, { message: path }).not.toBe("");
  }
});

test("a phone's bar names Reviews, then the course once its title is out of sight", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  await page.goto("/reviews/cmsc131");
  await pageHydrated(page);
  const name = bar(page).locator("[data-phone-title]");
  const mark = name.locator("svg, img").first();
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toContainText("CMSC131");
  await expect(mark).toBeVisible();
  // The product's name at rest: never an unnamed mark (the phone audit).
  await expect(name).toHaveText("Reviews");
  const at = await mark.boundingBox();
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(title).not.toBeInViewport();
  await expect(name).toHaveText("CMSC131");
  // The course's code takes the name's place; nothing in the bar moves. To
  // a tenth of a pixel: WebKit rounds the two faces' lines 1/64 px apart.
  const now = await mark.boundingBox();
  if (!at || !now) throw new Error("no mark in the bar");
  for (const side of ["x", "y", "width", "height"] as const)
    expect(now[side], side).toBeCloseTo(at[side], 1);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(name).toHaveText("Reviews");
});

test("Reviews' front page says its name in the bar once its title, the same word, is out of sight", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  await page.goto("/reviews");
  await pageHydrated(page);
  const name = bar(page).locator("[data-phone-title]");
  const title = page.getByRole("heading", { level: 1, name: "Reviews" });
  await expect(title).toBeInViewport();
  await expect(name).toHaveText("");
  await page.evaluate(() => window.scrollTo(0, 400));
  await expect(title).not.toBeInViewport();
  await expect(name).toHaveText("Reviews");
});

// Off the products too: after the wordmark, or a section's way back up.
for (const [path, said, leads] of [
  ["/privacy", "Privacy", "[data-bar-menu] button"],
  ["/settings/connected-apps", "Connected apps", "[data-crumb] a"],
] as const)
  test(`a phone's bar says ${said} once its title is out of sight`, {
    tag: "@phone",
  }, async ({ page, isMobile }) => {
    test.skip(!isMobile, "phones only");
    // Short enough that the page scrolls.
    await page.setViewportSize({ width: 360, height: 300 });
    await page.goto(path);
    await pageHydrated(page);
    const title = page.getByRole("heading", { level: 1 });
    const start = bar(page).locator(leads);
    await expect(start).toBeVisible();
    const rest = await start.boundingBox();
    const pageName = bar(page).locator("[data-page-name]");
    await expect(pageName).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 300));
    await expect(title).not.toBeInViewport();
    await expect(pageName).toHaveText(said);
    expect(await start.boundingBox()).toEqual(rest);
    // Both whole: the name has the room the way back leaves.
    for (const words of [start, pageName])
      expect(
        await words.evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBeLessThanOrEqual(0);
  });

test("a section's title starts where every page's does on a phone, with no gap for a way back", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "phones only");
  const title = page.getByRole("heading", { level: 1 });
  await page.goto("/privacy");
  await pageHydrated(page);
  const at = (await title.boundingBox())?.y;
  await page.goto("/settings/connected-apps");
  await pageHydrated(page);
  await expect(title).toHaveText("Connected apps");
  expect((await title.boundingBox())?.y).toBe(at);
});
