import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";
import { signInNewUser } from "./test-user";

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = 20_000;

// The family bar's product tabs are one size whatever the pointer does
// (docs/RULES.md, R-A): where every name fits, every tab shows its name;
// narrower, every tab is its mark. Nothing opens on hover, so no tab ever
// moves, and the one hover fill clears within a frame of the pointer leaving
// (R-B). The scheduler's bar has nothing overlapping or cut off from a
// phone's width to a desktop's, and names the plan and its term in full; a
// phone's bar names a long plan in full and its day picker's days never
// touch; the line between the sidebar and the canvas is one element on
// Schedule and Plan, with the resize handle centred on it; and the
// sidebar's header rule lines up with the calendar's.

let errors: string[] = [];

test.beforeEach(async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop's bar, sized by hand below");
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const strip = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Schedules" });
const productTabs = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Products" });

/**
 * The open schedule's tab, or the overflow control where it names it: the
 * tab comes back as the bar has room for it, cheapest first among the
 * bar's parts (review round 20, ~/lib/bar-folds).
 */
const openNamed = (page: Page, name: string) =>
  strip(page)
    .getByRole("button", { name, exact: true })
    .or(
      strip(page).getByRole("button", {
        name: new RegExp(
          `^\\d+ more schedules?, ${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} open$`,
        ),
      }),
    );

/**
 * Opens the open schedule's actions: its … where every tab shows, else the
 * overflow control, which holds them where some are behind it (review
 * round 20: a … after Plan A's tab, for a schedule behind "N more", read as
 * Plan A's).
 */
const scheduleActions = (page: Page) =>
  strip(page)
    .getByRole("button", { name: / options$|^\d+ more schedules?(,|$)/ })
    .click();

/**
 * Where the demo's bar shows the product tabs, by the thresholds it keeps
 * (~/lib/boot-hints, `rememberBands`): the bar's costliest part, they come
 * back last (review round 20, ~/lib/bar-folds), past 1700px on this bar,
 * where round 14 had them from 1360px.
 */
async function namedFrom(page: Page) {
  return page.evaluate(() => {
    const frame = JSON.parse(localStorage.getItem("terpsicle:frame") ?? "{}");
    return (frame.bar?.["demo:x"] as number[] | undefined)?.[2] ?? 0;
  });
}
const PRODUCT_IDS = ["schedule", "reviews", "chat", "plan", "todo"] as const;

/** The scheduler's demo bar, loaded, with the pointer off it. */
async function demoBar(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/schedule?demo=1");
  // The product tabs, or the product menu in their place.
  await expect(
    productTabs(page)
      .or(bar(page).locator("[data-bar-menu] button"))
      .filter({ visible: true })
      .first(),
  ).toBeVisible({ timeout: LOAD });
  await expect(bar(page).locator("[data-term-slot]")).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(width / 2, 600);
}

/** A tab's centre, from its box. */
async function centreOf(page: Page, id: string) {
  const box = await productTabs(page)
    .locator(`[data-product-tab=${id}]`)
    .boundingBox();
  if (!box) throw new Error(`no ${id} tab`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/**
 * Records, every frame until `stop`, any tab whose box differs from where
 * it was when recording began, by more than a tenth of a pixel.
 */
const watchTabs = (page: Page) =>
  page.evaluate(() => {
    const read = () =>
      [...document.querySelectorAll<HTMLElement>("[data-product-tab]")].map(
        (el) => {
          const r = el.getBoundingClientRect();
          return { id: el.dataset.productTab ?? "", r };
        },
      );
    const rest = read();
    const w = window as unknown as { tabMoves: string[]; tabWatch: boolean };
    w.tabMoves = [];
    w.tabWatch = true;
    const frame = () => {
      read().forEach(({ id, r }, i) => {
        const was = rest[i]?.r;
        if (!was) return;
        const moved = (["left", "top", "width", "height"] as const).find(
          (k) => Math.abs(r[k] - was[k]) > 0.1,
        );
        if (moved && w.tabMoves.length < 20)
          w.tabMoves.push(`${id}: ${moved} ${was[moved]} → ${r[moved]}`);
      });
      if (w.tabWatch) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });

const tabMoves = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { tabMoves: string[]; tabWatch: boolean };
    w.tabWatch = false;
    return w.tabMoves;
  });

/** Moves the pointer from `a` to `b` in `steps` moves, one at a time. */
async function sweep(
  page: Page,
  a: { x: number; y: number },
  b: { x: number; y: number },
  steps: number,
  each?: (point: { x: number; y: number }) => Promise<void>,
) {
  for (let i = 1; i <= steps; i++) {
    const point = {
      x: a.x + ((b.x - a.x) * i) / steps,
      y: a.y + ((b.y - a.y) * i) / steps,
    };
    await page.mouse.move(point.x, point.y);
    await each?.(point);
  }
}

// Where the product tabs show on the demo's bar (review round 20: past
// 1700px, `namedFrom`; round 14's 1440 now draws the product menu).
for (const width of [1800, 1920])
  test(`no tab moves while the pointer sweeps the tabs, at ${width}px`, {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(90_000);
    await demoBar(page, width);
    // Every name shows, at rest.
    for (const id of PRODUCT_IDS)
      expect(
        await productTabs(page)
          .locator(`[data-product-tab=${id}] [data-tab-name]`)
          .evaluate((el) => el.getBoundingClientRect().width),
        `${id}'s name at ${width}px`,
      ).toBeGreaterThan(20);
    const from = await centreOf(page, "schedule");
    for (const id of PRODUCT_IDS.slice(1)) {
      const to = await centreOf(page, id);
      for (const steps of [1, 24]) {
        await page.mouse.move(from.x, from.y);
        await watchTabs(page);
        await sweep(page, from, to, steps);
        // Past any slide or reveal that might follow.
        await page.waitForTimeout(400);
        expect(
          await tabMoves(page),
          `Schedule to ${id} in ${steps} moves`,
        ).toEqual([]);
      }
    }
    await page.mouse.move(width / 2, 600);
  });

test("below the named width the product menu stands for the tabs, never their marks alone", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 14, the owner: "Signed out at 1440 it's five unlabelled
  // icons and no page name." The tabs show with their names or not at
  // all: narrower, "terpsicle / Schedule ⌄".
  await demoBar(page, 1920);
  // Once the bar has decided and kept it.
  await expect
    .poll(() => namedFrom(page), { message: "where the tabs show" })
    .toBeGreaterThan(1024);
  const from = await namedFrom(page);
  await demoBar(page, from - 20);
  await expect(productTabs(page)).toBeHidden();
  expect(await whereYouAre(page)).toBe("terpsicle / [Schedule] ⌄");
  await demoBar(page, Math.min(1920, from + 20));
  expect(await whereYouAre(page)).toBe("tabs: [Schedule]");
  // A named tab's tooltip would only repeat its name: none on hover.
  const at = await centreOf(page, "plan");
  await page.mouse.move(at.x, at.y);
  await page.waitForTimeout(800);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

/** The glide fill's `data-shown` one frame from now. */
const fillShownNextFrame = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string | undefined>((resolve) =>
        requestAnimationFrame(() =>
          resolve(
            document.querySelector<HTMLElement>(
              '[data-slot="app-bar"] [data-bar-start] > [data-glide-fill]',
            )?.dataset.shown,
          ),
        ),
      ),
  );

test("the tabs' hover fill clears within a frame of the pointer leaving", {
  tag: "@critical",
}, async ({ page }) => {
  // Where the product tabs show (review round 20, `namedFrom`).
  await demoBar(page, 1920);
  const nav = await productTabs(page).boundingBox();
  if (!nav) throw new Error("no product tabs");
  const outside = (p: { x: number; y: number }) =>
    p.x < nav.x ||
    p.x > nav.x + nav.width ||
    p.y < nav.y ||
    p.y > nav.y + nav.height;
  const on = await centreOf(page, "chat");
  const off = { x: on.x, y: 600 };
  for (const steps of [1, 24]) {
    await page.mouse.move(on.x, on.y);
    await expect
      .poll(() => fillShownNextFrame(page), { message: "on Chat" })
      .toBe("true");
    // Every move that's off the tabs finds the fill gone a frame later.
    await sweep(page, on, off, steps, async (point) => {
      if (outside(point))
        expect(
          await fillShownNextFrame(page),
          `${steps} moves, at y=${Math.round(point.y)}`,
        ).toBe("false");
    });
  }
});

test("the hover fill slides from the term onto the open schedule's tab, never fading", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 8: with one schedule, the fill faded out between the term
  // picker and the open tab beside it (docs/RULES.md, M1).
  await demoBar(page, 1440);
  const term = await bar(page).locator("[data-term-slot] button").boundingBox();
  const open = await bar(page).locator("li[data-state=current]").boundingBox();
  if (!term || !open) throw new Error("no term or open tab");
  const fill = bar(page).locator("[data-bar-start] > [data-glide-fill]");
  await page.mouse.move(term.x + term.width / 2, term.y + term.height / 2);
  await expect(fill).toHaveAttribute("data-shown", "true");
  await page.mouse.move(open.x + 12, open.y + open.height / 2, { steps: 6 });
  // Still drawn, under the raised tab, and on it.
  await expect(fill).toHaveAttribute("data-shown", "true");
  await expect(fill).not.toHaveAttribute("data-on-selected");
  await expect
    .poll(async () => {
      const box = await fill.boundingBox();
      return box ? Math.round(Math.abs(box.x - open.x)) : -1;
    })
    .toBeLessThanOrEqual(1);
});

/** The scheduler's bar with "Copy of Schedule A" beside Schedule A, Schedule A open. */
async function twoPlans(page: Page, width: number) {
  // Made where both have a tab, so each has its … (review round 20: where
  // a tab is behind "N more", narrower, the overflow control holds the
  // open schedule's actions instead).
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  const plans = bar(page).getByRole("navigation", { name: "Schedules" });
  await plans.getByRole("button", { name: "New schedule" }).click({
    timeout: LOAD,
  });
  await page.getByRole("menuitem", { name: /^Copy of Schedule A/ }).click();
  await expect(
    plans.getByRole("button", { name: "Copy of Schedule A options" }),
  ).toBeVisible();
  await plans.getByRole("button", { name: "Schedule A", exact: true }).click();
  await expect(
    plans.getByRole("button", { name: "Schedule A options" }),
  ).toBeVisible();
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(width / 2, 600);
  return plans;
}

test("opening a plan's tab moves nothing, and the pointer stays on its tab", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 7: clicked near its right edge, "Copy of Schedule A" slid 23px
  // left as Schedule A gave up its …, and grew a … under the pointer, so a
  // second click opened the menu (docs/RULES.md, R-A). Round 13, the
  // owner: no tab holds a … of its own; one … after the tabs acts on the
  // open schedule, so a tab is all tab, end to end. At 1440px, where both
  // have a tab (review round 20: narrower, a tab costs more than the
  // bar's lesser parts, which come back first; ~/lib/bar-folds).
  const plans = await twoPlans(page, 1440);
  const tabs = plans.locator("li");
  const rects = () =>
    tabs.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right };
      }),
    );
  const before = await rects();
  const copy = tabs.nth(1);
  const box = await copy.boundingBox();
  if (!box) throw new Error("no Copy of Schedule A tab");
  /** The name of the button under a point. */
  const under = (at: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => {
      const button = document.elementFromPoint(x, y)?.closest("button");
      return (
        button?.getAttribute("aria-label") ??
        button?.textContent?.trim() ??
        null
      );
    }, at);
  // Its end, under the pointer, before the click: the tab itself.
  const end = { x: box.x + box.width - 4, y: box.y + box.height / 2 };
  await page.mouse.move(end.x, end.y);
  expect(await under(end)).toBe("Copy of Schedule A");
  await page.mouse.click(end.x, end.y);
  await expect(
    plans.getByRole("button", { name: "Copy of Schedule A", exact: true }),
  ).toHaveAttribute("aria-current", "true");
  const after = await rects();
  after.forEach((r, i) => {
    expect(
      Math.abs(r.left - (before[i]?.left ?? 0)),
      `tab ${i}'s left`,
    ).toBeLessThanOrEqual(0.5);
    expect(
      Math.abs(r.right - (before[i]?.right ?? 0)),
      `tab ${i}'s right`,
    ).toBeLessThanOrEqual(0.5);
  });
  // The tab's own button still under the pointer: no … came there.
  expect(await under(end)).toBe("Copy of Schedule A");
  // Off the strip, nothing lays out again: it was whole all along.
  await page.mouse.move(640, 600);
  expect(await rects()).toEqual(after);
  expect(
    await copy
      .locator(".truncate")
      .evaluate((el) => el.scrollWidth <= el.clientWidth),
  ).toBe(true);
});

test("one … after the tabs acts on the open schedule, and a tab's right click on that tab", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13, the owner: "no per-tab ⋯ slot. Tabs size to their
  // name at medium weight and nothing else. The schedule actions move to
  // one ⋯ button right after the tab group that acts on the selected
  // schedule (right-click on a tab can open the same menu for that tab)."
  // At 1440px, where both have a tab (review round 20).
  const plans = await twoPlans(page, 1440);
  // No tab holds a … of its own, nor room for one: its name's padding.
  expect(await plans.locator("li button[aria-label$=' options']").count()).toBe(
    0,
  );
  const pads = await plans
    .locator("li[data-plan-id] > button")
    .evaluateAll((els) =>
      els.map((el) => {
        const name = el.querySelector<HTMLElement>("[data-name-reserve]");
        const b = el.getBoundingClientRect();
        const n = name?.parentElement?.getBoundingClientRect();
        return n ? Math.round(b.right - n.right) : -1;
      }),
    );
  expect(pads, "room after each tab's name").toEqual([10, 10]);
  // One …, named for the open schedule, right after the tabs, 4px on, and
  // + 4px after it (the owner, review round 16, in place of round 15's
  // "anchored to the right end of the tab area": "⋯, 'N more' and + sit
  // right after the last visible tab with the normal gap").
  const options = plans.getByRole("button", { name: / options$/ });
  await expect(options).toHaveCount(1);
  await expect(options).toHaveAccessibleName("Schedule A options");
  const anchored = await page.evaluate(() => {
    const nav = document.querySelector("nav[aria-label=Schedules]");
    const last = [...(nav?.querySelectorAll("li[data-plan-id]") ?? [])].at(-1);
    const menu = nav?.querySelector("[data-schedule-menu]");
    const plus = nav?.querySelector("[aria-label='New schedule']");
    if (!nav || !last || !menu || !plus) return null;
    return {
      after: Math.round(
        menu.getBoundingClientRect().left - last.getBoundingClientRect().right,
      ),
      toPlus: Math.round(
        plus.getBoundingClientRect().left - menu.getBoundingClientRect().right,
      ),
    };
  });
  expect(anchored).toEqual({ after: 4, toPlus: 4 });
  await plans
    .getByRole("button", { name: "Copy of Schedule A", exact: true })
    .click();
  await expect(options).toHaveAccessibleName("Copy of Schedule A options");
  // The … is the right click's visible twin (docs/COHESION.md, "Click
  // first, right-click as a shortcut"): on the open schedule both head
  // their menu with its name, drawn, and offer the same items, by the same
  // names, in the same order (review round 14: the …'s name was a hidden
  // span, and on the main schedule it lacked Make main schedule).
  const items = async (name: string) => {
    const open = page.getByRole("menu");
    // What the menu draws first, above its items: the schedule's name.
    const heading = await open.evaluate((menu) => {
      const drawn = [...menu.querySelectorAll<HTMLElement>("*")].find(
        (el) =>
          el.childElementCount === 0 &&
          (el.textContent ?? "").trim() !== "" &&
          el.checkVisibility({ visibilityProperty: true }) &&
          el.getBoundingClientRect().width > 1 &&
          el.getBoundingClientRect().height > 1,
      );
      return drawn?.textContent?.trim() ?? null;
    });
    expect(heading, "the menu's drawn heading").toBe(name);
    const names = await open.getByRole("menuitem").allInnerTexts();
    await page.keyboard.press("Escape");
    await expect(open).toHaveCount(0);
    return names.map((n) => n.replace(/\s+/g, " ").trim());
  };
  for (const name of ["Copy of Schedule A", "Schedule A"]) {
    await plans.getByRole("button", { name, exact: true }).click();
    await expect(options).toHaveAccessibleName(`${name} options`);
    await options.click();
    await expect(page.getByRole("menuitem", { name: /^Rename/ })).toBeVisible();
    const fromMenu = await items(name);
    // Two schedules: the main one's menu offers it too, where it's done.
    expect(fromMenu, `${name}'s …`).toEqual([
      "Rename",
      "Duplicate",
      "Make main schedule",
      "Delete",
    ]);
    await plans
      .getByRole("button", { name, exact: true })
      .click({ button: "right" });
    await expect(page.getByRole("menuitem", { name: /^Rename/ })).toBeVisible();
    expect(await items(name), `${name}'s right click, its …`).toEqual(fromMenu);
  }
  await plans
    .getByRole("button", { name: "Copy of Schedule A", exact: true })
    .click();
  // A right click on Schedule A, not the open one, offers its actions:
  // Rename renames that tab, in place.
  await plans
    .getByRole("button", { name: "Schedule A", exact: true })
    .click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(menu).toContainText("Schedule A");
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  const field = bar(page).getByRole("textbox", { name: "Schedule name" });
  await expect(field).toHaveValue("Schedule A");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Plan Z");
  await page.keyboard.press("Enter");
  await expect(
    plans.getByRole("button", { name: "Plan Z", exact: true }),
  ).toBeVisible();
  // Still the copy that's open.
  await expect(
    plans.getByRole("button", { name: "Copy of Schedule A", exact: true }),
  ).toHaveAttribute("aria-current", "true");
});

test("every plan has a tab, or a count in the overflow, at every width", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 7: at 1360 and 1680 "Copy of Schedule A" had no tab and
  // nothing said so (it hid in Schedule A's … menu).
  test.setTimeout(90_000);
  const plans = await twoPlans(page, 1280);
  const more = plans.getByRole("button", { name: /^\d+ more schedules?/ });
  for (const width of [1024, 1280, 1360, 1440, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        // In one read, so a tab and the count are of one layout.
        () =>
          plans.evaluate(
            (nav) =>
              nav.querySelectorAll("li").length +
              [...nav.querySelectorAll("button")]
                .map((b) =>
                  // "2 more schedules", or ", Schedule A open" after it
                  // where it names the open one (review round 17).
                  /^(\d+) more schedules?(,|$)/.exec(b.ariaLabel ?? ""),
                )
                .reduce((n, m) => n + Number(m?.[1] ?? 0), 0),
          ),
        { message: `${width}px: tabs and the overflow's count` },
      )
      .toBe(2);
    expect(await barFaults(page), `${width}px`).toEqual([]);
  }
  // Where there's room, both tabs, and no overflow (review round 20: from
  // about 1312px, as a tab comes back after the bar's cheaper parts).
  for (const width of [1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(plans.locator("li"), `${width}px`).toHaveCount(2);
    await expect(more, `${width}px`).toHaveCount(0);
  }
});

