import { expect, type Locator, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";
import { openClassBlock } from "./schedule-calendar";
import { drag, type Point } from "./sidebar";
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
    // whole-pixel scrollWidth misses. Only shown words count: the words box
    // clips the other forms it measures, unseen (`HintWords`).
    const shownText = (root: Element) => {
      const rects: DOMRect[] = [];
      const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walk.nextNode(); node; node = walk.nextNode()) {
        const parent = node.parentElement;
        if (!parent || getComputedStyle(parent).visibility === "hidden")
          continue;
        const r = document.createRange();
        r.selectNodeContents(node);
        rects.push(...[...r.getClientRects()].filter((b) => b.width > 0));
      }
      return rects;
    };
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
        const box = e.getBoundingClientRect();
        return shownText(e).some(
          (t) =>
            t.left < box.left - 0.01 ||
            t.right > box.right + 0.01 ||
            t.bottom > box.bottom + 1,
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
// rest and beside the grabber once it's up, whole at 320px.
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
    // Beside Back; the resting row's own copy is out of sight.
    const raised = page
      .locator('[data-panel-header="drill"]')
      .getByText("Tap a section to add it");
    await expect(raised).toBeVisible();
    expect(await whole(raised)).toBe(true);
    await expect(page.locator("[data-canvas-hint]")).toHaveCount(0);
  });

// A course Testudo has no times for draws nothing on the week, so nothing
// says to press there, and its Add is on screen as it opens.
const NO_TIMES = "Contact department or instructor for details.";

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
  // Testudo's own words where its times would be, whoever says it.
  await expect(
    page.getByTestId("sections").getByText(NO_TIMES).filter({ visible: true }),
  ).toBeVisible();
  // A phone's Back row has the course's code and title once its own have
  // scrolled away, as they have to bring Add up, in place of the note
  // (DrillBackBar, #491): the note is there with the course's top in view.
  if (isMobile)
    await page
      .getByRole("heading", { name: "Honors Thesis Research" })
      .scrollIntoViewIfNeeded();
  await expect(
    page.locator(isMobile ? "[data-drawer-note]" : "[data-canvas-hint]"),
  ).toContainText(isMobile ? "No set times" : `Testudo says “${NO_TIMES}”`);
});

// Opened at rest, where the panel has no height, bringing Add into view
// scrolled the drawer itself and took Back off its top.
test("a phone's course with no times keeps its Back as the drawer comes up", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone");
  await page.goto("/schedule/course/AGNR388?demo=1");
  const row = page.locator("[data-drawer-peek]");
  await expect(row).toContainText("No set times", { timeout: 20_000 });
  await row.tap();
  await expect(
    page.getByRole("button", { name: /^Add 0101/ }),
  ).toBeInViewport();
  await expect(
    page.locator("[data-panel-header=drill]").getByRole("button"),
  ).toBeInViewport({ ratio: 1 });
  expect(
    await page
      .locator("[data-drawer-panel]")
      .evaluate((panel) => panel.scrollTop),
  ).toBe(0);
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

// A color picked in the hint raises the toast that would have hidden it: the
// hint stays under the hand, its dot focused, and the toast is above it.
test("a color picked in the hint leaves its dot focused and in sight", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone's drawer has the dot");
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.goto("/schedule/course/CMSC351?demo=1");
  const hint = page.locator("[data-canvas-hint]");
  await hint
    .getByRole("button", { name: "CMSC351 color: Violet" })
    .click({ timeout: 20_000 });
  await page.getByRole("button", { name: "Green", exact: true }).click();
  const toast = liveToasts(page);
  await expect(toast).toContainText("Changed CMSC351's color");
  const dot = hint.getByRole("button", { name: "CMSC351 color: Green" });
  await expect(dot).toBeFocused();
  await expect(dot).toBeVisible();
  // Clear of each other, once the toast has slid up.
  await expect
    .poll(async () => {
      const [t, h] = [await toast.boundingBox(), await hint.boundingBox()];
      return t && h ? Math.round(h.y - (t.y + t.height)) : null;
    })
    .toBe(8);
});

