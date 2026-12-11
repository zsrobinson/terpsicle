import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";

// A walk is drawn only in the gap between the two classes it joins, across
// the lane they share (or both lanes, centred between them), touching no
// block: its pill, whole, where the pill fits; else a gap mark, a 2px bar
// coloured by how tight it is, with the walk's words in its name and its
// tooltip (docs/RULES.md, T9; owner, review round 13). Pills moved aside
// sat under MATH140 and read "MATH140, 6 min, CMSC351", icon-only pills
// were 20px circles 1px from the window's edge, at 390px they landed inside
// MATH140's and CMSC351's blocks, and hiding the pills that didn't fit hid
// the tight walks, the ones in short gaps.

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

/** Every walk drawn outside its own gap or extent, on a block, or at an edge. */
function strayWalks(page: Page) {
  return page.evaluate(`(() => {
    const week = document.querySelector('[data-calendar-scroll]');
    const out = [];
    const walks = [...week.querySelectorAll('[data-verdict]')];
    for (const walk of walks) {
      const mark = walk.dataset.walk === 'mark';
      // What's drawn: the pill, or the mark's bar; and the mark's button.
      const shapes = [walk.firstElementChild.getBoundingClientRect()];
      if (mark) shapes.push(walk.getBoundingClientRect());
      const name = (mark ? 'mark' : walk.textContent) + ' ' + walk.dataset.from + ' > ' + walk.dataset.to;
      const day = walk.closest('[data-day]');
      const col = day.getBoundingClientRect();
      const blocks = [...day.querySelectorAll('button[data-course], button.stripes, [data-more], [data-ghost], [data-removed]')];
      const holds = (b) => [b.dataset.at, ...(b.dataset.holds || '').split(' ')].filter(Boolean);
      const find = (end, side) => blocks.find((b) => holds(b).some((at) => {
        const [key, times] = at.split('@');
        if (!times) return false;
        const [start, finish] = times.split('-');
        const [k, t] = end.split('@');
        return key === k && (side === 'from' ? finish : start) === t;
      }));
      const from = find(walk.dataset.from, 'from');
      const to = find(walk.dataset.to, 'to');
      if (!from || !to) { out.push(name + ': its classes are not drawn'); continue; }
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      shapes.forEach((p, i) => {
        const what = name + (i ? ' (its button)' : '');
        // Within the gap: clear of both boxes (the button may meet their edges).
        if (i ? p.top < a.bottom - 0.5 || p.bottom > b.top + 0.5 : p.top <= a.bottom || p.bottom >= b.top)
          out.push(what + ': outside its gap (' + Math.round(p.top) + '-' + Math.round(p.bottom) + ' in ' + Math.round(a.bottom) + '-' + Math.round(b.top) + ')');
        // Within its two classes' horizontal extent.
        const left = Math.min(a.left, b.left), right = Math.max(a.right, b.right);
        if (p.left < left - 0.5 || p.right > right + 0.5)
          out.push(what + ': outside its classes');
        // Never at the column's, so the window's, edge.
        if (p.left < col.left + 2 || p.right > col.right - 2)
          out.push(what + ': at its column edge');
        for (const block of blocks) {
          const r = block.getBoundingClientRect();
          if (p.left < r.right - 0.5 && p.right > r.left + 0.5 && p.top < r.bottom - 0.5 && p.bottom > r.top + 0.5)
            out.push(what + ': meets ' + (block.dataset.course || block.getAttribute('aria-label')));
        }
      });
      // A pill is whole: its minutes, never its icon alone.
      if (!mark && walk.dataset.verdict !== 'unknown' && walk.dataset.verdict !== 'no-route' && !/\\d+ min/.test(walk.textContent))
        out.push(name + ': not whole');
    }
    const all = [...week.querySelectorAll('[data-walks]')].reduce((n, c) => n + Number(c.dataset.walks), 0);
    return {
      pills: walks.filter((w) => w.dataset.walk === 'pill').length,
      marks: walks.filter((w) => w.dataset.walk === 'mark').length,
      walks: all,
      out,
    };
  })()`) as Promise<{
    pills: number;
    marks: number;
    walks: number;
    out: string[];
  }>;
}

async function openWeek(page: Page, path: string, isMobile: boolean) {
  await page.goto(path);
  // A phone opens on the day: its week is where the walks crowd.
  if (isMobile)
    await page.getByRole("radio", { name: /^Week/ }).click({ timeout: 30_000 });
  await expect(
    page
      .getByRole("region", { name: "Week calendar" })
      .locator("[data-course]")
      .first(),
  ).toBeVisible({ timeout: 30_000 });
}

