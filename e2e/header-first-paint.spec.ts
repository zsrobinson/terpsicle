import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = 20_000;

// The scheduler's bar is its final shape from its first frame
// (docs/RULES.md §1, §2; docs/QUALITY-GATE.md, "frame-shift"): on a
// warm reload, slowed as a cheap laptop is (the CPU at a quarter speed, and
// this browser's saved schedules read after the term list, as a slow disk
// does), no control in the bar moves or changes size from the frame it's
// first drawn in, with one, two or three schedules, at every band of
// widths, and on a term that isn't the default one (review round 9:
// "Spring 2027", then "Fall 2026" 20px narrower). Text arriving inside a
// box that's already there is fine; the box moving isn't. And the problem
// count never shows a number it then changes (review round 8: "4
// problems", then "5" 90ms later). A first visit holds still too, with
// nothing saved and the text face late (review round 9: the wordmark 121px,
// then 110, and every label after it), with Share, "Sign in" and ⋯ drawn
// from the first frame where they'll be.

test.beforeEach(({ isMobile }) => {
  test.skip(isMobile, "the desktop's bar");
});

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const strip = (page: Page) =>
  bar(page).getByRole("navigation", { name: "Schedules" });

/** Each band of the bar's widths (~/lib/boot-hints, `barBandOf`). */
const WIDTHS = [1100, 1360, 1440, 1680];

/**
 * Runs in the page from its first byte: every frame, each of the bar's
 * controls' box, keyed by what it is, and every move, resize or
 * disappearance after the frame it first showed in. A slot's box stands
 * for what's inside it (the term picker, the problem count),
 * a plan tab's for its button and its ….
 */