// As many lines as its courses take, and a toast clear of them all.
test("a toast is above every line of No set time", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone's toast is on its drawer");
  await page.setViewportSize({ width: 800, height: 860 });
  const untimed = encodeShare({
    v: 1,
    termId: "202701",
    sections: [
      "CMSC351-0101",
      "ENGL393-0312",
      "MUSC130-0201",
      "AGNR388-0101",
      "IDEA311-0101",
    ],
  });
  await page.goto(`/schedule?plan=${untimed}`);
  const strip = page.locator("[data-bottom-strip]");
  await expect(strip).toContainText("AGNR388", { timeout: 20_000 });
  expect((await strip.boundingBox())?.height).toBeGreaterThan(48);
  await page.getByRole("button", { name: "Save a copy" }).click();
  const toast = liveToasts(page);
  await expect(toast).toContainText("Saved a copy");
  // Once it has slid up to its place.
  await expect
    .poll(async () => {
      const [t, b] = [await toast.boundingBox(), await strip.boundingBox()];
      return t && b ? Math.round(b.y - (t.y + t.height)) : null;
    })
    .toBe(8);
});

/** How far a toast's top is under the drawer's, and its foot over the tabs. */
const toastInDrawer = async (page: Page) => {
  const [toast, drawer, bar] = await Promise.all(
    [
      liveToasts(page),
      page.locator("[data-workbench-drawer]"),
      page.locator("[data-tab-bar]"),
    ].map((el) => el.boundingBox()),
  );
  if (!toast || !drawer || !bar) return null;
  return {
    under: Math.round(toast.y - drawer.y),
    over: Math.round(bar.y - (toast.y + toast.height)),
    lines: Math.round(
      await liveToasts(page)
        .locator("[data-title]")
        .evaluate(
          (el) =>
            el.getBoundingClientRect().height /
            Number.parseFloat(getComputedStyle(el).lineHeight),
        ),
    ),
  };
};

// Over a raised drawer a phone's toast is on its foot, which is what a hand
// is on, and never over the days a class was just put on, or the row it's
// about: at 320px too, where it wraps.
for (const width of [390, 320])
  test(`a phone's toast is on a raised drawer's foot, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "a phone");
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/schedule/course/MATH240?demo=1");
    const row = page.locator("[data-drawer-peek]");
    await expect(row).toContainText("Tap a section", { timeout: 20_000 });
    await row.tap();
    await page
      .getByRole("region", { name: "Week calendar" })
      .getByRole("button", { name: /^Switch to 0101/ })
      .first()
      .tap();
    await expect(liveToasts(page)).toContainText("MATH240");
    // Once it has slid up to its place.
    await expect.poll(async () => (await toastInDrawer(page))?.over).toBe(8);
    const placed = await toastInDrawer(page);
    expect(placed?.under).toBeGreaterThanOrEqual(0);
    if (width === 320) expect(placed?.lines).toBe(2);
    // The section's row has scrolled clear of it.
    const added = page.locator('[data-section][aria-current="true"]');
    await expect
      .poll(async () => {
        const [r, t] = [
          await added.boundingBox(),
          await liveToasts(page).boundingBox(),
        ];
        return r && t ? r.y + r.height <= t.y : null;
      })
      .toBe(true);
    await expect(page.locator("[data-canvas-hint]")).toHaveCount(0);
  });

// At rest the drawer's row is the message, and it's still the drawer's
// handle: ten seconds of Undo never lock the drawer.
const THROUGH = {
  "a swipe up from Undo raises the drawer, and undoes nothing": async (
    page: Page,
    undo: Point,
  ) => {
    await drag(page, undo, { x: undo.x, y: undo.y - 230 });
    return { snap: "half", added: true };
  },
  "a tap on its words raises the drawer": async (page: Page) => {
    await page.locator("[data-drawer-peek]").tap();
    return { snap: "half", added: true };
  },
  "Undo undoes, and the drawer stays at rest": async (
    page: Page,
    undo: Point,
  ) => {
    await page.touchscreen.tap(undo.x, undo.y);
    return { snap: "peek", added: false };
  },
};
for (const [name, act] of Object.entries(THROUGH))
  test(`a message on a phone's resting drawer: ${name}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, "a phone");
    await page.setViewportSize({ width: 390, height: 664 });
    await page.goto("/schedule/course/MATH240?demo=1");
    const row = page.locator("[data-drawer-peek]");
    await expect(row).toContainText("Tap a section", { timeout: 20_000 });
    const week = page.getByRole("region", { name: "Week calendar" });
    await week
      .getByRole("button", { name: /^Switch to 0101/ })
      .first()
      .tap();
    await expect(row).toContainText("MATH240 0101");
    const undo = liveToasts(page).getByRole("button", { name: "Undo" });
    const box = await undo.boundingBox();
    if (!box) throw new Error("no Undo in the row");
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // 44px tall to a finger, over the tab bar and under the drawer's edge.
    const reach = await undo.evaluate(
      (el, { x, y }) =>
        [y - 21, y + 21].every((edge) =>
          el.contains(document.elementFromPoint(x, edge)),
        ),
      at,
    );
    expect(reach).toBe(true);
    const { snap, added } = await act(page, at);
    await expect(page.locator("[data-workbench-drawer]")).toHaveAttribute(
      "data-snap",
      snap,
    );
    await expect(
      week.getByRole("button", { name: /^MATH240 0101/ }),
    ).toHaveCount(added ? 5 : 0);
  });

