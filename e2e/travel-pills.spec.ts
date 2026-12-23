import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";
import { showDay } from "./schedule-calendar";

// Only a tight or not-enough walk is drawn on the week: its pill in the gap
// between the two classes it joins, across the part of the column both of
// them span, touching no block, or, where that doesn't fit, a warning
// badge in the top-right corner of the class it goes to. A walk with time
// to spare draws nothing on the grid: Problems' Walks list it (the
// owner, review rounds 13 and 14). Pills moved aside sat under MATH140 and
// read "MATH140, 6 min, CMSC351"; a pill between classes in lanes that
// don't overlap sat over a third class ("14 min" from ECON200 to CMSC298C
// over MATH240's discussion at 1920); and the 2px gap marks read as
// gridlines, in colours of their own.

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

// Tuesday and Thursday: CMSC330 and ENGL393 side by side at 9:30, then
// CMSC298C and MATH140's discussion side by side at 11. ENGL393's tight
// walk to CMSC298C crosses lanes that don't overlap: review round 14's
// ECON200 to CMSC298C.
const CROSSING = encodeShare({
  v: 1,
  termId: "202701",
  sections: ["CMSC330-0102", "ENGL393-0101", "CMSC298C-0101", "MATH140-0111"],
});

/**
 * Every walk drawn where it doesn't belong: a pill outside its own gap or
 * outside the part of the column both its classes span, on a block, or at
 * an edge; a badge anywhere but the top-right corner of the class each of
 * its walks goes to; anything else drawn for a walk.
 */