function recordBar() {
  type Box = [number, number, number, number];
  const w = window as unknown as {
    __bar: {
      faults: string[];
      counts: string[];
      terms: string[];
      first: Box[];
      stop: boolean;
    };
  };
  w.__bar = { faults: [], counts: [], terms: [], first: [], stop: false };
  const UNITS =
    "[data-term-slot], [data-problems-slot], [data-save-dot], li[data-plan-id], [data-bar-menu]";
  const CONTROLS = `${UNITS}, a[href], button`;
  const keyOf = (el: HTMLElement): string => {
    if (el.dataset.productTab) return `tab ${el.dataset.productTab}`;
    if (el.matches("li[data-plan-id]"))
      return `schedule "${el.textContent?.trim()}"`;
    for (const name of ["term-slot", "problems-slot", "save-dot", "bar-menu"])
      if (el.hasAttribute(`data-${name}`)) return name;
    if (el.dataset.testid) return el.dataset.testid;
    return (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName)
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 30);
  };
  const seen = new Map<string, Box>();
  let lastCount: string | null = null;
  const t0 = performance.now();
  const frame = () => {
    if (w.__bar.stop) return;
    // The one that's drawn: as a loading frame gives way to the next, React
    // keeps the first in the page a frame longer, hidden, its copy shown.
    const header = [...document.querySelectorAll('[data-slot="app-bar"]')].find(
      (el) => el.checkVisibility(),
    );
    // Whole: the page's HTML streams in, and a frame can be drawn while
    // the bar is half read (the dev server sends it in pieces). From the
    // first frame the parser is past it.
    if (
      header &&
      (header.nextElementSibling ?? header.parentElement?.nextElementSibling)
    ) {
      const at = Math.round(performance.now() - t0);
      const now = new Map<string, Box>();
      for (const el of header.querySelectorAll<HTMLElement>(CONTROLS)) {
        // Inside a unit, or another control: the outer one's.
        if (el.parentElement?.closest(CONTROLS)) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (
          !el.checkVisibility({
            visibilityProperty: true,
            opacityProperty: true,
          })
        )
          continue;
        now.set(keyOf(el), [r.left, r.top, r.width, r.height]);
      }
      const fault = (text: string) => {
        if (w.__bar.faults.length < 30) w.__bar.faults.push(`${at}ms ${text}`);
      };
      for (const [key, box] of now) {
        const was = seen.get(key);
        if (!was) seen.set(key, box);
        else if (box.some((v, i) => Math.abs(v - (was[i] ?? 0)) > 0.5)) {
          const f = (b: Box) => b.map((n) => Math.round(n * 10) / 10).join(",");
          fault(`${key} moved: ${f(was)} → ${f(box)}`);
          seen.set(key, box);
        }
      }
      for (const key of [...seen.keys()])
        if (!now.has(key)) {
          fault(`${key} went`);
          seen.delete(key);
        }
      // The first frame's drawn boxes at the bar's end: each with
      // something to see (a glyph, words, a border), for what arrives
      // later to be drawn where they were.
      if (w.__bar.first.length === 0)
        for (const el of header.querySelectorAll<HTMLElement>(
          "[data-bar-end] *",
        )) {
          const r = el.getBoundingClientRect();
          const drawn =
            el.querySelector(":scope > svg") !== null ||
            [...el.childNodes].some(
              (n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim(),
            ) ||
            getComputedStyle(el).borderTopWidth !== "0px";
          if (
            drawn &&
            r.width > 0 &&
            el.checkVisibility({
              visibilityProperty: true,
              opacityProperty: true,
            })
          )
            w.__bar.first.push([r.left, r.top, r.width, r.height]);
        }
      const term = header
        .querySelector("[data-term-slot] button")
        ?.getAttribute("aria-label");
      if (term && term !== w.__bar.terms.at(-1)) w.__bar.terms.push(term);
      const count = header
        .querySelector("[data-problems-slot] button")
        ?.getAttribute("aria-label");
      if (count && count !== "Checking for problems" && count !== lastCount) {
        w.__bar.counts.push(`${at}ms ${count}`);
        lastCount = count;
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/**
 * Holds this browser's saved schedules until the term list is in, as a
 * slow disk does, so the term arrives first: a read-write transaction on the local
 * database, kept busy, that the app's first read waits behind.
 */
function slowDisk() {
  const open = indexedDB.open("terpsicle");
  open.onsuccess = () => {
    const db = open.result;
    const stores = [...db.objectStoreNames];
    const first = stores[0];
    if (!first) return db.close();
    const tx = db.transaction(stores, "readwrite");
    const store = tx.objectStore(first);
    // Until the term list is in, and a little after: then the schedules
    // and this browser's saved term, as a slow disk gives them.
    const start = performance.now();
    let termAt: number | null = null;
    const spin = () => {
      const now = performance.now();
      // The term list is in: the slot holds the term picker's place.
      if (
        termAt === null &&
        document.querySelector("[data-term-slot][data-terms]")
      )
        termAt = now;
      const done =
        now - start > 20_000 || (termAt !== null && now - termAt > 1000);
      if (!done) store.count().onsuccess = spin;
    };
    spin();
    tx.oncomplete = () => db.close();
  };
}

/** The open schedule's control: its tab, or the picker that names it. */
const openSchedule = (page: Page) =>
  strip(page).locator("button[aria-current=true]").first();

/**
 * How many schedules the strip holds: its tabs and those in "N more" (a
 * tab is its whole name or behind "N more", review round 15).
 */
function schedulesHeld(page: Page) {
  return strip(page).evaluate((nav) => {
    const more = nav
      .querySelector(
        "button[aria-label*=' more schedules'], button[aria-label*=' more schedule']",
      )
      ?.getAttribute("aria-label");
    return (
      nav.querySelectorAll("li[data-plan-id]").length +
      Number(more?.split(" ")[0] ?? 0)
    );
  });
}

/** The reviewer's 24-letter name (review round 10). */
const LONG_NAME = "Engineering heavy option";

/**
 * The demo's schedules, made `n`: Schedule A open, then the others; with
 * `long`, Schedule A renamed `LONG_NAME`.
 */
async function withSchedules(page: Page, n: 1 | 2 | 3, long = false) {
  // Where each has a tab, and its … (review round 20: narrower, a tab comes
  // back after the bar's cheaper parts, and the overflow control holds the
  // open schedule's actions).
  await page.setViewportSize({ width: 1920, height: 900 });
  await page.goto("/schedule?demo=1");
  const tabs = strip(page).locator("li");
  await expect(tabs).toHaveCount(2, { timeout: LOAD });
  // The demo's Schedule A and Schedule B: B goes for one or two, and two
  // has a copy of A instead, the longest names the demo makes.
  if (n < 3) {
    await strip(page)
      .getByRole("button", { name: "Schedule B", exact: true })
      .click();
    await strip(page)
      .getByRole("button", { name: "Schedule B options" })
      .click();
    // Pressed twice: the second press is the one that deletes.
    await page.getByRole("menuitem", { name: /^Delete/ }).click();
    await page.getByRole("menuitem", { name: "Delete Schedule B?" }).click();
    await expect(tabs).toHaveCount(1);
  }
  if (n > 1) {
    await strip(page)
      .getByRole("button", { name: "Schedule A options" })
      .click();
    await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
    await expect.poll(() => schedulesHeld(page)).toBe(n);
    await strip(page)
      .getByRole("button", { name: "Schedule A", exact: true })
      .click();
  }
  if (long) {
    await strip(page)
      .getByRole("button", { name: "Schedule A options" })
      .click();
    await page.getByRole("menuitem", { name: /^Rename/ }).click();
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type(LONG_NAME);
    await page.keyboard.press("Enter");
    await expect(
      strip(page).getByRole("button", { name: LONG_NAME, exact: true }),
    ).toBeVisible();
  }
  await page.mouse.move(700, 600);
}

/** What `recordBar` saw, and it stops. */
function stopRecording(page: Page) {
  return page.evaluate(() => {
    const w = window as unknown as {
      __bar: {
        faults: string[];
        counts: string[];
        terms: string[];
        first: [number, number, number, number][];
        stop: boolean;
      };
    };
    w.__bar.stop = true;
    return {
      faults: w.__bar.faults,
      counts: w.__bar.counts,
      terms: w.__bar.terms,
      first: w.__bar.first,
    };
  });
}

/** Waits for the problem count's answer, then a moment more. */
async function settled(page: Page) {
  await expect(
    bar(page).locator("[data-problems-slot] button[aria-label]").first(),
  ).not.toHaveAttribute("aria-label", "Checking for problems", {
    timeout: 40_000,
  });
  await page.waitForTimeout(1500);
}

// The last: three, one named "Engineering heavy option" (review round 10:
// at 1100px its term and tabs painted at x = 261, then jumped to 112 as
// the wordmark and Schedule folded 1.2s in).
for (const [n, long] of [
  [1, false],
  [2, false],
  [3, false],
  [3, true],
] as const)
  test(`the bar holds still from its first frame, ${n} ${n === 1 ? "schedule" : "schedules"}${long ? ", one with a 24-letter name" : ""}`, {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(240_000);
    await withSchedules(page, n, long);
    await page.addInitScript(recordBar);
    await page.addInitScript(slowDisk);
    const cdp = await page.context().newCDPSession(page);
    const found: Record<string, { faults: string[]; counts: string[] }> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      // A visit at this width first, which the frame snapshot keeps.
      await page.goto("/schedule");
      await expect.poll(() => schedulesHeld(page), { timeout: LOAD }).toBe(n);
      await settled(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      try {
        await page.reload();
        await expect
          .poll(() => schedulesHeld(page), { timeout: 60_000 })
          .toBe(n);
        await settled(page);
      } finally {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      }
      found[`${width}px`] = await stopRecording(page);
    }
    // Nothing in the bar moved after its first frame, at any width.
    expect(
      Object.fromEntries(
        Object.entries(found).map(([at, r]) => [at, r.faults]),
      ),
    ).toEqual(Object.fromEntries(WIDTHS.map((w) => [`${w}px`, []])));
    // The count's first number is its last.
    for (const [at, r] of Object.entries(found))
      expect(r.counts.length, `${at}: ${r.counts.join(" | ")}`).toBe(1);
  });

test("the bar holds still from its first frame on a term that isn't the default", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 9: on Fall 2026, the picker painted "Spring 2027" (127px),
  // the default term, until this browser's saved term was read, then "Fall
  // 2026" (107px), and the slash after it moved 20px. The mock's other
  // term is Summer 2026, so it's July: a term that's over isn't reopened on
  // (the next test).
  test.setTimeout(180_000);
  await page.clock.setFixedTime(new Date("2026-07-15T16:00:00Z"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  const picker = bar(page).locator("[data-term-slot] button");
  await picker.click({ timeout: LOAD });
  await page.getByRole("menuitemradio", { name: /^Summer 2026/ }).click();
  await expect(picker).toHaveAttribute("aria-label", "Summer 2026");
  await page.mouse.move(700, 600);
  await page.addInitScript(recordBar);
  await page.addInitScript(slowDisk);
  const cdp = await page.context().newCDPSession(page);
  const found: Record<string, { faults: string[]; terms: string[] }> = {};
  for (const width of [1024, 1100, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/schedule");
    await expect(picker).toHaveAttribute("aria-label", "Summer 2026", {
      timeout: LOAD,
    });
    await settled(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    try {
      await page.reload();
      await expect(picker).toHaveAttribute("aria-label", "Summer 2026", {
        timeout: 60_000,
      });
      await settled(page);
    } finally {
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    }
    const { faults, terms } = await stopRecording(page);
    found[`${width}px`] = { faults, terms };
  }
  // Nothing moved, and the picker only ever named the term picked.
  expect(found).toEqual({
    "1024px": { faults: [], terms: ["Summer 2026"] },
    "1100px": { faults: [], terms: ["Summer 2026"] },
    "1440px": { faults: [], terms: ["Summer 2026"] },
  });
});

test("a term that ended since the last visit is never named, and the bar holds still", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(new Date("2026-07-15T16:00:00Z"));
  await page.goto("/schedule?demo=1");
  const picker = bar(page).locator("[data-term-slot] button");
  await picker.click({ timeout: LOAD });
  await page.getByRole("menuitemradio", { name: /^Summer 2026/ }).click();
  await expect(picker).toHaveAttribute("aria-label", "Summer 2026");
  await page.goto("/schedule");
  await expect(picker).toHaveAttribute("aria-label", "Summer 2026", {
    timeout: LOAD,
  });
  await settled(page);
  // Back in the fall, Schedule opens on its default term from the start.
  await page.clock.setFixedTime(new Date("2026-10-20T16:00:00Z"));
  await page.addInitScript(recordBar);
  await page.addInitScript(slowDisk);
  await page.goto("/schedule");
  await expect(picker).toHaveAttribute("aria-label", "Spring 2027", {
    timeout: LOAD,
  });
  await settled(page);
  const { faults, terms } = await stopRecording(page);
  expect({ faults, terms }).toEqual({ faults: [], terms: ["Spring 2027"] });
  // Nor did the snapshot's first paint, which the recorder can't read.
  await expect(page.locator("html")).not.toHaveAttribute("data-boot-term");
});

// Review round 11 CI (Screens): a first visit whose term never comes (the
// catalog failed) or comes narrower than the default (a shared link's
// read-only term) moved the bar: the term slot, sized by its placeholder,
// collapsed (the slash 127px left at ~7s) or shrank (10px at ~3.5s). The
// slot keeps the default term's width for the visit (./term-slot).
for (const [name, path, failTerms] of [
  ["the catalog fails", "/schedule", true],
  [
    "a shared link",
    `/schedule?plan=${encodeShare({
      v: 1,
      termId: "202701",
      sections: ["GEOL204-0101", "CMSC351-0101"],
    })}`,
    false,
  ],
] as const)
  test(`a first visit's bar holds still when ${name}`, {
    tag: "@critical",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    if (failTerms) {
      // Over HTTP, as the Screens state, so the request can fail.
      await page.addInitScript(() =>
        localStorage.setItem("terpsicle:mock-data", "http"),
      );
      await page.route("**/data/catalog/terms.json*", (route) =>
        route.abort("failed"),
      );
    }
    await page.addInitScript(recordBar);
    await page.goto(path);
    await expect(bar(page)).toBeVisible({ timeout: LOAD });
    // Past the catalog's retries and the shared plan's arrival.
    await page.waitForTimeout(8000);
    const { faults } = await stopRecording(page);
    expect(faults).toEqual([]);
  });

for (const width of [1100, 1440, 1680])
  test(`a first visit's bar holds still with its text face late, at ${width}px`, {
    tag: "@critical",
  }, async ({ browser }) => {
    // Review round 9: a throttled first visit drew the bar in the fallback
    // face and moved every label when Geist came (the wordmark 121px wide,
    // then 110; Feedback 1182, then 1184), and drew "Sign in", ⋯ and Share
    // only once they were in, into empty room. Nothing saved (a new
    // browser), the CPU at a quarter speed, and Geist held back 5 seconds.
    test.setTimeout(120_000);
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    try {
      const page = await context.newPage();
      await page.route(/\.woff2(\?|$)/, async (route) => {
        await new Promise((done) => setTimeout(done, 5000));
        await route.continue();
      });
      await page.addInitScript(recordBar);
      const cdp = await context.newCDPSession(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      try {
        await page.goto("/schedule");
        await expect(strip(page).locator("li")).toHaveCount(1, {
          timeout: 60_000,
        });
        await expect(
          bar(page).locator("[data-share-button]").first(),
        ).toBeVisible({ timeout: 30_000 });
        // Past the font's arrival, and a moment more.
        await page.waitForTimeout(6000);
      } finally {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      }
      const { faults, first } = await stopRecording(page);
      expect(faults).toEqual([]);
      // Share, "Sign in" and ⋯ each stand where something was drawn in
      // the first frame, the same size.
      const boxes = await bar(page)
        .locator(
          "[data-share-button], [data-account-entry] > a, button[aria-label=More]",
        )
        .evaluateAll((els) =>
          els.map((el) => {
            const r = el.getBoundingClientRect();
            return {
              name: el.getAttribute("aria-label") ?? el.textContent?.trim(),
              box: [r.left, r.top, r.width, r.height],
            };
          }),
        );
      expect(boxes.map((b) => b.name)).toEqual(["Share", "Sign in", "More"]);
      const undrawn = boxes
        .filter(
          ({ box }) =>
            !first.some((f) =>
              f.every((v, i) => Math.abs(v - (box[i] ?? 0)) <= 0.5),
            ),
        )
        .map((b) => b.name);
      expect(undrawn, "drawn from the first frame").toEqual([]);
    } finally {
      await context.close();
    }
  });

/**
 * Runs in the page from its first byte: every frame, the bar's end and
 * each of its parts (the problem count's slot, the status, Share, the
 * account cluster's controls), as "x width", and each change from the
 * frame it was first drawn in.
 */
function recordBarEnd() {
  const w = window as unknown as {
    __end: { changes: string[]; stop: boolean };
  };
  w.__end = { changes: [], stop: false };
  // Each part's box as first drawn, by the element drawn: a page's bar
  // taking the loading bar's place is new elements, not a move (as the
  // browser's layout shifts count it, docs/QUALITY-GATE.md).
  const seen = new Map<string, { el: Element; box: string }>();
  const t0 = performance.now();
  const frame = () => {
    if (w.__end.stop) return;
    const end = document.querySelector<HTMLElement>(
      '[data-slot="app-bar"] [data-bar-end]',
    );
    if (end) {
      const parts: [string, Element][] = [["the bar's end", end]];
      // Each part by what it is, not its place in the list: a placeholder
      // giving way to what it held the place of is the same part.
      for (const el of end.querySelectorAll(
        "[data-problems-slot], [data-save-dot], [data-share-button], [data-testid=feedback-button], [data-slot=account-cluster] a, [data-slot=account-cluster] button, [data-testid=account-placeholder]",
      )) {
        const key = el.matches("[data-problems-slot]")
          ? "problem count"
          : el.matches("[data-save-dot]")
            ? "save dot"
            : (el.getAttribute("data-testid") ??
              el.getAttribute("aria-label") ??
              (el.textContent ?? el.tagName).trim().slice(0, 20));
        parts.push([key, el]);
      }
      for (const [key, el] of parts) {
        const r = el.getBoundingClientRect();
        if (r.width < 2) continue;
        const now = `${Math.round(r.left)} ${Math.round(r.width)}`;
        const was = seen.get(key);
        if (was === undefined || was.el !== el) seen.set(key, { el, box: now });
        else if (was.box !== now && w.__end.changes.length < 20) {
          w.__end.changes.push(
            `${Math.round(performance.now() - t0)}ms ${key}: ${was.box} → ${now}`,
          );
          seen.set(key, { el, box: now });
        }
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

for (const [name, setup] of [
  [
    "the scheduler's, its count arriving",
    async (page: Page) => {
      await page.goto("/schedule?demo=1");
      await expect(
        bar(page)
          .getByRole("button", { name: /problems?$/ })
          .first(),
      ).toBeVisible({ timeout: LOAD });
    },
  ],
  [
    "Plan's, its count arriving",
    async (page: Page) => {
      await page.goto("/plan");
      await page.goto("/plan?demo=1");
      await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120", {
        timeout: LOAD,
      });
    },
  ],
] as const)
  test(`the bar's end holds still from its first frame: ${name}`, {
    tag: "@critical",
  }, async ({ browser }) => {
    // Review round 15, CI's Screens on a clean database: the scheduler's
    // bar's end held room for "99 problems · 9 notes" and "No problems",
    // then shrank 441 → 376px as "5 problems" came; Plan's slot came and
    // went as its count arrived (Sign in 1020 → 1074 → 1027). The owner:
    // "the slot's width is decided before first paint and never changes
    // on that load."
    test.setTimeout(180_000);
    const found: Record<string, string[]> = {};
    for (const width of [1024, 1280, 1440, 1920]) {
      // A browser that's never been here, as CI's.
      const context = await browser.newContext({
        viewport: { width, height: 900 },
      });
      try {
        const page = await context.newPage();
        await setup(page);
        await page.addInitScript(recordBarEnd);
        await page.reload();
        await expect(
          bar(page).locator("[data-problems-slot] button[aria-label]").first(),
        ).not.toHaveAttribute("aria-label", "Checking for problems", {
          timeout: 40_000,
        });
        await page.waitForTimeout(1500);
        found[`${width}px`] = await page.evaluate(() => {
          const w = window as unknown as {
            __end: { changes: string[]; stop: boolean };
          };
          w.__end.stop = true;
          return w.__end.changes;
        });
      } finally {
        await context.close();
      }
    }
    expect(found).toEqual({
      "1024px": [],
      "1280px": [],
      "1440px": [],
      "1920px": [],
    });
  });

test("a first visit's bar draws its settled form from its first frame", {
  tag: "@critical",
}, async ({ browser }) => {
  // The bar has one form per width, all CSS, and the schedules' tabs are
  // fitted before they first paint: nothing is drawn, then moved.
  test.setTimeout(240_000);
  // A dev server's first load of a route can reload the page as it
  // optimizes what it found (a cold run's whole bar "went" at ~3.3s):
  // each route loaded once first, in a browser of its own.
  for (const path of ["/schedule/search?demo=1&q=cmsc", "/schedule?demo=1"]) {
    const warm = await browser.newContext();
    try {
      const page = await warm.newPage();
      await page.goto(path);
      await expect(openSchedule(page)).toBeVisible({
        timeout: 60_000,
      });
      await page.waitForTimeout(2000);
    } finally {
      await warm.close();
    }
  }
  const found: Record<string, string[]> = {};
  for (const path of ["/schedule/search?demo=1&q=cmsc", "/schedule?demo=1"])
    for (const width of [1024, 1280, 1440, 1920]) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
      });
      try {
        const page = await context.newPage();
        await page.addInitScript(recordBar);
        await page.goto(path);
        await expect(openSchedule(page)).toBeVisible({
          timeout: LOAD,
        });
        await expect(
          bar(page).locator("[data-problems-slot] button[aria-label]").first(),
        ).not.toHaveAttribute("aria-label", "Checking for problems", {
          timeout: 40_000,
        });
        await page.waitForTimeout(1500);
        found[`${path} ${width}px`] = (await stopRecording(page)).faults;
      } finally {
        await context.close();
      }
    }
  expect(
    Object.fromEntries(Object.entries(found).filter(([, f]) => f.length > 0)),
  ).toEqual({});
});

test("a tablet's plans control never names a schedule it hasn't read", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 16, the owner: "/schedule 768: bar reads 'No schedule yet
  // Sp '27' for 130-500ms before the real name. Never draw a wrong label;
  // the name slot holds its width blank or as a skeleton until schedules
  // are known." A slow disk and CPU, as the reviewer's Slow 4G + 4x CPU.
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 768, height: 900 });
  await page.goto("/schedule");
  await expect(
    bar(page).locator("[data-plan-name]").filter({ visible: true }),
  ).toHaveText("Schedule A", { timeout: LOAD });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { planNames: string[] }).planNames = seen;
    const look = () => {
      for (const el of document.querySelectorAll("[data-plan-name]"))
        if ((el as HTMLElement).checkVisibility())
          seen.push(el.textContent ?? "");
      // A desktop's term switcher, drawn at 768px till the terms were in,
      // then the plans control in its place (review round 17).
      for (const el of document.querySelectorAll(
        "[data-slot=app-bar] [data-term-slot]",
      ))
        if ((el as HTMLElement).checkVisibility()) seen.push("term switcher");
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.addInitScript(slowDisk);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  try {
    await page.reload();
    await expect(
      bar(page).locator("[data-plan-name]").filter({ visible: true }),
    ).toHaveText("Schedule A", { timeout: 60_000 });
    await page.waitForTimeout(500);
  } finally {
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  }
  const names = await page.evaluate(
    () => (window as unknown as { planNames: string[] }).planNames,
  );
  expect([...new Set(names)], "every name the control drew").toEqual([
    "Schedule A",
  ]);
});

/**
 * Runs in the page from its first byte: the bar's start (and its wordmark
 * and products' region) each frame, and every change to its box after the
 * frame it first showed in.
 */
function recordStart() {
  const w = window as unknown as { __start: string[] };
  w.__start = [];
  const t0 = performance.now();
  const seen = new Map<string, string>();
  const frame = () => {
    for (const selector of [
      "[data-slot=app-bar] [data-bar-start]",
      "[data-slot=app-bar] [data-frame-region=start]",
    ]) {
      const el = document.querySelector(selector);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const box = (el as HTMLElement).checkVisibility()
        ? [r.left, r.top, r.width, r.height].map(Math.round).join(",")
        : "none";
      const was = seen.get(selector);
      if (was !== undefined && was !== box)
        w.__start.push(
          `${Math.round(performance.now() - t0)}ms ${selector}: ${was} → ${box}`,
        );
      seen.set(selector, box);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

for (const [name, path, width] of [
  // Review round 16, Screens: a missing page under /schedule drew the
  // scheduler's level (its chip folded), then its own (546 → 627px).
  ["a missing page under the scheduler's address", "/schedule/nowhere", 1440],
  // And a phone's Reviews drew a tablet's level from Reviews' kept widths:
  // its product menu showed, 28px tall, then went (the start 28 → 20px).
  ["a phone's Reviews", "/reviews", 390],
] as const)
  test(`the bar's start holds still from its first frame: ${name}`, {
    tag: "@critical",
  }, async ({ browser }) => {
    test.setTimeout(120_000);
    // A browser that's never been here, as CI's.
    const context = await browser.newContext({
      viewport: { width, height: 900 },
    });
    try {
      const page = await context.newPage();
      await page.addInitScript(recordStart);
      await page.goto(path);
      await expect(bar(page)).toBeVisible({ timeout: LOAD });
      await page.evaluate(() => document.fonts.ready);
      await page.waitForTimeout(3000);
      expect(
        await page.evaluate(
          () => (window as unknown as { __start: string[] }).__start,
        ),
      ).toEqual([]);
    } finally {
      await context.close();
    }
  });

/**
 * Runs in the page from its first byte: every frame, where each piece of
 * text in the page is and how wide, and each that's later somewhere else.
 */
function recordWords() {
  const w = window as unknown as { __words: string[] };
  w.__words = [];
  const first = new Map<string, DOMRect>();
  const said = new Set<string>();
  const t0 = performance.now();
  const range = document.createRange();
  const frame = () => {
    const times = new Map<string, number>();
    const texts = document.body
      ? document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      : null;
    while (texts?.nextNode()) {
      const node = texts.currentNode as Text;
      const words = node.data.trim();
      const parent = node.parentElement;
      if (!words || !parent?.checkVisibility()) continue;
      if (!parent.closest("[data-slot=app-bar], main")) continue;
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.width < 2) continue;
      const nth = (times.get(words) ?? 0) + 1;
      times.set(words, nth);
      const key = `${words.slice(0, 40)} #${nth}`;
      const was = first.get(key);
      if (!was) first.set(key, box);
      else if (
        !said.has(key) &&
        (["x", "y", "width", "height"] as const).some(
          (side) => Math.abs(was[side] - box[side]) >= 1,
        )
      ) {
        said.add(key);
        const at = (r: DOMRect) =>
          [r.x, r.y, r.width, r.height].map((n) => n.toFixed(1)).join(" ");
        w.__words.push(
          `${Math.round(performance.now() - t0)}ms ${key}: ${at(was)} → ${at(box)}`,
        );
      }
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

// Geist lands after the first paint on a slow first visit, and it's never
// swapped in then (src/styles/fonts.css): its stand-in is off by a pixel or
// two a word, so the swap moved the bar's labels and broke paragraphs
// elsewhere. Geist Mono is swapped in, and its stand-in is exact. The bar
// and a page of words on a phone, then the bar and a week of course codes.
for (const [when, late] of [
  ["300ms late", 300],
  ["2 seconds late", 2000],
  ["never there", null],
] as const)
  test(`no word moves with the faces ${when}`, {
    // 300ms takes the same path as 2 seconds: past the first paint.
    ...(late === 300 ? {} : { tag: "@critical" }),
  }, async ({ browser }) => {
    test.setTimeout(120_000);
    for (const [path, width, words, face] of [
      ["/privacy", 390, "Analytics and feedback", "/geist-latin"],
      ["/todo", 1440, "ENGL101", "/geist-mono-latin"],
    ] as const) {
      const context = await browser.newContext({
        viewport: { width, height: 900 },
      });
      try {
        const page = await context.newPage();
        const faces: string[] = [];
        // Not the dev server's `?import`, a module that names the file.
        await page.route(/geist[^?]*\.woff2$/, async (route) => {
          faces.push(route.request().url());
          if (late === null) return route.abort();
          await new Promise((done) => setTimeout(done, late));
          await route.continue();
        });
        await page.addInitScript(recordWords);
        await page.goto(path);
        await expect(page.getByText(words).first()).toBeVisible({
          timeout: LOAD,
        });
        // Past the faces' arrival, and a moment more.
        await page.waitForTimeout(3500);
        // The face this page is here for was asked for, and held back.
        expect(
          faces.some((url) => url.includes(face)),
          `${path}: ${faces.join(" ")}`,
        ).toBe(true);
        expect(
          await page.evaluate(
            () => (window as unknown as { __words: string[] }).__words,
          ),
          path,
        ).toEqual([]);
      } finally {
        await context.close();
      }
    }
  });