// A phone's week at 390 (the mobile project), a laptop's at the rest.
for (const width of [390, 768, 1024, 1280])
  test(`each walk's pill or mark is in its own gap, at ${width}px`, {
    tag: width < 600 ? "@phone" : "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 600, "one project per width");
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page, `/schedule?plan=${DENSE}`, isMobile);
    await page.waitForTimeout(500);
    const dense = await strayWalks(page);
    expect(dense.out, `at ${width}x900`).toEqual([]);
    // Most of the 28 walks show, as pills or marks: the rest go where two
    // would share one gap's mark, and are in Travel and Problems.
    expect(dense.walks).toBe(28);
    expect(dense.pills + dense.marks, `at ${width}x900`).toBeGreaterThanOrEqual(
      15,
    );
    // TuTh's 15-minute gaps hold a pill at 1280.
    if (width === 1280) expect(dense.pills).toBeGreaterThanOrEqual(4);
    await page.setViewportSize({ width, height: 700 });
    await page.waitForTimeout(500);
    expect((await strayWalks(page)).out, `at ${width}x700`).toEqual([]);

    // The demo: STAT400 to CMSC351, 8 minutes in a 10-minute gap, on
    // Monday, Wednesday and Friday: a mark where the pill doesn't fit.
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page, "/schedule?demo=1", isMobile);
    await page.waitForTimeout(500);
    const demo = await strayWalks(page);
    expect(demo.out, `the demo at ${width}x900`).toEqual([]);
    expect(demo.pills + demo.marks, `the demo at ${width}x900`).toBe(3);
    if (width < 768) return;
    // Its pills, where the week is tall enough for them.
    await page.setViewportSize({ width, height: 1300 });
    await page.waitForTimeout(500);
    const tall = await strayWalks(page);
    expect(tall.out, `the demo at ${width}x1300`).toEqual([]);
    expect(tall.pills, `the demo at ${width}x1300`).toBe(3);
  });

/** The demo's Monday walk, STAT400 (ESJ) to CMSC351 (CSI). */
const mondayWalk = (page: Page) =>
  page
    .getByRole("region", { name: "Week calendar" })
    .locator('[data-day="M"] [data-verdict]')
    .first();

test("a tight walk's mark is the warning colour and says the walk", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a computer's hover and keys");
  await page.setViewportSize({ width: 1280, height: 900 });
  await openWeek(page, "/schedule?demo=1", false);
  const mark = mondayWalk(page);
  await expect(mark).toHaveAttribute("data-walk", "mark");
  await expect(mark).toHaveAttribute("data-verdict", "tight");
  await expect(mark).toHaveAccessibleName(/^8 min walk, tight\. ESJ to CSI/);
  // The bar is the warning colour, as a tight pill's words are.
  const colours = await mark.evaluate((el) => {
    const probe = document.createElement("span");
    probe.className = "text-warn";
    document.body.append(probe);
    const warn = getComputedStyle(probe).color;
    probe.remove();
    const bar = el.firstElementChild as HTMLElement;
    return { bar: getComputedStyle(bar).backgroundColor, warn };
  });
  expect(colours.bar).toBe(colours.warn);
  await expect(mark).toHaveCSS("cursor", "pointer");
  // Hovered: its words in a tooltip.
  await mark.hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "8 min walk, ESJ to CSI",
  );
  await expect(page.getByRole("tooltip")).toContainText(
    "Tight: 8 min to get there, 10 min between classes.",
  );
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  // Focused: the same.
  await mark.focus();
  await expect(page.getByRole("tooltip")).toContainText(
    "8 min walk, ESJ to CSI",
  );
  // A click opens its details, as a pill's does.
  await mark.click();
  await expect(page).toHaveURL(/\/schedule\/connection\//);
});

test("a tap on a walk's mark shows the walk", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a finger");
  await openWeek(page, "/schedule?demo=1", true);
  const mark = mondayWalk(page);
  await expect(mark).toHaveAttribute("data-walk", "mark");
  await mark.tap();
  const card = page.getByRole("dialog").filter({ hasText: "8 min walk" });
  await expect(card).toContainText("8 min walk, ESJ to CSI");
  await expect(card).toContainText("Tight: 8 min to get there");
  await card.getByRole("button", { name: "See the route" }).tap();
  await expect(page).toHaveURL(/\/schedule\/connection\//);
});
