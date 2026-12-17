import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "./sidebar";

// One gap between rows in every list: 4px (docs/RULES.md, R2, `ROW_GAP`).
// Measured between neighbouring rows of every list with a gliding fill,
// where the gap is what keeps two filled rows reading as two.

test.use({ viewport: { width: 1440, height: 900 } });

/** In every visible glide list: the gaps between its stacked rows. */
function gaps(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    for (const group of document.querySelectorAll<HTMLElement>(
      "[data-glide]",
    )) {
      if (
        !group.checkVisibility() ||
        group.closest("[role=menu], [data-slot=app-bar], nav")
      )
        continue;
      // Its rows: the items the fill goes to, one per row of a vertical list.
      const rows = [
        ...group.querySelectorAll<HTMLElement>(
          "[data-glide-item], li, [data-course-result]",
        ),
      ]
        .filter((el) => el.checkVisibility() && el.offsetHeight > 0)
        // An item inside another (a row's button) isn't a row.
        .filter((el, _, all) => !all.some((o) => o !== el && o.contains(el)))
        .map((el) => el.getBoundingClientRect());
      for (let i = 1; i < rows.length; i++) {
        const [a, b] = [rows[i - 1], rows[i]];
        if (!a || !b) continue;
        // Stacked in one column only: a grid's next column, or a group's
        // label between them, isn't a gap between rows.
        if (Math.abs(a.left - b.left) > 1 || b.top < a.bottom - 1) continue;
        const gap = Math.round((b.top - a.bottom) * 10) / 10;
        if (gap > 12) continue;
        if (gap !== 4)
          out.push(
            `${group.dataset.glideName ?? group.className.slice(0, 40)}: ${gap}px at y ${Math.round(b.top)}`,
          );
      }
    }
    return out;
  });
}

test("rows sit 4px apart in every list of the scheduler", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar's lists at 1440");
  await page.goto("/schedule?demo=1");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  const found: string[] = [];
  for (const tab of ["Courses", "Problems", "Travel", "Register"]) {
    await openScheduleTool(page, false, tab);
    await expect(page.locator("[data-slot=row-skeleton]")).toHaveCount(0, {
      timeout: 20_000,
    });
    for (const gap of await gaps(page)) found.push(`${tab}: ${gap}`);
  }
  await openScheduleTool(page, false, "Search");
  await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
  await expect(page.locator("[data-course-result]").nth(3)).toBeVisible();
  for (const gap of await gaps(page)) found.push(`Search: ${gap}`);
  await page.locator('[data-course-result="CMSC330"]').first().click();
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  for (const gap of await gaps(page)) found.push(`CMSC330: ${gap}`);
  expect(found).toEqual([]);
});

test("rows sit 4px apart on Plan's board", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the board at 1440");
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(page.locator("li[data-entry-id]").nth(3)).toBeVisible();
  expect(await gaps(page)).toEqual([]);
});
