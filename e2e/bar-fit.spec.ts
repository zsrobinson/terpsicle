import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";
import { signInNewUser } from "./test-user";

// The bar's one target (review round 20), swept across window widths in
// the reviewer's setups, on `pnpm dev:mock`:
//   (a) from 1024px, once it settles, nothing folded would fit: each
//       folded part (and the next schedule's tab) needs more than the
//       bar's empty room less 8px. The overflow control's held room counts
//       as empty only past what the widest schedule behind it would take
//       there (docs/RULES.md, R-A).
//   (b) a wider window never shows less: nothing drawn at one width is
//       folded at a wider one, from 320 to 1920px.
//   (c) switching to any schedule, behind the overflow or not, moves no
//       control (R-A).

const LOAD = 20_000;
const TERM = "202701";

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');
const strip = (page: Page) =>
  page.locator('[data-slot="app-bar"] nav[aria-label="Schedules"]');

/** The reviewer's ten schedules (review round 20), in tab order. */
const TEN = [
  "Plan A",
  "Agent check",
  "Schedule A",
  "Copy of Schedule A",
  "Engineering heavy option",
  "Engineering heavy option (copy)",
  "Copy of Schedule A (copy)",
  "Schedule A (copy)",
  "Copy of Schedule A (copy 2)",
  "Schedule A (copy 2)",
] as const;

/** The demo's Schedule A's sections, which the mock catalog has. */
const SECTIONS = [
  "CMSC351-0301",
  "CMSC330-0103",
  "STAT400-0101",
  "ENGL393-0101",
  "ECON200-0101",
];

/** Two frames: the bar decides in a layout effect, before a paint. */
const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );

/** Every width the sweep visits: 16px apart, and each band's edges. */
const WIDTHS = [
  ...new Set([
    ...Array.from({ length: 101 }, (_, i) => 320 + 16 * i),
    390,
    430,
    431,
    767,
    768,
    1001,
    1023,
    1024,
    1099,
    1100,
    1279,
    1280,
    1359,
    1360,
    1440,
    1535,
    1536,
    1600,
    1679,
    1680,
  ]),
]
  .filter((w) => w <= 1920)
  .sort((a, b) => a - b);

/** Signed in, the reviewer's ten schedules, Plan A main with five sections. */
async function tenSchedules(page: Page) {
  await page.setViewportSize({ width: 1920, height: 900 });
  await signInNewUser(page, "/privacy");
  const now = Date.now();
  const snapshot = { instructors: [], delivery: "f2f", meetings: [] };
  const docs = TEN.map((name, i) => {
    const id = `plan_e2e_fit_${i}_${now.toString(36)}`;
    const at = new Date(now - i * 1000).toISOString();
    return {
      kind: "plan",
      id,
      baseRev: 0,
      body: {
        id,
        termId: TERM,
        name,
        order: i,
        createdAt: at,
        updatedAt: at,
        courses:
          i === 0
            ? SECTIONS.map((key) => {
                const [courseCode, sectionCode] = key.split("-");
                return { courseCode, sectionCode, snapshot };
              })
            : [],
      },
    };
  });
  const origin = new URL(page.url()).origin;
  const response = await page.request.post("/api/sync/push", {
    headers: { Origin: origin, "Sec-Fetch-Site": "same-origin" },
    data: { docs },
  });
  expect(response.status()).toBe(200);
  await page.goto("/schedule");
  await expect
    .poll(() => schedulesHeld(page), { timeout: LOAD })
    .toBe(TEN.length);
  await openSchedule(page, "Plan A");
  // Plan A main (the first of a term's schedules is, already), marked.
  await expect(
    strip(page).getByRole("button", { name: "Plan A", exact: true }),
  ).toHaveAttribute("aria-describedby", /.+/);
  await settle(page);
}