test("two schedules, and three, each have a tab where the bar has room, with no overflow", {
  tag: "@critical",
}, async ({ page }) => {
  // The owner (review round 7): two and three schedules each show as tabs
  // at every desktop width. Review round 20 changed that: the bar's parts,
  // the term's steps and the tabs come back cheapest first, so nothing
  // folded would fit (~/lib/bar-folds), and a tab, dearer than Feedback's
  // word or the wordmark, comes back after them: two tabs from about
  // 1312px, three by 1680. A wider window still never shows fewer tabs.
  test.setTimeout(90_000);
  const plans = await twoPlans(page, 1440);
  const more = plans.getByRole("button", { name: /^\d+ more schedules?/ });
  const check = async (names: string[], widths: number[]) => {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      await expect(plans.locator("li"), `${width}px`).toHaveText(names);
      await expect(more, `${width}px`).toHaveCount(0);
      // Each shows some of its name, never only "…".
      expect(
        Math.min(
          ...(await plans
            .locator("li .truncate")
            .evaluateAll((els) => els.map((el) => el.clientWidth))),
        ),
        `${width}px: the least of a name shown`,
      ).toBeGreaterThanOrEqual(30);
      expect(await barFaults(page), `${width}px`).toEqual([]);
    }
  };
  await check(["Schedule A", "Copy of Schedule A"], [1440, 1680, 1920]);
  await page.setViewportSize({ width: 1920, height: 900 });
  await plans.getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /Empty schedule/ }).click();
  await page.mouse.move(640, 600);
  await check(["Schedule A", "Copy of Schedule A", "Schedule B"], [1680, 1920]);

  // Never fewer tabs as the window widens, 1024px to 1920.
  const counts: string[] = [];
  let most = 0;
  for (let width = 1024; width <= 1920; width += 32) {
    await page.setViewportSize({ width, height: 900 });
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => setTimeout(done, 50)),
          ),
        ),
    );
    const tabs = await plans.locator("li").count();
    if (tabs < most) counts.push(`${width}px: ${tabs} after ${most}`);
    most = Math.max(most, tabs);
  }
  expect(counts, "fewer tabs at a wider width").toEqual([]);
});

/**
 * What still has room while a schedule's name is cut (docs/RULES.md, R-A:
 * a tab's name is the last thing to give way): Feedback's word, the term's
 * tag, the product tabs' names, the chip, and a slot held with nothing in
 * it. Empty where no name is cut.
 */
function lesserThanCutNames(page: Page) {
  return bar(page).evaluate((header) => {
    const cut = [...header.querySelectorAll<HTMLElement>("li .truncate")]
      .filter((name) => name.scrollWidth > name.clientWidth + 0.5)
      .map((name) => `"${name.textContent}" (${name.clientWidth}px)`);
    // A schedule in "N more" whose tab would fit is e2e/bar-fit.spec.ts's
    // to find (review round 20): the bar's parts, the term's steps and the
    // tabs come back cheapest first, so one behind "N more" beside a
    // lesser part shown is right where its tab costs more than that part
    // (~/lib/bar-folds). Round 15's "once all else has given way" weighed
    // a tab at the folds of every lesser part, which left those parts
    // folded beside room for them.
    if (cut.length === 0) return [];
    const shown = (el: Element) =>
      el.getBoundingClientRect().width > 1 &&
      el.checkVisibility({ visibilityProperty: true });
    const lesser: string[] = [];
    for (const word of header.querySelectorAll("[data-feedback-word]"))
      if (shown(word)) lesser.push("Feedback's word");
    for (const tag of header.querySelectorAll("[data-term-tag]"))
      if (shown(tag)) lesser.push(`the term's tag "${tag.textContent}"`);
    // The product tabs' names (the menu's never give way: the owner,
    // review round 14, "terpsicle / <page> ⌄" on every page).
    for (const name of header.querySelectorAll("[data-tab-name]"))
      if (shown(name)) lesser.push(`the name "${name.textContent}"`);
    for (const chip of header.querySelectorAll("[data-testid=early-access]"))
      if (shown(chip)) lesser.push("the Early access chip");
    // A slot held wider than what it holds: room for nothing.
    for (const slot of header.querySelectorAll<HTMLElement>(
      "[data-problems-slot], [data-credits-slot]",
    )) {
      const box = slot.getBoundingClientRect().width;
      const held = slot.firstElementChild?.getBoundingClientRect().width ?? 0;
      if (box - held > 1)
        lesser.push(`${Object.keys(slot.dataset)[0]} ${box - held}px empty`);
    }
    return lesser.length > 0 ? [`${cut.join(", ")} cut`, ...lesser] : [];
  });
}

test("no schedule's name is cut while anything lesser in the bar has room", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 8: at 1100px "Sched…", "Copy of …", "Sch…" beside a whole
  // "Feedback", the Next tag, "terpsicle / Schedule" and an empty slot.
  test.setTimeout(120_000);
  const plans = await twoPlans(page, 1440);
  // A second visit, as most are: the bar's slots fit what they hold from
  // the frame snapshot (a first visit keeps them at their fixed widths).
  await page.reload();
  await expect(plans.locator("li")).toHaveCount(2, { timeout: LOAD });
  await page.mouse.move(640, 600);
  const widths = [1024, 1100, 1280, 1360, 1440, 1680, 1920];
  const check = async (count: number) => {
    // From the widest down, and back up: the level only ever follows.
    for (const width of [...widths].reverse()) {
      await page.setViewportSize({ width, height: 900 });
      // Every schedule a tab or in "N more" (round 15: a tab is whole).
      await expect
        .poll(
          () =>
            plans.evaluate((nav) => {
              const more = nav
                .querySelector(
                  "button[aria-label*=' more schedules'], button[aria-label*=' more schedule']",
                )
                ?.getAttribute("aria-label");
              return (
                nav.querySelectorAll("li[data-plan-id]").length +
                Number(more?.split(" ")[0] ?? 0)
              );
            }),
          { message: `${width}px` },
        )
        .toBe(count);
      await expect
        .poll(() => lesserThanCutNames(page), {
          message: `${count} schedules at ${width}px`,
        })
        .toEqual([]);
    }
  };
  await check(2);
  await page.setViewportSize({ width: 1280, height: 900 });
  await plans.getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /Empty schedule/ }).click();
  await page.mouse.move(640, 600);
  await check(3);
});

/**
 * The bar's visible controls in order, each a box: the start's (the
 * wordmark, the product tabs or menu, the term, the plan tabs, their
 * overflow and +) and the end's (the save dot, the credits, the problem
 * count, Share, then the account cluster's), with what group each is in
 * (`cluster` for the account cluster's, `tabs` for the product tabs and the
 * plan tabs with their overflow and +), for heights and gaps.
 */
function barControls(page: Page) {
  return bar(page).evaluate((header) => {
    const SELECTOR =
      "a[href], button, [data-save-dot], [data-credits-slot] > *, [data-term-slot], li[data-plan-id]";
    const out: {
      name: string;
      end: boolean;
      text: boolean;
      group: string;
      left: number;
      right: number;
      top: number;
      height: number;
    }[] = [];
    for (const el of header.querySelectorAll<HTMLElement>(SELECTOR)) {
      // A control inside another is the outer one's.
      if (el.parentElement?.closest(SELECTOR)) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || !el.checkVisibility({ visibilityProperty: true }))
        continue;
      const group = el.closest("[data-slot=account-cluster]")
        ? "cluster"
        : el.closest("[data-share-group]")
          ? "share"
          : el.closest("nav")
            ? "tabs"
            : "";
      out.push({
        name: (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
          .trim()
          .replace(/\s+/g, " ")
          .slice(0, 24),
        end: el.closest("[data-bar-status]") !== null,
        // Words, not a control: in the rhythm, but no height of its own.
        text: el.parentElement?.hasAttribute("data-credits-slot") === true,
        group,
        left: r.left,
        right: r.right,
        top: r.top,
        height: Math.round(r.height * 10) / 10,
      });
    }
    return out.sort((x, y) => x.left - y.left);
  });
}

test("the save dot sits just before Share, its neighbour, never between two words", {
  tag: "@critical",
}, async ({ page }) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  // Review round 11: "14 problems ● 25 credits" at 1920 read the dot as a
  // bullet between the two; round 12: "25 credits ●", 8px after the
  // credits and 8px before Share, still read as the credits' mark.
  for (const width of [1920, 1680, 1440, 1280]) {
    await demoBar(page, width);
    await expect(
      bar(page).locator("[data-problems-slot] button[aria-label]").first(),
    ).not.toHaveAttribute("aria-label", "Checking for problems", {
      timeout: LOAD,
    });
    const around = await bar(page).evaluate((header) => {
      const shown = (el: Element) =>
        el.getBoundingClientRect().width > 1 &&
        el.checkVisibility({ visibilityProperty: true });
      const dot = [
        ...header.querySelectorAll<HTMLElement>("[data-save-dot]"),
      ].find(shown);
      if (!dot) return "no save dot";
      const x = dot.getBoundingClientRect();
      const parts = [
        ...header.querySelectorAll<HTMLElement>(
          "[data-problems-slot], [data-credits-slot], [data-share-slot], [data-bar-status] > *, [data-share-group] > *, [data-slot=account-cluster] > *",
        ),
      ].filter((el) => shown(el) && !el.contains(dot) && !dot.contains(el));
      const next = parts
        .filter((el) => el.getBoundingClientRect().left >= x.right - 0.5)
        .sort(
          (a, b) =>
            a.getBoundingClientRect().left - b.getBoundingClientRect().left,
        )[0];
      if (
        !next?.closest("[data-share-slot], [data-share-button]") &&
        !next?.querySelector("[data-share-button]")
      )
        return `before ${next?.textContent?.trim() || next?.getAttribute("aria-label") || next?.tagName}`;
      // Nearer Share than what's before it: 4px to Share, 8 to the rest.
      const prev = parts
        .filter((el) => el.getBoundingClientRect().right <= x.left + 0.5)
        .sort(
          (a, b) =>
            b.getBoundingClientRect().right - a.getBoundingClientRect().right,
        )[0];
      const after = Math.round(next.getBoundingClientRect().left - x.right);
      const before = prev
        ? Math.round(x.left - prev.getBoundingClientRect().right)
        : null;
      return after === 4 && (before === null || before === 8)
        ? "before Share"
        : `${before}px after what's before it, ${after}px before Share`;
    });
    expect(around, `${width}px`).toBe("before Share");
  }
});

test("the term picker shows its chevron at every width", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 12: a chevron at 1680 and 1920, none at 1280, where the
  // tagged term ended at its tag. It's a menu: one rule at every width.
  await page.goto("/schedule?demo=1");
  for (const width of [1024, 1280, 1440, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    const trigger = bar(page).locator("[data-term-slot] button").first();
    await expect(trigger).toBeVisible({ timeout: LOAD });
    const chevron = await trigger.evaluate((button) => {
      const svg = button.querySelector<SVGElement>(
        ":scope > svg[data-icon=inline-end]",
      );
      if (!svg) return "none";
      const c = svg.getBoundingClientRect();
      const b = button.getBoundingClientRect();
      if (c.width < 1 || !svg.checkVisibility({ visibilityProperty: true }))
        return "hidden";
      return c.left >= b.left && c.right <= b.right + 0.5 ? "shown" : "outside";
    });
    expect(chevron, `${width}px`).toBe("shown");
  }
});

test("every control in the bar is one height, 28px, 4px apart in a group and 8px between", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 7: 32, 28 and 24px controls side by side; round 8: the
  // end's too (24, 28 and 32px), with 16, 40 and 56px gaps around slots
  // held for a count (docs/RULES.md, L6).
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).locator("li")).toHaveCount(2, { timeout: LOAD });
  // Review round 9: a phone's and a tablet's plans control was 36px, two
  // lines, beside 28px controls, and every control sat at y = 9.5.
  for (const width of [320, 375, 768, 1010, 1280, 1440, 1680, 390]) {
    await page.setViewportSize({ width, height: 900 });
    // A second visit, as most are: slots at the widths the snapshot kept.
    await page.goto("/schedule");
    await expect(
      bar(page)
        .getByRole("button", { name: /Schedule A/ })
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: LOAD });
    await expect(
      bar(page).locator("[data-problems-slot] button[aria-label]").first(),
    ).not.toHaveAttribute("aria-label", "Checking for problems", {
      timeout: LOAD,
    });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(width / 2, 600);
    const controls = await barControls(page);
    expect(
      controls
        .filter((c) => c.height !== 28 && !c.text)
        .map((c) => `${c.name} ${c.height}`),
      `${width}px: heights`,
    ).toEqual([]);
    // On whole pixels, so their edges are sharp.
    expect(
      controls
        .filter((c) => !c.text && !Number.isInteger(c.top))
        .map((c) => `${c.name} at y ${c.top}`),
      `${width}px: whole pixels`,
    ).toEqual([]);
    // A phone's and a tablet's bar have one control for the term and the
    // plans; the rhythm's checked where the bar has them all.
    if (width < 1280) continue;
    const gaps: string[] = [];
    for (let i = 1; i < controls.length; i++) {
      const a = controls[i - 1];
      const b = controls[i];
      if (!a || !b || a.end !== b.end) continue;
      const want = a.group && a.group === b.group ? 4 : 8;
      // The start's divider and the term's slash sit in the middle of 8px
      // each side; the term's slot holds its picker.
      const gap = Math.round((b.left - a.right) * 10) / 10;
      const parts = b.end ? 1 : 0;
      // The …, "N more" and + sit right after the last tab, 4px on (the
      // owner, round 16; round 15 had them at the tab area's right end).
      if (b.name.endsWith(" options") && a.group === "tabs") {
        if (Math.abs(gap - 4) > 0.5)
          gaps.push(`${a.name} → ${b.name}: ${gap}px, not 4`);
        continue;
      }
      // At the start, only within a group: between groups stand the
      // divider and the slash (the product menu, now at 1280 too, then
      // the divider, then the term).
      if (
        Math.abs(gap - want) > 0.5 &&
        (parts || (a.group !== "" && a.group === b.group))
      )
        gaps.push(`${a.name} → ${b.name}: ${gap}px, not ${want}`);
    }
    expect(gaps, `${width}px: gaps`).toEqual([]);
  }
});

/**
 * Pairs of the bar's visible controls that overlap, and controls that run
 * past the bar's box, a pixel's give either way.
 */
function barFaults(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector<HTMLElement>('[data-slot="app-bar"]');
    if (!header) return ["no bar"];
    const box = header.getBoundingClientRect();
    // The save dot too: it isn't a control until it has something to say.
    const SELECTOR =
      "a[href], button, input, select, [role=button], [role=tab], [tabindex]:not([tabindex='-1']), [data-save-dot]";
    const controls = [...header.querySelectorAll<HTMLElement>(SELECTOR)]
      // A control inside another is the outer one's.
      .filter((el) => !el.parentElement?.closest(SELECTOR))
      .filter((el) => {
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          r.height > 0 &&
          el.checkVisibility({
            opacityProperty: true,
            visibilityProperty: true,
          })
        );
      });
    const name = (el: HTMLElement) =>
      (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 30);
    const faults: string[] = [];
    const rects = controls.map((el) => el.getBoundingClientRect());
    controls.forEach((el, i) => {
      const r = rects[i];
      if (!r) return;
      const at = `${Math.round(r.left)}–${Math.round(r.right)} × ${Math.round(r.top)}–${Math.round(r.bottom)}`;
      if (
        r.left < box.left - 1 ||
        r.right > box.right + 1 ||
        r.top < box.top - 1 ||
        r.bottom > box.bottom + 1
      )
        faults.push(`"${name(el)}" (${at}) runs past the bar`);
      for (let j = i + 1; j < controls.length; j++) {
        const o = rects[j];
        const other = controls[j];
        if (!o || !other) continue;
        // The open plan's … sits over its own tab's end, by design.
        const tab = el.closest("li");
        if (tab && tab === other.closest("li")) continue;
        const w = Math.min(r.right, o.right) - Math.max(r.left, o.left);
        const h = Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top);
        if (w > 1 && h > 1)
          faults.push(
            `"${name(el)}" (${at}) and "${name(other)}" overlap by ${Math.round(w)}px`,
          );
      }
    });
    return faults;
  });
}

test("the scheduler's bar has nothing overlapping or cut off, phone to desktop", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(120_000);
  for (const width of [320, 390, 768, 1024, 1440])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme });
      await page.goto("/schedule?demo=1");
      // The plan is in: the phone's menu or the tab names it. A cold page
      // in CI takes longer than the default 5s to load its modules.
      await expect(
        bar(page)
          .getByRole("button", { name: /Schedule A/ })
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: LOAD });
      await page.evaluate(() => document.fonts.ready);
      await page.mouse.move(width / 2, 600);
      expect(await barFaults(page), `${width}px, ${colorScheme}`).toEqual([]);
      // Below 1024px one control holds the plan and its term, on one line
      // (review round 9: one 28px line, not two): the term at every width
      // (round 14), in full or short, and the plan's name whole or not at
      // all, never cut (round 15: "shorten the term first, then drop the
      // name").
      if (width < 1024)
        for (const part of ["data-plan-name", "data-term-name"]) {
          const text = bar(page).locator(`[${part}]`).filter({ visible: true });
          if (part === "data-plan-name" && (await text.count()) === 0) continue;
          await expect(text, `${part} at ${width}px`).toHaveCount(1);
          expect(
            await text.evaluate((el) => {
              const control = el.closest("button")?.getBoundingClientRect();
              const r = el.getBoundingClientRect();
              const line = (r.top + r.bottom) / 2;
              const shown =
                control !== undefined &&
                line > control.top &&
                line < control.bottom;
              return {
                text: el.textContent,
                // Its words, all of them, inside the control.
                clipped:
                  el.scrollWidth > el.clientWidth ||
                  /\u2026$/.test(el.textContent?.trim() ?? "") ||
                  (shown && r.right > (control?.right ?? 0) + 0.5),
                shown,
              };
            }, part),
            `${part} at ${width}px, ${colorScheme}`,
          ).toMatchObject({ clipped: false, shown: true });
        }
    }
});

test("with every tab named, a long plan's tabs never run under the status", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(90_000);
  await demoBar(page, 1440);
  // "Copy of Schedule A" open, beside Schedule A and Schedule B: the most crowded bar.
  await bar(page)
    .getByRole("button", { name: "Schedule A options" })
    .filter({ visible: true })
    .click();
  await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await expect(
    bar(page).getByRole("button", { name: "Copy of Schedule A options" }),
  ).toBeVisible();
  await page.mouse.move(700, 600);
  // Each side of where the names show, and of where the chip and the
  // credits and the problem count's words come in.
  for (const width of [
    1100, 1290, 1300, 1350, 1360, 1440, 1536, 1600, 1679, 1680, 1920,
  ]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => barFaults(page), { message: `${width}px` })
      .toEqual([]);
  }
});

test("the sidebar's resize handle sits on its line, all handle, over the calendar", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  await expect(handle).toBeVisible({ timeout: LOAD });
  const { misses, line } = await handle.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const aside = el.closest("aside")?.getBoundingClientRect();
    const out: string[] = [];
    const xs: number[] = [];
    for (let x = Math.floor(r.left); x < Math.ceil(r.right); x++) xs.push(x);
    // The sidebar's line: its last pixel.
    const line = aside ? Math.round(aside.right) - 1 : Number.NaN;
    for (const x of [...xs, line])
      for (const y of [r.top + 100, (r.top + r.bottom) / 2, r.bottom - 20]) {
        const hit = document.elementFromPoint(x + 0.5, y);
        const cursor = hit ? getComputedStyle(hit).cursor : "none";
        if (!hit || !el.contains(hit) || cursor !== "col-resize")
          out.push(`x=${x} y=${Math.round(y)}: ${hit?.tagName} (${cursor})`);
      }
    // Centred on the line: as much handle either side of it, a pixel's give.
    if (Math.abs(line + 0.5 - (r.left + r.right) / 2) > 1)
      out.push(`the handle ${r.left}–${r.right} is off the line at ${line}`);
    return { misses: out, line };
  });
  expect(misses).toEqual([]);

  // A drag from the line itself resizes and selects nothing.
  const box = await handle.boundingBox();
  if (!box) throw new Error("no resize handle");
  const before = Number(await handle.getAttribute("aria-valuenow"));
  const x = line + 0.5;
  await page.mouse.move(x, box.y + 300);
  await page.mouse.down();
  await page.mouse.move(x + 40, box.y + 300, { steps: 5 });
  await page.mouse.up();
  await expect(handle).toHaveAttribute("aria-valuenow", String(before + 40));
  expect(await page.evaluate(() => String(getSelection()))).toBe("");
});

