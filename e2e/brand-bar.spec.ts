import { expect, type Page, test } from "@playwright/test";
import { accountArea, pageHydrated } from "./account";

// The brand pieces (the owner, 2026-09-28): the "Early access" chip and its
// note, "Buy Terpsicle a coffee" in the account menu (at every width since
// the top bar came back: docs/decisions.md "One top bar on every page"),
// the ink monogram, and `/`'s header, which never says "Sign in" to someone
// who's signed in.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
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

test("the bar says Early access, and the account menu says why", async ({
  page,
  isMobile,
}) => {
  await page.goto("/reviews");
  await hydrated(page);
  const chip = page.getByTestId("early-access").filter({ visible: true });
  if (!isMobile) await page.setViewportSize({ width: 1680, height: 900 });
  if (!isMobile) {
    // Beside the wordmark, from 1680px, on every bar alike (docs/RULES.md,
    // R-A: below that the scheduler's tabs need its room).
    await expect(bar(page).getByTestId("early-access")).toBeVisible();
    await expect(chip).toContainText("Early access");
    await chip.hover();
    await expect(page.getByRole("tooltip")).toContainText(NOTE);
  } else await expect(chip).toHaveCount(0);
  // A phone's bar has no room for the chip: its menu says it (§2.5).
  await accountArea(page).getByRole("button", { name: "More" }).click();
  if (isMobile)
    await expect(page.getByRole("menu").getByText(NOTE)).toBeVisible();
  else await expect(page.getByRole("menu").getByText(NOTE)).toHaveCount(0);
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
  // context where it has one, the product's name otherwise, before any
  // scroll.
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
    "/reviews",
    "/chat",
    "/plan",
    "/todo",
    "/settings",
    "/settings/travel-times",
  ]) {
    await page.goto(path);
    await expect.poll(leading, { message: path }).not.toBe("");
  }
  await page.goto("/reviews/cmsc131");
  await expect(bar(page).locator("[data-phone-title]")).toHaveText("CMSC131");
});
