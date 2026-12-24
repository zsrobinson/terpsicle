import { expect, type Page, test } from "@playwright/test";
import { MeetingKindSchema } from "../src/core/schema";
import { encodeShare } from "../src/core/share/share";
import { meetingKindWords } from "../src/features/course-details/words";

// Every class on the week says something, whole:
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

// Three at 10am on MWF and a Saturday class: six days across a phone.
const SIX_DAYS = encodeShare({
  v: 1,
  termId: "202701",
  sections: ["STAT400-0101", "CMSC351-0101", "PSYC100-0101", "BUSI758A-DC06"],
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
      // A section's own number names it (review round 15: it's what's
      // being chosen); any other bare number names nothing.
      else if (/^\\d+$/.test(b.innerText.trim()) && b.innerText.trim() !== b.dataset.ghost) out.push(name + ': only "' + b.innerText.trim() + '"');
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
  // Its first class named, the rest counted.
  await expect(more).toHaveText(/^[A-Z]{4}\d{3}[A-Z]?\s*\+2$/);
  await expect(more).toHaveAccessibleName(
    /^STAT400 \+2, Monday 10am to 10:50am: /,
  );
  // The arrows reach it, and Escape hands it focus back.
  await week.locator('[data-day="M"] [data-course]').first().focus();
  await expect
    .poll(async () => {
      await page.keyboard.press("ArrowDown");
      return more.evaluate((el) => el === document.activeElement);
    })
    .toBe(true);
  await page.keyboard.press("Enter");
  const list = page.getByRole("dialog", { name: "Classes at this time" });
  await expect(list.getByRole("button")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await list.getByRole("button").first().click();
  await expect(page).toHaveURL(/\/schedule\/course\//);
  // The list goes as the course opens, or it covers the week's sections.
  await expect(list).toHaveCount(0);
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
    /^STAT400\s*\+2$/,
  );
});

test("six days on a 360px phone: a folded block still names its first class", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a small phone");
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto(`/schedule?plan=${SIX_DAYS}`);
  await page.getByRole("radio", { name: /^Week/ }).click({ timeout: 30_000 });
  const week = page.getByRole("region", { name: "Week calendar" });
  await expect(week.locator('[data-day="Sa"]')).toBeVisible();
  const folds = week.locator("[data-more]");
  await expect(folds.first()).toHaveText(/^STAT400?/);
  for (const words of await folds.allTextContents())
    expect(words).toMatch(/^[A-Z]{4}\d{3}[A-Z]?/);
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

test("a tablet's sidebar holds its minimum, so every block on its week has words", async ({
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
  // Wide enough to name two classes at once in one block ("STAT400 +1").
  expect(day?.width ?? 0).toBeGreaterThanOrEqual(66);
  await page.evaluate("document.fonts.ready.then(() => true)");
  await page.waitForTimeout(500);
  expect((await blankOrCut(page)).out).toEqual([]);
});

// Review round 14 (Screens): at 390px GEOL204's sections lay over
// CMSC330 and ENGL393, whose "CMSC" / "330" and "ENGL" / "393" were drawn
// under its "GEOL204" and its count. A class a section is drawn over says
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

// Review round 15: at 768px Tuesday 12pm and Thursday 9:30 drew a 30px
// block reading only "+2". Every merged block names a class first
// ("MATH240 +1"), from 768 to 1023px and on a 320px phone's course
// details.
const startsWithPlus = (page: Page) =>
  page
    .getByRole("region", { name: "Week calendar" })
    .locator("button[data-course], [data-more], [data-ghost]")
    .evaluateAll((all) =>
      all.flatMap((b) => {
        const text = (b as HTMLElement).innerText.trim();
        return text.startsWith("+")
          ? [`"${text}" (${b.getAttribute("aria-label")})`]
          : [];
      }),
    );

for (const width of [768, 800, 900, 1023])
  test(`no block's words start with "+", at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a laptop's week");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/schedule/register?plan=${EIGHT}`);
    const week = page.getByRole("region", { name: "Week calendar" });
    await expect(week.locator("[data-more]").first()).toBeVisible({
      timeout: 30_000,
    });
    await page.evaluate("document.fonts.ready.then(() => true)");
    await page.waitForTimeout(500);
    expect(await startsWithPlus(page)).toEqual([]);
  });

test(`no block's words start with "+" on a 320px phone's course details, and every section says its number`, {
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
  expect(await startsWithPlus(page)).toEqual([]);
  // Owner, review round 15: two sections both read "CMSC" / "351", with
  // no section number. The number is what's being chosen.
  const unnumbered = await week
    .locator("button[data-ghost]")
    .evaluateAll((all) =>
      all.flatMap((g) => {
        const section = g.querySelector("[data-ghost-section]");
        return section && (section as HTMLElement).innerText.trim()
          ? []
          : [(g as HTMLElement).innerText.replace(/\s+/g, " ").trim()];
      }),
    );
  expect(unnumbered).toEqual([]);
});

// Owner, review round 15: "'Dis': no cut words anywhere, demo or app. A
// block label shows whole words only." A class's kind is its whole word
// (the app's own, so a new kind is covered), beside its code, else on the
// line under it, else not at all, its label and tooltip saying it.
const KIND_WORDS = MeetingKindSchema.options.map(
  (k) => meetingKindWords(k).long,
);

/** Every block whose words hold a piece of a kind ("Dis", "Disc", "Lec"). */
function kindFragments(page: Page) {
  return page
    .getByRole("region", { name: "Week calendar" })
    .locator("button[data-course], [data-more], [data-ghost]")
    .evaluateAll(
      (all, kinds) =>
        all.flatMap((b) => {
          const words = (b as HTMLElement).innerText.split(/[^A-Za-z]+/);
          const bad = words.filter(
            (w) =>
              w.length >= 2 &&
              !kinds.includes(w) &&
              kinds.some((k) => k.startsWith(w)),
          );
          const kind = b.querySelector<HTMLElement>("[data-kind]");
          if (kind && !kinds.includes(kind.innerText.trim()))
            bad.push(kind.innerText);
          return bad.length
            ? [
                `${b.getAttribute("aria-label")?.slice(0, 40)}: ${bad.join(", ")}`,
              ]
            : [];
        }),
      KIND_WORDS,
    );
}

for (const width of [390, 768, 1024, 1280, 1440, 1920])
  test(`no block says a piece of its kind, at ${width}px`, {
    tag: width < 600 ? "@phone" : "@critical",
  }, async ({ page, isMobile }) => {
    // Pages loaded in a loop: three times the one journey's budget
    // (scripts/e2e-budgets.ts).
    test.slow();
    test.skip(isMobile !== width < 600, "one project per width");
    for (const height of [900, 560]) {
      await page.setViewportSize({ width, height });
      await page.goto(`/schedule?plan=${EIGHT}`);
      if (isMobile)
        await page
          .getByRole("radio", { name: /^Week/ })
          .click({ timeout: 30_000 });
      await expect(
        page
          .getByRole("region", { name: "Week calendar" })
          .locator("[data-course]")
          .first(),
      ).toBeVisible({ timeout: 30_000 });
      await page.evaluate("document.fonts.ready.then(() => true)");
      await page.waitForTimeout(400);
      expect(await kindFragments(page), `${width}x${height}`).toEqual([]);
    }
  });

test("no block says a piece of its kind on a 320px phone's course details", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a small phone");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(`/schedule/course/ECON200?plan=${EIGHT}`);
  await expect(
    page
      .getByRole("region", { name: "Week calendar" })
      .locator("[data-ghost]")
      .first(),
  ).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(400);
  expect(await kindFragments(page)).toEqual([]);
});