test("the sidebar's header rule lines up with the calendar's, tab and detail", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  /** Where each rule's bottom is: the sidebar's header's, the day names'. */
  const rules = () =>
    page.evaluate(() => {
      const header = [
        ...document.querySelectorAll<HTMLElement>("aside [data-panel-header]"),
      ].find((el) => el.checkVisibility() && el.offsetHeight > 0);
      const days = document.querySelector<HTMLElement>(
        "[data-calendar-scroll] > [aria-hidden=true].sticky",
      );
      return {
        sidebar: header?.getBoundingClientRect().bottom ?? Number.NaN,
        calendar: days?.getBoundingClientRect().bottom ?? Number.NaN,
      };
    });
  const lined = async () => {
    const { sidebar: a, calendar: b } = await rules();
    return Math.abs(a - b) <= 1 ? "lined up" : `sidebar ${a}, calendar ${b}`;
  };
  await expect(
    sidebar.getByRole("heading", { name: /^Schedule A/ }),
  ).toBeVisible({
    timeout: LOAD,
  });
  await expect.poll(lined, { message: "on the Courses tab" }).toBe("lined up");
  const tab = await rules();

  // A course's detail: the same rule, so nothing moves going in.
  await page.goto("/schedule/course/CMSC351?demo=1");
  await expect(sidebar.locator('[data-panel-header="drill"]')).toBeVisible();
  await expect
    .poll(lined, { message: "on a course's detail" })
    .toBe("lined up");
  expect(Math.abs((await rules()).sidebar - tab.sidebar)).toBeLessThanOrEqual(
    1,
  );
});

/**
 * The colours of one row of pixels across the sidebar's line, from 3px
 * inside it to 3px past it, decoded from a screenshot in the page.
 */
async function pixelsAcross(page: Page, line: number, y: number) {
  const shot = await page.screenshot({
    clip: { x: line - 3, y, width: 7, height: 1 },
    scale: "css",
  });
  return page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: "image/png" }),
    );
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return [];
    ctx.drawImage(bitmap, 0, 0);
    const data = ctx.getImageData(0, 0, bitmap.width, 1).data;
    const out: string[] = [];
    for (let i = 0; i < bitmap.width; i++)
      out.push(`${data[i * 4]},${data[i * 4 + 1]},${data[i * 4 + 2]}`);
    return out;
  }, shot.toString("base64"));
}

test("Schedule and Plan draw the sidebar's line with one element, the handle on it", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  const seen: Record<string, string> = {};
  for (const where of ["schedule", "plan"] as const) {
    if (where === "schedule") {
      await page.goto("/schedule?demo=1");
      await expect(
        page
          .getByRole("complementary", { name: "Sidebar" })
          .getByRole("heading", { name: /^Schedule A/ }),
      ).toBeVisible({ timeout: LOAD });
    } else {
      await page.goto("/plan");
      await page.getByLabel("I started at UMD in").click();
      await page.getByRole("option", { name: "Fall 2025" }).click();
      await page
        .getByRole("button", { name: "Start from a sample", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Empty semesters", exact: true })
        .click();
      await page.getByRole("button", { name: "Use this sample" }).click();
    }
    const aside = page.getByRole("complementary", { name: "Sidebar" });
    const divider = aside.locator("[data-sidebar-divider]");
    await expect(divider, where).toHaveCount(1);
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    await expect(handle).toBeVisible();
    // Off the handle, whose hover strip would draw over the line.
    await page.mouse.move(900, 600);
    const geometry = await divider.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const side = el.closest("aside")?.getBoundingClientRect();
      const grip = document
        .querySelector('[role="separator"][aria-label="Sidebar width"]')
        ?.getBoundingClientRect();
      return {
        width: r.width,
        atEdge: side ? Math.abs(r.right - side.right) : Number.NaN,
        line: r.left,
        top: r.top,
        handleOff: grip
          ? Math.abs((grip.left + grip.right) / 2 - (r.left + r.right) / 2)
          : Number.NaN,
      };
    });
    expect(geometry.width, where).toBe(1);
    expect(geometry.atEdge, where).toBeLessThanOrEqual(0.5);
    expect(geometry.handleOff, `${where}: the handle off the line`).toBe(0);
    // Painted, on top of whatever the panel draws: at three heights the
    // line's pixel is the same colour, unlike the canvas just past it, and
    // only one pixel wide.
    const colours: string[] = [];
    for (const y of [geometry.top + 150, geometry.top + 400, 860]) {
      const px = await pixelsAcross(page, geometry.line, Math.round(y));
      const [, , , at, past, further] = px;
      expect(at, `${where} at y=${Math.round(y)}: ${px.join(" | ")}`).not.toBe(
        past,
      );
      expect(past, `${where}: one pixel wide`).toBe(further);
      colours.push(at ?? "");
    }
    expect(new Set(colours).size, `${where}: ${colours.join(" | ")}`).toBe(1);
    seen[where] = colours[0] ?? "";
  }
  // The same line on both.
  expect(seen.plan).toBe(seen.schedule);
});

test("a phone's plans control never brings back the term's tag it dropped", {
  tag: "@critical",
}, async ({ page }) => {
  // CI's Screens, review round 11 (/schedule/generate, "run fails", 390):
  // "Next" wrapped out of the one-line control beside the problem count's
  // slot, came in as the failed catalog gave the slot's room up, and went
  // and came again as it was tried again, the chevron moving each time.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    localStorage.setItem("terpsicle:mock-data", "http");
    const seen: string[] = [];
    (window as unknown as { __tagSeen: string[] }).__tagSeen = seen;
    const tick = () => {
      const line = document.querySelector(
        "[data-slot=app-bar] button [data-term-name]",
      )?.parentElement;
      const tag = line?.querySelector("[data-term-tag]");
      if (line && tag) {
        const r = tag.getBoundingClientRect();
        const shown =
          r.width > 0 && r.top < line.getBoundingClientRect().bottom - 1;
        const now = shown ? "shown" : "dropped";
        if (seen.at(-1) !== now) seen.push(now);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.route("**/data/catalog/*/manifest.json*", (route) =>
    route.abort("failed"),
  );
  await page.goto("/schedule/generate?demo=1");
  await expect(
    bar(page).getByRole("button", { name: /^Spring 2027, / }),
  ).toBeVisible({ timeout: LOAD });
  // Past the catalog's failure and a try again.
  await page.waitForTimeout(9000);
  const seen = await page.evaluate(
    () => (window as unknown as { __tagSeen: string[] }).__tagSeen,
  );
  expect(seen.length, `the tag ${seen.join(", then ")}`).toBeLessThanOrEqual(1);
});

test("a 320px phone's bar names its schedule beside the problem count", {
  tag: "@phone",
}, async ({ page }) => {
  // Review round 17: at 320px, "Sp ’27 ⌄" alone, ~90px empty beside it.
  // Inside the control 4px apart there (L6), and the main schedule's mark
  // gives way before its name.
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto("/schedule?demo=1");
  await expect(
    bar(page).getByRole("button", { name: /problems?$/ }),
  ).toBeVisible({ timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await expect(
    bar(page).locator("[data-plan-name]").filter({ visible: true }),
  ).toHaveText("Schedule A");
  await expect(
    bar(page).locator("[data-term-name]").filter({ visible: true }),
  ).toHaveCount(1);
});

test("a phone's bar names a long plan in full where it fits whole, and its days never touch", {
  tag: "@critical",
}, async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule?demo=1");
  // "Copy of Schedule A", from the plan's menu.
  await bar(page)
    .getByRole("button", { name: /Schedule A/ })
    .filter({ visible: true })
    .first()
    .click({ timeout: LOAD });
  await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await expect(
    bar(page).locator("[data-plan-name]").filter({ visible: true }),
  ).toHaveText("Copy of Schedule A");
  for (const width of [375, 390])
    for (const colorScheme of ["light", "dark"] as const) {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme });
      await page.evaluate(() => document.fonts.ready);
      const at = `${width}px, ${colorScheme}`;
      const name = bar(page).locator("[data-plan-name]").filter({
        visible: true,
      });
      // In full at 375 and 390px, its term short: 4px apart inside the
      // control below 400px (L6, review round 17). Where it doesn't fit
      // with the term, which always shows, it's dropped whole (the owner,
      // review round 15: "shorten the term first, then drop the name"),
      // never cut.
      await expect(name, `the plan's name at ${at}`).toHaveText(
        "Copy of Schedule A",
      );
      await expect(
        bar(page).locator("[data-term-name]").filter({ visible: true }),
        `the term at ${at}`,
      ).toHaveCount(1);
      // Each day's word sits at least 4px inside its own segment, so no
      // word touches the next, nor Today's pill.
      const days = page.getByRole("radiogroup", { name: "Day" });
      await expect(days).toBeVisible();
      const tight = await days.evaluate((group) =>
        [...group.querySelectorAll("button")].flatMap((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          const text = range.getBoundingClientRect();
          const box = button.getBoundingClientRect();
          const room = Math.min(text.left - box.left, box.right - text.right);
          return room < 4
            ? [`${button.textContent}: ${room.toFixed(1)}px`]
            : [];
        }),
      );
      expect(tight, `the days at ${at}`).toEqual([]);
    }
});

/**
 * The bar's slots and parts that are wider than what they draw, or draw
 * nothing at all (docs/RULES.md, L6: no holes). A part is each of the
 * status's and the account cluster's children, and every slot held for
 * what loads; what it draws is the union of its visible controls, glyphs,
 * words and bordered or filled boxes.
 */
function holes(page: Page) {
  return bar(page).evaluate((header) => {
    const seen = (el: Element) =>
      el.checkVisibility({ visibilityProperty: true, opacityProperty: true });
    const parts = new Set<HTMLElement>([
      ...header.querySelectorAll<HTMLElement>(
        "[data-bar-status] > *, [data-slot=account-cluster] > *, [data-problems-slot], [data-credits-slot], [data-term-slot], [data-save-dot], [data-share-slot]",
      ),
    ]);
    const out: string[] = [];
    for (const part of parts) {
      const box = part.getBoundingClientRect();
      if (box.width === 0 || part.matches("[data-glide-fill], .sr-only"))
        continue;
      if (part.matches("[data-slot=account-cluster]")) continue;
      // The problem count's slot holds the widest count it can show at
      // this width from the first paint, its count at the room's end (the
      // owner, review round 15): its room is its sizer's, not a hole.
      if (part.matches("[data-problems-slot]")) {
        const sizer = Math.max(
          0,
          ...[
            ...part.querySelectorAll<HTMLElement>("[data-problems-sizer]"),
          ].map((el) => el.getBoundingClientRect().width),
        );
        if (sizer > 0 && box.width - sizer < 1) continue;
      }
      let left = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      const take = (r: DOMRect) => {
        if (r.width === 0 || r.height === 0) return;
        left = Math.min(left, r.left);
        right = Math.max(right, r.right);
      };
      for (const el of [part, ...part.querySelectorAll<HTMLElement>("*")]) {
        if (!seen(el)) continue;
        const style = getComputedStyle(el);
        if (
          el.matches("a[href], button, svg") ||
          style.borderTopWidth !== "0px" ||
          (style.backgroundColor !== "rgba(0, 0, 0, 0)" &&
            style.backgroundColor !== "transparent")
        )
          take(el.getBoundingClientRect());
        for (const node of el.childNodes)
          if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
            const range = document.createRange();
            range.selectNodeContents(node);
            take(range.getBoundingClientRect());
          }
      }
      const name =
        Object.keys(part.dataset)[0] ??
        part.getAttribute("aria-label") ??
        part.tagName;
      if (right < left) out.push(`${name}: ${Math.round(box.width)}px, empty`);
      else if (box.width - (right - left) > 1)
        out.push(
          `${name}: ${Math.round(box.width)}px holding ${Math.round(right - left)}`,
        );
    }
    return out;
  });
}

test("no slot in the bar is wider than what it holds, first visit and after", {
  tag: "@critical",
}, async ({ browser }) => {
  // Review round 9: a first visit's 72px beside the save dot (8px after a
  // reload, so the two visits differed), Plan's "4 notes" 34px in a 56px
  // slot, and a phone's 28px between Share and "Sign in" that drew
  // nothing and that Tab skipped.
  test.setTimeout(180_000);
  const found: Record<string, string[]> = {};
  for (const path of ["/schedule", "/plan"])
    for (const width of [1440, 1680, 320, 375, 390]) {
      // A browser that's never been here: nothing saved, no snapshot.
      const context = await browser.newContext({
        viewport: { width, height: 800 },
      });
      try {
        const page = await context.newPage();
        for (const visit of ["first visit", "reload"]) {
          if (visit === "first visit") {
            await page.goto(path);
            // Plan starts at its setup: its sample, a plan with notes.
            if (path === "/plan")
              await page
                .getByRole("button", { name: "Start from a sample" })
                .click({ timeout: LOAD });
          } else await page.reload();
          await expect(
            bar(page).locator("[data-share-button]").first(),
          ).toBeVisible({ timeout: LOAD });
          await expect(
            bar(page).getByRole("button", { name: "Checking for problems" }),
          ).toHaveCount(0, { timeout: LOAD });
          await page.evaluate(() => document.fonts.ready);
          await page.mouse.move(width / 2, 600);
          await page.waitForTimeout(500);
          found[`${path} ${width}px, ${visit}`] = await holes(page);
        }
      } finally {
        await context.close();
      }
    }
  expect(
    Object.fromEntries(Object.entries(found).filter(([, h]) => h.length > 0)),
  ).toEqual({});
});

test("every control in the bar takes the kit's one focus ring", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 9: at 320px the first two controls drew the browser's dark
  // 2px outline and the next three the kit's grey halo. Tab walks the bar;
  // each control, focused, draws what the kit's buttons draw.
  test.setTimeout(90_000);
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/schedule?demo=1");
    await expect(
      bar(page)
        .getByRole("button", { name: /Schedule A/ })
        .filter({ visible: true })
        .first(),
    ).toBeVisible({ timeout: LOAD });
    await expect(
      bar(page).getByRole("button", { name: "Checking for problems" }),
    ).toHaveCount(0, { timeout: LOAD });
    await page.mouse.move(width / 2, 600);
    // From the page's start.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement | null)?.blur();
    });
    const rings = new Map<string, string[]>();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      // Past the ring's fade in.
      await page.waitForTimeout(250);
      const focused = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el?.closest('[data-slot="app-bar"]')) return null;
        const style = getComputedStyle(el);
        // The ring's look: the outline (none) and the halo's shadow.
        return {
          name: (el.getAttribute("aria-label") ?? el.textContent ?? "")
            .trim()
            .slice(0, 24),
          ring: `outline ${style.outlineStyle}; shadow ${style.boxShadow}`,
        };
      });
      if (focused === null) {
        if (rings.size > 0) break;
        continue;
      }
      rings.set(focused.ring, [
        ...(rings.get(focused.ring) ?? []),
        focused.name,
      ]);
    }
    expect(rings.size, `${width}px: ${JSON.stringify([...rings])}`).toBe(1);
    expect([...rings.keys()][0], `${width}px`).toContain("outline none");
  }
});

test("a renamed schedule's tab gets the room the bar has", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 9: at 1024px, renaming a schedule to a longer name left
  // the bar's level as it was while the strip was held (the wordmark
  // folded, 165px empty), and the new name cut beside room to spare.
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).locator("li").first()).toBeVisible({
    timeout: LOAD,
  });
  await page.evaluate(() => document.fonts.ready);
  // By its tab, or from "N more" where it's there (review round 20: at
  // 1024px the demo's second tab may be behind it), and its actions, its
  // … or the overflow control's.
  await openSchedule(page, "Schedule B");
  await scheduleActions(page);
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Morning-free version");
  await page.keyboard.press("Enter");
  await page.mouse.move(512, 600);
  await expect
    .poll(() => lesserThanCutNames(page), { message: "after the rename" })
    .toEqual([]);
  // Whole in its tab or, where its tab costs more than the room the bar
  // has, named by the "N more" pill, cut at 8rem at most and whole in its
  // label (review round 20: a tab comes back after the bar's cheaper
  // parts; R-A).
  const named = strip(page).getByRole("button", {
    name: /^(Morning-free version|\d+ more schedules?, Morning-free version open)$/,
  });
  await expect(named).toBeVisible();
  const drawn = await named.evaluate((el) => ({
    pill: el.matches("[aria-label*=' more schedule']"),
    cut: [...el.querySelectorAll<HTMLElement>("*")].some(
      (part) => part.scrollWidth > part.clientWidth + 0.5,
    ),
    width: Math.max(
      0,
      ...[...el.querySelectorAll<HTMLElement>("span")]
        .filter((part) => part.textContent === "Morning-free version")
        .map((part) => part.getBoundingClientRect().width),
    ),
  }));
  if (drawn.pill)
    expect(
      drawn.width,
      "its name in the pill, at most 8rem",
    ).toBeLessThanOrEqual(128.5);
  else expect(drawn.cut, "its name cut").toBe(false);
});

test("the New schedule menu is as wide as its items, each on its lines", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 9: at 220px "Copy of Schedule A"'s hint ran to three
  // lines (64px) beside items of 48.
  await demoBar(page, 1440);
  await strip(page).getByRole("button", { name: "New schedule" }).click();
  const items = page.getByRole("menuitem");
  await expect(items).toHaveCount(3);
  const heights = await items.evaluateAll((els) =>
    els.map((el) => Math.round(el.getBoundingClientRect().height)),
  );
  expect(new Set(heights).size, `heights ${heights.join(", ")}`).toBe(1);
});

/** The reviewer's long name: 24 letters (review round 10). */
const LONG_NAME = "Engineering heavy option";

/**
 * The demo's three schedules with Schedule A renamed `LONG_NAME`: it, then
 * "Copy of Schedule A" and Schedule B, the long one open.
 */
