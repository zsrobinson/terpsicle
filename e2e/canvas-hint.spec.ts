import { expect, type Locator, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";
import { openClassBlock } from "./schedule-calendar";
import { liveToasts } from "./toasts";

// The hint over the week (`CanvasHint`): it isn't a control, so it has a
// card's corner, not a pill's (review round 11); it's one line at every
// width, its words whole or in their short form, never cut and never
// wrapped (two lines at 768 and 390px read as a banner, review round 12);
// and the week holds that one line's room for it, so the grid doesn't move
// as it comes and goes.

/** One hint's look: its height, its words' lines and what's cut of them. */
async function lookAt(hint: Locator) {
  return hint.evaluate((el) => {
    // The rows its words take, from every shown text's own boxes, the
    // button's aside: a row starts where one sits 8px or more below the last.
    const linesOf = (root: Element) => {
      const tops: number[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const parent = node.parentElement;
        if (
          !parent ||
          parent.closest("button") ||
          getComputedStyle(parent).visibility === "hidden" ||
          (node.textContent ?? "").trim() === ""
        )
          continue;
        const r = document.createRange();
        r.selectNodeContents(node);
        for (const rect of r.getClientRects())
          if (rect.width > 0) tops.push(rect.top);
      }
      tops.sort((a, b) => a - b);
      return tops.filter((t, i) => i === 0 || t - (tops[i - 1] ?? t) >= 8)
        .length;
    };
    // Every box that clips its words (`truncate`, a line clamp): the words
    // past it by any fraction of a pixel show "…", which the box's
    // whole-pixel scrollWidth misses.
    const cut = [...el.querySelectorAll<HTMLElement>("*")]
      .filter(
        (e) =>
          !e.closest("button") &&
          e.getClientRects().length > 0 &&
          getComputedStyle(e).visibility !== "hidden" &&
          getComputedStyle(e).overflowX !== "visible" &&
          e.innerText.trim() !== "",
      )
      .filter((e) => {
        const range = document.createRange();
        range.selectNodeContents(e);
        const text = range.getBoundingClientRect();
        const box = e.getBoundingClientRect();
        return (
          text.width > box.width + 0.01 || e.scrollHeight > e.clientHeight + 1
        );
      })
      .map((e) => e.innerText.slice(0, 50));
    const button = el.querySelector("button")?.innerText ?? "";
    return {
      radius: getComputedStyle(el).borderTopLeftRadius,
      height: el.getBoundingClientRect().height,
      words: (el as HTMLElement).innerText.replace(button, "").trim(),
      lines: linesOf(el),
      cut,
    };
  });
}

async function expectOneLine(hint: Locator, at: string) {
  const look = await lookAt(hint);
  expect(look.radius, at).toBe("12px");
  expect(look.words, at).not.toBe("");
  expect(look.lines, `${at}: "${look.words}"`).toBe(1);
  expect(look.cut, `${at}: "${look.words}"`).toEqual([]);
  // One line is 34px, whatever it holds: words alone or with "Got it".
  expect(look.height, `${at}: "${look.words}"`).toBe(34);
}

const gridTop = async (page: Page) =>
  (await page.locator("[data-hour-height]").first().boundingBox())?.y;

for (const width of [1280, 768, 390])
  test(`the week's hint is one whole line and moves nothing, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    // A phone's width on the phone project; the rest on a computer.
    test.skip(isMobile !== (width === 390), "the phone project is 390px");
    if (!isMobile) await page.setViewportSize({ width, height: 860 });
    await page.goto("/schedule?demo=1");
    // A phone opens on its day: the hint is the week's.
    if (isMobile) await page.getByRole("radio", { name: /^Week/ }).click();
    const hint = page.locator("[data-canvas-hint]");
    await expect(hint).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(400);
    // Each hint in turn, then none: the grid where it was throughout.
    const top = await gridTop(page);
    let seen = 0;
    for (let i = 0; i < 8 && (await hint.count()) > 0; i++) {
      await expectOneLine(hint, `${width}px, hint ${i + 1}`);
      expect(await gridTop(page), `${width}px, hint ${i + 1}`).toBe(top);
      await hint.getByRole("button", { name: "Got it" }).click();
      await page.waitForTimeout(300);
      seen++;
    }
    expect(seen).toBeGreaterThan(1);
    await expect(hint).toHaveCount(0);
    expect(await gridTop(page), `${width}px, no hint`).toBe(top);

    // A course's sections over the week: the longest hint, one line too. A
    // phone's drawer says it instead (below).
    if (isMobile) return;
    await openClassBlock(
      page,
      page
        .getByRole("region", { name: "Week calendar" })
        .getByRole("button", { name: /^CMSC351 0301/ })
        .first(),
    );
    await expect(hint).toContainText(/CMSC351/);
    await page.waitForTimeout(300);
    await expectOneLine(hint, `${width}px, CMSC351's sections`);
    expect(await gridTop(page), `${width}px, CMSC351's sections`).toBe(top);
  });