/** Friday's ECON200 discussion beside ENGL101: its code, kind and label. */
async function econFriday(page: Page) {
  const block = page
    .getByRole("region", { name: "Week calendar" })
    .locator('[data-day="F"] button[data-course="ECON200"]');
  await expect(block).toBeVisible({ timeout: 30_000 });
  await page.evaluate("document.fonts.ready.then(() => true)");
  await page.waitForTimeout(400);
  return block;
}

test("a kind that doesn't fit beside its code goes whole on the line under it", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a laptop's week");
  // Two classes side by side at 1440: "ECON200" and "Discussion" don't
  // share one line, but the block has a second line.
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/schedule?plan=${EIGHT}`);
  const block = await econFriday(page);
  const kind = block.locator("[data-kind]");
  await expect(kind).toHaveText("Discussion");
  const code = await block.locator("[data-code-line]").last().boundingBox();
  const word = await kind.boundingBox();
  expect(word && code && word.y >= code.y + code.height - 0.5).toBe(true);
  // Whole inside the block.
  const box = await block.boundingBox();
  expect(word && box && word.x + word.width <= box.x + box.width).toBe(true);
});

test("a block with one line shows its code alone, its label saying the kind", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a laptop's week");
  // A short window at 1440: a 30px block with one line, where "Dis"
  // stood beside the code.
  await page.setViewportSize({ width: 1440, height: 480 });
  await page.goto(`/schedule?plan=${EIGHT}`);
  const block = await econFriday(page);
  await expect(block.locator("[data-code-line]").first()).toBeVisible();
  await expect(block.locator("[data-kind]")).toHaveCount(0);
  expect((await block.innerText()).replace(/\s+/g, "")).toMatch(/^ECON200/);
  expect(await block.innerText()).not.toMatch(/Dis/);
  await expect(block).toHaveAccessibleName(/ECON200 \d{4} discussion/);
});

// Review round 17: "No set time: ENGL393 0312 · online" came in with
// ENGL101's 6:30pm class, under it, and covered its last 15px until the
// week was scrolled. A strip that comes with the classes it sits under
// takes its room as the hours fit; one that comes alone later floats.
test("the No set time strip never covers the week's last class as it opens", async ({
  page,
}) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  const evening = encodeShare({
    v: 1,
    termId: "202701",
    sections: ["CMSC351-0101", "ENGL101-0702", "ENGL393-0312"],
  });
  for (const [width, height] of [
    [1280, 900],
    [1024, 768],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(`/schedule?plan=${evening}`);
    const strip = page.locator("[data-bottom-strip]");
    await expect(strip).toContainText("No set time", { timeout: 20_000 });
    const lowest = page
      .locator('[data-calendar-scroll] [data-course="ENGL101"]')
      .first();
    await expect(lowest).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const stripTop = (await strip.boundingBox())?.y ?? 0;
    const box = await lowest.boundingBox();
    expect(
      (box?.y ?? 0) + (box?.height ?? 0),
      `ENGL101's bottom at ${width}px, above the strip at ${stripTop}`,
    ).toBeLessThanOrEqual(stripTop + 0.5);
  }
});

