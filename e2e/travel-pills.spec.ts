import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";

// A travel pill never covers a block's words (docs/RULES.md, T9). Between
// back-to-back classes in narrow columns, pills sat over "351" and "400"
// and hid MATH240's code entirely, leaving "11am" (review round 12, at 390,
// 768 and 1024px). A pill goes in its gap, moves a little up or down or to
// the column's edge, shows its icon alone, or isn't drawn.

// Eight courses, three of them side by side at 10am on MWF, with walks
// from 9am and on to 11am: the densest week the mock catalog makes.
const DENSE = encodeShare({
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

/** Every pill on the week that covers a line of a block's words. */
function coveredWords(page: Page) {
  return page.evaluate(`(() => {
    const week = document.querySelector('[data-calendar-scroll]');
    const words = [];
    for (const block of week.querySelectorAll('button[data-course], [data-ghost], button.stripes')) {
      const b = block.getBoundingClientRect();
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent.trim() || n.parentElement.closest('.sr-only')) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        for (const r of range.getClientRects()) {
          // The part the block shows: it clips at its edge.
          const top = Math.max(r.top, b.top), bottom = Math.min(r.bottom, b.bottom);
          const left = Math.max(r.left, b.left), right = Math.min(r.right, b.right);
          if (bottom - top >= 1 && right - left >= 1)
            words.push({ text: n.textContent.trim(), course: block.getAttribute('data-course') ?? 'block', top, bottom, left, right });
        }
      }
    }
    const pills = [...week.querySelectorAll('[data-verdict] > span')];
    const hits = [];
    for (const pill of pills) {
      const p = pill.getBoundingClientRect();
      for (const w of words)
        if (p.left < w.right - 0.5 && p.right > w.left + 0.5 && p.top < w.bottom - 0.5 && p.bottom > w.top + 0.5)
          hits.push((pill.textContent || 'icon') + ' over ' + w.course + ' "' + w.text + '"');
    }
    return { pills: pills.length, hits };
  })()`) as Promise<{ pills: number; hits: string[] }>;
}

// A phone's week at 390 (the mobile project), a laptop's at the rest.
for (const width of [390, 768, 1024, 1280])
  test(`no travel pill covers a block's words, at ${width}px`, {
    tag: width < 600 ? "@phone" : "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 600, "one project per width");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/schedule?plan=${DENSE}`);
    const week = page.getByRole("region", { name: "Week calendar" });
    // A phone opens on the day: its week is where the pills crowd.
    if (isMobile) {
      const weekView = page.getByRole("radio", { name: /^Week/ });
      await weekView.click({ timeout: 30_000 });
    }
    await expect(week.locator("[data-verdict]").first()).toBeVisible({
      timeout: 30_000,
    });
    for (const height of [900, 700]) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(500);
      const { pills, hits } = await coveredWords(page);
      // Walks still show: moved aside, not all dropped.
      expect(pills, `pills at ${width}x${height}`).toBeGreaterThan(5);
      expect(hits, `at ${width}x${height}`).toEqual([]);
    }
  });