// Eight courses, three of them side by side at 10am on MWF: several
// overlaps, as Problems lists them.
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

const NUMBERS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

// The overlap hint counts what Problems lists (review round 13: "Two things
// on your week overlap" beside five overlaps in Problems; "Two things
// overlap. See Problems." at 768 and 390).
for (const width of [1280, 768])
  test(`the overlap hint's count is Problems', at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the rail is a computer's");
    // Your own schedule: a shared one gets no hints. Saved at 1280, where
    // the bar has room for Save a copy beside Share.
    await page.setViewportSize({ width: 1280, height: 860 });
    await page.goto(`/schedule?plan=${EIGHT}`);
    await page.getByRole("button", { name: "Save a copy" }).click();
    await page.waitForURL((url) => !url.searchParams.has("plan"));
    await page.setViewportSize({ width, height: 860 });
    const hint = page.locator('[data-one-hint="overlap"]');
    await expect(hint).toBeVisible({ timeout: 20_000 });
    const words = (await hint.locator("[data-hint-words]").innerText()).trim();
    // "Five overlaps on your week", "5 overlaps", or one: "Two things".
    const count = /^(\w+) overlaps/.exec(words)?.[1] ?? "";
    const said = /^Two things/.test(words)
      ? 1
      : /^\d+$/.test(count)
        ? Number(count)
        : NUMBERS.indexOf(count);
    await page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: /^Problems/ })
      .click();
    const listed = page.getByTestId("problem-overlap");
    await expect(listed.first()).toBeVisible({ timeout: 20_000 });
    expect(said, `"${words}"`).toBe(await listed.count());
    expect(said).toBeGreaterThan(1);
  });

// On a phone nothing floats over the days while a section is being picked:
// the drawer that opened the course says what a tap does, on its row at
// rest and beside Back once it's up, whole at 320px.
for (const width of [390, 320])
  test(`a phone's drawer says how to pick a section, never the week, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "a phone");
    await page.setViewportSize({ width, height: 700 });
    await page.goto("/schedule/course/MATH240?demo=1");
    const row = page.locator("[data-drawer-peek]");
    await expect(row).toContainText("MATH240", { timeout: 20_000 });
    const resting = row.getByText("Tap a section to add it");
    await expect(resting).toBeVisible({ timeout: 20_000 });
    const whole = (words: Locator) =>
      words.evaluate((el) => el.scrollWidth <= el.clientWidth);
    expect(await whole(resting)).toBe(true);
    await expect(page.locator("[data-canvas-hint]")).toHaveCount(0);
    await row.tap();
    const raised = page.getByText("Tap a section above to add it");
    await expect(raised).toBeVisible();
    expect(await whole(raised)).toBe(true);
    await expect(page.locator("[data-canvas-hint]")).toHaveCount(0);
  });

// A course Testudo has no times for draws nothing on the week, so nothing
// says to press there, and its Add is on screen as it opens.
test("a course with no times opens on its Add, and says why the week is empty", async ({
  page,
  isMobile,
}) => {
  if (!isMobile) await page.setViewportSize({ width: 1280, height: 400 });
  await page.goto("/schedule/search?demo=1&q=agnr388");
  if (isMobile) await page.locator("[data-drawer-peek]").tap();
  const result = page.getByRole("option", { name: /AGNR388/ });
  await (isMobile
    ? result.tap({ timeout: 20_000 })
    : result.click({ timeout: 20_000 }));
  const add = page.getByRole("button", { name: /^Add 0101/ });
  await expect(add).toBeInViewport({ timeout: 20_000 });
  await expect(page.getByText(/(Tap|Click) (it|a section|one)/)).toHaveCount(0);
  if (!isMobile)
    await expect(page.locator("[data-canvas-hint]")).toContainText(
      "AGNR388 has no set times",
    );
});