/** Signed out, the demo's Schedule A and a copy of it (two schedules). */
async function twoSchedules(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule?demo=1");
  await expect(strip(page).locator("li")).toHaveCount(2, { timeout: LOAD });
  await strip(page)
    .getByRole("button", { name: "Schedule B", exact: true })
    .click();
  await strip(page).getByRole("button", { name: "Schedule B options" }).click();
  await page.getByRole("menuitem", { name: /^Delete/ }).click();
  await page.getByRole("menuitem", { name: "Delete Schedule B?" }).click();
  await expect(strip(page).locator("li")).toHaveCount(1);
  await strip(page).getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: /^Duplicate/ }).click();
  await expect.poll(() => schedulesHeld(page)).toBe(2);
  await openSchedule(page, "Schedule A");
  await settle(page);
}

/** Signed out, a new browser's one schedule. */
async function oneSchedule(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule");
  await expect.poll(() => schedulesHeld(page), { timeout: LOAD }).toBe(1);
  await settle(page);
}

/** Plan, from its Computer Science sample. */
async function planPage(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/plan");
  const start = page.getByRole("button", {
    name: "Start from a sample",
    exact: true,
  });
  const board = page.locator("#plan-board");
  // A first visit starts the sample; a signed-in one may have a plan.
  await expect(start.or(board).first()).toBeVisible({ timeout: 30_000 });
  if (await start.isVisible()) {
    await pageHydrated(page);
    await start.click();
    await page
      .getByRole("button", { name: "Computer Science", exact: true })
      .click();
    await page.getByRole("button", { name: "Use this sample" }).click();
  }
  await expect(board).toBeVisible({ timeout: 30_000 });
  await settle(page);
}

/** A page loaded, its fonts and late parts in, the pointer off the bar. */
async function settle(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.mouse.move(5, 600);
  await page.waitForTimeout(1500);
  await frames(page);
}

/** How many schedules the strip holds: its tabs and those behind it. */
function schedulesHeld(page: Page) {
  return page.evaluate(() => {
    const nav = document.querySelector(
      '[data-slot="app-bar"] nav[aria-label="Schedules"]',
    );
    return nav?.querySelectorAll("[data-measure-tab]").length ?? 0;
  });
}

/** Opens a schedule by its tab, or from the overflow control's menu. */
async function openSchedule(page: Page, name: string) {
  await expect(async () => {
    const tab = strip(page).getByRole("button", { name, exact: true });
    if ((await tab.count()) > 0) await tab.click({ timeout: 2000 });
    else {
      if ((await page.getByRole("menu").count()) === 0)
        await strip(page)
          .getByRole("button", { name: /^\d+ more schedules?/ })
          .click({ timeout: 2000 });
      const item = page.getByRole("menuitemradio").filter({
        hasText: new RegExp(`^${name.replace(/[()]/g, "\\$&")}(,.*)?$`),
      });
      await expect(item).toHaveCount(1, { timeout: 2000 });
      await item.click({ timeout: 2000 });
    }
    const own = strip(page).getByRole("button", { name, exact: true });
    const pill = strip(page).getByRole("button", {
      name: new RegExp(
        `^\\d+ more schedules?, ${name.replace(/[()]/g, "\\$&")} open$`,
      ),
    });
    await expect(own.or(pill).first()).toHaveAttribute("aria-current", "true", {
      timeout: 2000,
    });
    await expect(page.getByRole("menu")).toHaveCount(0, { timeout: 2000 });
  }).toPass({ timeout: 20_000 });
}

/**
 * What the bar draws (for b): each part that folds, as shown or not, and
 * how many schedule tabs show.
 */