// Review round 18: on a first load "No set time: ENGL393 ESM1 · online"
// still covered ENGL101's 6:30pm class (strip top y868, class end y883).
// The saved schedule's snapshots fit the hours from the first frame, so
// when the departments came, with the classes and the strip, nothing the
// room was taken on had changed, and the strip floated over the last of
// them. A strip that would cover a class as the week shows takes its room
// whenever it comes.
test("the No set time strip that comes after the week's hours still covers none of its classes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  // Mock mode's data over HTTP, so the hold below reaches it.
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  const evening = encodeShare({
    v: 1,
    termId: "202701",
    sections: ["CMSC351-0101", "ENGL101-0702", "ENGL393-0312"],
  });
  await page.goto(`/schedule?plan=${evening}`);
  await page.getByRole("button", { name: "Save a copy" }).click();
  await page.waitForURL((url) => !url.searchParams.has("plan"));
  // Its own schedule now, the hours in its snapshots; the departments a
  // while after the first frame.
  await page.route("**/data/catalog/*/{dept/**,all.*}", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  // Where the hours' last line is, every frame: the strip's room taken
  // from the first, so the hours hold still as the departments come.
  await page.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { __lines: number[] }).__lines = seen;
    const look = () => {
      const label = [
        ...document.querySelectorAll("[data-calendar-scroll] *"),
      ].find(
        (el) => el.children.length === 0 && el.textContent?.trim() === "7pm",
      );
      const y = label ? Math.round(label.getBoundingClientRect().top) : 0;
      if (y > 0 && seen.at(-1) !== y) seen.push(y);
      if (performance.now() < 8000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.reload();
  const lowest = page
    .locator('[data-calendar-scroll] [data-course="ENGL101"]')
    .first();
  await expect(lowest).toBeVisible({ timeout: 20_000 });
  const strip = page.locator("[data-bottom-strip]");
  await expect(strip).toContainText("ENGL393");
  await page.evaluate(() => document.fonts.ready);
  const stripTop = (await strip.boundingBox())?.y ?? 0;
  const box = await lowest.boundingBox();
  expect(
    (box?.y ?? 0) + (box?.height ?? 0),
    `ENGL101's bottom, above the strip at ${stripTop}`,
  ).toBeLessThanOrEqual(stripTop + 0.5);
  expect(
    await page.evaluate(
      () => (window as unknown as { __lines: number[] }).__lines,
    ),
    "the 7pm line, as the departments came",
  ).toHaveLength(1);
});
