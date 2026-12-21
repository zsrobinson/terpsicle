import { expect, test } from "@playwright/test";
import { pageHydrated } from "./account";

// /reviews/demo, as someone finds it: from the thin page's one line, which
// is what production shows while our Reviews pages are off.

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
  await page.route("**/api/me", async (route) => {
    // A busy dev server can drop one: ask again once.
    const response = await route.fetch().catch(() => route.fetch());
    const json = await response.json();
    json.flags.reviewsPages = false;
    await route.fulfill({ response, json });
  });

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