async function longNameBar(page: Page) {
  // Made where every schedule has a tab, then at 1440px (review round 20:
  // narrower, a tab comes back after the bar's cheaper parts).
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).locator("li")).toHaveCount(2, { timeout: LOAD });
  await strip(page).getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await expect(strip(page).locator("li")).toHaveCount(3);
  await strip(page)
    .getByRole("button", { name: "Schedule A", exact: true })
    .click();
  await strip(page).getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(LONG_NAME);
  await page.keyboard.press("Enter");
  await expect(
    strip(page).getByRole("button", { name: LONG_NAME, exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(720, 600);
}

/**
 * What's wrong with the bar's plans at this width: a name or term cut
 * with no ellipsis, a chevron or a name drawn past its control, a gap of
 * less than 8px after the phone's plans control, or a term cut beside
 * free room. Whether a folded part would fit is e2e/bar-fit.spec.ts's
 * (review round 20: the bar folds a set of parts, cheapest back first, not
 * a level; this one's "one level less fits" weighed a level's folds).
 */
async function longNameFaults(page: Page): Promise<string[]> {
  return longNameFaultsNow(page);
}

function longNameFaultsNow(page: Page) {
  return bar(page).evaluate((header) => {
    const faults: string[] = [];
    const shown = (el: Element) =>
      el.getBoundingClientRect().width > 0 &&
      el.checkVisibility({ visibilityProperty: true });
    const cut = (el: HTMLElement) => el.scrollWidth > el.clientWidth;
    // Every cut name ends in an ellipsis, inside its control.
    for (const name of header.querySelectorAll<HTMLElement>(
      "[data-plan-name], li[data-plan-id] .truncate, [data-term-slot] .truncate",
    )) {
      if (!shown(name)) continue;
      const control = name.closest("button")?.getBoundingClientRect();
      const r = name.getBoundingClientRect();
      if (cut(name) && getComputedStyle(name).textOverflow !== "ellipsis")
        faults.push(`"${name.textContent}" cut with no ellipsis`);
      if (control && r.right > control.right + 0.5)
        faults.push(`"${name.textContent}" runs past its control`);
    }
    // The phone's and narrow desktop's chevron: shown, inside its control.
    const menu = [
      ...header.querySelectorAll<HTMLElement>("[data-plan-name]"),
    ].find(shown);
    const button = menu?.closest("button");
    if (button) {
      const box = button.getBoundingClientRect();
      const chevron = button.querySelector(":scope > svg");
      const c = chevron?.getBoundingClientRect();
      if (!chevron || !c || !shown(chevron))
        faults.push("the plans control has no chevron");
      else if (c.right > box.right + 0.5 || c.left < box.left - 0.5)
        faults.push(`its chevron at ${c.left}–${c.right}, past ${box.right}`);
      // The next control after it is 8px on (L6) where its name is cut,
      // as it takes every pixel there is, and at least 8 everywhere.
      const next = [
        ...header.querySelectorAll<HTMLElement>(
          "[data-problems-slot], [data-save-dot], [data-bar-status] button, [data-bar-status] a[href]",
        ),
      ]
        .filter(shown)
        .map((el) => el.getBoundingClientRect().left)
        .filter((left) => left >= box.right - 0.5)
        .sort((a, b) => a - b)[0];
      const gap = next === undefined ? null : next - box.right;
      const nameCut = menu ? cut(menu) : false;
      if (gap !== null && (gap < 7.5 || (nameCut && gap > 8.5)))
        faults.push(`${gap}px after the plans control, not 8`);
    }
    const nav = header.querySelector<HTMLElement>("nav[aria-label=Schedules]");
    const room = nav?.parentElement;
    if (!nav || !room || !shown(nav)) return faults;
    // The strip's free room: after its + and the overflow control (right
    // after the tabs, the owner, round 16), to the tab area's end.
    const ends = [
      ...nav.querySelectorAll(
        "[aria-label='New schedule'], button[aria-label*=' more schedule']",
      ),
    ].map((el) => el.getBoundingClientRect().right);
    const free =
      room.getBoundingClientRect().right -
      (ends.length > 0 ? Math.max(...ends) : nav.getBoundingClientRect().left) -
      8;
    // The term, whole wherever the bar has room for it.
    for (const name of header.querySelectorAll<HTMLElement>(
      "[data-term-slot] .truncate",
    ))
      if (shown(name) && cut(name) && free > 0)
        faults.push(`the term "${name.textContent}" cut beside ${free}px`);
    return faults;
  });
}

test("a 24-letter schedule name: cut with an ellipsis only where there's no room, at every width", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 10, with "Engineering heavy option": at 320px the name cut
  // hard with no chevron; at 768 the chevron drawn past the control over
  // the save dot; at 1100 the wordmark and Schedule folded to marks beside
  // 143px free; at 1280 and 1440 the tab cut at 133 of its 167px with
  // ~100px free; at 1920 the term cut ("Spring 20…") with 88px free.
  test.setTimeout(120_000);
  await longNameBar(page);
  for (const width of [1920, 1440, 1280, 1100, 1024, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px` })
      .toEqual([]);
    expect(await barFaults(page), `${width}px`).toEqual([]);
    if (width >= 1024)
      await expect
        .poll(() => lesserThanCutNames(page), { message: `${width}px` })
        .toEqual([]);
  }
  // Wide enough, the name is whole.
  for (const width of [1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(
        () =>
          strip(page)
            .locator("li .truncate")
            .evaluateAll(
              (els) =>
                els.filter((el) => el.scrollWidth > el.clientWidth).length,
            ),
        { message: `${width}px` },
      )
      .toBe(0);
  }
});

/**
 * The bar's folds on <html> (~/features/schedule/bar-room), in order, ""
 * for none: a set of parts, not a level (review round 20, ~/lib/bar-folds).
 */
const crowdNow = (page: Page) =>
  page.evaluate(() =>
    (document.documentElement.getAttribute("data-bar-crowd") ?? "")
      .split(" ")
      .filter((t) => t !== "")
      .sort()
      .join(" "),
  );

/** Whether the bar folds its part `part` now (the wordmark is 7). */
const folds = async (page: Page, part: number) =>
  (await crowdNow(page)).split(" ").includes(String(part));

test("a resized bar takes the new width's level with the pointer on it", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 11: the bar, resized with the pointer on it, kept the
  // last width's level, cutting "Engineering heavy option" at 1100 beside
  // Feedback's word, and drew another level than the same schedules did
  // after a reload.
  test.setTimeout(120_000);
  await longNameBar(page);
  for (const width of [1100, 1280, 1024, 1440, 1920, 1280]) {
    // The pointer on the bar, on none of its controls, as the window
    // changes: the level is decided for the new width all the same.
    await page.mouse.move(4, 24);
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px, hovered` })
      .toEqual([]);
    await expect
      .poll(() => lesserThanCutNames(page), { message: `${width}px, hovered` })
      .toEqual([]);
    const hovered = await crowdNow(page);
    await page.mouse.move(width / 2, 600);
    await page.waitForTimeout(300);
    expect(await crowdNow(page), `${width}px, off the bar`).toBe(hovered);
  }
});

/** The product menu shows the product you're in by name ("Schedule"). */
const hereNamed = (page: Page) =>
  page
    .locator("[data-bar-menu] [data-menu-name=here]")
    .first()
    .evaluate((el) => el.getBoundingClientRect().width > 1);

test("the same schedules draw the same bar before and after a reload", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 11: at 1280 the same three schedules drew the product
  // marks before a reload and "terpsicle / Schedule" after. This
  // browser's own schedules, which a reload keeps: the level after it is
  // the level before, at every band. Made where each has a tab (review
  // round 20: narrower, a tab comes back after the bar's cheaper parts).
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  await expect(strip(page).locator("li")).toHaveCount(1, { timeout: LOAD });
  for (const name of ["Schedule B", "Schedule C"]) {
    await strip(page).getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
    await expect(
      strip(page).getByRole("button", { name, exact: true }),
    ).toBeVisible();
  }
  await strip(page)
    .getByRole("button", { name: "Schedule A", exact: true })
    .click();
  await strip(page).getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(LONG_NAME);
  await page.keyboard.press("Enter");
  await expect(
    strip(page).getByRole("button", { name: LONG_NAME, exact: true }),
  ).toBeVisible();
  for (const width of [1024, 1100, 1280, 1440, 1680]) {
    await page.mouse.move(4, 24);
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px` })
      .toEqual([]);
    const before = await crowdNow(page);
    // The product you're in keeps its name (review round 11: it folded
    // beside 104px free at 1100; round 14: it never folds).
    if (width === 1100) expect(await hereNamed(page), `${width}px`).toBe(true);
    await page.reload();
    await expect(openNamed(page, LONG_NAME)).toBeVisible({ timeout: LOAD });
    await page.mouse.move(width / 2, 600);
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px, reloaded` })
      .toEqual([]);
    expect(await crowdNow(page), `${width}px, reloaded`).toBe(before);
    if (width === 1100)
      expect(await hereNamed(page), `${width}px, reloaded`).toBe(true);
  }
  // The product's name never gives way (round 14: "Show 'terpsicle /
  // <page> ⌄' on every page"); the wordmark's only at the last level, for
  // the open schedule's tab (round 15). Swept, since where the levels fall
  // depends on the type the bar is drawn in.
  for (let width = 1024; width <= 1100; width += 4) {
    await page.mouse.move(4, 24);
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px` })
      .toEqual([]);
    expect(await hereNamed(page), `${width}px`).toBe(true);
    expect(await whereYouAre(page), `${width}px`).toBe(
      (await folds(page, 7)) ? "/ [Schedule] ⌄" : "terpsicle / [Schedule] ⌄",
    );
  }
});

/**
 * This browser's own three schedules, which a reload keeps: Schedule A
 * renamed `LONG_NAME`, then Schedule B and Schedule C, the long one open,
 * the pointer off the bar.
 */
async function ownThreeSchedules(page: Page, width: number) {
  // Made where each has a tab (review round 20), then at `width`.
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  await expect(strip(page).locator("li")).toHaveCount(1, { timeout: LOAD });
  for (const name of ["Schedule B", "Schedule C"]) {
    await strip(page).getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
    await expect(
      strip(page).getByRole("button", { name, exact: true }),
    ).toBeVisible();
  }
  await strip(page)
    .getByRole("button", { name: "Schedule A", exact: true })
    .click();
  await strip(page).getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(LONG_NAME);
  await page.keyboard.press("Enter");
  await expect(
    strip(page).getByRole("button", { name: LONG_NAME, exact: true }),
  ).toBeVisible();
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(width / 2, 600);
}

/** Each schedule tab's name, width and whether its name is cut. */
const tabWidths = (page: Page) =>
  strip(page)
    .locator("li[data-plan-id]")
    .evaluateAll((els) =>
      els.map((li) => {
        const name = li.querySelector<HTMLElement>(".truncate");
        return {
          name: name?.textContent ?? "",
          width: Math.round(li.getBoundingClientRect().width),
          cut: name ? name.scrollWidth > name.clientWidth : false,
        };
      }),
    );

test("opening a tab with the pointer left on it resizes no tab and cuts no name", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 12, the owner: most people click a tab and leave the
  // pointer there, and saw their tab as "Sched… ⋯" (51 of its 73px) beside
  // 26px of nothing in the tab before it, the strip held as it was before
  // the click. Every tab keeps its medium name's room and its …'s, so a
  // click changes no width and nothing needs holding (R-A, R-C).
  test.setTimeout(150_000);
  await ownThreeSchedules(page, 1440);
  for (const width of [1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    await expect
      .poll(() => lesserThanCutNames(page), { message: `${width}px` })
      .toEqual([]);
    const rest = await tabWidths(page);
    for (const name of ["Schedule B", LONG_NAME, "Schedule C", LONG_NAME]) {
      // The pointer stays where it clicked: by its tab, or from "N more"
      // (round 15: a tab is whole or there).
      await openSchedule(page, name);
      await page.waitForTimeout(150);
      const now = await tabWidths(page);
      // Every tab drawn before and after keeps its width.
      expect(
        now
          .filter((t) => rest.some((r) => r.name === t.name))
          .map((t) => `${t.name} ${t.width}`),
        `${width}px, ${name}: every tab's width`,
      ).toEqual(
        rest
          .filter((r) => now.some((t) => t.name === r.name))
          .map((r) => `${r.name} ${r.width}`),
      );
      // Cut only where the bar at rest cuts it too.
      expect(
        now.filter((t) => t.cut && !rest.find((r) => r.name === t.name)?.cut),
        `${width}px, ${name}: names cut by the click`,
      ).toEqual([]);
    }
    // A reload draws the same tabs.
    await page.reload();
    await expect(openNamed(page, LONG_NAME)).toBeVisible({ timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(width / 2, 600);
    await expect
      .poll(() => tabWidths(page), { message: `${width}px, reloaded` })
      .toEqual(rest);
  }
});

/**
 * Every schedule tab's box and the strip's controls after it, and the
 * names cut while the strip has free room beside it.
 */
const stripNow = (page: Page) =>
  strip(page).evaluate((nav) => {
    const boxes = [
      ...nav.querySelectorAll<HTMLElement>(
        "li[data-plan-id], [data-schedule-menu], button[aria-label='New schedule']",
      ),
    ].map((el) => {
      const r = el.getBoundingClientRect();
      // The … is named for the open schedule: here, by what it is.
      const name = el.matches("[data-schedule-menu]")
        ? "…"
        : (el.querySelector(".truncate")?.textContent ??
          el.getAttribute("aria-label") ??
          "");
      return `${name} ${r.left}+${r.width}`;
    });
    const free =
      (nav.parentElement?.clientWidth ?? 0) - nav.getBoundingClientRect().width;
    const cut = [...nav.querySelectorAll<HTMLElement>("li .truncate")]
      .filter((el) => el.scrollWidth > el.clientWidth + 0.5)
      .map((el) => `"${el.textContent}" ${el.clientWidth}px`);
    return { boxes, cutBesideRoom: free > 1 ? cut : [] };
  });

/** The boxes of `boxes` named in `other` too ("name left+width"). */
const shared = (boxes: readonly string[], other: readonly string[]) => {
  const names = new Set(other.map((b) => b.slice(0, b.lastIndexOf(" "))));
  return boxes.filter((b) => names.has(b.slice(0, b.lastIndexOf(" "))));
};

/**
 * What the problem count's slot draws: its button's name, and whether its
 * glyph and its words show. Null where the slot has no button showing.
 */
function problemsDrawn(page: Page) {
  return bar(page).evaluate((header) => {
    const slot = [
      ...header.querySelectorAll<HTMLElement>("[data-problems-slot]"),
    ].find((el) => el.getBoundingClientRect().width > 0);
    const button = [...(slot?.querySelectorAll("button") ?? [])].find(
      (el) => el.getBoundingClientRect().width > 0,
    );
    if (!slot || !button) return null;
    const glyph = button.querySelector("svg")?.getBoundingClientRect();
    const words = [...button.querySelectorAll("span")]
      .filter((el) => el.getBoundingClientRect().width > 1)
      .map((el) => el.textContent)
      .join(" ");
    return {
      name: button.getAttribute("aria-label"),
      glyph: (glyph?.width ?? 0) > 0,
      words,
      // Its slot against what it draws: the count at the room's end.
      room: Math.round(slot.getBoundingClientRect().width),
    };
  });
}

