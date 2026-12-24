import { expect, type Page, test } from "@playwright/test";
import type { MeResult } from "../src/core/schema";
import { pageHydrated } from "./account";

// /reviews/demo, as someone finds it: from the thin page's one line, which
// is what production shows while our Reviews pages are off. It's the real
// pages over data of its own, so what's tested here is the walk: that it
// holds together, stays in the demo and sends nothing.

const SIGNED_OUT: MeResult = {
  status: "signed-out",
  flags: {
    signIn: true,
    chat: "on",
    reviews: "off",
    seatAlerts: true,
    push: false,
    todo: true,
    plan: true,
    reviewsPages: false,
    authTestMode: false,
  },
};

const BODY =
  "The practice problems are the best way to study, and the homework is where it clicks.";

test.beforeEach(async ({ page }) => {
  // Signed out as production has it, answered here and never by the server:
  // what the demo shows doesn't depend on the account.
  await page.route("**/api/me", (route) => route.fulfill({ json: SIGNED_OUT }));
});

/** Reviews' API and PlanetTerp, asked for anything from here on. */
function watchRequests(page: Page): string[] {
  const sent: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/planetterp/.test(url.host) || /\/api\/reviews/.test(url.pathname))
      sent.push(request.url());
  });
  return sent;
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

test("the demo: find a course, compare who teaches it, and post a review nowhere", {
  tag: ["@critical", "@phone"],
}, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  await page.goto("/reviews");
  // A page left while its scripts still load makes WebKit report a failed
  // import: the page being left, not the demo.
  await pageHydrated(page);
  await page.getByRole("link", { name: "See a demo" }).click();
  await expect(page).toHaveURL(/\/reviews\/demo$/);
  await expect(
    page.getByText(/^A demo: real ratings and grades/),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]').last()).toHaveAttribute(
    "content",
    /noindex/,
  );
  await pageHydrated(page);
  const sent = watchRequests(page);

  await page
    .getByRole("combobox", { name: "Search instructors and courses" })
    .first()
    .fill("cmsc 351");
  await page
    .getByRole("listbox")
    .getByRole("option", { name: /CMSC351\s*Algorithms/ })
    .click();
  await expect(page).toHaveURL(/\/reviews\/demo\/cmsc351$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "CMSC351 Algorithms" }),
  ).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  await page
    .getByRole("list", { name: "Taught it before" })
    .or(page.getByRole("list", { name: /^Teaching in / }))
    .getByRole("link", { name: "Clyde Kruskal" })
    .click();
  await expect(page).toHaveURL(/\/reviews\/demo\/kruskal\?course=CMSC351$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Clyde Kruskal" }),
  ).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Write a review" }).click();
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("slider", { name: "Rating" }).focus();
  await page.keyboard.press("End");
  await form.getByLabel("Your review").fill(BODY);
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(form).toHaveCount(0);
  await expect(
    page.locator("article[data-review]").filter({ hasText: BODY }),
  ).toBeVisible();

  // Nothing went anywhere, and it's gone on a reload.
  expect(sent).toEqual([]);
  await page.reload();
  await pageHydrated(page);
  await expect(
    page.getByRole("heading", { level: 1, name: "Clyde Kruskal" }),
  ).toBeVisible();
  await expect(page.getByText(BODY)).toHaveCount(0);

  await page.getByRole("link", { name: "Leave the demo" }).click();
  await expect(page).toHaveURL(/\/reviews$/);
  expect(errors).toEqual([]);
});

test("a filter changes what's shown where it stands", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/reviews/demo/cmsc351");
  await pageHydrated(page);
  const chart = page.getByTestId("grade-bars");
  /** Where the section sits: a term's grades change its bars, not its place. */
  const height = async () => (await chart.boundingBox())?.height;
  const before = await height();
  await page.getByRole("combobox", { name: "Grades from" }).click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await expect(page).toHaveURL(/\?term=202508$/);
  await expect(
    page.getByText(/students in Fall 2025, from PlanetTerp/),
  ).toBeVisible();
  expect(await height()).toBe(before);

  // The reviews' filters are the address too, so a link keeps them.
  await page.getByRole("combobox", { name: "Rating", exact: true }).click();
  await page.getByRole("option", { name: "Under 3 stars" }).click();
  await expect(page).toHaveURL(/rating=low/);
  await expect(page.getByText("No reviews rated under 3 stars.")).toBeVisible();
});

test("Back from someone far down a course's instructors lands on them again", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/reviews/demo/math140");
  await pageHydrated(page);
  await page.getByRole("combobox", { name: "Sort instructors" }).click();
  await page.getByRole("option", { name: "Highest GPA" }).click();
  await page.getByRole("button", { name: /^Show \d+ more$/ }).click();
  await expect(page).toHaveURL(/by=gpa/);
  await expect(page).toHaveURL(/all=1/);
  const last = page
    .getByRole("list", { name: "Taught it before" })
    .getByRole("link")
    .last();
  await last.scrollIntoViewIfNeeded();
  const name = await last.innerText();
  await last.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await page.goBack();
  await expect(page.getByRole("link", { name, exact: true })).toBeInViewport();
  await expect(
    page.getByRole("combobox", { name: "Sort instructors" }),
  ).toHaveText("Highest GPA");
});

test("the rating's math opens to a tap as to a hover", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  await page.goto("/reviews/demo/cmsc351");
  await pageHydrated(page);
  const rating = page
    .getByRole("button", { name: /from [\d,]+ reviews/ })
    .first();
  const math = page.getByRole("tooltip").filter({ hasText: /reviews/ });
  if (isMobile) await rating.tap();
  else await rating.hover();
  await expect(math).toBeVisible();
});