// The longest: a schedule's own name, on three lines or more. The resting
// row is the message, and as tall as it: never over the tab bar.
test("a message too long for a resting drawer's row makes it taller", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone");
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/schedule/courses?demo=1");
  const row = page.locator("[data-drawer-peek]");
  await expect(row).toContainText("16 credits", { timeout: 20_000 });
  await row.tap();
  await page
    .getByRole("button", { name: "Actions for Schedule A", exact: true })
    .filter({ visible: true })
    .last()
    .tap();
  await page.getByRole("menuitem", { name: "Rename" }).tap();
  const field = page.getByRole("textbox", { name: "Schedule name" });
  await field.fill("Spring with the hard math sequence, take two");
  await field.press("Enter");
  await page
    .getByRole("button", { name: /^Actions for Spring/ })
    .filter({ visible: true })
    .last()
    .tap();
  await page.getByRole("menuitem", { name: "Duplicate" }).tap();
  await expect(liveToasts(page)).toContainText(["Copied Spring"]);
  // Typing the name raised the drawer all the way: down to its row.
  await page.getByRole("button", { name: "Lower the panel" }).tap();
  await expect(row).toContainText("Copied Spring");
  await expect
    .poll(async () => {
      const [r, bar] = [
        await row.boundingBox(),
        await page.locator("[data-tab-bar]").boundingBox(),
      ];
      return r && bar ? Math.abs(bar.y - (r.y + r.height)) : null;
    })
    .toBeLessThanOrEqual(1);
  // More than its 56px at rest.
  expect((await row.boundingBox())?.height).toBeGreaterThan(64);
});

// What the week shows of a schedule Generate made is said by the drawer
// too: what an outline means isn't anywhere else.
test("a phone's drawer says what a previewed schedule changes", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone");
  await page.goto("/schedule/generate?demo=1");
  const row = page.locator("[data-drawer-peek]");
  await row.tap({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Generate schedules" })
    .tap({ timeout: 20_000 });
  const note = page.locator("[data-drawer-note]");
  await expect(note).toHaveText("Tap a schedule to see it above", {
    timeout: 20_000,
  });
  await page
    .getByRole("list", { name: "Generated schedules" })
    .getByRole("button", { name: /^Option 1: / })
    .tap();
  const words = /^(Outlined classes are changes|Most classes differ)$/;
  await expect(note).toHaveText(words);
  expect(await note.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  // At rest, whole beside the option's name.
  await page.getByRole("button", { name: "Raise the panel" }).tap();
  await page.getByRole("button", { name: "Lower the panel" }).tap();
  const resting = row.getByText(
    /^(Outlined classes are changes|Most classes differ)$/,
  );
  await expect(resting).toBeVisible();
  for (const words of [resting, row.getByText("Option 1", { exact: true })])
    expect(await words.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  await expect(page.locator("[data-canvas-hint]")).toHaveCount(0);
});
