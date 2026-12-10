import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "../sidebar";

// One chip size (docs/RULES.md, C1), and nothing in a row of chips that
// looks like a smaller one: every control beside a chip shares its height
// and its type size. `chip.test.tsx` keeps every `<Chip>` at the one size;
// this catches what isn't a `<Chip>` at all (review round 7: the Sections
// header's 24px, 12px "Grades ↓" beside the 28px, 14px "Only fits").

test.use({ viewport: { width: 1280, height: 800 } });

/**
 * In each row that holds a chip: every other control whose height or type
 * size isn't the chips'. A row is the chip's nearest flex or grid ancestor
 * with another control in it.
 */
function oddOnes(page: Page) {
  return page.evaluate(() => {
    const CONTROLS = "button, a[href], [role=button]";
    const out: string[] = [];
    const seen = new Set<Element>();
    let rows = 0;
    for (const chip of document.querySelectorAll<HTMLElement>("[data-chip]")) {
      if (!chip.checkVisibility() || chip.offsetHeight === 0) continue;
      let row = chip.parentElement;
      while (row && row !== document.body) {
        const display = getComputedStyle(row).display;
        const others = [...row.querySelectorAll<HTMLElement>(CONTROLS)].filter(
          (el) => !el.closest("[data-chip]") && el.checkVisibility(),
        );
        if (
          /flex|grid/.test(display) &&
          (others.length > 0 || row.querySelectorAll("[data-chip]").length > 1)
        )
          break;
        row = row.parentElement;
      }
      if (!row || seen.has(row)) continue;
      seen.add(row);
      rows++;
      const size = getComputedStyle(chip).fontSize;
      const height = chip.getBoundingClientRect().height;
      for (const el of row.querySelectorAll<HTMLElement>(CONTROLS)) {
        if (!el.checkVisibility() || el.offsetHeight === 0) continue;
        const own = el.closest<HTMLElement>("[data-chip]");
        const target = own ?? el;
        const box = target.getBoundingClientRect();
        const font = getComputedStyle(target).fontSize;
        // A chip's words, not its unseen copies.
        const words = (e: HTMLElement) =>
          (
            (e.matches("[data-chip]")
              ? e.querySelector(":scope > :not([aria-hidden])")
              : e
            )?.textContent ?? ""
          )
            .trim()
            .slice(0, 24);
        if (Math.abs(box.height - height) > 0.5 || font !== size)
          out.push(
            `"${words(target)}" ${box.height}px ${font} beside "${words(chip)}" ${height}px ${size}`,
          );
      }
    }
    return { rows, out };
  });
}

test("every control in a row of chips is a chip's size", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the sidebar at 1280");
  const found: string[] = [];
  let rows = 0;
  const check = async (where: string) => {
    const result = await oddOnes(page);
    rows += result.rows;
    for (const odd of result.out)
      if (!found.some((f) => f.endsWith(odd))) found.push(`${where}: ${odd}`);
  };

  // Search's filters.
  await page.goto("/schedule/search?demo=1");
  await expect(page.getByTestId("search-filters")).toBeVisible({
    timeout: 20_000,
  });
  await check("Search");

  // A course's details: the Sections header ("Only fits" and its jump to
  // the grades) and the grades' own chips.
  await page.goto("/schedule/course/CMSC131?demo=1");
  await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByTestId("sections").getByRole("button", { name: "Only fits" }),
  ).toBeVisible();
  await check("CMSC131's sections");
  await page
    .getByTestId("grade-bars")
    .first()
    .scrollIntoViewIfNeeded({ timeout: 20_000 });
  await check("CMSC131's grades");

  // A block's days and presets.
  await openScheduleTool(page, false, "Blocks");
  await page
    .getByRole("button", { name: /^Add a block/ })
    .first()
    .click();
  await check("Blocks");

  expect(rows, "rows of chips measured").toBeGreaterThan(2);
  expect(found).toEqual([]);
});