function drawn(page: Page) {
  return page.evaluate(() => {
    const header = document.querySelector('[data-slot="app-bar"]');
    const seen = (el: Element | null | undefined) =>
      el instanceof Element &&
      el.checkVisibility({ visibilityProperty: true }) &&
      el.getBoundingClientRect().width > 2;
    const any = (selector: string, test?: (el: Element) => boolean) =>
      [...(header?.querySelectorAll(selector) ?? [])].some(
        (el) => seen(el) && (!test || test(el)),
      );
    const words = (el: Element) => (el.textContent ?? "").trim();
    const shown: Record<string, boolean> = {
      wordmark: any(".wordmark"),
      products: any("nav[aria-label=Products]"),
      feedback: any("[data-feedback-word]"),
      count: any("[data-problems-slot] button span", (s) =>
        /problem|note|warning/.test(words(s)),
      ),
      quiet: any("[data-problems-slot] button span", (s) =>
        /^No problems$/.test(words(s)),
      ),
      chip: any("[data-testid=early-access]"),
      credits: any(
        "span, div",
        (s) => s.children.length === 0 && /^\d+ credits?$/.test(words(s)),
      ),
      signIn: any("a span, button span", (s) => words(s) === "Sign in"),
      termLong: any(
        "[data-term-slot] span, [data-term-name] span",
        (s) => s.children.length === 0 && /\b20\d\d$/.test(words(s)),
      ),
      next: any("[data-term-tag]"),
      undo: any("button[aria-label=Undo]"),
      redo: any("button[aria-label=Redo]"),
    };
    return {
      shown,
      tabs: [
        ...(header?.querySelectorAll(
          'nav[aria-label="Schedules"] li[data-plan-id]',
        ) ?? []),
      ].filter(seen).length,
    };
  });
}

type Drawn = Awaited<ReturnType<typeof drawn>>;

/** (b): every place a wider window shows less than a narrower one. */
function lessWhenWider(states: readonly { width: number; at: Drawn }[]) {
  const faults = new Map<string, string>();
  for (const [i, narrow] of states.entries())
    for (const wide of states.slice(i + 1)) {
      for (const [part, on] of Object.entries(narrow.at.shown))
        if (on && !wide.at.shown[part]) {
          const key = `${part} folds`;
          if (!faults.has(key))
            faults.set(key, `${narrow.width} → ${wide.width}px: ${key}`);
        }
      if (wide.at.tabs < narrow.at.tabs && !faults.has("tabs"))
        faults.set(
          "tabs",
          `${narrow.width} → ${wide.width}px: ${narrow.at.tabs} → ${wide.at.tabs} tabs`,
        );
    }
  return [...faults.values()];
}

/**
 * (a): each folded part, unfolded alone, and the next schedule's tab: where
 * it would show with 8px to spare, what it is and the room left.
 */
