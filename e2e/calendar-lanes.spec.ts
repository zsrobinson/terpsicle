import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";

// Every class on the week says something, whole (docs/RULES.md, T8):
// side-by-side classes too narrow to name fold into one "+N" block, never
// blank coloured lozenges (review round 13: three at Thursday 9:30 at
// 768px), and a place or a time is whole or not drawn ("SYM 02…").

// Eight courses, three of them side by side at 10am on MWF and four on
// Friday: the densest week the mock catalog makes.
const EIGHT = encodeShare({
  v: 1,
  termId: "202701",
  sections: [
    "ENGL101-0101",
    "STAT400-0101",
    "CMSC351-0101",
    "PSYC100-0101",
    "MATH140-0111",
    "CMSC330-0102",
    "ECON200-0105",
    "ENGL393-0101",
  ],
});

/** Every class or "+N" block that shows no words, and every line cut short. */
function blankOrCut(page: Page) {
  return page.evaluate(`(() => {
    const week = document.querySelector('[data-calendar-scroll]');
    const blocks = [...week.querySelectorAll('button[data-course], [data-more]')];
    const out = [];
    for (const b of blocks) {
      const name = (b.dataset.course || '+' + b.dataset.more) + ' on ' + b.closest('[data-day]').dataset.day;
      if (!b.innerText.trim()) out.push(name + ': no words');
      for (const line of b.querySelectorAll('div, span')) {
        if (!line.innerText.trim() || line.children.length > 0) continue;
        const range = document.createRange();
        range.selectNodeContents(line);
        const words = range.getBoundingClientRect();
        const box = line.getBoundingClientRect();
        const block = b.getBoundingClientRect();
        if (words.width > box.width + 0.5 || words.right > block.right - 1 + 0.5)
          out.push(name + ': "' + line.innerText + '" cut');
      }
    }
    return { blocks: blocks.length, more: week.querySelectorAll('[data-more]').length, out };
  })()`) as Promise<{ blocks: number; more: number; out: string[] }>;
}

for (const width of [390, 768, 1024, 1280])
  test(`every class on the week shows whole words, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile !== width < 600, "one project per width");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/schedule?plan=${EIGHT}`);
    if (isMobile)
      await page
        .getByRole("radio", { name: /^Week/ })
        .click({ timeout: 30_000 });
    const week = page.getByRole("region", { name: "Week calendar" });
    await expect(week.locator("[data-course]").first()).toBeVisible({
      timeout: 30_000,
    });
    // Measured in the week's own font, once it's in.
    await page.evaluate("document.fonts.ready.then(() => true)");
    await page.waitForTimeout(500);
    const { blocks, more, out } = await blankOrCut(page);
    expect(out, `at ${width}px`).toEqual([]);
    expect(blocks).toBeGreaterThan(10);
    // Friday's four at 10am don't fit side by side below 1280.
    if (width < 1280) expect(more).toBeGreaterThan(0);
  });

test("a +N block lists what it folds, each opening its course", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a computer's week");
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto(`/schedule?plan=${EIGHT}`);
  const week = page.getByRole("region", { name: "Week calendar" });
  const more = week.locator('[data-day="M"] [data-more]').first();
  await expect(more).toBeVisible({ timeout: 30_000 });
  await expect(more).toHaveText("+2");
  await expect(more).toHaveAccessibleName(/^2 more at this time: /);
  await more.click();
  const list = page.getByRole("dialog", { name: "Classes at this time" });
  await expect(list.getByRole("button")).toHaveCount(2);
  await list.getByRole("button").first().click();
  await expect(page).toHaveURL(/\/schedule\/course\//);
});