test("the problems slot is never blank: an empty schedule's is its quiet check", {
  tag: "@critical",
}, async ({ page, browser }) => {
  // Review round 14, the owner: "the problems slot is never blank. With
  // zero problems it shows a muted check, 'No problems', icon-only where
  // room is tight, with the same width rules. At 1024 'Engineering heav…'
  // is cut beside a 73px blank."
  test.setTimeout(120_000);
  // Made where three have a tab (review round 20: narrower, a tab comes
  // back after the bar's cheaper parts).
  await demoBar(page, 1920);
  await strip(page).getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
  await expect(strip(page).locator("li")).toHaveCount(3);
  for (const width of [1024, 1280, 1440, 1536, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    // Its slot is decided before the first paint and holds for the load
    // (round 15's Screens): in a term with counts (the demo's), a count's
    // shapes, its words where the bar keeps its level 2 (review round 18:
    // from 1536px by width alone, "7" beside 239px of empty bar at 1280).
    const folded = await page.evaluate(() =>
      (document.documentElement.getAttribute("data-bar-crowd") ?? "")
        .split(" ")
        .includes("2"),
    );
    await expect
      .poll(() => problemsDrawn(page), { message: `${width}px` })
      .toEqual(
        expect.objectContaining({
          name: "No problems",
          glyph: true,
          words: folded ? "" : "No problems",
        }),
      );
    expect(await lesserThanCutNames(page), `${width}px`).toEqual([]);
    expect(await longNameFaults(page), `${width}px`).toEqual([]);
  }
  // A first visit, its schedule new and empty: the check, in a slot as
  // wide as it from the first paint (no hole beside it, L6).
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  try {
    const first = await context.newPage();
    await first.goto("/schedule");
    await expect(strip(first).locator("li")).toHaveCount(1, { timeout: LOAD });
    // Written out: one schedule leaves the room for its words.
    await expect
      .poll(() => problemsDrawn(first))
      .toEqual(
        expect.objectContaining({
          name: "No problems",
          glyph: true,
          words: "No problems",
        }),
      );
    expect(await holes(first)).toEqual([]);
  } finally {
    await context.close();
  }
});

/** The reviewer's seven schedules (review round 15), in tab order. */
const SEVEN = [
  "Plan A",
  "Agent check",
  "Schedule A",
  "Copy of Schedule A",
  "Engineering heavy option",
  "Engineering heavy option (copy)",
  "Schedule B",
] as const;

/**
 * This browser's own seven schedules, which a reload keeps: a new
 * browser's Schedule A and six empty ones, renamed `SEVEN` in order, the
 * pointer off the bar.
 */
async function sevenSchedules(page: Page, width: number) {
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  await expect(strip(page).locator("li")).toHaveCount(1, { timeout: LOAD });
  const rename = async (name: string) => {
    await scheduleActions(page);
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    await expect(openNamed(page, name)).toBeVisible();
  };
  await rename(SEVEN[0]);
  for (const [i, name] of SEVEN.slice(1).entries()) {
    await strip(page).getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
    // Every schedule a tab or in "N more".
    await expect
      .poll(() =>
        strip(page).evaluate((nav) => {
          const more = nav
            .querySelector("button[aria-label*=' more schedule']")
            ?.getAttribute("aria-label");
          return (
            nav.querySelectorAll("li[data-plan-id]").length +
            Number(more?.split(" ")[0] ?? 0)
          );
        }),
      )
      .toBe(i + 2);
    await rename(name);
  }
  await page.setViewportSize({ width, height: 900 });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(width / 2, 600);
}

/** Opens a schedule by its tab, or from "N more" where it's there. */
async function openSchedule(page: Page, name: string) {
  const pattern = new RegExp(`^${name.replace(/[()]/g, "\\$&")}(,.*)?$`);
  // Open: its tab is current, or, where it's behind the overflow, that
  // control is and names it (review round 17). Its actions are its … where
  // every tab shows, else the overflow control's (review round 20).
  const own = strip(page).getByRole("button", { name, exact: true });
  const pill = strip(page).getByRole("button", {
    name: new RegExp(
      `^\\d+ more schedules?, ${name.replace(/[()]/g, "\\$&")} open$`,
    ),
  });
  // By its tab, or from the overflow's menu where it's there. Picked again
  // while the strip settles from the last switch: a tab counted mid-layout
  // isn't there yet, and a menu closing lists its items twice.
  await expect(async () => {
    if ((await own.count()) > 0) await own.click({ timeout: 2000 });
    else {
      if ((await page.getByRole("menu").count()) === 0)
        await strip(page)
          .getByRole("button", { name: /^\d+ more schedules?/ })
          .click({ timeout: 2000 });
      // The main schedule's item says so to a screen reader. A pick-one
      // list: the open one checked (review round 18).
      const item = page.getByRole("menuitemradio").filter({ hasText: pattern });
      await expect(item).toHaveCount(1, { timeout: 2000 });
      await item.click({ timeout: 2000 });
    }
    await expect(own.or(pill).first()).toHaveAttribute("aria-current", "true", {
      timeout: 2000,
    });
  }).toPass({ timeout: 20_000 });
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/**
 * The strip as drawn: every tab's name and box, the …, "N more" and +'s
 * boxes, any name cut or ending in "…", and the bar's level.
 */
function stripDrawn(page: Page) {
  return bar(page).evaluate((header) => {
    const box = (el: Element | null | undefined) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map(
        (n) => Math.round(n * 10) / 10,
      );
    };
    const nav = header.querySelector("nav[aria-label=Schedules]");
    const tabs = [...(nav?.querySelectorAll("li[data-plan-id]") ?? [])].map(
      (li) => ({ name: li.textContent?.trim() ?? "", box: box(li) }),
    );
    const cut = [...header.querySelectorAll<HTMLElement>("*")]
      .filter(
        (el) =>
          el.checkVisibility({ visibilityProperty: true }) &&
          el.getBoundingClientRect().width > 0 &&
          !el.closest("[aria-hidden=true]") &&
          // The two names cut to hold the bar still (docs/RULES.md, R-A
          // and L6; review round 19): a hidden open schedule's in the
          // "N more" pill, at 8rem, and a phone's plans control's, never
          // under 3rem. Nowhere else.
          !(
            el.closest("button[aria-label*=' more schedule']") &&
            el.getBoundingClientRect().width <= 128.5
          ) &&
          !(
            el.matches("[data-plan-name]") &&
            el.getBoundingClientRect().width >= 47.5
          ) &&
          ((el.childElementCount === 0 &&
            /\u2026$/.test(el.textContent?.trim() ?? "")) ||
            (el.scrollWidth > el.clientWidth + 0.5 &&
              getComputedStyle(el).textOverflow === "ellipsis")),
      )
      .map((el) => el.textContent?.trim());
    return {
      tabs,
      menu: box(nav?.querySelector("[data-schedule-menu]")),
      more: box(nav?.querySelector("button[aria-label*=' more schedules']")),
      plus: box(nav?.querySelector("button[aria-label='New schedule']")),
      term: box(header.querySelector("[data-term-slot]")),
      tag: box(header.querySelector("[data-term-tag]")),
      feedback: box(header.querySelector("[data-testid=feedback-button]")),
      account: box(
        header.querySelector(
          "[data-account-entry] a, button[aria-label^='Account: ']",
        ),
      ),
      moreName: nav
        ?.querySelector("button[aria-label*=' more schedule']")
        ?.getAttribute("aria-label"),
      cut,
      level: document.documentElement.getAttribute("data-bar-crowd"),
    };
  });
}

test("no label in the bar is cut or ends in an ellipsis, 320 to 1920px, and its parts stand 8px apart", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 15, the owner: "375/390: 'Engineering…' ends at x=104 and
  // 'Spring ’27' starts at x=106. … no word cut mid-letter, at least 8px
  // between bar parts, shorten the term first, then drop the name. Test:
  // no bar label ends in an ellipsis from 320 to 1920."
  test.setTimeout(150_000);
  await longNameBar(page);
  for (const width of [1920, 1440, 1280, 1024, 768, 390, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    await page.waitForTimeout(200);
    const drawn = await stripDrawn(page);
    expect(drawn.cut, `${width}px: cut`).toEqual([]);
    // The narrow bar's plans control: its name, whole or gone, 8px from
    // its term, which always shows.
    if (width < 1024) {
      const parts = await bar(page).evaluate((header) => {
        const shown = (el: Element | null) =>
          el !== null &&
          el.getBoundingClientRect().width > 0 &&
          el.checkVisibility({ visibilityProperty: true });
        const name = [
          ...header.querySelectorAll<HTMLElement>("[data-plan-name]"),
        ].find(shown);
        const term = [
          ...header.querySelectorAll<HTMLElement>("[data-term-name] > span"),
        ].find(shown);
        return {
          term: term?.textContent ?? null,
          gap:
            name && term
              ? term.getBoundingClientRect().left -
                name.getBoundingClientRect().right
              : null,
          name: name?.textContent ?? null,
        };
      });
      expect(parts.term, `${width}px: the term`).not.toBeNull();
      if (parts.gap !== null)
        expect(parts.gap, `${width}px: name to term`).toBeGreaterThanOrEqual(
          7.5,
        );
      if (parts.name !== null)
        expect(parts.name, `${width}px: the name whole`).toBe(LONG_NAME);
    }
  }
});

test("signed in, the other pages name their products and keep Feedback's word wherever they fit", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 15, the owner: "Signed in, Feedback is icon-only and
  // product names are hidden at 1280 and 1680 (Settings at 1680:
  // 'terpsicle / Settings ⌄' 206px + four 28px icons, ~1,300px empty).
  // Decision: the same as signed out, names and the Feedback word whenever
  // there is room." The scheduler's seven schedules fold its own bar, and
  // only its own.
  test.setTimeout(240_000);
  await signInNewUser(page, "/schedule");
  await sevenSchedules(page, 1280);
  for (const width of [1280, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/schedule");
    // Its tabs, or, narrower, its overflow control (review round 20: a tab
    // comes back after the bar's cheaper parts).
    await expect(
      strip(page).getByRole("button", { name: /^\d+ more schedules?/ }),
    ).toBeVisible({ timeout: LOAD });
    for (const [path, here] of [
      ["/home", "Home"],
      ["/settings", "Settings"],
    ] as const) {
      await page.goto(path);
      await expect(
        bar(page).getByRole("button", { name: /^Account: / }),
      ).toBeVisible({ timeout: LOAD });
      await page.evaluate(() => document.fonts.ready);
      await expect
        .poll(
          () =>
            bar(page)
              .locator("[data-feedback-word]")
              .evaluate((el) => el.getBoundingClientRect().width),
          { message: `${path} at ${width}px: Feedback's word` },
        )
        .toBeGreaterThan(1);
      // Named at every one of these widths: Home's and Settings' bars have
      // the room (the owner, review round 16: by the page's own room, not
      // round 15's 1360px).
      expect(await whereYouAre(page), `${path} at ${width}px`).toBe(
        `tabs | ${here}`,
      );
    }
  }
});

test("a narrow bar says Sign in in words where they fit", {
  tag: "@critical",
}, async ({ page }) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  // Review round 15, the owner: "words whenever they fit, icon alone only
  // where they truly don't, with its accessible name and tooltip. If
  // 768–1023 has room for 'Sign in', show it." At 768 the word and the
  // term's tag together are 6px short: the tag gives way (the owner,
  // review round 16).
  for (const width of [768, 900, 1010]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/schedule");
    const link = bar(page).getByRole("link", { name: /^Sign in/ });
    await expect(link).toBeVisible({ timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(200);
    expect(
      await link.evaluate((el) => el.getBoundingClientRect().width),
      `${width}px`,
    ).toBeGreaterThan(40);
    expect(await stripDrawn(page).then((d) => d.cut), `${width}px`).toEqual([]);
  }
});

/**
 * Opens every schedule in `names` in turn at `width`, from the first, and
 * holds the bar to the owner's rules (review round 15): the …, "N more",
 * +, the term and its tag, Feedback and the account keep their place on
 * every switch; no name is cut; and the open schedule's tab shows, whole,
 * or, where not even it has room, "N more" names it.
 */
async function everySwitch(
  page: Page,
  width: number,
  names: readonly string[],
) {
  await page.setViewportSize({ width, height: 900 });
  await page.mouse.move(width / 2, 600);
  await openSchedule(page, names[0] ?? "");
  await page.mouse.move(width / 2, 600);
  const rest = await stripDrawn(page);
  const still = (d: typeof rest) => ({
    menu: d.menu,
    // The overflow control is the strip's last: where it starts holds
    // still, while what it says ("3 more", or the open schedule's name
    // behind it) sets its width (review round 17).
    more: d.more ? [d.more[0], d.more[1], d.more[3]] : null,
    plus: d.plus,
    term: d.term,
    tag: d.tag,
    feedback: d.feedback,
    account: d.account,
    level: d.level,
  });
  expect(rest.cut, `${width}px: names cut`).toEqual([]);
  for (const name of [...names.slice(1), ...names].reverse()) {
    await openSchedule(page, name);
    await page.mouse.move(width / 2, 600);
    const now = await stripDrawn(page);
    expect(now.cut, `${width}px, ${name}: names cut`).toEqual([]);
    expect(still(now), `${width}px, ${name} open`).toEqual(still(rest));
    if (now.tabs.some((t) => t.name === name)) continue;
    expect(now.moreName, `${width}px, ${name}: named where hidden`).toMatch(
      new RegExp(`, ${name.replace(/[()]/g, "\\$&")} open$`),
    );
  }
}

test("seven schedules: every switch leaves the …, N more and + where they were, every name whole", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 15, the owner: "with 'Engineering heavy option (copy)'
  // active (pulled in from more), clicking Plan A changes the slot … and
  // ⋯/'3 more'/+ move 837/869/965 → 823/855/951. R-A, controls never move
  // on a tab switch, including switches from or to an overflow tab." And:
  // "Tab names show whole; a tab that doesn't fit whole goes into 'more'."
  test.setTimeout(300_000);
  await sevenSchedules(page, 1280);
  for (const width of [1280, 1024, 1680]) await everySwitch(page, width, SEVEN);
});

test("seven schedules signed in: every switch at 1024 and 1280 moves nothing", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 15, the owner: "1024 … with seven, signed in and out,
  // switching through every schedule."
  test.setTimeout(300_000);
  await signInNewUser(page, "/schedule");
  await sevenSchedules(page, 1280);
  for (const width of [1024, 1280]) await everySwitch(page, width, SEVEN);
});

test("two schedules at 1024, signed out: the open one's tab shows whole on every switch", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 15, the owner: "the open schedule must always be visible
  // by name … Make the room by folding … the wordmark folds to the logo
  // mark alone." At 1024px two schedules showed no tab at all ("2 more").
  // Review round 20: a tab comes back after the bar's cheaper parts
  // (~/lib/bar-folds), so at 1024px the open one may be named by the
  // overflow control instead, whole ("Copy of Schedule A" is under its
  // 8rem); everySwitch holds everything still across the switch.
  test.setTimeout(120_000);
  await twoPlans(page, 1280);
  await everySwitch(page, 1024, ["Schedule A", "Copy of Schedule A"]);
  for (const name of ["Schedule A", "Copy of Schedule A"]) {
    await openSchedule(page, name);
    await page.mouse.move(512, 600);
    const drawn = await stripDrawn(page);
    if (drawn.tabs.some((t) => t.name === name)) {
      // The … right after the last tab, 4px on, whatever the open tab's
      // width (the owner, round 16, in place of round 15's "anchor ⋯, 'N
      // more' and + to the right end of the tab area"), where every tab
      // shows.
      if (drawn.moreName) continue;
      expect(
        await strip(page).evaluate((nav) => {
          const last = [...nav.querySelectorAll("li[data-plan-id]")].at(-1);
          const menu = nav.querySelector("[data-schedule-menu]");
          return Math.round(
            (menu?.getBoundingClientRect().left ?? 0) -
              (last?.getBoundingClientRect().right ?? 0),
          );
        }),
        `${name} open: the … after the last tab`,
      ).toBe(4);
    } else {
      expect(drawn.moreName, `${name} open`).toMatch(
        new RegExp(`, ${name} open$`),
      );
      // Drawn by name in the control, cut at 8rem at most (R-A), whole in
      // its label (above).
      expect(
        await strip(page)
          .getByRole("button", { name: /more schedules?, .* open$/ })
          .evaluate((el) => {
            const name = [...el.querySelectorAll<HTMLElement>("span")].find(
              (s) => s.textContent !== "" && !s.closest("[aria-hidden=true]"),
            );
            const w = name?.getBoundingClientRect().width ?? 0;
            return w > 40 && w <= 128.5;
          }),
        `${name} open: its name drawn, at most 8rem`,
      ).toBe(true);
    }
  }
  // Where the room came from the wordmark (the last fold, round 15), it
  // gave way to its mark, which keeps its name.
  if (await folds(page, 7)) {
    expect(
      await bar(page)
        .locator("[data-bar-menu] [data-menu-name=wordmark]")
        .evaluate((el) => el.getBoundingClientRect().width),
    ).toBeLessThanOrEqual(1);
    await expect(
      bar(page).locator("[data-bar-menu] button svg[aria-label=Terpsicle]"),
    ).toBeVisible();
  }
});

test("the problem count says its words wherever the bar has room for them, not from 1536px", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 18: the count's words came by the window's width alone,
  // from 1536px: "7" beside 239px of empty bar at 1280, "1 note" a bare
  // icon beside 291px at 1440. They fold with the Early access chip, at
  // the bar's level 2, where the room for the longest count up to 99 isn't
  // there; the slot keeps that room, so a switch still moves nothing.
  // From 1680px (review round 19, the demo's two schedules: "⚠ 7" beside
  // 138px at 1680). Below 1547px a wider window folds them for the
  // product tabs beside both schedules' tabs, so a narrower one does too
  // (a wider window never shows less, R-A, round 19), where round 18 drew
  // them at 1280 in the product tabs' room.
  await demoBar(page, 1680);
  for (const width of [1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    const count = bar(page)
      .locator("[data-problems-slot] button")
      .filter({ visible: true })
      .first();
    await expect(count, `${width}px`).toHaveAttribute(
      "aria-label",
      /^\d+ problems?/,
      { timeout: LOAD },
    );
    // Its words drawn, not its number alone.
    await expect
      .poll(
        () =>
          count.evaluate((el) =>
            [...el.querySelectorAll("span")]
              .filter((s) => s.checkVisibility({ visibilityProperty: true }))
              .map((s) => s.textContent)
              .join(""),
          ),
        { message: `${width}px` },
      )
      .toMatch(/problems?/);
  }
});

test("from 1024px a signed-out bar's Sign in keeps its word; a schedule goes into N more first", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 18: at 1024 signed out with two schedules "Sign in" was an
  // icon alone, the bar's one way in. The primary action keeps its word.
  test.setTimeout(180_000);
  await sevenSchedules(page, 1024);
  for (const width of [1024, 1100]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    const signIn = bar(page).getByRole("link", { name: "Sign in" });
    await expect(signIn, `${width}px`).toBeVisible();
    await expect
      .poll(
        () =>
          signIn.evaluate((el) =>
            [...el.querySelectorAll("span")].some(
              (s) =>
                s.textContent === "Sign in" &&
                s.checkVisibility({ visibilityProperty: true }) &&
                s.getBoundingClientRect().width > 20,
            ),
          ),
        { message: `${width}px` },
      )
      .toBe(true);
    expect(await lesserThanCutNames(page), `${width}px`).toEqual([]);
  }
});

test("a schedule behind N more, open: its actions are the overflow control's, never a … after another's tab, and Rename renames it there", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 20, finding 8: with the open schedule behind "N more",
  // the … sat after Plan A's tab, so it read as Plan A's. The open
  // schedule's actions are next to its own name, in the one control that
  // names it; and its Rename showed no field there (only a tab drew one).
  test.setTimeout(120_000);
  const plans = await twoPlans(page, 1920);
  // A width with Schedule A's tab and the copy behind the overflow.
  let found = 0;
  for (let width = 1360; width >= 1024 && found === 0; width -= 8) {
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
    const tabs = await plans.locator("li[data-plan-id]").count();
    const more = await plans
      .getByRole("button", { name: /^1 more schedule/ })
      .count();
    if (tabs === 1 && more === 1) found = width;
  }
  expect(found, "a width with one tab and one behind N more").toBeGreaterThan(
    0,
  );
  await page.mouse.move(found / 2, 600);
  await openSchedule(page, "Copy of Schedule A");
  const pill = plans.getByRole("button", {
    name: "1 more schedule, Copy of Schedule A open",
  });
  await expect(pill).toBeVisible();
  // No … anywhere in the strip: Schedule A's tab has none after it.
  await expect(plans.getByRole("button", { name: / options$/ })).toHaveCount(0);
  await pill.click();
  const menu = page.getByRole("menu");
  // Headed by the open schedule's name, its actions first.
  await expect(
    menu.getByRole("group", { name: "Copy of Schedule A" }),
  ).toBeVisible();
  await menu.getByRole("menuitem", { name: /^Rename/ }).click();
  const field = bar(page).getByRole("textbox", { name: "Schedule name" });
  await expect(field).toBeFocused();
  await expect(field).toHaveValue("Copy of Schedule A");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Plan Q");
  await page.keyboard.press("Enter");
  await expect(openNamed(page, "Plan Q")).toHaveAttribute(
    "aria-current",
    "true",
  );
  await expect(field).toHaveCount(0);
});

test("the overflow's menu marks the open schedule, checked and in medium", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 18: the menu listed the schedules behind "N more" alike,
  // nothing saying which was open (C3: selected is the hover's fill and
  // medium weight; a menu's pick checked).
  test.setTimeout(180_000);
  await sevenSchedules(page, 1024);
  const name = "Engineering heavy option (copy)";
  await openSchedule(page, name);
  await strip(page)
    .getByRole("button", { name: /^\d+ more schedules?/ })
    .click();
  const items = page.locator("[role=menuitem], [role=menuitemradio]");
  await expect(items.first()).toBeVisible();
  const open = items.filter({ hasText: name });
  await expect(open).toHaveCount(1);
  await expect(open).toHaveAttribute("aria-checked", "true");
  expect(await open.evaluate((el) => getComputedStyle(el).fontWeight)).toBe(
    "500",
  );
  // The rest unchecked, in the regular weight: the pick-one list's (the
  // open schedule's actions head the menu, review round 20).
  const others = page
    .locator("[role=menuitemradio]")
    .filter({ hasNotText: name });
  expect(await others.count()).toBeGreaterThan(0);
  for (const item of await others.all())
    await expect(item).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");
});