function fitsFolded(page: Page) {
  return page.evaluate(() => {
    const root = document.documentElement;
    const header = document.querySelector<HTMLElement>('[data-slot="app-bar"]');
    if (!header) return ["no bar"];
    const nav = header.querySelector<HTMLElement>(
      'nav[aria-label="Schedules"]',
    );
    const crowd = root.getAttribute("data-bar-crowd") ?? "";
    const term = root.getAttribute("data-bar-term") ?? "";
    const width = (el: Element | null | undefined) =>
      el instanceof Element && el.checkVisibility()
        ? el.getBoundingClientRect().width
        : 0;
    const GAP = 4;
    // The strip's need, its pill held at the widest it can say.
    const stripNeed = (extraTab: boolean) => {
      if (!nav) return 0;
      const ids = [...nav.querySelectorAll("[data-measure-tab]")].map(
        (el) => el.getAttribute("data-measure-tab") ?? "",
      );
      const shown = [
        ...nav.querySelectorAll<HTMLElement>("li[data-plan-id]"),
      ].filter((el) => el.checkVisibility());
      const k = shown.length + (extraTab ? 1 : 0);
      const tabW = ids
        .slice(0, k)
        .map((id) =>
          Math.ceil(
            width(nav.querySelector(`[data-measure-tab="${CSS.escape(id)}"]`)) -
              0.01,
          ),
        );
      const behind = ids.slice(k);
      const plus = width(nav.querySelector("[data-measure-plus]"));
      const more = width(nav.querySelector("[data-measure-more]"));
      const held =
        behind.length === 0
          ? 0
          : Math.max(
              more,
              ...behind.map(
                (id) =>
                  width(
                    nav.querySelector(
                      `[data-measure-pill="${CSS.escape(id)}"]`,
                    ),
                  ) + (behind.length > 1 ? GAP + plus : 0),
              ),
            );
      // New schedule, and the open schedule's … where it's drawn (where
      // every tab shows, at least).
      const ellipsis = [...nav.querySelectorAll("[data-schedule-menu]")].some(
        (el) => el.checkVisibility(),
      );
      const icons = behind.length === 0 || ellipsis ? 2 : 1;
      const items = k + icons + (behind.length > 0 ? 1 : 0);
      return (
        tabW.reduce((s, w) => s + w, 0) + icons * 28 + held + GAP * (items - 1)
      );
    };
    // The bar's empty room: the strip's where it has one, else the bar's
    // own, every part whole.
    const free = (extraTab = false) => {
      if (nav?.checkVisibility()) return nav.clientWidth - stripNeed(extraTab);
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
    const set = (name: string, value: string) => {
      if (value === "") root.removeAttribute(name);
      else root.setAttribute(name, value);
    };
    const faults: string[] = [];
    const before = free();
    const tokens = crowd.split(" ").filter(Boolean);
    for (const token of tokens) {
      set("data-bar-crowd", tokens.filter((t) => t !== token).join(" "));
      const left = free();
      // A part that takes no room here isn't this bar's.
      if (before - left > 0.5 && left >= 8)
        faults.push(
          `part ${token} (${(before - left).toFixed(0)}px) fits in ${before.toFixed(0)}px`,
        );
    }
    set("data-bar-crowd", crowd);
    // The term: its tag back first, then its long form.
    if (term !== "") {
      set("data-bar-term", term === "1" ? "" : "1");
      const left = free();
      if (before - left > 0.5 && left >= 8)
        faults.push(
          `the term's ${term === "1" ? "long form" : "tag"} (${(before - left).toFixed(0)}px) fits in ${before.toFixed(0)}px`,
        );
      set("data-bar-term", term);
    }
    // The next schedule's tab, where some are behind the overflow.
    if (nav?.checkVisibility()) {
      const all = nav.querySelectorAll("[data-measure-tab]").length;
      const shown = [...nav.querySelectorAll("li[data-plan-id]")].filter((el) =>
        el.checkVisibility(),
      ).length;
      if (shown < all && free(true) >= 8)
        faults.push(
          `tab ${shown + 1} fits: ${free(true).toFixed(0)}px left with it`,
        );
    }
    return faults;
  });
}

/** Sweeps the widths: (b) everywhere, (a) from 1024px. */
async function sweep(page: Page) {
  const states: { width: number; at: Drawn }[] = [];
  const fits: string[] = [];
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await frames(page);
    states.push({ width, at: await drawn(page) });
    if (width >= 1024)
      for (const fault of await fitsFolded(page))
        fits.push(`${width}: ${fault}`);
  }
  return { less: lessWhenWider(states), fits };
}

/**
 * (c): every control's left edge in the bar, and the problem count's
 * slot's (its count sits at the slot's end, as wide as it says, L6).
 */
function controls(page: Page) {
  return bar(page).evaluate((header) =>
    [...header.querySelectorAll<HTMLElement>("a, button, [data-problems-slot]")]
      .filter(
        (el) =>
          el.checkVisibility() &&
          el.getBoundingClientRect().width > 0 &&
          !el.closest("[data-measure-tab], [aria-hidden=true]") &&
          // The count is its slot's, at the slot's end (L6): the slot
          // holds still, by its own box.
          !(el.matches("button") && el.closest("[data-problems-slot]")),
      )
      .map((el) => {
        const r = el.getBoundingClientRect();
        const label = el.getAttribute("aria-label") ?? el.textContent ?? "";
        // The open schedule's own controls say its name: by place alone.
        return `${Math.round(r.left)}:${el.tagName}${/more schedules?/.test(label) ? "(more)" : ""}`;
      }),
  );
}

/** (c) at a few widths: each schedule opened in turn moves nothing. */
async function switches(page: Page, names: readonly string[]) {
  const faults: string[] = [];
  for (const width of [1024, 1280, 1440, 1680]) {
    await page.setViewportSize({ width, height: 900 });
    await openSchedule(page, names[0] ?? "");
    await page.mouse.move(5, 600);
    await page.waitForTimeout(200);
    const first = await controls(page);
    for (const name of names.slice(1)) {
      await openSchedule(page, name);
      await page.mouse.move(5, 600);
      await page.waitForTimeout(200);
      const now = await controls(page);
      if (now.join() !== first.join())
        faults.push(
          `${width}px, ${name}: ${now.filter((c) => !first.includes(c)).join(" ")}`,
        );
    }
    await openSchedule(page, names[0] ?? "");
  }
  return faults;
}

