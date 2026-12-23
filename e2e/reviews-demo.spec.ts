import { expect, test } from "@playwright/test";
import type { MeResult } from "../src/core/schema";
import { pageHydrated } from "./account";

// /reviews/demo, as someone finds it: from the thin page's one line, which
// is what production shows while our Reviews pages are off.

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
  "The practice exams are the best way to study, and the homework is where it clicks.";

test("the demo: filter the grades, open an instructor, post a review nowhere, and leave", {
  tag: ["@critical", "@phone"],
}, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const sent: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (/planetterp/.test(url.host) || /\/api\/reviews/.test(url.pathname))
      sent.push(request.url());
  });
  // Signed out as production has it, answered here and never by the server:
  // what the demo shows doesn't depend on the account.
  await page.route("**/api/me", (route) => route.fulfill({ json: SIGNED_OUT }));

  await page.goto("/reviews");
  await page.getByRole("link", { name: "See a demo" }).click();
  await expect(page).toHaveURL(/\/reviews\/demo$/);
  await expect(
    page.getByRole("heading", { level: 1, name: /Algorithms$/ }),
  ).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    /noindex/,
  );
  await pageHydrated(page);
  sent.length = 0;

  // A filter changes the bars where they stand: nothing under them moves.
  const chart = page.getByTestId("grade-bars").first();
  const reviews = page.getByRole("heading", { level: 2, name: /^Reviews/ });
  /** How far under the chart's top they are, wherever the page is scrolled. */
  const under = async () => {
    const [top, below] = [
      await chart.boundingBox(),
      await reviews.boundingBox(),
    ];
    if (!top || !below) throw new Error("the chart or the reviews are gone");
    return below.y - top.y;
  };
  const before = await under();
  await expect(chart).toContainText("2.68 average GPA");
  await page.getByRole("combobox", { name: "Instructor" }).click();
  await page.getByRole("option", { name: "Clyde Kruskal" }).click();
  await expect(chart).toContainText("2.46 average GPA");
  await expect(page.getByText("Everyone in CMSC351, all terms")).toBeVisible();
  await expect(page).toHaveURL(/instructor=kruskal/);
  expect(await under()).toBeCloseTo(before, 0);
  // Nor does the average's place push the page wider than its screen.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    ),
  ).toBeLessThanOrEqual(0);

  await page
    .getByRole("list", { name: "Who's taught it" })
    .getByRole("button", { name: "Justin Wyss-Gallifent" })
    .click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Justin Wyss-Gallifent" }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Courses" })).toContainText(
    "CMSC351",
  );

  // On a phone the page behind the sheet has the same button.
  await page.getByRole("button", { name: "Write a review" }).last().click();
  const form = page.getByRole("form", { name: "Write a review" });
  await form.getByRole("slider", { name: "Rating" }).focus();
  await page.keyboard.press("End");
  await form.getByLabel("Your review").fill(BODY);
  await form.getByRole("button", { name: "Post review" }).click();
  await expect(
    page.getByRole("heading", { name: "Nothing was saved" }),
  ).toBeVisible();
  await expect(page.getByRole("list", { name: "Your review" })).toContainText(
    BODY,
  );

  // Done is back at the instructor, and Back at the course.
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Justin Wyss-Gallifent" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "CMSC351", exact: true }).click();
  await expect(
    page.getByRole("heading", { level: 2, name: "Justin Wyss-Gallifent" }),
  ).toHaveCount(0);

  // Nothing went anywhere. (`/reviews` then reads what it shows.)
  expect(sent).toEqual([]);
  await page
    .getByRole("main")
    .getByRole("link", { name: "Reviews", exact: true })
    .click();
  await expect(page).toHaveURL(/\/reviews$/);
  expect(errors).toEqual([]);
});

test("the rating's math opens to a tap as to a hover", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  await page.route("**/api/me", (route) => route.fulfill({ json: SIGNED_OUT }));
  await page.goto("/reviews/demo");
  await pageHydrated(page);
  const rating = page
    .getByRole("button", { name: /from [\d,]+ reviews/ })
    .first();
  const math = page.getByRole("tooltip").filter({ hasText: /reviews/ });
  if (isMobile) await rating.tap();
  else await rating.hover();
  await expect(math).toBeVisible();
});

test("a term the instructor didn't teach keeps them, says so and leads back", {
  tag: "@phone",
}, async ({ page }) => {
  await page.route("**/api/me", (route) => route.fulfill({ json: SIGNED_OUT }));
  await page.goto("/reviews/demo?instructor=kruskal");
  await pageHydrated(page);
  const instructor = page.getByRole("combobox", { name: "Instructor" });
  const term = page.getByRole("combobox", { name: "Term" });
  await expect(instructor).toHaveText("Clyde Kruskal");
  // The menu says which terms he didn't teach, in words.
  await term.click();
  const missed = page
    .getByRole("option")
    .filter({ hasText: "didn't teach" })
    .first();
  const name = (await missed.textContent())?.replace("didn't teach", "").trim();
  if (!name) throw new Error("No term he didn't teach");
  await missed.click();
  // Both stay, and the chart says why it's empty.
  await expect(instructor).toHaveText("Clyde Kruskal");
  await expect(term).toHaveText(name);
  const empty = page.getByTestId("grades-empty");
  await expect(empty).toHaveText(
    new RegExp(`Clyde Kruskal didn't teach this in ${name}\\.`),
  );
  await empty.getByRole("button", { name: "All terms" }).click();
  await expect(term).toHaveText("All terms");
  await expect(instructor).toHaveText("Clyde Kruskal");
  await expect(empty).toHaveCount(0);

  // The other way: a term first, then someone who didn't teach then.
  await term.click();
  await page.getByRole("option", { name }).click();
  // The term's list says "didn't teach" too: wait until it has closed.
  await expect(page.getByRole("option")).toHaveCount(0);
  await instructor.click();
  const other = page.getByRole("option").filter({ hasText: "didn't teach" });
  await expect(other.first()).toBeVisible();
  await other.first().click();
  await expect(term).toHaveText(name);
  await expect(page.getByTestId("grades-empty")).toContainText(
    `didn't teach this in ${name}.`,
  );
});