test("seven schedules: load, reload, a resize back and coming back draw the same bar", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 15, the owner: "Top bar lays out three ways at 1280 with
  // the same data … Decision: the bar is a pure function of width + data,
  // measured after fonts load … Test: load, reload, resize-back and
  // direct navigation give identical rects at 1024/1280/1440/1680."
  test.setTimeout(300_000);
  await sevenSchedules(page, 1280);
  await openSchedule(page, "Engineering heavy option (copy)");
  const settled = async (width: number) => {
    await page.mouse.move(width / 2, 600);
    // Its tab, or the overflow control naming it (review round 20).
    await expect(
      openNamed(page, "Engineering heavy option (copy)"),
    ).toBeVisible({ timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    let now = await stripDrawn(page);
    await expect
      .poll(async () => {
        const was = JSON.stringify(now);
        await page.waitForTimeout(300);
        now = await stripDrawn(page);
        return JSON.stringify(now) === was;
      })
      .toBe(true);
    return now;
  };
  for (const width of [1024, 1280, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/schedule");
    const loaded = await settled(width);
    expect(loaded.cut, `${width}px: names cut`).toEqual([]);
    await page.reload();
    expect(await settled(width), `${width}px, reloaded`).toEqual(loaded);
    for (const w of [1920, 390, 768, 1024, width]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(200);
    }
    expect(await settled(width), `${width}px, resized back`).toEqual(loaded);
    await page.goto("/home");
    await page
      .locator("main a[href^='/schedule']")
      .first()
      .click({ timeout: LOAD });
    await expect(page).toHaveURL(/\/schedule/);
    expect(await settled(width), `${width}px, navigated to`).toEqual(loaded);
  }
});

test("seven schedules: the tabs take the strip's real room, and Feedback its word where there's room", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 14, the owner: "At 1920, signed in with seven schedules,
  // '2 more ⌄' hides two while 427px sits empty: overflow must measure the
  // real free space. Feedback goes icon-only at 1920; it keeps its word
  // whenever there's room."
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  await expect(strip(page).locator("li")).toHaveCount(1, { timeout: LOAD });
  for (let n = 2; n <= 7; n++) {
    await strip(page).getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
    await expect(
      strip(page)
        .locator("li")
        .or(strip(page).getByRole("button", { name: /^\d+ more schedules?/ })),
    ).not.toHaveCount(0);
  }
  await page.evaluate(() => document.fonts.ready);
  for (const width of [1920, 1680, 1440, 1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    // Every schedule a tab, or the ones in "N more" too wide for the room
    // left beside the strip.
    await expect
      .poll(
        () =>
          strip(page).evaluate((nav) => {
            const tabs = [...nav.querySelectorAll("li[data-plan-id]")];
            const more = nav.querySelector<HTMLElement>(
              "button[aria-label*=' more schedules'], button[aria-label*=' more schedule']",
            );
            const plus = nav.querySelector("[aria-label='New schedule']");
            const last = tabs.at(-1);
            if (!more || !plus || !last) return "ok";
            // The room after +, less the overflow control's held room: the
            // widest it can say, "N more" or a schedule behind it by name
            // (review round 17), and the next schedule's whole tab.
            const w = (sel: string) =>
              nav.querySelector(sel)?.getBoundingClientRect().width ?? 0;
            const shown = new Set(
              tabs.map((li) => li.getAttribute("data-plan-id")),
            );
            const hidden = [
              ...nav.querySelectorAll<HTMLElement>("[data-measure-tab]"),
            ]
              .map((el) => el.dataset.measureTab ?? "")
              .filter((id) => !shown.has(id));
            const room = (ids: string[]) =>
              ids.length === 0
                ? -4
                : Math.max(
                    w("[data-measure-more]"),
                    ...ids.map(
                      (id) =>
                        w(`[data-measure-pill="${CSS.escape(id)}"]`) +
                        (ids.length > 1 ? 4 + w("[data-measure-plus]") : 0),
                    ),
                  );
            const free =
              (nav.parentElement?.getBoundingClientRect().right ?? 0) -
              plus.getBoundingClientRect().right -
              4 -
              room(hidden);
            const next = nav.querySelector<HTMLElement>(
              `[data-measure-tab="${CSS.escape(hidden[0] ?? "")}"]`,
            );
            // The last one in brings the open schedule's … (review round
            // 20: it shows only where every tab does).
            const need =
              (next?.getBoundingClientRect().width ?? 0) +
              4 +
              room(hidden.slice(1)) -
              room(hidden) +
              (hidden.length === 1 ? w("[data-schedule-menu]") || 32 : 0);
            // 8px to spare, as every part of the bar (review round 20,
            // ~/lib/bar-folds).
            return need + 8 <= free
              ? `${tabs.length} tabs, "${more.getAttribute("aria-label")}" beside ${free}px free, room for the next (${need}px)`
              : "ok";
          }),
        { message: `${width}px` },
      )
      .toBe("ok");
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px` })
      .toEqual([]);
    await expect
      .poll(() => lesserThanCutNames(page), { message: `${width}px` })
      .toEqual([]);
  }
  // At 1920 the seven fit with every word in the bar: Feedback's too.
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.mouse.move(960, 600);
  await expect(strip(page).locator("li")).toHaveCount(7);
  await expect
    .poll(() =>
      bar(page)
        .locator("[data-feedback-word]")
        .evaluate((el) => el.getBoundingClientRect().width),
    )
    .toBeGreaterThan(1);
});

test("switching schedules never moves a tab, one with no problems among them", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13: the problem count vanished for a schedule with none
  // and the tabs grew into its room (150/150 → 172/193px at 1024, 205 →
  // 212 at 1100), and moved back on the next switch. The owner: the count
  // keeps its slot, so switching schedules never moves the tabs at any
  // width.
  // Where the bar keeps its level 2 the count has its words, "6 problems ·
  // 1 note": its slot keeps the longest a count up to 99 runs to there, so
  // their first draw moves nothing either, nor a reload (the owner, round
  // 13).
  test.setTimeout(420_000);
  // The reviewer's three, this browser's own so a reload keeps them: a
  // schedule with problems and a note, a copy, and an empty one with a
  // long name. Made where each has a tab (review round 20: narrower, a tab
  // comes back after the bar's cheaper parts).
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto(
    `/schedule?plan=${encodeShare({
      v: 1,
      termId: "202701",
      sections: [
        "GEOL204-0101",
        "CMSC351-0101",
        "CMSC131-0101",
        "MATH140-0111",
        "ENGL101-0002",
        "PSYC100-0101",
      ],
    })}`,
  );
  await bar(page)
    .getByRole("button", { name: "Save a copy" })
    .click({ timeout: LOAD });
  await expect(
    strip(page).getByRole("button", { name: "Schedule A", exact: true }),
  ).toBeVisible({ timeout: LOAD });
  await expect(
    bar(page)
      .locator("[data-problems-slot] button")
      .filter({ visible: true })
      .first(),
  ).toHaveAttribute("aria-label", /problems · 1 note$/, { timeout: LOAD });
  await strip(page).getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await strip(page).getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
  await expect(strip(page).locator("li")).toHaveCount(3);
  // The empty one, open, renamed: no courses, nothing to count.
  await scheduleActions(page);
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(LONG_NAME);
  await page.keyboard.press("Enter");
  const names = ["Schedule A", "Copy of Schedule A", LONG_NAME];
  /** The strip once it's held still for 300ms. */
  const settled = async () => {
    let now = await stripNow(page);
    await expect
      .poll(async () => {
        const was = now.boxes.join();
        await page.waitForTimeout(300);
        now = await stripNow(page);
        return now.boxes.join() === was;
      })
      .toBe(true);
    return now;
  };
  for (const width of [1024, 1100, 1280, 1440, 1680, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    // The bar at rest at this width: what every switch must leave.
    const rest = await settled();
    for (let i = 0; i < 12; i++) {
      const name = names[i % names.length] ?? "";
      // By its tab, or from "N more", whose schedule takes the last tab's
      // place (round 15).
      await openSchedule(page, name);
      await page.mouse.move(width / 2, 600);
      await expect(
        bar(page).getByRole("button", { name: "Checking for problems" }),
      ).toHaveCount(0, { timeout: LOAD });
      await page.waitForTimeout(250);
      const now = await stripNow(page);
      expect(now.cutBesideRoom, `${width}px, ${name}: cut beside room`).toEqual(
        [],
      );
      // The …, + and every tab both draw where they were; a tab from "N
      // more" only swaps places with the last one (round 15).
      expect(
        shared(now.boxes, rest.boxes),
        `${width}px, switch ${i + 1} to ${name}`,
      ).toEqual(shared(rest.boxes, now.boxes));
    }
    // A reload draws the same strip.
    await page.reload();
    // Open as a tab, or named by the overflow control (review round 17).
    await expect(
      strip(page)
        .getByRole("button", { name: LONG_NAME, exact: true })
        .or(
          strip(page).getByRole("button", {
            name: new RegExp(`^\\d+ more schedules?, ${LONG_NAME} open$`),
          }),
        ),
    ).toBeVisible({ timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(width / 2, 600);
    expect((await settled()).boxes, `${width}px, reloaded`).toEqual(rest.boxes);
  }
});

test("the problem count comes in one frame, its fill with it, never fading", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13: the count appeared at 1445ms and its fill faded in
  // by 1594ms, ~0.9s after the bar. No transition on it: drawn with its
  // content, in one frame, its room held empty until then.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __count: string[] }).__count = seen;
    const tick = () => {
      // The bar on screen's (a phone's bar is in the page too, unseen).
      const button = [
        ...document.querySelectorAll<HTMLElement>(
          "[data-slot=app-bar] [data-problems-slot] button",
        ),
      ].find((el) => el.checkVisibility());
      if (
        button &&
        button.getAttribute("aria-label") !== "Checking for problems"
      ) {
        let opacity = 1;
        for (let el: Element | null = button; el; el = el.parentElement)
          opacity *= Number(getComputedStyle(el).opacity);
        const look = `${getComputedStyle(button).backgroundColor} at ${opacity}`;
        if (seen.at(-1) !== look) seen.push(look);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto("/schedule?demo=1");
  // The count, not "Checking for problems".
  await expect(
    bar(page)
      .locator("[data-problems-slot] button")
      .filter({ visible: true })
      .first(),
  ).toHaveAttribute("aria-label", /^\d+ problems?\b/, { timeout: LOAD });
  await page.waitForTimeout(1000);
  const seen = await page.evaluate(
    () => (window as unknown as { __count: string[] }).__count,
  );
  // One look from its first frame: its fill, whole.
  expect(seen, seen.join(", then ")).toHaveLength(1);
  expect(seen[0]).toMatch(/ at 1$/);
  expect(seen[0]).not.toMatch(/^rgba\(0, 0, 0, 0\)/);
});

/** The shared link the first-paint tests open: two sections, Spring 2027. */
const SHARED = `/schedule?plan=${encodeShare({
  v: 1,
  termId: "202701",
  sections: ["GEOL204-0101", "CMSC351-0101"],
})}`;

test("a shared schedule's bar: its tag a pill, its term with no hole after it", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13 (a share link at 1280): "the 'Shared schedule' tag is
  // a 146×28 rectangle with 0px radius among pills; the term loses its
  // chevron and leaves a 34px gap before '/' (text ends 337, slash 371)".
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(SHARED);
  const tag = bar(page).locator("[data-shared-tag]");
  await expect(tag).toBeVisible({ timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  const look = await tag.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      pill:
        Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) >=
        r.height / 2,
      slot: el.getAttribute("data-slot"),
    };
  });
  expect(look).toEqual({ pill: true, slot: "badge" });
  // The term's words to the slash: its padding (10px) and the bar's 8px
  // gap (L6), and no room held for a chevron it doesn't draw.
  const gap = await bar(page).evaluate((header) => {
    const slot = header.querySelector("[data-term-slot]");
    const slash = slot?.nextElementSibling;
    let end = 0;
    for (const el of slot?.querySelectorAll("*") ?? [])
      for (const node of el.childNodes)
        if (node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          const r = range.getBoundingClientRect();
          if (r.width > 0) end = Math.max(end, r.right);
        }
    for (const el of slot?.querySelectorAll<HTMLElement>("[data-term-tag]") ??
      [])
      if (el.getBoundingClientRect().width > 0)
        end = Math.max(end, el.getBoundingClientRect().right);
    const range = document.createRange();
    if (slash?.firstChild) range.selectNodeContents(slash);
    return Math.round(range.getBoundingClientRect().left - end);
  });
  expect(gap).toBeLessThanOrEqual(18);
  expect(
    await bar(page)
      .locator("[data-term-slot] svg")
      .filter({ visible: true })
      .count(),
    "no chevron on a read-only term",
  ).toBe(0);
});

test("a shared schedule's Save a copy and close sit in the bar's start, never under its end", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13 (a share link at 768px): Share took the clicks meant
  // for "Save a copy", which ran past the bar's start under its end (547
  // to 582 against a start ending at 448); at 900 the problem count did.
  test.setTimeout(120_000);
  for (const width of [768, 820, 900, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(SHARED);
    const save = bar(page).getByRole("button", { name: "Save a copy" });
    await expect(save).toBeVisible({ timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(500);
    const placed = await bar(page).evaluate((header) => {
      const start = header
        .querySelector("[data-bar-start]")
        ?.getBoundingClientRect();
      return ["Save a copy", "Close shared schedule"].map((name) => {
        const button = [...header.querySelectorAll("button")].find(
          (b) =>
            (b.getAttribute("aria-label") ?? b.textContent?.trim()) === name,
        );
        const r = button?.getBoundingClientRect();
        if (!r || !start) return `${name}: missing`;
        const hit = document.elementFromPoint(
          r.left + r.width / 2,
          r.top + r.height / 2,
        );
        return {
          name,
          inStart: r.left >= start.left - 0.5 && r.right <= start.right + 0.5,
          hit: hit !== null && button?.contains(hit) === true,
        };
      });
    });
    expect(placed, `${width}px`).toEqual([
      { name: "Save a copy", inStart: true, hit: true },
      { name: "Close shared schedule", inStart: true, hit: true },
    ]);
  }
});

test("a narrow bar's plans control shows the term at every width, its tag never alone, and cuts no word", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13, 768px: "the bar drops the term and reads 'Schedule A
  // [Next] ⌄', so 'Next' refers to nothing". Round 14, the owner: "The
  // term is missing from the bar at 768, 390 and 320. Show it at every
  // width … nothing may be cut mid-word, and nothing may overlap." The tag
  // goes first, then the name's last words, whole, with an ellipsis.
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).locator("li")).toHaveCount(2, { timeout: LOAD });
  const shown = () =>
    bar(page).evaluate((header) => {
      const term = header.querySelector<HTMLElement>("button [data-term-name]");
      const line = term?.parentElement;
      const tag = line?.querySelector<HTMLElement>("[data-term-tag]");
      const seen = (el: HTMLElement | null | undefined) => {
        if (!el || !line) return false;
        const r = el.getBoundingClientRect();
        return (
          r.width > 0 &&
          el.checkVisibility() &&
          r.top < line.getBoundingClientRect().bottom - 1
        );
      };
      return { term: seen(term), tag: seen(tag) };
    });
  const found: string[] = [];
  const missing: string[] = [];
  const cut: string[] = [];
  // Names that leave the line room for the tag alone at one width or
  // another.
  for (const name of [
    "Schedule A",
    "Plan for spring",
    "Copy of Schedule A",
    LONG_NAME,
  ]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await scheduleActions(page);
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(name);
    await page.keyboard.press("Enter");
    for (const width of [768, 390, 375, 320]) {
      await page.setViewportSize({ width, height: 844 });
      await expect(
        bar(page).getByRole("button", { name: /^Spring 2027, / }),
      ).toBeVisible();
      await page.waitForTimeout(150);
      const now = await shown();
      if (now.tag && !now.term) found.push(`${name} at ${width}px`);
      if (!now.term) missing.push(`${name} at ${width}px`);
      const words = await nameWordsShown(page);
      // Whole words only, where a whole word has room: below 375px a
      // name's first word may not; a name cut short to fit, with its "…"
      // drawn, is the one cut allowed (docs/RULES.md, L6; round 19).
      if (width >= 375 && words.squeezed && !words.endsInEllipsis)
        cut.push(`${name} at ${width}px: "${words.text}" cut in a word`);
      if (words.dropped && !words.ellipsis && !words.squeezed)
        cut.push(`${name} at ${width}px: "${words.text}" with no ellipsis`);
      if (!words.dropped && words.ellipsis)
        cut.push(`${name} at ${width}px: an ellipsis after the whole name`);
      expect(await longNameFaults(page), `${name} at ${width}px`).toEqual([]);
      expect(await barFaults(page), `${name} at ${width}px`).toEqual([]);
    }
  }
  expect(found, "the tag without its term").toEqual([]);
  expect(missing, "the term missing").toEqual([]);
  expect(cut, "a name cut").toEqual([]);
});

/**
 * The narrow bar's plans control's name, as drawn: its words that show,
 * whether any were dropped, whether its ellipsis shows, and whether its
 * one word left is cut inside (`squeezed`).
 */
function nameWordsShown(page: Page) {
  return bar(page).evaluate((header) => {
    const line = [
      ...header.querySelectorAll<HTMLElement>("button [data-plan-name]"),
    ].find((el) => el.getBoundingClientRect().width > 0);
    if (!line)
      return {
        text: "",
        dropped: false,
        ellipsis: false,
        squeezed: false,
        endsInEllipsis: false,
      };
    const parts = [...line.children] as HTMLElement[];
    const words = parts.filter((el) => (el.textContent ?? "") !== "");
    const top = line.getBoundingClientRect().top;
    const visible = words.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && Math.abs(r.top - top) <= 1;
    });
    const more =
      line.parentElement?.querySelector<HTMLElement>("[data-name-more]");
    return {
      text: visible.map((el) => el.textContent).join(""),
      dropped: visible.length < words.length,
      ellipsis: (more?.getBoundingClientRect().width ?? 0) > 0,
      // Cut where the room ends, inside a word, by its own ellipsis.
      squeezed: line.scrollWidth > line.clientWidth + 0.5,
      // Its own "…" drawn where it's cut (text-overflow).
      endsInEllipsis: getComputedStyle(line).textOverflow === "ellipsis",
    };
  });
}

test("the term menu's tooltips never break a word at its hyphen", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13: "View four-year plan"'s tooltip read "…in your four-"
  // over "year plan". Tooltips wrap only at spaces (docs/RULES.md, K3).
  await demoBar(page, 1280);
  await bar(page).locator("[data-term-slot] button").click();
  await page.getByRole("menuitem", { name: "View four-year plan" }).hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toContainText("four-year");
  const lines = await tip.evaluate((el) => {
    // Each line's words: where a text run's rects start a new line.
    const tops = new Set<number>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (let i = 0; i < text.length; i++) {
        if (text[i] !== "-") continue;
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const hyphen = range.getBoundingClientRect();
        range.setStart(node, i + 1);
        range.setEnd(node, i + 2);
        const after = range.getBoundingClientRect();
        if (Math.abs(after.top - hyphen.top) > 1) tops.add(hyphen.top);
      }
    }
    return tops.size;
  });
  expect(lines, "words broken at a hyphen").toBe(0);
  // Its lines balanced, so no word sits alone on the last (review round
  // 14: "This term among all your semesters, in your four-year" over
  // "plan"): where it wraps, its last line is near as long as its longest.
  const widths = await tip.evaluate((el) => {
    const lines = new Map<number, { left: number; right: number }>();
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      for (const match of text.matchAll(/\S+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const top = Math.round(r.top);
        const line = lines.get(top) ?? { left: r.left, right: r.right };
        lines.set(top, {
          left: Math.min(line.left, r.left),
          right: Math.max(line.right, r.right),
        });
      }
    }
    return [...lines.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([, l]) => Math.round(l.right - l.left));
  });
  const last = widths.at(-1) ?? 0;
  if (widths.length > 1)
    expect(
      last / Math.max(...widths),
      `its lines ${widths.join(", ")}px`,
    ).toBeGreaterThan(0.6);
});

/**
 * How the bar names where you are: the product menu's trigger as words
 * ("terpsicle / [Home] ⌄", and "| Seat alerts" for a crumb after it), or,
 * where the product tabs show, "tabs: [Schedule]" for the current one, or
 * the crumb's first step after them, and every tab's name drawn; "marks"
 * where a product tab shows no name.
 */
function whereYouAre(page: Page) {
  return bar(page).evaluate((header) => {
    const seen = (el: Element) =>
      el.getBoundingClientRect().width > 1 &&
      el.checkVisibility({ visibilityProperty: true });
    const crumb = [...header.querySelectorAll("[data-crumb] .truncate")]
      .filter(seen)
      .map((el) => el.textContent);
    const products = header.querySelector("nav[aria-label=Products]");
    if (products && seen(products)) {
      const names = [...products.querySelectorAll("[data-tab-name]")];
      if (names.some((el) => !seen(el))) return "marks";
      const current = products.querySelector("[aria-current=page]");
      return current
        ? `tabs: [${current.textContent}]`
        : `tabs | ${crumb.join(" › ")}`;
    }
    const trigger = header.querySelector("[data-bar-menu] button");
    // The trigger's words and marks in order: the wordmark, a slash, the
    // name, the chevron (a product's mark beside its name aside).
    const parts = [...(trigger?.children ?? [])]
      .filter(seen)
      .map((el) =>
        el.matches("[data-menu-name=wordmark]")
          ? "terpsicle"
          : el.matches("[data-menu-name=here]")
            ? `[${el.textContent}]`
            : el.textContent === "/"
              ? "/"
              : el.matches("svg.lucide")
                ? "⌄"
                : null,
      )
      .filter((part) => part !== null);
    // And whether the crumb after the bar's divider says it again; a
    // divider with nothing after it (review round 15: Settings) shows as
    // "|" alone.
    const divider = [...header.querySelectorAll("[data-bar-divider]")].some(
      seen,
    );
    const after =
      crumb.length > 0 ||
      [
        ...header.querySelectorAll(
          "[data-term-slot], nav[aria-label=Schedules], [data-bar-start] [data-plan-name]",
        ),
      ].some(seen);
    return [
      ...parts,
      ...crumb.map((c) => `| ${c}`),
      ...(divider && !after ? ["|"] : []),
    ].join(" ");
  });
}

test("every page's bar reads one way: terpsicle / where you are ⌄", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 13: "'terpsicle / Schedule ⌄' on Schedule and Plan,
  // 'terpsicle ⌄ | Home' on Home and Settings. One pattern on every page."
  // Round 14, the owner: "Show 'terpsicle / <page> ⌄' on every page.
  // Signed out at 1440 it's five unlabelled icons and no page name.
  // /signin and /auth/test show 'terpsicle ⌄' only." Where the product
  // tabs show, each has its name, and the one you're on, or the crumb
  // after them, says where you are.
  test.setTimeout(180_000);
  const pages = [
    ["/schedule", "Schedule", true],
    ["/plan", "Plan", true],
    ["/home", "Home", false],
    ["/settings", "Settings", false],
    ["/signin", "Sign in", false],
    ["/auth/test", "Test sign-in", false],
    ["/privacy", "Privacy", false],
  ] as const;
  const found: string[] = [];
  for (const width of [1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, here, product] of pages) {
      await page.goto(path);
      await expect(
        bar(page)
          .locator("[data-bar-menu] button, nav[aria-label=Products]")
          .filter({ visible: true })
          .first(),
      ).toBeVisible({ timeout: LOAD });
      await page.evaluate(() => document.fonts.ready);
      const now = await whereYouAre(page);
      // The wordmark gives way to its mark where it has no room, its name
      // kept (review round 20: a part as any other, cheapest back first,
      // ~/lib/bar-folds; round 15 kept it for the open tab's room alone).
      const menu = (await folds(page, 7))
        ? `/ [${here}] ⌄`
        : `terpsicle / [${here}] ⌄`;
      const tabs = product ? `tabs: [${here}]` : `tabs | ${here}`;
      if (now !== menu && now !== tabs)
        found.push(`${path} at ${width}px: ${now}`);
    }
  }
  // The scheduler's bar where its schedules need the product tabs' room:
  // the menu, named, never the marks (round 14: five unlabelled icons
  // beside "Engineering heavy option" at 1440).
  await longNameBar(page);
  for (const width of [1024, 1100, 1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    await expect
      .poll(() => longNameFaults(page), { message: `${width}px` })
      .toEqual([]);
    const now = await whereYouAre(page);
    // The wordmark gives way to its mark only at the last level, for the
    // open schedule's tab (the owner, review round 15).
    const menu = (await folds(page, 7))
      ? "/ [Schedule] ⌄"
      : "terpsicle / [Schedule] ⌄";
    if (now !== menu && now !== "tabs: [Schedule]")
      found.push(`three schedules at ${width}px: ${now}`);
  }
  expect(found).toEqual([]);
});

test("the sign-in page's bar draws Sign in from its first frame and keeps it", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 14, the owner: "/signin paints 'Sign in' and then removes
  // it, leaving a hole around x 1160–1240: nothing may appear and then
  // vanish."
  await page.setViewportSize({ width: 1280, height: 900 });
  // Signed out last time, as the head script reads it: the first frame
  // draws "Sign in" and ⋯.
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:signed-in", "0"),
  );
  const boxes: string[] = [];
  await page.exposeFunction("__signInSeen", (box: string) => boxes.push(box));
  await page.addInitScript(() => {
    let last = "";
    const tick = () => {
      const cluster = document.querySelector(
        "[data-slot=app-bar] [data-slot=account-cluster]",
      );
      const face = [...(cluster?.querySelectorAll("a, span") ?? [])].find(
        (el) =>
          el.textContent === "Sign in" &&
          el.children.length <= 2 &&
          el.checkVisibility({ visibilityProperty: true }) &&
          el.getBoundingClientRect().width > 20,
      );
      const r = face?.getBoundingClientRect();
      const now = r ? `${Math.round(r.left)}–${Math.round(r.right)}` : "none";
      if (now !== last) {
        last = now;
        (
          window as unknown as { __signInSeen: (b: string) => void }
        ).__signInSeen(now);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto("/signin");
  await expect(
    bar(page).getByRole("link", { name: "Sign in", exact: true }),
  ).toHaveAttribute("aria-current", "page", { timeout: LOAD });
  await page.waitForTimeout(1500);
  // One place from its first frame on: never "none" after it showed.
  const drawn = boxes.filter((b) => b !== "none");
  expect(new Set(drawn).size, `Sign in at ${boxes.join(", then ")}`).toBe(1);
  expect(
    boxes.indexOf("none", boxes.indexOf(drawn[0] ?? "")),
    boxes.join(", "),
  ).toBe(-1);
  expect(await holes(page)).toEqual([]);
});

test("a pointer resting on the bar as it loads doesn't hold a stale level", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 12: a real Chrome's first open at 1280 drew the product
  // marks and "Engineering heavy opti…" (the term at x 332), and ~40s
  // later, Feedback's and Share's popups having taken the pointer off the
  // bar, "terpsicle / Schedule" and the whole name (the term at x 262).
  // The frame snapshot's level was stale, and the load's correction was
  // held for the pointer on the bar (R-A), which a headless run never has.
  test.setTimeout(90_000);
  await ownThreeSchedules(page, 1280);
  await expect
    .poll(() => longNameFaults(page), { message: "settled" })
    .toEqual([]);
  const settled = await crowdNow(page);
  const term = async () =>
    Math.round(
      (await bar(page).locator("[data-term-slot]").boundingBox())?.x ?? -1,
    );
  const termAt = await term();
  // A snapshot kept before the schedules changed: below 1300px, levels 1
  // and 2 only, so the first frame folds too little.
  await page.evaluate((key) => {
    const frame = JSON.parse(localStorage.getItem(key) ?? "{}");
    for (const band of Object.keys(frame.bar ?? {}))
      frame.bar[band] = frame.bar[band].map((_: number, i: number) =>
        i < 2 ? 1300 : 0,
      );
    localStorage.setItem(key, JSON.stringify(frame));
  }, "terpsicle:frame");
  await page.reload({ waitUntil: "commit" });
  // The pointer on the bar, on none of its controls, as the page loads.
  await bar(page).waitFor({ timeout: LOAD });
  await page.mouse.move(5, 24);
  await expect(openNamed(page, LONG_NAME)).toBeVisible({ timeout: LOAD });
  expect(
    await bar(page).evaluate((el) => el.matches(":hover")),
    "the pointer on the bar",
  ).toBe(true);
  await expect.poll(() => crowdNow(page), { message: "on load" }).toBe(settled);
  await expect.poll(term).toBe(termAt);
  await expect
    .poll(() => longNameFaults(page), { message: "on load" })
    .toEqual([]);
  expect(await tabWidths(page).then((t) => t.filter((x) => x.cut))).toEqual([]);
});

test("the rename field fits the bar and shows a long name from its start", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 10: at 1024px a 128×32 field at y = 8 in the 28px bar,
  // showing "ing heavy option".
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).getByRole("button").first()).toBeVisible({
    timeout: LOAD,
  });
  // Its …, or the overflow control's actions (review round 20).
  await scheduleActions(page);
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  const field = bar(page).getByRole("textbox", { name: "Schedule name" });
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(LONG_NAME);
  await expect(field).toHaveValue(LONG_NAME);
  const box = await field.evaluate((el: HTMLInputElement) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      height: r.height,
      scrollLeft: el.scrollLeft,
      hidden: el.scrollWidth - el.clientWidth,
    };
  });
  expect(box).toEqual({ top: 10, height: 28, scrollLeft: 0, hidden: 0 });
  await page.keyboard.press("Enter");
});

/**
 * The bar's, the rail's and a drill-in's Back's boxes, and an open menu's,
 * that aren't on whole pixels (a hundredth's give).
 */
function halfPixels(
  page: Page,
  selector: string,
  keys: readonly ("x" | "y" | "width" | "height")[] = ["x", "y", "width"],
) {
  return page.evaluate(
    ({ selector, keys }) => {
      const out: string[] = [];
      for (const el of document.querySelectorAll<HTMLElement>(selector)) {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || !el.checkVisibility({ visibilityProperty: true }))
          continue;
        const off = (n: number) => Math.abs(n - Math.round(n)) > 0.01;
        const bad = keys.filter((k) => off(r[k]));
        if (bad.length > 0)
          out.push(
            `${(el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
              .trim()
              .replace(/\s+/g, " ")
              .slice(0, 24)}: ${bad.map((k) => `${k} ${r[k]}`).join(", ")}`,
          );
      }
      return out;
    },
    { selector, keys },
  );
}

/** A popup's box and its rows', segments' and buttons', all four sides. */
const POPUP_BOXES = (popup: string) =>
  `${popup}, ${popup} :is([role^=menuitem], [data-menu-segments], [role=group], [role=toolbar], button, a[href])`;
const WHOLE = ["x", "y", "width", "height"] as const;

/** The bar's controls: whatever has a box of its own in it. */
const BAR_BOXES =
  "[data-slot=app-bar] :is(a[href], button, input, li[data-plan-id], [data-term-slot], [data-problems-slot], [data-credits-slot], [data-save-dot], [data-testid=early-access])";

test("no control in the bar, the rail, a drill-in's Back, a menu or a popover is on a half pixel", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 10: the bar's controls at x = 130.45 and 331.45, 125.5
  // and 116.5 wide; the rail's at x = 3.5; the sidebar's Back at y = 63.5
  // and 16px tall; the More menu at x = 963.5. Round 11: More's theme
  // segments at x = 1057.25, 1124.5 and 1191.75, 67.25 wide; a block's
  // tools at y = 190.5, 27 × 28; "Install app" at x = 16.5; the term menu
  // 244.17 wide and New schedule's 241.52; the phone's sheet's segments
  // at x = 145.25 and its rows 52.5 tall.
  test.setTimeout(180_000);
  await longNameBar(page);
  for (const width of [1440, 1280, 1920, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await page.mouse.move(width / 2, 600);
    await expect(
      bar(page).getByRole("button", { name: "Checking for problems" }),
    ).toHaveCount(0, { timeout: LOAD });
    await expect
      .poll(() => halfPixels(page, BAR_BOXES), { message: `${width}px bar` })
      .toEqual([]);
  }
  for (const width of [1280, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    // A course's details: the rail, and the drill-in's Back.
    await page.goto("/schedule/course/CMSC351?demo=1");
    const back = page.locator("[data-panel-header=drill] button").first();
    await expect(back).toBeVisible({ timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    // Past the drill-in's slide in, which passes through fractions of a
    // pixel on its way (x = 69.98 a frame before 70).
    await back.evaluate((el) =>
      Promise.all(
        (el.closest("section") ?? el)
          .getAnimations({ subtree: true })
          // One cancelled on the way rejects: it has stopped all the same.
          .map((a) => a.finished.catch(() => undefined)),
      ),
    );
    expect(
      await halfPixels(page, "nav[aria-label='Sidebar tabs'] button"),
      `${width}px rail`,
    ).toEqual([]);
    expect(
      await back.evaluate((el) => el.getBoundingClientRect().height),
      `${width}px Back's height`,
    ).toBe(28);
    expect(
      await halfPixels(page, "[data-panel-header=drill] button"),
      `${width}px Back`,
    ).toEqual([]);
    // The More menu, open, with its theme's segments.
    await bar(page).getByRole("button", { name: "More" }).click();
    const menu = page.locator("[data-slot=action-menu]");
    await expect(menu).toBeVisible();
    // Past its opening motion.
    await page.waitForTimeout(400);
    expect(
      await halfPixels(page, POPUP_BOXES("[data-slot=action-menu]"), WHOLE),
      `${width}px More menu`,
    ).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    // The term's menu, and New schedule's: as wide as their words.
    for (const opener of [
      bar(page).locator("[data-term-slot] button").first(),
      strip(page).getByRole("button", { name: "New schedule" }),
    ]) {
      await opener.click();
      await expect(menu).toBeVisible();
      await page.waitForTimeout(400);
      expect(
        await halfPixels(page, POPUP_BOXES("[data-slot=action-menu]"), WHOLE),
        `${width}px ${await opener.getAttribute("aria-label")}'s menu`,
      ).toEqual([]);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
    }
    // A block's tools, under a block whose foot is between pixels, as its
    // times put it: 28px buttons on whole pixels.
    const blocks = page
      .getByRole("region", { name: "Week calendar" })
      .getByRole("button", { name: /^[A-Z]{4}\d+[A-Z]? \d+/ });
    await expect(blocks.first()).toBeVisible();
    const feet = await blocks.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().bottom % 1),
    );
    const at = feet.findIndex((f) => f > 0.01);
    expect(at, "a block whose foot is between pixels").toBeGreaterThan(-1);
    await blocks.nth(at).click();
    const tools = page.getByRole("toolbar", { name: /tools$/ });
    await expect(tools).toBeVisible();
    await page.waitForTimeout(400);
    expect(
      await halfPixels(page, POPUP_BOXES("[data-floating] > *"), WHOLE),
      `${width}px a block's tools`,
    ).toEqual([]);
    const sizes = await tools.getByRole("button").evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return `${r.width}×${r.height}`;
      }),
    );
    expect(
      sizes.filter((size) => size !== "28×28"),
      `${width}px a block's tools' size`,
    ).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(tools).toHaveCount(0);
    // The rail's foot, where installing works.
    await page.evaluate(() => {
      const offer = Object.assign(
        new Event("beforeinstallprompt", { cancelable: true }),
        { prompt: async () => {}, userChoice: new Promise(() => {}) },
      );
      window.dispatchEvent(offer);
    });
    const install = page.getByRole("button", { name: "Install app" });
    await expect(install).toBeVisible();
    expect(
      await halfPixels(page, "button[aria-label='Install app']", WHOLE),
      `${width}px the rail's foot`,
    ).toEqual([]);
  }
  // A phone's More sheet: every row, and the theme's segments.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule?demo=1");
  await bar(page).getByRole("button", { name: "More" }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("group", { name: "Theme" })).toBeVisible();
  // Past the sheet's rise.
  await page.waitForTimeout(800);
  expect(
    await halfPixels(
      page,
      "[role=dialog] :is([role^=menuitem], [data-menu-segments], [role=group])",
      WHOLE,
    ),
    "390px More sheet",
  ).toEqual([]);
});