test.describe("the bar folds only what doesn't fit, never less when wider", () => {
  test.skip(({ isMobile }) => isMobile, "the sweep sets its own widths");

  test("signed in, ten schedules, Plan A open", {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(600_000);
    await tenSchedules(page);
    const { less, fits } = await sweep(page);
    expect.soft(less, "(b)").toEqual([]);
    expect.soft(fits, "(a)").toEqual([]);
    expect(await switches(page, TEN), "(c)").toEqual([]);
  });

  test("signed out, two schedules", {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(300_000);
    await twoSchedules(page);
    const { less, fits } = await sweep(page);
    expect.soft(less, "(b)").toEqual([]);
    expect.soft(fits, "(a)").toEqual([]);
    expect(
      await switches(page, ["Schedule A", "Copy of Schedule A"]),
      "(c)",
    ).toEqual([]);
  });

  test("signed out, one schedule", {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(300_000);
    await oneSchedule(page);
    const { less, fits } = await sweep(page);
    expect.soft(less, "(b)").toEqual([]);
    expect(fits, "(a)").toEqual([]);
  });

  test("Plan, signed out and in", {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(300_000);
    await planPage(page);
    const out = await sweep(page);
    expect.soft(out.less, "(b) signed out").toEqual([]);
    expect.soft(out.fits, "(a) signed out").toEqual([]);
    await signInNewUser(page, "/plan");
    await planPage(page);
    const signedIn = await sweep(page);
    expect.soft(signedIn.less, "(b) signed in").toEqual([]);
    expect(signedIn.fits, "(a) signed in").toEqual([]);
  });

  test("every other page, signed out and in", {
    tag: "@critical",
  }, async ({ page }) => {
    test.setTimeout(600_000);
    const faults: string[] = [];
    const visit = async (path: string, who: string) => {
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(path);
      await expect(bar(page)).toBeVisible({ timeout: LOAD });
      await settle(page);
      const { less, fits } = await sweep(page);
      for (const f of less) faults.push(`${path} ${who} (b): ${f}`);
      for (const f of fits) faults.push(`${path} ${who} (a): ${f}`);
    };
    for (const path of ["/home", "/todo", "/settings", "/reviews"])
      await visit(path, "out");
    await signInNewUser(page, "/home");
    for (const path of ["/home", "/todo", "/chat", "/settings"])
      await visit(path, "in");
    expect(faults).toEqual([]);
  });
});

test("the scheduler's bar decides the same folds whatever width it's decided at", {
  tag: "@critical",
}, async ({ browser }) => {
  // Review round 20: the strip's room stopped at 0 where the bar
  // overflowed, so a part that overflowed it read as costing only the room
  // it took from the strip. The demo's bar, decided at 1024px, kept its
  // product tabs from 1299px; decided at 1440, from 1706; a first visit at
  // 1440 drew the one and then folded to the other.
  test.skip(test.info().project.name === "mobile", "a desktop's bar");
  test.setTimeout(120_000);
  const kept: Record<string, unknown> = {};
  for (const width of [1024, 1440, 1920]) {
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      viewport: { width, height: 900 },
    });
    try {
      const page = await context.newPage();
      await page.goto("/schedule?demo=1");
      await expect(strip(page).locator("li").first()).toBeVisible({
        timeout: LOAD,
      });
      await settle(page);
      kept[`${width}px`] = await page.evaluate(
        () =>
          JSON.parse(localStorage.getItem("terpsicle:frame") ?? "{}").bar?.[
            "demo:x"
          ],
      );
    } finally {
      await context.close();
    }
  }
  expect(kept["1024px"], "decided at 1024px and at 1440").toEqual(
    kept["1440px"],
  );
  expect(kept["1920px"], "decided at 1920px and at 1440").toEqual(
    kept["1440px"],
  );
});
