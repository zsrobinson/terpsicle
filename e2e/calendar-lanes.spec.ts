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

/**
 * Every class, "+N" block or section that shows no words, or a bare number
 * ("2", "351"; a "+2" beside a named lane is fine), and every line cut short.
 */
function blankOrCut(page: Page) {
  return page.evaluate(`(() => {
    const week = document.querySelector('[data-calendar-scroll]');
    const blocks = [...week.querySelectorAll('button[data-course], [data-more], button[data-ghost]')];
    const out = [];
    for (const b of blocks) {
      const name = (b.dataset.course || (b.dataset.more ? '+' + b.dataset.more : 'section ' + b.dataset.ghost)) + ' on ' + b.closest('[data-day]').dataset.day;
      // A class whose top a course's section is drawn over says nothing
      // there (the section names it); any other block says something.
      const box = b.getBoundingClientRect();
      const top = document.elementFromPoint(box.left + box.width / 2, box.top + 6);
      const covered = top && !b.contains(top) && top.closest('[data-ghost]');
      if (!b.innerText.trim()) { if (!covered) out.push(name + ': no words'); }
      else if (/^\\d+$/.test(b.innerText.trim())) out.push(name + ': only "' + b.innerText.trim() + '"');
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

// Review round 14: bare "2" and "3" blocks at 768px with a sidebar saved
// at 367px (the calendar 338px, its days 54px), and about 14 blank blocks
// on a 320px phone's course details. A too-narrow day merges as 390's do,
// naming its first class ("CMSC351 +2"), and a tablet's sidebar holds its
// minimum.
test("a day too narrow for two lanes names its first class: never a bare count", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a small phone");
  // The smallest phone the week opens on (22rem): its days are 62px.
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/schedule?plan=${EIGHT}`);
  await page.getByRole("radio", { name: /^Week/ }).click({ timeout: 30_000 });
  const week = page.getByRole("region", { name: "Week calendar" });
  await expect(week.locator("[data-course]").first()).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate("document.fonts.ready.then(() => true)");
  await page.waitForTimeout(500);
  expect((await blankOrCut(page)).out).toEqual([]);
  // Monday's three at 10: STAT400, CMSC351 and PSYC100 in one block,
  // where a bare "3" stood.
  await expect(week.locator('[data-day="M"] [data-more]').first()).toHaveText(
    /^STAT400\s*\+2$|^STAT\s*400\s*\+2$/,
  );
});

test("a course's sections on a 320px phone: every class and section says something", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a small phone");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/schedule/course/CMSC351?plan=${EIGHT}`);
  const week = page.getByRole("region", { name: "Week calendar" });
  await expect(week.locator("[data-ghost]").first()).toBeVisible({
    timeout: 30_000,
  });
  await page.evaluate("document.fonts.ready.then(() => true)");
  await page.waitForTimeout(500);
  const { out } = await blankOrCut(page);
  expect(out).toEqual([]);
});

test("a tablet's sidebar holds its minimum, so two classes fit side by side", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a tablet");
  // A width chosen on a wider screen.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`/schedule?plan=${EIGHT}`);
  const week = page.getByRole("region", { name: "Week calendar" });
  await expect(week.locator("[data-course]").first()).toBeVisible({
    timeout: 30_000,
  });
  await page.getByRole("separator", { name: "Sidebar width" }).focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.setViewportSize({ width: 768, height: 900 });
  await page.waitForTimeout(500);
  const sidebar = await page
    .getByRole("complementary", { name: "Sidebar" })
    .boundingBox();
  expect(Math.round(sidebar?.width ?? 0)).toBe(320);
  const day = await week.locator('[data-day="M"]').boundingBox();
  // Two lanes of at least 29px inside their 2px margins.
  expect(day?.width ?? 0).toBeGreaterThanOrEqual(66);
  await page.evaluate("document.fonts.ready.then(() => true)");
  await page.waitForTimeout(500);
  expect((await blankOrCut(page)).out).toEqual([]);
});

// Review round 14 (Screens): at 390px GEOL204's sections lay over
// CMSC330 and ENGL393, whose "CMSC" / "330" and "ENGL" / "393" were drawn
// under its "GEOL204" and "×6". A class a section is drawn over says
// nothing there: no word is ever under another block.
for (const width of [320, 390])
  for (const [name, path] of [
    ["GEOL204's sections in the demo", "/schedule/course/GEOL204?demo=1"],
    ["CMSC351's in eight courses", `/schedule/course/CMSC351?plan=${EIGHT}`],
  ] as const)
    test(`no word on the week is under another block: ${name} at ${width}px`, {
      tag: "@phone",
    }, async ({ page, isMobile }) => {
      test.skip(!isMobile, "a phone's course details");
      await page.setViewportSize({ width, height: 844 });
      await page.goto(path);
      const week = page.getByRole("region", { name: "Week calendar" });
      await expect(week.locator("[data-ghost]").first()).toBeVisible({
        timeout: 30_000,
      });
      await page.evaluate("document.fonts.ready.then(() => true)");
      await page.waitForTimeout(500);
      const under = await week.evaluate((root) => {
        const out: string[] = [];
        const blocks = "button[data-course], [data-more], [data-ghost]";
        for (const line of root.querySelectorAll<HTMLElement>(
          "[data-code-line]",
        )) {
          const own = line.closest(blocks);
          const r = line.getBoundingClientRect();
          if (!own || r.width === 0) continue;
          const hit = document
            .elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)
            ?.closest(blocks);
          if (hit && hit !== own)
            out.push(
              `"${line.textContent}" of ${own.getAttribute("aria-label")?.slice(0, 30)} under ${hit.getAttribute("aria-label")?.slice(0, 30)}`,
            );
        }
        return out;
      });
      expect(under).toEqual([]);
    });