test("a block's tools sit on whole pixels on a 2× screen too", {
  tag: "@critical",
}, async ({ browser }) => {
  // Review round 11: at 1280 on a 2× screen the strip at y = 190.5, its
  // place rounded to the screen's half pixels under a block whose foot is
  // between them.
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 1280, height: 900 },
    deviceScaleFactor: 2,
  });
  try {
    const page = await context.newPage();
    await page.goto("/schedule?demo=1");
    const blocks = page
      .getByRole("region", { name: "Week calendar" })
      .getByRole("button", { name: /^[A-Z]{4}\d+[A-Z]? \d+/ });
    await expect(blocks.first()).toBeVisible({ timeout: LOAD });
    const feet = await blocks.evaluateAll((els) =>
      els.map((el) => el.getBoundingClientRect().bottom % 1),
    );
    // One the screen's rounding would put on a half pixel, as 190.5 was.
    const at = feet.findIndex((f) => f >= 0.25 && f < 0.75);
    expect(at, "a block whose foot is between pixels").toBeGreaterThan(-1);
    await blocks.nth(at).click();
    await expect(page.getByRole("toolbar", { name: /tools$/ })).toBeVisible();
    await page.waitForTimeout(400);
    expect(
      await halfPixels(page, POPUP_BOXES("[data-floating] > *"), WHOLE),
    ).toEqual([]);
  } finally {
    await context.close();
  }
});

test("a phone's More sheet starts every row's words at one x, the theme's too", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 11: "Theme" at x 40, every other row's label at 44.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule?demo=1");
  await bar(page).getByRole("button", { name: "More" }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("group", { name: "Theme" })).toBeVisible();
  await page.waitForTimeout(800);
  const starts = await sheet.evaluate((dialog) => {
    const out: Record<string, number> = {};
    for (const row of dialog.querySelectorAll(
      ":is([role^=menuitem], [data-menu-segments]):not([data-menu-segments] *)",
    )) {
      // The row's first words.
      const walk = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      let text = walk.nextNode();
      while (text && !text.textContent?.trim()) text = walk.nextNode();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      out[text.textContent?.trim() ?? ""] = range.getBoundingClientRect().x;
    }
    return out;
  });
  expect(Object.keys(starts)).toContain("Theme");
  expect(new Set(Object.values(starts)).size, JSON.stringify(starts)).toBe(1);
});

// Review round 16 ------------------------------------------------------

const TOP_PAGES = [
  "/home",
  "/schedule",
  "/reviews",
  "/chat",
  "/plan",
  "/todo",
  "/settings",
] as const;

/** 1024 to 1920px in 40px steps, and 1920. */
const DESKTOP_SWEEP = [
  ...Array.from({ length: 23 }, (_, i) => 1024 + 40 * i),
  1920,
];

/** Two frames: the bar's level is decided before a paint. */
const settled = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );

/** A page's bar loaded and its fonts in, the pointer off it. */
async function loadBar(page: Page, path: string, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await page.goto(path);
  await expect(
    bar(page)
      .getByRole("button", { name: /^Account: / })
      .or(bar(page).getByRole("link", { name: /^Sign in/ }))
      .first(),
  ).toBeVisible({ timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(width / 2, 600);
  // What arrives late (a page's context, the problem count) in.
  await page.waitForTimeout(1500);
  await settled(page);
}

/**
 * What the bar shows and the room it leaves: the free room between what
 * the bar's start draws and its end (less the 8px between them), and the
 * width of each part that folds, as drawn now.
 */
function foldsNow(page: Page) {
  return bar(page).evaluate((header) => {
    const seen = (el: Element | null): el is HTMLElement =>
      el !== null &&
      el.getBoundingClientRect().width > 0 &&
      el.checkVisibility({ visibilityProperty: true });
    const start = header.querySelector("[data-bar-start]");
    const end = header.querySelector("[data-bar-end]");
    const drawn = [
      ...(start?.querySelectorAll(
        "a, button, li, svg, [data-bar-divider], [data-crumb] .truncate, [data-term-slot], span",
      ) ?? []),
    ].filter(
      (el) =>
        seen(el) &&
        (el.getBoundingClientRect().width > 1 ||
          el.matches("[data-bar-divider]")) &&
        getComputedStyle(el).position !== "absolute" &&
        (el.matches("[data-bar-divider], svg") ||
          (el.textContent?.trim() ?? "") !== "" ||
          el.matches("a, button, li")),
    );
    const right = Math.max(
      0,
      ...drawn.map((el) => el.getBoundingClientRect().right),
    );
    const endLeft = end?.getBoundingClientRect().left ?? header.clientWidth;
    const width = (el: Element | null) =>
      seen(el) ? el.getBoundingClientRect().width : 0;
    const word = header.querySelector("[data-feedback-word]");
    const signIn = header.querySelector<HTMLElement>(
      "a[href*='signin'], a[href*='sign-in']",
    );
    // A divider with nothing drawn after it in the bar's start.
    const dividers = [...header.querySelectorAll("[data-bar-divider]")]
      .filter(seen)
      .filter(
        (d) =>
          !drawn.some(
            (el) =>
              el !== d &&
              !el.contains(d) &&
              el.getBoundingClientRect().left >=
                d.getBoundingClientRect().right,
          ),
      ).length;
    return {
      free: Math.round(endLeft - 8 - right),
      products: width(header.querySelector("nav[aria-label=Products]")),
      wordmark: width(header.querySelector("[data-frame-region=start] a")),
      menu: width(header.querySelector("[data-bar-menu]")),
      chip: width(header.querySelector("[data-testid=early-access]")),
      feedback: width(header.querySelector("[data-testid=feedback-button]")),
      feedbackWord: word ? word.getBoundingClientRect().width > 1 : null,
      signIn: signIn && seen(signIn) ? signIn.getBoundingClientRect().width : 0,
      orphanDividers: dividers,
      level: document.documentElement.getAttribute("data-bar-crowd"),
    };
  });
}

/**
 * Each part the bar folds now that would show with 8px to spare, unfolded
 * alone, measured as the bar measures it (~/components/app-bar,
 * `barOverflow`: every part whole, the schedule strip's pill at the widest
 * it holds). Round 16 estimated a part's room from the 1920px bar, which
 * missed what the folded bar draws in its place (the product menu's
 * "terpsicle /", the page's context, ~80px), and weighed only the last
 * part to fold; the parts come back cheapest first now (review round 20,
 * ~/lib/bar-folds), so each is weighed.
 */
function foldedWithRoom(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>('[data-slot="app-bar"]');
    if (!header) return ["no bar"];
    const free = () => {
      const containers = [
        ...header.querySelectorAll<HTMLElement>("[class*='@container']"),
      ];
      for (const el of containers) el.style.containerType = "normal";
      const room = header.getBoundingClientRect().width;
      const was = header.style.width;
      header.style.width = "max-content";
      const need = header.getBoundingClientRect().width;
      header.style.width = was;
      for (const el of containers) el.style.containerType = "";
      return room - need;
    };
    const crowd = root.getAttribute("data-bar-crowd") ?? "";
    const tokens = crowd.split(" ").filter(Boolean);
    const before = free();
    const faults: string[] = [];
    for (const token of tokens) {
      root.setAttribute(
        "data-bar-crowd",
        tokens.filter((t) => t !== token).join(" "),
      );
      const left = free();
      if (before - left > 0.5 && left >= 8)
        faults.push(
          `part ${token} folded (${Math.round(before - left)}px), ${Math.round(before)}px free`,
        );
    }
    if (crowd === "") root.removeAttribute("data-bar-crowd");
    else root.setAttribute("data-bar-crowd", crowd);
    return faults;
  });
}