// Drawn with its words in one frame, never faded in (owner, review round
// 13: the pill painted empty, its words at opacity 0 from 1175 to 1313ms,
// then a ~110ms fade on every change). Every frame of the load at 1280:
// no hint is drawn without its words, or with them under full opacity,
// and nothing in it animates its opacity, then or as the hint changes.
test("the hint draws whole in one frame, with no fade", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a computer's load");
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.addInitScript(`(() => {
    const seen = (window.__hintFrames = []);
    const look = () => {
      const hint = document.querySelector('[data-canvas-hint]');
      if (hint) {
        let faint = 1;
        const words = hint.querySelector('[data-hint-words]');
        for (let el = words; el; el = el.parentElement)
          faint = Math.min(faint, Number(getComputedStyle(el).opacity));
        // Opacity's own animations and transitions: a button's colour
        // easing on hover isn't a fade.
        const fades = hint.getAnimations({ subtree: true }).filter((a) =>
          a.transitionProperty
            ? a.transitionProperty === 'opacity'
            : a.effect.getKeyframes().some((k) => 'opacity' in k),
        ).length;
        seen.push({ words: words ? words.innerText.trim() : '', faint, fades });
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })()`);
  await page.goto("/schedule?demo=1");
  const hint = page.locator("[data-canvas-hint]");
  await expect(hint).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(500);
  // The next hint, as "Got it" closes this one.
  await hint.getByRole("button", { name: "Got it" }).click();
  await page.waitForTimeout(500);
  const frames = (await page.evaluate("window.__hintFrames")) as {
    words: string;
    faint: number;
    fades: number;
  }[];
  expect(frames.length).toBeGreaterThan(0);
  const bad = frames.filter(
    (f) => f.words === "" || f.faint < 1 || f.fades > 0,
  );
  expect(bad.slice(0, 3), `${bad.length} of ${frames.length} frames`).toEqual(
    [],
  );
});

// A hint's card is as wide as what it says (review round 14: Search's
// "Hover a result to see its sections here." sat in a 703px card), at
// every width, and a narrow one still says its words whole or short.
for (const width of [1280, 1024, 768])
  test(`the Search hint's card is its words' width, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a computer's rail");
    await page.setViewportSize({ width, height: 860 });
    await page.goto("/schedule/search?demo=1");
    await page
      .getByRole("combobox", { name: "Search courses" })
      .fill("cmsc", { timeout: 20_000 });
    const hint = page.locator("[data-canvas-hint]");
    await expect(hint).toContainText(/Hover/, { timeout: 20_000 });
    await page.waitForTimeout(300);
    await expectOneLine(hint, `${width}px, Search`);
    const fit = await hint.evaluate((el) => {
      const card = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const inset =
        Number.parseFloat(style.paddingLeft) +
        Number.parseFloat(style.paddingRight) +
        Number.parseFloat(style.borderLeftWidth) +
        Number.parseFloat(style.borderRightWidth);
      // From its first mark (the dot) to the end of its shown words.
      const row = el.firstElementChild as HTMLElement;
      const start = (row.firstElementChild ?? row).getBoundingClientRect().left;
      const words = el.querySelector(
        "[data-hint-words] [data-hint-form]:not([aria-hidden])",
      );
      const range = document.createRange();
      range.selectNodeContents(words ?? row);
      const end = range.getBoundingClientRect().right;
      return { card: card.width, content: end - start + inset };
    });
    expect(fit.card, JSON.stringify(fit)).toBeLessThanOrEqual(fit.content + 1);
  });

// One thing speaks at a time: the hint gives way to what you just did, and
// comes back in the same place once that has left.
test("the hint waits while a toast is up", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's hint and toast are never in one place");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule/course/MATH240?demo=1");
  const add = page
    .getByRole("button", { name: /^(Add|Switch to) \d{4}/ })
    .filter({ visible: true })
    .first();
  await add.scrollIntoViewIfNeeded({ timeout: 20_000 });
  const hint = page.locator("[data-canvas-hint]");
  await expect(hint).toBeVisible();
  const before = await hint.boundingBox();
  await add.click();
  const toast = liveToasts(page);
  await expect(toast).toContainText("MATH240");
  await expect(hint).toBeHidden();
  // Undo puts the course back off the week; its own toast goes in time.
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(hint).toBeVisible({ timeout: 20_000 });
  await expect(toast).toHaveCount(0);
  expect((await hint.boundingBox())?.y).toBe(before?.y);
});

// A phone's toast is over the drawer, which is what a hand is on, and never
// over the days a class was just put on.
for (const at of ["peek", "half"])
  test(`a phone's toast is over the drawer, with it at ${at}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "a phone");
    await page.goto("/schedule/course/MATH240?demo=1");
    const row = page.locator("[data-drawer-peek]");
    await expect(row).toContainText("Tap a section", { timeout: 20_000 });
    if (at === "half") await row.tap();
    await page
      .getByRole("region", { name: "Week calendar" })
      .getByRole("button", { name: /^Switch to 0101/ })
      .first()
      .tap();
    const toast = liveToasts(page);
    await expect(toast).toContainText("MATH240");
    const bar = page.locator("[data-tab-bar]");
    // 8px over the tab bar, once it has slid up from under its place.
    await expect
      .poll(async () => {
        const [t, b] = [await toast.boundingBox(), await bar.boundingBox()];
        return t && b ? Math.round(b.y - (t.y + t.height)) : null;
      })
      .toBe(8);
    await expect(page.locator("[data-canvas-hint]")).toHaveCount(0);
  });