function strayWalks(page: Page) {
  return page.evaluate(`(() => {
    const week = document.querySelector('[data-calendar-scroll]');
    const out = [];
    const walks = [...week.querySelectorAll('[data-verdict]')];
    let worrying = 0;
    for (const walk of walks) {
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
      const form = walk.dataset.walk;
      if (form === 'badge') {
        const pairs = walk.dataset.walksIn.split(' ');
        worrying += pairs.length;
        const name = 'badge ' + pairs.join(', ');
        // Its name says only walks short of time, one part per walk: a walk
        // with time to spare is never on the grid.
        const parts = walk.getAttribute('aria-label').split('; ');
        if (parts.length !== pairs.length)
          out.push(name + ': its name says ' + parts.length + ' walks');
        for (const part of parts)
          if (!/^(Tight walk|Not enough time to walk): /.test(part))
            out.push(name + ': its name says "' + part + '"');
        if (walk.dataset.verdict !== 'tight' && walk.dataset.verdict !== 'insufficient')
          out.push(name + ': a badge for a walk with time to spare');
        const p = walk.getBoundingClientRect();
        for (const pair of pairs) {
          const [fromAt, toAt] = pair.split('>');
          const to = find(toAt, 'to');
          if (!to) { out.push(name + ': its class is not drawn'); continue; }
          const b = to.getBoundingClientRect();
          // In its own class's bottom-right corner, or, where its words
          // leave that no room, riding its top-right corner, over its top
          // padding (review round 15: never on its first line).
          const riding = Math.abs(p.bottom - (b.top + 4)) <= 1;
          if (p.left < b.left || p.right > b.right + 0.5 || (riding ? p.top < b.top - 17 : p.top < b.top - 0.5) || p.bottom > b.bottom)
            out.push(name + ': not inside ' + (to.dataset.course || to.getAttribute('aria-label')));
          if (b.right - p.right > 2 || (!riding && b.bottom - p.bottom > 2))
            out.push(name + ': not in its corner');
          if (!find(fromAt, 'from')) out.push(name + ': ' + fromAt + ' is not drawn');
        }
        continue;
      }
      if (form !== 'pill') { out.push('a walk drawn as a ' + form); continue; }
      // Only a walk short of time is drawn (owner, review round 14).
      if (walk.dataset.verdict !== 'tight' && walk.dataset.verdict !== 'insufficient') {
        out.push('a ' + walk.dataset.verdict + ' walk drawn: ' + walk.textContent + ' ' + walk.dataset.from + ' > ' + walk.dataset.to);
        continue;
      }
      worrying += 1;
      const p = walk.firstElementChild.getBoundingClientRect();
      const name = walk.textContent + ' ' + walk.dataset.from + ' > ' + walk.dataset.to;
      const from = find(walk.dataset.from, 'from');
      const to = find(walk.dataset.to, 'to');
      if (!from || !to) { out.push(name + ': its classes are not drawn'); continue; }
      const a = from.getBoundingClientRect(), b = to.getBoundingClientRect();
      // In its gap: clear of both its classes' boxes.
      if (p.top <= a.bottom || p.bottom >= b.top)
        out.push(name + ': outside its gap (' + Math.round(p.top) + '-' + Math.round(p.bottom) + ' in ' + Math.round(a.bottom) + '-' + Math.round(b.top) + ')');
      // Across the part of the column both its classes span, so it's under
      // one and over the other, never beside either.
      const left = Math.max(a.left, b.left), right = Math.min(a.right, b.right);
      if (p.left < left - 0.5 || p.right > right + 0.5)
        out.push(name + ': not under ' + from.dataset.course + ' and over ' + to.dataset.course + ' (' + Math.round(p.left - col.left) + '-' + Math.round(p.right - col.left) + ' in ' + Math.round(left - col.left) + '-' + Math.round(right - col.left) + ')');
      // Never at the column's, so the window's, edge.
      if (p.left < col.left + 2 || p.right > col.right - 2)
        out.push(name + ': at its column edge');
      for (const block of blocks) {
        const r = block.getBoundingClientRect();
        if (p.left < r.right - 0.5 && p.right > r.left + 0.5 && p.top < r.bottom - 0.5 && p.bottom > r.top + 0.5)
          out.push(name + ': meets ' + (block.dataset.course || block.getAttribute('aria-label')));
      }
      // A pill is whole: its minutes, never its icon alone.
      if (walk.dataset.verdict !== 'unknown' && walk.dataset.verdict !== 'no-route' && !/\\d+ min/.test(walk.textContent))
        out.push(name + ': not whole');
    }
    const all = [...week.querySelectorAll('[data-walks]')].reduce((n, c) => n + Number(c.dataset.walks), 0);
    return {
      pills: walks.filter((w) => w.dataset.walk === 'pill').length,
      badges: walks.filter((w) => w.dataset.walk === 'badge').length,
      worrying,
      walks: all,
      out,
    };
  })()`) as Promise<{
    pills: number;
    badges: number;
    worrying: number;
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
for (const width of [390, 768, 1024, 1280, 1920])
  test(`each walk's pill is in its own gap, and each tight walk's badge on its own class, at ${width}px`, {
    tag: width < 600 ? "@phone" : "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile !== width < 600, "one project per width");
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page, `/schedule?plan=${DENSE}`, isMobile);
    await page.waitForTimeout(500);
    const dense = await strayWalks(page);
    expect(dense.out, `at ${width}x900`).toEqual([]);
    expect(dense.walks).toBe(28);
    // Every one of its 12 tight and not-enough walks shows, as a pill or
    // on a badge, and nothing else: its 16 walks with time to spare are
    // Walks' alone (owner, review round 14).
    expect(dense.worrying, `at ${width}x900`).toBe(12);
    await page.setViewportSize({ width, height: 700 });
    await page.waitForTimeout(500);
    const short = await strayWalks(page);
    expect(short.out, `at ${width}x700`).toEqual([]);
    expect(short.worrying, `at ${width}x700`).toBe(12);

    // Classes in lanes that don't overlap: never a pill between them.
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page, `/schedule?plan=${CROSSING}`, isMobile);
    await page.waitForTimeout(500);
    const crossing = await strayWalks(page);
    expect(crossing.out, `crossing lanes at ${width}x900`).toEqual([]);
    const tuesday = page
      .getByRole("region", { name: "Week calendar" })
      .locator('[data-day="Tu"]');
    await expect(tuesday.locator('[data-walk="badge"]')).toHaveAccessibleName(
      "Tight walk: 15 of 15 min from ENGL393, TWS to CSI",
    );

    // The demo: STAT400 to CMSC351, 8 minutes in a 10-minute gap, on
    // Monday, Wednesday and Friday: a badge where the pill doesn't fit.
    await openWeek(page, "/schedule?demo=1", isMobile);
    await page.waitForTimeout(500);
    const demo = await strayWalks(page);
    expect(demo.out, `the demo at ${width}x900`).toEqual([]);
    expect(demo.worrying, `the demo at ${width}x900`).toBe(3);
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

/** An element's colour, and the colour a token's text class gives. */
/** An element's fill, and the fill a token's class gives. */
const fills = (page: Page, selector: string, token: string) =>
  page.evaluate(
    ([sel, cls]) => {
      const probe = document.createElement("span");
      probe.className = cls;
      document.body.append(probe);
      const want = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const el = document.querySelector(sel);
      return { got: el ? getComputedStyle(el).backgroundColor : null, want };
    },
    [selector, token] as const,
  );

const colours = (page: Page, selector: string, token: string) =>
  page.evaluate(
    ([sel, cls]) => {
      const probe = document.createElement("span");
      probe.className = cls;
      document.body.append(probe);
      const want = getComputedStyle(probe).color;
      probe.remove();
      const el = document.querySelector(sel);
      return { got: el ? getComputedStyle(el).color : null, want };
    },
    [selector, token] as const,
  );

test("a tight walk's badge is part of its class, in the warning colour, and says the walk", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a computer's hover and keys");
  await page.setViewportSize({ width: 1280, height: 900 });
  await openWeek(page, "/schedule?demo=1", false);
  const badge = mondayWalk(page);
  await expect(badge).toHaveAttribute("data-walk", "badge");
  await expect(badge).toHaveAttribute("data-verdict", "tight");
  await expect(badge).toHaveAccessibleName(
    "Tight walk: 8 of 10 min from STAT400, ESJ to CSI",
  );
  // Filled in Problems' warning tone (review round 15).
  const tone = await fills(
    page,
    '[data-day="M"] [data-walk="badge"]',
    "bg-warn",
  );
  expect(tone.got).toBe(tone.want);
  // In CMSC351's bottom-right corner, and CMSC351's code clear of it.
  const cmsc351 = page
    .getByRole("region", { name: "Week calendar" })
    .locator('[data-day="M"] button[data-course="CMSC351"]');
  const [b, c] = await Promise.all([
    badge.boundingBox(),
    cmsc351.boundingBox(),
  ]);
  expect(b && c && c.x + c.width - (b.x + b.width)).toBeLessThanOrEqual(2);
  expect(b && c && c.y + c.height - (b.y + b.height)).toBeLessThanOrEqual(2);
  const code = cmsc351.locator("[data-code-line]").first();
  const box = await code.boundingBox();
  expect(
    box && b && (box.y >= b.y + b.height || box.x + box.width <= b.x),
  ).toBe(true);
  await expect(badge).toHaveCSS("cursor", "pointer");
  // Hovered: its words in a tooltip.
  await badge.hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "Tight: about 8 min walk, 10 min between",
  );
  await expect(page.getByRole("tooltip")).toContainText("ESJ to CSI · ");
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  // Focused: the same.
  await badge.focus();
  await expect(page.getByRole("tooltip")).toContainText(
    "Tight: about 8 min walk, 10 min between",
  );
  // A click opens its details, as a pill's does.
  await badge.click();
  await expect(page).toHaveURL(/\/schedule\/connection\//);
});

test("a not-enough walk's badge is the problem red, and one badge lists every walk into its class", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a computer's pointer");
  await page.setViewportSize({ width: 1280, height: 900 });
  await openWeek(page, `/schedule?plan=${DENSE}`, false);
  // Friday's CMSC351: from ENGL101 and from ECON200, both short.
  const badge = page
    .getByRole("region", { name: "Week calendar" })
    .locator('[data-day="F"] [data-walk="badge"][data-walks-in*=" "]')
    .first();
  await expect(badge).toHaveAttribute("data-verdict", "insufficient");
  await expect(badge).toHaveAccessibleName(
    /^Not enough time to walk: \d+ of 10 min from \w+, \w+ to \w+; Not enough time to walk: /,
  );
  const tone = await fills(
    page,
    '[data-day="F"] [data-walk="badge"][data-verdict="insufficient"]',
    "bg-error",
  );
  expect(tone.got).toBe(tone.want);
  // Several walks: a click lists them, each with its way to the route.
  await badge.click();
  const card = page.getByRole("dialog");
  await expect(
    card.getByRole("button", { name: /^See the route/ }),
  ).toHaveCount(2);
  await card
    .getByRole("button", { name: /^See the route/ })
    .first()
    .click();
  await expect(page).toHaveURL(/\/schedule\/connection\//);
});

test("a tap on a walk's badge shows the walk", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a finger");
  await openWeek(page, "/schedule?demo=1", true);
  const badge = mondayWalk(page);
  await expect(badge).toHaveAttribute("data-walk", "badge");
  await badge.tap();
  const card = page
    .getByRole("dialog")
    .filter({ hasText: "Tight: about 8 min walk" });
  await expect(card).toContainText("Tight: about 8 min walk, 10 min between");
  await expect(card).toContainText("ESJ to CSI · ");
  await card.getByRole("button", { name: "See the route" }).tap();
  await expect(page).toHaveURL(/\/schedule\/connection\//);
});

test("a phone's day puts each walk between its own two classes, in Problems' tones", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone's day");
  // Review round 14, Friday at 390: "~1 min walk" from CMSC330 to CMSC351
  // sat under PSYC100, "Tight" from CMSC351 to MATH240 under STAT400, and
  // "Not enough time" was amber. The dense plan's Friday has two classes
  // at 9 and four at 10.
  await page.goto(`/schedule?plan=${DENSE}`);
  const days = await showDay(page);
  await days.getByRole("radio", { name: /^Friday/ }).click();
  const day = page.getByRole("region", { name: "Friday's classes" });
  await expect(day.locator("[data-walk-line]").first()).toBeVisible({
    timeout: 30_000,
  });
  const faults = await day.evaluate((root) => {
    const out: string[] = [];
    const rows = [...root.querySelectorAll("li")];
    rows.forEach((li, i) => {
      const card = li.querySelector<HTMLElement>("[data-at]");
      const above = rows[i - 1]?.querySelector<HTMLElement>("[data-at]");
      for (const line of li.querySelectorAll<HTMLElement>("[data-walk-line]")) {
        const [toKey, toTime] = (line.dataset.to ?? "").split("@");
        const [fromKey, fromTime] = (line.dataset.from ?? "").split("@");
        // "CMSC351-0101@600-650": its section, start and end.
        const at = (el: HTMLElement | null | undefined) => {
          const [key, times = ""] = (el?.dataset.at ?? "").split("@");
          return [key, ...times.split("-")];
        };
        const [cardKey, cardStart] = at(card);
        if (cardKey !== toKey || cardStart !== toTime)
          out.push(`${line.textContent} is above ${card?.dataset.at}`);
        const [aboveKey, , aboveEnd] = at(above);
        const course = fromKey?.split("-")[0] ?? "";
        // "From ENGL101 · …", or "ENGL101 · …" where that's too long.
        const named = new RegExp(`^(From )?${course} · `).test(
          line.textContent ?? "",
        );
        if (!named && (aboveKey !== fromKey || aboveEnd !== fromTime))
          out.push(`${line.textContent} is below ${above?.dataset.at}`);
      }
    });
    return out;
  });
  expect(faults).toEqual([]);
  // Not enough time: its icon and its words in the problem red Problems
  // uses, and nothing else on the line.
  const line = '[data-walk-line][data-verdict="insufficient"]';
  for (const part of [`${line} svg`, `${line} [data-walk-warning]`]) {
    const red = await colours(page, part, "text-error");
    expect(red.got, part).toBe(red.want);
  }
  const rest = await colours(page, line, "text-muted");
  expect(rest.got).toBe(rest.want);
});

