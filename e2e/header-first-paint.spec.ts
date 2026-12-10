import { expect, type Page, test } from "@playwright/test";

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = 20_000;

// The scheduler's bar is its final shape from its first frame
// (docs/RULES.md, R-A and L6; docs/QUALITY-GATE.md, "frame-shift"): on a
// warm reload, slowed as a cheap laptop is (the CPU at a quarter speed, and
// this browser's saved schedules read after the term list, as a slow disk
// does), no control in the bar moves or changes size from the frame it's
// first drawn in, with one, two or three schedules, at every band of
// widths. Text arriving inside a box that's already there is fine; the box
// moving isn't. And the problem count never shows a number it then
// changes (review round 8: "4 problems", then "5" 90ms later).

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
 * for what's inside it (the term picker, the problem count, the credits),
 * a plan tab's for its button and its ….
 */
function recordBar() {
  type Box = [number, number, number, number];
  const w = window as unknown as {
    __bar: { faults: string[]; counts: string[]; stop: boolean };
  };
  w.__bar = { faults: [], counts: [], stop: false };
  const UNITS =
    "[data-term-slot], [data-problems-slot], [data-credits-slot], [data-save-dot], li[data-plan-id], [data-bar-menu], [data-testid=early-access]";
  const CONTROLS = `${UNITS}, a[href], button`;
  const keyOf = (el: HTMLElement): string => {
    if (el.dataset.productTab) return `tab ${el.dataset.productTab}`;
    if (el.matches("li[data-plan-id]"))
      return `schedule "${el.textContent?.trim()}"`;
    for (const name of [
      "term-slot",
      "problems-slot",
      "credits-slot",
      "save-dot",
      "bar-menu",
    ])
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
    const header = document.querySelector('[data-slot="app-bar"]');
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
    // Until the term picker is in, and a little after: then the
    // schedules, as a slow disk gives them.
    const start = performance.now();
    let termAt: number | null = null;
    const spin = () => {
      const now = performance.now();
      if (termAt === null && document.querySelector("[data-term-slot] button"))
        termAt = now;
      const done =
        now - start > 20_000 || (termAt !== null && now - termAt > 1000);
      if (!done) store.count().onsuccess = spin;
    };
    spin();
    tx.oncomplete = () => db.close();
  };
}

/** The demo's schedules, made `n`: Schedule A open, then the others. */
async function withSchedules(page: Page, n: 1 | 2 | 3) {
  await page.setViewportSize({ width: 1440, height: 900 });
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
    await expect(tabs).toHaveCount(n);
    await strip(page)
      .getByRole("button", { name: "Schedule A", exact: true })
      .click();
  }
  await page.mouse.move(700, 600);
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

for (const n of [1, 2, 3] as const)
  test(`the bar holds still from its first frame, ${n} ${n === 1 ? "schedule" : "schedules"}`, {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(240_000);
    await withSchedules(page, n);
    await page.addInitScript(recordBar);
    await page.addInitScript(slowDisk);
    const cdp = await page.context().newCDPSession(page);
    const found: Record<string, { faults: string[]; counts: string[] }> = {};
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      // A visit at this width first, which the frame snapshot keeps.
      await page.goto("/schedule");
      await expect(strip(page).locator("li")).toHaveCount(n, {
        timeout: LOAD,
      });
      await settled(page);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      try {
        await page.reload();
        await expect(strip(page).locator("li")).toHaveCount(n, {
          timeout: 60_000,
        });
        await settled(page);
      } finally {
        await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      }
      found[`${width}px`] = await page.evaluate(() => {
        const w = window as unknown as {
          __bar: { faults: string[]; counts: string[]; stop: boolean };
        };
        w.__bar.stop = true;
        return { faults: w.__bar.faults, counts: w.__bar.counts };
      });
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