test("every page's bar folds only where its own room runs out, 1024 to 1920px, signed in and out", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 16, the owner: "Product names hidden at 1280 on /chat,
  // /plan, /settings with 570-840px of empty bar. Fold level must come
  // from the room the current page's bar actually has (pages without tabs
  // have lots), never a fixed breakpoint. Words show wherever they fit;
  // Feedback too. Test: every top-level page, signed in and out,
  // 1024-1920 in 40px steps, no fold while free room >= the unfolded
  // width."
  test.setTimeout(600_000);
  const faults: string[] = [];
  for (const signedIn of [false, true]) {
    if (signedIn) await signInNewUser(page, "/home");
    for (const path of TOP_PAGES) {
      await loadBar(page, path, 1920);
      for (const width of DESKTOP_SWEEP) {
        await page.setViewportSize({ width, height: 900 });
        await settled(page);
        for (const fault of await foldedWithRoom(page))
          faults.push(
            `${signedIn ? "in" : "out"} ${path} ${width}px: ${fault}`,
          );
      }
      // And on a load at a narrow width, as on a resize.
      await loadBar(page, path, 1280);
      for (const fault of await foldedWithRoom(page))
        faults.push(`${signedIn ? "in" : "out"} ${path} 1280px load: ${fault}`);
    }
  }
  expect(faults).toEqual([]);
});

test("no divider ends the bar, on any page, signed in and out", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 16, the owner: "Settings orphan divider after 'Settings
  // ⌄' (r15 #14). Remove it, plus a test that no separator ends the bar."
  test.setTimeout(300_000);
  const faults: string[] = [];
  for (const signedIn of [false, true]) {
    if (signedIn) await signInNewUser(page, "/home");
    for (const path of [...TOP_PAGES, "/settings/notifications"]) {
      await loadBar(page, path, 1920);
      for (const width of [1920, 1440, 1280, 1100, 1024, 900, 768]) {
        await page.setViewportSize({ width, height: 900 });
        await settled(page);
        const now = await foldsNow(page);
        if (now.orphanDividers > 0)
          faults.push(`${signedIn ? "in" : "out"} ${path} ${width}px`);
      }
    }
  }
  expect(faults).toEqual([]);
});

/**
 * The strip's tabs and the controls after them: each tab's box and its
 * name's whole width (its unseen measure), and the next control's left.
 */
function stripGap(page: Page) {
  return strip(page).evaluate((nav) => {
    const tabs = [...nav.querySelectorAll("li[data-plan-id]")];
    const last = tabs.at(-1);
    const next = [
      nav.querySelector("[data-schedule-menu]"),
      nav.querySelector("button[aria-label*=' more schedule']"),
      nav.querySelector("button[aria-label='New schedule']"),
    ]
      .filter((el) => el !== null && el.getBoundingClientRect().width > 0)
      .map((el) => el?.getBoundingClientRect().left ?? 0);
    const measure = Object.fromEntries(
      [...nav.querySelectorAll("[data-measure-tab]")].map((el) => [
        el.getAttribute("data-measure-tab"),
        Math.ceil(el.getBoundingClientRect().width - 0.01),
      ]),
    );
    const overflow = nav.querySelector("button[aria-label*=' more schedule']");
    return {
      gap: last
        ? Math.round(
            (Math.min(...next) - last.getBoundingClientRect().right) * 10,
          ) / 10
        : null,
      overflow: overflow !== null,
      // Each tab's width less its own name's, where nothing is behind
      // "N more".
      spare: tabs.map(
        (li) =>
          Math.round(
            (li.getBoundingClientRect().width -
              (measure[li.getAttribute("data-plan-id") ?? ""] ?? 0)) *
              10,
          ) / 10,
      ),
    };
  });
}

test("the …, N more and + sit right after the last tab, 4px on, and a tab is its name's width where none is behind N more", {
  tag: "@critical",
}, async ({ page: own, browser }) => {
  // Review round 16, the owner: "⋯, 'N more' and + sit right after the
  // last visible tab with the normal gap. Stability on switch comes from
  // the swap slot ... with no overflow there's no swap slot and no gap."
  test.setTimeout(300_000);
  // Signed out in a browser of its own, so signing in starts afresh.
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
  });
  let page = await context.newPage();
  const check = async (what: string) => {
    for (const width of [1024, 1280, 1680, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      await settled(page);
      const now = await stripGap(page);
      // With no tab (review round 20: every schedule behind the overflow
      // control, narrower than its cheapest tab's room) there's no gap.
      if (now.gap !== null || !now.overflow)
        expect(now.gap, `${what} at ${width}px`).toBe(4);
      if (!now.overflow)
        expect(
          now.spare,
          `${what} at ${width}px: no tab wider than its name`,
        ).toEqual(now.spare.map(() => 0));
    }
  };
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule");
  await expect(strip(page).locator("li")).toHaveCount(1, { timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await check("one schedule, signed out");
  await strip(page).getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
  await expect(strip(page).locator("li")).toHaveCount(2);
  await check("two schedules, signed out");
  await context.close();
  page = own;
  await signInNewUser(page, "/schedule");
  await sevenSchedules(page, 1680);
  await check("seven schedules, signed in");
  // And every switch keeps the controls where they were.
  await everySwitch(page, 1680, [...SEVEN]);
});

/** The term as the bar draws it, by what it says: its year, season, tag. */
function termShown(page: Page) {
  return bar(page).evaluate((header) => {
    const seen = (el: Element) =>
      el.getBoundingClientRect().width > 0 &&
      el.checkVisibility({ visibilityProperty: true });
    const words = (root: Element | null) =>
      root
        ? [...root.querySelectorAll("span")]
            .filter((el) => el.childElementCount === 0 && seen(el))
            .map((el) => el.textContent?.trim() ?? "")
            .filter((t) => t !== "")
            .join(" ")
        : "";
    const slot = header.querySelector("[data-term-slot] button");
    const plans = header.querySelector("button[aria-label*=', ']");
    const text =
      slot && seen(slot)
        ? words(slot)
        : plans && seen(plans)
          ? [
              words(plans.querySelector("[data-term-name]")),
              words(plans.querySelector("[data-term-name] + span")),
            ].join(" ")
          : "";
    return text.replace(/\s+/g, " ").trim();
  });
}

/** What a term's label says, as a set: its full year, full season, tag. */
const termParts = (label: string) =>
  [
    /\b\d{4}\b/.test(label) ? "year" : null,
    /\b(Spring|Summer|Fall|Winter)\b/.test(label) ? "season" : null,
    /\b(Now|Next)\b/.test(label) ? "tag" : null,
    label !== "" ? "term" : null,
  ].filter((p) => p !== null);

test("the term's label never shows less as the window grows, 320 to 1920px, 1, 2 and 7 schedules, signed in and out", {
  tag: "@critical",
}, async ({ page: own, browser }) => {
  // Review round 16, the owner: "One fold order, monotonic in width
  // (wider never shows less): 'Spring 2027 Next' -> 'Spring '27 Next' ->
  // 'Spring '27' -> 'Sp '27'. Test 320-1920 in 10px steps with 1, 2 and 7
  // schedules, signed in and out: label content never decreases as width
  // grows."
  test.setTimeout(900_000);
  const faults: string[] = [];
  // Signed out in a browser of its own, so signing in starts afresh.
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
  });
  let page = await context.newPage();
  const sweep = async (what: string) => {
    let was: { width: number; label: string; parts: string[] } | null = null;
    for (let width = 320; width <= 1920; width += 10) {
      await page.setViewportSize({ width, height: 900 });
      await settled(page);
      const label = await termShown(page);
      const parts = termParts(label);
      if (was?.parts.some((p) => !parts.includes(p)))
        faults.push(
          `${what}: "${was.label}" at ${was.width}px, "${label}" at ${width}px`,
        );
      was = { width, label, parts };
    }
  };
  const addSchedules = async (count: number) => {
    await page.setViewportSize({ width: 1920, height: 900 });
    for (let i = 0; i < count; i++) {
      const before = await strip(page).evaluate((nav) => {
        const more = nav
          .querySelector("button[aria-label*=' more schedule']")
          ?.getAttribute("aria-label");
        return (
          nav.querySelectorAll("li[data-plan-id]").length +
          Number(more?.split(" ")[0] ?? 0)
        );
      });
      await strip(page).getByRole("button", { name: "New schedule" }).click();
      await page.getByRole("menuitem", { name: /^Empty schedule/ }).click();
      await expect
        .poll(() =>
          strip(page).evaluate((nav) => {
            const more = nav
              .querySelector("button[aria-label*=' more schedule']")
              ?.getAttribute("aria-label");
            return (
              nav.querySelectorAll("li[data-plan-id]").length +
              Number(more?.split(" ")[0] ?? 0)
            );
          }),
        )
        .toBe(before + 1);
    }
    await page.mouse.move(10, 600);
  };
  for (const signedIn of [false, true]) {
    if (signedIn) {
      await context.close();
      page = own;
      await signInNewUser(page, "/schedule");
    }
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto("/schedule");
    await expect(strip(page).locator("li")).toHaveCount(1, { timeout: LOAD });
    await page.evaluate(() => document.fonts.ready);
    await page.mouse.move(10, 600);
    const who = signedIn ? "signed in" : "signed out";
    await sweep(`${who}, 1 schedule`);
    await addSchedules(1);
    await sweep(`${who}, 2 schedules`);
    await addSchedules(5);
    await sweep(`${who}, 7 schedules`);
  }
  expect(faults).toEqual([]);
});

test("at 768px a long schedule's name shows where it fits, and the plans menu is labelled and fits the window", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 16, the owner: "768 signed in: no schedule name in the
  // bar (138px blank), everything inside the term menu, 836px tall in a
  // 900px window, schedules group unlabelled. Show the open schedule's
  // name at 768 when it fits (term shortens first); label the first group
  // 'Schedules'; menus cap at viewport height minus margins and scroll
  // inside."
  test.setTimeout(300_000);
  await signInNewUser(page, "/schedule");
  await sevenSchedules(page, 1920);
  await openSchedule(page, "Engineering heavy option (copy)");
  await page.setViewportSize({ width: 768, height: 900 });
  await page.reload();
  const control = bar(page).getByRole("button", {
    name: /, Engineering heavy option \(copy\)$/,
  });
  await expect(control).toBeVisible({ timeout: LOAD });
  await page.evaluate(() => document.fonts.ready);
  await settled(page);
  const name = control.locator("[data-plan-name]");
  await expect(name).toBeVisible();
  expect(
    await name.evaluate((el) => el.scrollWidth <= el.clientWidth + 0.5),
    "the name whole",
  ).toBe(true);
  await control.click();
  const menu = page.locator("[data-slot=action-menu]");
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("group").first()).toHaveAccessibleName(
    "Schedules",
  );
  const box = await menu.evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      top: r.top,
      bottom: r.bottom,
      scrolls:
        el.scrollHeight <= el.clientHeight + 1 ||
        getComputedStyle(el).overflowY === "auto",
    };
  });
  expect(box.bottom, "the menu's foot inside the window").toBeLessThanOrEqual(
    900 - 8,
  );
  expect(box.scrolls, "what doesn't fit scrolls inside it").toBe(true);
});

/**
 * The bar's state at each width from 1024 to 1920px, 8px apart: what
 * folds (`data-bar-crowd`), the term's fold, how many schedule tabs show,
 * and whether the problem count, Feedback and the credits say their words.
 */
async function sweepBar(page: Page) {
  const states: {
    width: number;
    folds: number[];
    term: number;
    tabs: number;
    words: string[];
  }[] = [];
  for (let width = 1024; width <= 1920; width += 8) {
    await page.setViewportSize({ width, height: 900 });
    // Two frames: the bar decides in a layout effect on resize.
    await page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() => requestAnimationFrame(() => done())),
        ),
    );
    states.push(
      await page.evaluate((width) => {
        const root = document.documentElement;
        const folds = (root.getAttribute("data-bar-crowd") ?? "")
          .split(" ")
          .filter(Boolean)
          .map(Number);
        const bar = document.querySelector('[data-slot="app-bar"]');
        // Drawn, not a screen reader's 1px copy (`sr-only`).
        const seen = (el: Element | null | undefined) =>
          el instanceof HTMLElement &&
          el.checkVisibility({ visibilityProperty: true }) &&
          el.getBoundingClientRect().width > 2;
        const words: string[] = [];
        const count = bar?.querySelector("[data-problems-slot] button");
        if (
          [...(count?.querySelectorAll("span") ?? [])].some(
            (s) => seen(s) && /problem|note|warning/.test(s.textContent ?? ""),
          )
        )
          words.push("count");
        const feedback = bar?.querySelector(
          '[data-testid="feedback-button"] span',
        );
        if (seen(feedback) && feedback?.textContent?.includes("Feedback"))
          words.push("feedback");
        if (
          [...(bar?.querySelectorAll("span, div") ?? [])].some(
            (s) =>
              s.children.length === 0 &&
              /^\d+ credits?$/.test(s.textContent?.trim() ?? "") &&
              seen(s),
          )
        )
          words.push("credits");
        return {
          width,
          folds,
          term: Number(root.getAttribute("data-bar-term") ?? 0),
          tabs: document.querySelectorAll('nav[aria-label="Schedules"] li')
            .length,
          words,
        };
      }, width),
    );
  }
  return states;
}

/** Every place a wider window showed less than a narrower one. */
function lessWhenWider(states: Awaited<ReturnType<typeof sweepBar>>) {
  const faults: string[] = [];
  for (const [i, narrow] of states.entries())
    for (const wide of states.slice(i + 1)) {
      const at = `${narrow.width} → ${wide.width}px`;
      for (const f of wide.folds)
        if (!narrow.folds.includes(f)) faults.push(`${at}: folds ${f}`);
      if (wide.term > narrow.term) faults.push(`${at}: the term shorter`);
      if (wide.tabs < narrow.tabs) faults.push(`${at}: fewer tabs`);
      for (const w of narrow.words)
        if (!wide.words.includes(w)) faults.push(`${at}: ${w} loses its words`);
    }
  // The first place each kind of fault shows, so the message stays short.
  return [...new Map(faults.map((f) => [f.split(": ")[1], f])).values()];
}

test("a wider window never shows less of the bar, a schedule behind N more open", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 19: signed in, Feedback a word at 1001–1023, 1440 and 1680
  // and an icon at 1024, 1280, 1360, 1536 and 1920; the problem count's
  // words at 1440 and not at 1680 signed out. Every fold is monotonic in
  // the window's width (docs/RULES.md, R-A).
  test.setTimeout(240_000);
  await sevenSchedules(page, 1920);
  await openSchedule(page, "Engineering heavy option (copy)");
  const states = await sweepBar(page);
  expect(lessWhenWider(states)).toEqual([]);
});

test("a wider window never shows less of Plan's bar", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 19: Plan's "1 note" icon-only at 1280 with 212px empty,
  // and in words at 1024 with less.
  test.setTimeout(240_000);
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click({ timeout: 30_000 });
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(page.locator("#plan-board")).toBeVisible({ timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
  const states = await sweepBar(page);
  expect(lessWhenWider(states)).toEqual([]);
});

test("a phone's plans control shows the open schedule's name, cut short to fit, before it drops it", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 19, the coordinator: the plans control dropped the open
  // schedule's name wherever the whole name didn't fit, at 390px with a
  // 24-letter name and room for 10 of its letters. It cuts the name with
  // "…" to the room left, never under 3rem, its full name in the control's
  // label (docs/RULES.md, L6).
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).locator("li")).toHaveCount(2, { timeout: LOAD });
  await scheduleActions(page);
  await page.getByRole("menuitem", { name: /^Rename/ }).click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(LONG_NAME);
  await page.keyboard.press("Enter");
  const faults: string[] = [];
  for (const width of [390, 375, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const control = bar(page).getByRole("button", {
      name: `Spring 2027, ${LONG_NAME}`,
    });
    await expect(control).toBeVisible();
    await page.waitForTimeout(150);
    const name = await control.evaluate((button) => {
      const el = button.querySelector<HTMLElement>("[data-plan-name]");
      if (!el?.checkVisibility()) return null;
      return {
        width: el.getBoundingClientRect().width,
        cut: el.scrollWidth > el.clientWidth + 0.5,
        ellipsis: getComputedStyle(el).textOverflow === "ellipsis",
      };
    });
    if (!name) faults.push(`${width}px: the name dropped`);
    else if (name.width < 47.5)
      faults.push(`${width}px: ${name.width.toFixed(1)}px of the name`);
    else if (name.cut && !name.ellipsis)
      faults.push(`${width}px: cut with no "…"`);
    expect(await barFaults(page), `${width}px`).toEqual([]);
  }
  expect(faults).toEqual([]);
});

test("the N more pill cuts a hidden open schedule's name at 8rem, whole in its label and tooltip", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 19: "Engineering heavy option (copy)" open behind N more
  // held 260px of the bar, at every switch (R-A holds its room), so the
  // problem count's words, the credits and Feedback gave way. The pill
  // cuts the name at 8rem (10rem till review round 20, the coordinator's
  // call); its label, tooltip and menu say it whole (docs/RULES.md, R-A).
  test.setTimeout(240_000);
  const name = "Engineering heavy option (copy)";
  await sevenSchedules(page, 1920);
  await openSchedule(page, name);
  const pill = strip(page).getByRole("button", {
    name: new RegExp(`more schedules, ${name.replace(/[()]/g, "\\$&")} open$`),
  });
  let seen = 0;
  const faults: string[] = [];
  for (let width = 1024; width <= 1920; width += 64) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(150);
    if ((await pill.count()) === 0) continue;
    seen += 1;
    const drawn = await pill.evaluate((button) => {
      const words = [...button.querySelectorAll<HTMLElement>("span")].find(
        (el) => el.textContent === button.textContent?.split("+")[0],
      );
      return words?.getBoundingClientRect().width ?? -1;
    });
    if (drawn < 0) faults.push(`${width}px: no name in the pill`);
    else if (drawn > 128.5)
      faults.push(`${width}px: the name ${drawn.toFixed(1)}px wide`);
  }
  expect(seen, "the open schedule behind N more at some width").toBeGreaterThan(
    0,
  );
  expect(faults).toEqual([]);
  // Whole in its tooltip.
  await page.setViewportSize({ width: 1024, height: 900 });
  if ((await pill.count()) > 0) {
    await pill.hover();
    await expect(page.getByRole("tooltip")).toContainText(name);
  }
});