// Review round 15: a walk's badge on a narrow block's first line pushed
// its code down, "STAT" / "400" ~10px below "CMSC" / "351" beside it at
// 1024px and ~20px at 768; and the 16px ivory dot was easy to miss at
// 1920. The badge never moves a block's words, so classes that start
// together start their words together, and it's filled in its tone.
for (const width of [768, 1024, 1280, 1920])
  test(`a walk's badge moves no words: same-start blocks share a text top, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a laptop's week");
    await page.setViewportSize({ width, height: 900 });
    await openWeek(page, `/schedule?plan=${DENSE}`, false);
    await page.evaluate("document.fonts.ready.then(() => true)");
    await page.waitForTimeout(500);
    const found = await page.evaluate(() => {
      const out: string[] = [];
      let badged = 0;
      for (const day of document.querySelectorAll<HTMLElement>(
        "[data-calendar-scroll] [data-day]",
      )) {
        const byTop = new Map<number, HTMLElement[]>();
        for (const b of day.querySelectorAll<HTMLElement>(
          "button[data-course], [data-more]",
        )) {
          const top = Math.round(b.getBoundingClientRect().top);
          byTop.set(top, [...(byTop.get(top) ?? []), b]);
        }
        const badges = [
          ...day.querySelectorAll<HTMLElement>('[data-walk="badge"]'),
        ].map((x) => x.getBoundingClientRect());
        for (const blocks of byTop.values()) {
          const tops = blocks.flatMap((b) => {
            const line = b.querySelector("[data-code-line]");
            return line ? [Math.round(line.getBoundingClientRect().top)] : [];
          });
          if (new Set(tops).size > 1)
            out.push(
              `${day.dataset.day}: ${blocks.map((b) => b.innerText.split("\n")[0]).join(", ")} start their words at ${tops.join(", ")}`,
            );
        }
        // No badge on a word.
        for (const line of day.querySelectorAll<HTMLElement>(
          "button[data-course] div, button[data-course] [data-code-line], [data-more] [data-code-line]",
        )) {
          if (!line.innerText.trim() || line.children.length > 0) continue;
          // The words themselves: a line's box runs the block's whole width.
          // Touching is fine, to half a pixel of rounding.
          const words = document.createRange();
          words.selectNodeContents(line);
          const r = words.getBoundingClientRect();
          for (const p of badges)
            if (
              p.left < r.right - 0.5 &&
              p.right > r.left + 0.5 &&
              p.top < r.bottom - 0.5 &&
              p.bottom > r.top + 0.5
            )
              out.push(`${day.dataset.day}: a badge on "${line.innerText}"`);
        }
        badged += badges.length;
      }
      return { out, badged };
    });
    expect(found.out).toEqual([]);
    expect(found.badged).toBeGreaterThan(0);
    // Filled in its tone: the warning fill when tight, the problem fill
    // when there isn't enough time.
    for (const [verdict, token] of [
      ["tight", "bg-warn"],
      ["insufficient", "bg-error"],
    ] as const) {
      const { fills, want } = await page.evaluate(
        ([v, cls]) => {
          const probe = document.createElement("span");
          probe.className = cls;
          document.body.append(probe);
          const want = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const badges = document.querySelectorAll(
            `[data-walk="badge"][data-verdict="${v}"]`,
          );
          return {
            fills: [...badges].map((b) => getComputedStyle(b).backgroundColor),
            want,
          };
        },
        [verdict, token] as const,
      );
      // At 768px the tight walks share a "+N" block with a worse one, so
      // there may be no tight badge: any there is has its own fill.
      if (width >= 1024 || verdict === "insufficient")
        expect(fills.length, verdict).toBeGreaterThan(0);
      for (const fill of fills) expect(fill, verdict).toBe(want);
    }
  });

// Review round 15, Friday at 390: walk lines wrapped an orphan word
// ("… Not enough / time", "… · / Tight"), and a tight line's words began
// at x=111 beside a fine one's 94. Every walk line is one line, whole,
// from 320 to 430px, its words at one left edge.
for (const width of [320, 360, 390, 430])
  test(`a phone's day: every walk line is one whole line at one left edge, at ${width}px`, {
    tag: "@phone",
  }, async ({ page, isMobile }) => {
    test.skip(!isMobile, "a phone's day");
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/schedule?plan=${DENSE}`);
    const days = await showDay(page);
    await days.getByRole("radio", { name: /^Friday/ }).click();
    const day = page.getByRole("region", { name: "Friday's classes" });
    await expect(day.locator("[data-walk-line]").first()).toBeVisible({
      timeout: 30_000,
    });
    await page.evaluate("document.fonts.ready.then(() => true)");
    await page.waitForTimeout(500);
    const lines = await day.locator("[data-walk-line]").evaluateAll((all) =>
      all.map((button) => {
        // Its visible words: every text node but a screen reader's.
        const walker = document.createTreeWalker(button, NodeFilter.SHOW_TEXT);
        const rects: DOMRect[] = [];
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent?.trim()) continue;
          if (n.parentElement?.closest(".sr-only")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          rects.push(...range.getClientRects());
        }
        const clip = [...button.querySelectorAll<HTMLElement>("*")].find(
          (el) =>
            !el.closest(".sr-only") && el.scrollWidth > el.clientWidth + 0.5,
        );
        return {
          words: (button as HTMLElement).innerText,
          lines: new Set(rects.map((r) => Math.round(r.top))).size,
          left: Math.round(Math.min(...rects.map((r) => r.left))),
          right: Math.max(...rects.map((r) => r.right)),
          edge: button.getBoundingClientRect().right,
          cut: clip !== undefined,
        };
      }),
    );
    expect(lines.length).toBeGreaterThan(4);
    for (const line of lines) {
      expect(line.lines, line.words).toBe(1);
      expect(line.cut, line.words).toBe(false);
      expect(line.right, line.words).toBeLessThanOrEqual(line.edge);
    }
    expect(new Set(lines.map((l) => l.left)).size).toBe(1);
  });

// Review round 16, at 390 on a slow phone: a walk line came in at 4.3s and
// MATH240 and everything under it dropped 40px. The day's list waits for its
// walks up to 2.5s; drawn without them, a walk that comes later inserts no
// line: it's a badge on the class it goes to.
test("a phone's day never moves for a walk that comes late: it's a badge on its class", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone's day");
  // The campus map (and so every walk) held until well past the cut-off.
  let release: () => void = () => {};
  const held = new Promise<void>((done) => {
    release = done;
  });
  // Mock mode's data over HTTP, so the hold below reaches it
  // (src/state/data-source.ts, as Screens' `dataOverHttp`).
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  await page.route("**/data/geo/**", async (route) => {
    await held;
    await route.continue();
  });
  await page.addInitScript(`(() => {
    const seen = (window.__cardFrames = []);
    const look = () => {
      const cards = [...document.querySelectorAll('[data-agenda][aria-label="Friday\\'s classes"] [data-at]')];
      if (cards.length)
        seen.push(cards.map((c) => c.getAttribute("data-at") + "@" + Math.round(c.getBoundingClientRect().top)).join("|"));
      if (performance.now() < 20000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })()`);
  // The document only: the page's load waits on the held map.
  await page.goto(`/schedule?plan=${DENSE}`, { waitUntil: "domcontentloaded" });
  const days = await showDay(page);
  await days.getByRole("radio", { name: /^Friday/ }).click();
  const day = page.getByRole("region", { name: "Friday's classes" });
  await expect(day.locator("[data-at]").first()).toBeVisible({
    timeout: 30_000,
  });
  // The walks arrive now, after the list drew without them.
  release();
  await expect(day.locator('[data-walk="badge"]').first()).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(500);
  expect(await day.locator("[data-walk-line]").count()).toBe(0);
  // Every frame of Friday's list, from the first: the same cards, in the
  // same places.
  const frames = (await page.evaluate("window.__cardFrames")) as string[];
  expect(frames.length).toBeGreaterThan(0);
  expect(
    frames.filter((f) => f !== frames[0]),
    `first: ${frames[0]}`,
  ).toEqual([]);
});
