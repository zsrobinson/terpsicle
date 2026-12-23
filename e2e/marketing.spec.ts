import { expect, type Page, test } from "@playwright/test";
import { MeetingKindSchema } from "../src/core/schema";
import { meetingKindWords } from "../src/features/course-details/words";
import { scan } from "./axe";
import { settledOnSchedule } from "./schedule-calendar";

// The marketing page at `/` (src/features/marketing): the hero over the
// plain week, the screen that stays while the steps scroll past and what
// each step puts on it, the demos from the keyboard, what search engines
// and link previews read, robots and the sitemap, and axe in both themes.
// Routing for returning visitors is in landing.spec.ts.

const HEADLINE = "Free planning tools for UMD students";
const TITLE =
  "Terpsicle: the UMD class scheduler, with reviews, chats and more";
const PRODUCTS = ["Schedule", "Reviews", "Chat", "Plan", "Todo"];

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Waits until the page has hydrated: the demos answer from then on. */
async function ready(page: Page): Promise<void> {
  await expect(page.locator('[data-marketing="ready"]')).toBeAttached({
    timeout: 20_000,
  });
}

/** The screen's stage, from its data attribute. */
const stageOf = (page: Page) => page.locator(".mk-screen");

/** Scrolls step `n`'s words to where the page stages them. */
async function scrollToStep(page: Page, n: number): Promise<void> {
  await page.evaluate((n) => {
    const el = document.querySelector(`[data-step="${n}"]`);
    if (!el) throw new Error(`No step ${n}`);
    const r = el.getBoundingClientRect();
    const wide = window.innerWidth >= 1024;
    window.scrollTo({
      top: wide
        ? window.scrollY + r.top + r.height / 2 - window.innerHeight / 2
        : window.scrollY + r.top - window.innerHeight * 0.55 + 20,
      behavior: "instant",
    });
  }, n);
}

/** Puts every card and color at the end of its move, where it rests. */
async function settle(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const a of document.getAnimations())
      if (a.effect?.getComputedTiming().endTime !== Number.POSITIVE_INFINITY)
        a.finish();
  });
}

for (const [width, height] of [
  [390, 664],
  [360, 640],
] as const) {
  test(`the sticky demo follows the words below it both ways at ${width}px`, {
    tag: "@phone",
  }, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/?stay");
    await ready(page);
    const stage = stageOf(page);
    for (const n of [1, 2, 3, 4, 5, 4, 3, 2, 1]) {
      // Put the heading a little above the middle of the visible words,
      // leaving the previous step completely under the sample.
      await page
        .locator(`[data-step="${n}"] [data-step-words]`)
        .evaluate((words) => {
          const title = words.querySelector("h2");
          const demo = document.querySelector(".mk-screen");
          if (!demo || !title) throw new Error("Missing sticky screen");
          const middle =
            (innerHeight + demo.getBoundingClientRect().height) / 2;
          window.scrollBy({
            top:
              words.getBoundingClientRect().top -
              middle +
              title.getBoundingClientRect().height,
            behavior: "instant",
          });
        });
      await expect(stage).toHaveAttribute("data-stage", String(n));
    }
  });

  test(`a "View …" link under the sticky demo is always the demo's at ${width}px`, {
    tag: "@phone",
  }, async ({ page }) => {
    // No fade to wait out: what's laid out is what's checked.
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await page.goto("/?stay");
    await ready(page);
    // Every link a reader can see below the demo: its step, and whether the
    // demo's edge cuts it.
    const strays = () =>
      page.evaluate(() => {
        const demo = document.querySelector(".mk-screen");
        const story = document.querySelector<HTMLElement>("[data-stage]");
        if (!demo || !story) throw new Error("Missing sticky screen");
        const edge = demo.getBoundingClientRect().bottom;
        const stage = story.dataset.stage;
        return [
          ...document.querySelectorAll<HTMLElement>("[data-step]"),
        ].flatMap((step) => {
          const words = step.querySelector("[data-step-words]");
          const link = words?.querySelector("a");
          if (!words || !link) return [];
          if (Number(getComputedStyle(words).opacity) < 0.05) return [];
          const r = link.getBoundingClientRect();
          if (r.bottom <= edge || r.top >= innerHeight) return [];
          if (step.dataset.step !== stage)
            return [`step ${step.dataset.step}'s link under stage ${stage}`];
          return r.top < edge ? [`step ${stage}'s link cut by the demo`] : [];
        });
      });
    const top = await page
      .locator('[data-step="1"]')
      .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const bottom = await page
      .locator('[data-step="5"]')
      .evaluate((el) => el.getBoundingClientRect().bottom + window.scrollY);
    const stops: number[] = [];
    for (let y = top - height; y <= bottom; y += 60) stops.push(y);
    for (const y of [...stops, ...stops.toReversed()]) {
      await page.evaluate(
        (at) => window.scrollTo({ top: at, behavior: "instant" }),
        y,
      );
      await expect.poll(strays, { message: `scrolled to ${y}` }).toEqual([]);
    }
  });
}

test("a step the demo has left takes no tap and no focus until it's back", {
  tag: "@phone",
}, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/?stay");
  await ready(page);
  // Where a faded step's link still lies in view below the demo: the
  // place a thumb resting on blank space would land.
  const ghost = () =>
    page.evaluate(() => {
      const demo = document.querySelector(".mk-screen");
      if (!demo) throw new Error("Missing sticky screen");
      const edge = demo.getBoundingClientRect().bottom;
      for (const link of document.querySelectorAll<HTMLElement>(
        "[data-past] [data-step-words] a",
      )) {
        const r = link.getBoundingClientRect();
        if (r.top >= edge && r.bottom <= innerHeight)
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }
      return null;
    });
  const top = await page
    .locator('[data-step="2"]')
    .evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
  let at: { x: number; y: number } | null = null;
  for (let y = top; y < top + 2000 && !at; y += 40) {
    // The story measures a frame after the scroll and draws after that:
    // read sooner, this looks at the stop before, and can pass the one
    // short stretch where a faded link is in view.
    await page.evaluate(async (to) => {
      window.scrollTo({ top: to, behavior: "instant" });
      for (let i = 0; i < 4; i += 1)
        await new Promise((done) => requestAnimationFrame(done));
    }, y);
    at = await ghost();
  }
  if (!at) throw new Error("No faded link in view below the demo");
  // What a tap there lands on: never the link it can't be seen to be.
  expect(
    await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest("a") != null,
      at,
    ),
  ).toBe(false);
  await page.mouse.click(at.x, at.y);
  await page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(done)),
      ),
  );
  expect(new URL(page.url()).pathname).toBe("/");
  // From the step on screen, Shift+Tab never lands in one it has left.
  const stage = await stageOf(page).getAttribute("data-stage");
  await page.locator(`[data-step="${stage}"] [data-step-words] a`).focus();
  for (let i = 0; i < 4; i += 1) {
    await page.keyboard.press("Shift+Tab");
    expect(
      await page.evaluate(
        () => document.activeElement?.closest("[data-past]") !== null,
      ),
    ).toBe(false);
  }
  // Back above it, the step is live again (once the focus's hold on the
  // stage is over, the next scroll moves it).
  await expect(async () => {
    await page.evaluate(() =>
      window.scrollBy({ top: -1, behavior: "instant" }),
    );
    await scrollToStep(page, 1);
    await expect(stageOf(page)).toHaveAttribute("data-stage", "1", {
      timeout: 500,
    });
  }).toPass();
  await expect(
    page.locator('[data-step="1"] [data-step-words] a'),
  ).toBeVisible();
});

test("a finger taps the rating for its math, and the step says to tap it", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  await page.goto("/?stay");
  await ready(page);
  await scrollToStep(page, 2);
  await expect(stageOf(page)).toHaveAttribute("data-stage", "2");
  await expect(
    page
      .locator('[data-step="2"]')
      .getByText(
        isMobile
          ? "Try it: tap the 4.4 to see where it comes from."
          : "Try it: hover the 4.4 to see where it comes from.",
      ),
  ).toBeVisible();
  const rating = page.getByRole("button", {
    name: "Rated 4.4 from 72 reviews",
  });
  const math = page.getByRole("tooltip").filter({ hasText: "from 72 reviews" });
  // Where it is, without scrolling to it: a scroll would move the stage.
  await expect(page.locator('[data-piece="reviews"]')).toHaveAttribute(
    "data-current",
    "",
  );
  const box = await rating.boundingBox();
  if (!box) throw new Error("No rating on the screen");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  if (isMobile) {
    await page.touchscreen.tap(x, y);
    await expect(math).toBeVisible();
    await page.touchscreen.tap(x, y);
    await expect(math).toBeHidden();
  } else {
    await page.mouse.move(x, y);
    await expect(math).toBeVisible();
  }
});

test("the hero shows the plain week, and each step puts its product on it as it scrolls by", async ({
  page,
}) => {
  await page.goto("/?stay");
  await expect(
    page.getByRole("heading", { level: 1, name: HEADLINE }),
  ).toBeVisible();
  // Above the fold: the week, and nothing on it yet.
  const week = page.locator("[data-week]");
  await expect(week).toBeInViewport();
  await expect(week).toHaveAttribute(
    "aria-label",
    /^Schedule A's week: CMSC351/,
  );
  await expect(stageOf(page)).toHaveAttribute("data-stage", "0");
  await ready(page);

  const steps = page.getByRole("navigation", { name: "Steps" });
  await expect(steps.getByRole("button")).toHaveText(PRODUCTS);
  const pieces = ["problems", "reviews", "chat", "plan", "todo"];
  for (let n = 1; n <= 5; n++) {
    await scrollToStep(page, n);
    await expect(stageOf(page)).toHaveAttribute("data-stage", String(n));
    await expect(
      steps.getByRole("button", { name: PRODUCTS[n - 1] }),
    ).toHaveAttribute("aria-pressed", "true");
    // The screen stays in view while the words scroll.
    await expect(week).toBeInViewport({ ratio: 0.3 });
    await expect(
      page.locator(`[data-piece="${pieces[n - 1]}"]`),
    ).toHaveAttribute("data-on", "");
  }
  // Back up: the pieces leave again.
  await scrollToStep(page, 2);
  await expect(stageOf(page)).toHaveAttribute("data-stage", "2");
  await expect(page.locator('[data-piece="todo"]')).not.toHaveAttribute(
    "data-on",
  );
  // Every link goes where it says.
  await expect(
    page.getByRole("link", { name: "View todos" }).first(),
  ).toHaveAttribute("href", "/todo");
  await expect(
    page.getByRole("link", { name: "View four-year plan" }).first(),
  ).toHaveAttribute("href", "/plan");
});

// A step's product loads its code while the page is idle, so its link opens at
// once. What its page would read is only for someone who reaches for the link:
// Reviews reads PlanetTerp's index as it opens (marketing/app-link.tsx).
test("scrolling past Reviews loads its code and none of its data", async ({
  page,
}) => {
  const code: string[] = [];
  const loaders: string[] = [];
  page.on("requestfinished", (request) => {
    const { pathname, search } = new URL(request.url());
    // The dev server names a route's code by its path, a build by its file.
    const name =
      /^\/assets\/(.+)-[\w-]{8}\.js$/.exec(pathname)?.[1] ??
      (/component/.test(search)
        ? /\/src\/routes\/(?:.+\/)?([^/]+)\.tsx$/.exec(pathname)?.[1]
        : undefined);
    if (name) code.push(name);
  });
  // A route's loader is a file of its own, by the same name in a build: only
  // what's in it says which it is.
  page.on("response", async (response) => {
    const { pathname } = new URL(response.url());
    if (!/^\/assets\/.+\.js$/.test(pathname)) return;
    const text = await response.text().catch(() => "");
    if (/export\s*\{[^}]*\bas loader\b/.test(text)) loaders.push(pathname);
  });
  const codeOf = (route: string) =>
    expect
      .poll(() => code.filter((name) => name === route).length, {
        timeout: 20_000,
      })
      .toBeGreaterThan(0);
  /** What Reviews reads, and the code that would read it. */
  const read: string[] = [];
  await page.goto("/?stay");
  await ready(page);
  await page.waitForLoadState("networkidle");
  page.on("request", (request) => {
    const { pathname, search } = new URL(request.url());
    if (/^\/(data|api)\//.test(pathname) || /tsr-split=loader/.test(search))
      read.push(pathname + search);
  });
  await scrollToStep(page, 2);
  await expect(stageOf(page)).toHaveAttribute("data-stage", "2");
  await codeOf("reviews.index");
  // On past it: the next step's code has come too, and still nothing's read.
  await scrollToStep(page, 4);
  await codeOf("plan");
  expect(read).toEqual([]);
  expect(loaders).toEqual([]);

  // Reached for, it reads what it opens with, and the router can open it.
  await scrollToStep(page, 2);
  const link = page.getByRole("link", { name: "View reviews" }).first();
  await link.focus();
  await expect(link).toHaveAttribute("data-app-link", "ready", {
    timeout: 20_000,
  });
  expect(read.length).toBeGreaterThan(0);
});

// No width scrolls sideways, and no piece ends past the window, at any
// stage: Chat's card (and 16px more while it slid in) hung past the window
// at 1024 and 1100px, scrollWidth 1040 and 1116 (review round 12).
test("the page never scrolls sideways, at any width", async ({
  page,
  isMobile,
}) => {
  const widths = isMobile ? [390] : [768, 1024, 1100, 1180, 1280, 1440];
  await page.setViewportSize({ width: widths[0] ?? 390, height: 900 });
  await page.goto("/?stay");
  await ready(page);
  for (const width of widths) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    for (const n of [0, 1, 2, 3, 4, 5]) {
      await scrollToStep(page, n);
      await expect(stageOf(page)).toHaveAttribute("data-stage", String(n));
      await settle(page);
      const look = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        width: window.innerWidth,
        pieces: [...document.querySelectorAll(".mk-piece")].map((el) =>
          Math.ceil(el.getBoundingClientRect().right),
        ),
      }));
      expect(look.scrollWidth, `${width}px, stage ${n}`).toBe(look.width);
      for (const right of look.pieces)
        expect(right, `${width}px, stage ${n}`).toBeLessThanOrEqual(look.width);
    }
  }
});

// The tight walk is the scheduler's badge on the class it goes to, never a
// pill across both classes, and the class's code keeps clear of it, as the
// scheduler's does (review round 14).
test("the demo's walk is a badge on its class, clear of the class's code, at every width", async ({
  page,
}) => {
  await page.goto("/?stay");
  await ready(page);
  for (const width of [390, 768, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    const badges = page.locator('[data-week] [data-walk="badge"]');
    await expect(badges).toHaveCount(3);
    const found = await badges.evaluateAll((els) =>
      els
        .filter((b) => b.getClientRects().length > 0)
        .map((b) => {
          const block = b.closest(".mk-block");
          const box = b.getBoundingClientRect();
          const outer = block?.getBoundingClientRect();
          // Every shown word of the block, clear of the badge: none of its
          // lines sits under it (review round 15).
          let clear = true;
          const under: string[] = [];
          const walk = document.createTreeWalker(
            block ?? document.body,
            NodeFilter.SHOW_TEXT,
          );
          for (let n = walk.nextNode(); n; n = walk.nextNode()) {
            if ((n.textContent ?? "").trim() === "") continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            for (const r of range.getClientRects()) {
              if (r.width === 0 || !outer || r.top >= outer.bottom) continue;
              const x =
                Math.min(r.right, box.right) - Math.max(r.left, box.left);
              const y =
                Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top);
              if (x > 0.5 && y > 0.5) {
                clear = false;
                under.push(
                  `${(n.textContent ?? "").trim()} ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)} vs ${Math.round(box.left)},${Math.round(box.top)}`,
                );
              }
            }
          }
          return {
            course: block?.getAttribute("data-course"),
            clear,
            under,
            // In the class's bottom right corner, 1px in, as the app's.
            corner:
              !!outer &&
              Math.abs(outer.right - 2 - box.right) <= 1.5 &&
              Math.abs(outer.bottom - 2 - box.bottom) <= 1.5,
            inside:
              !!outer &&
              box.left >= outer.left &&
              box.right <= outer.right &&
              box.top >= outer.top &&
              box.bottom <= outer.bottom,
          };
        }),
    );
    // A phone's line-tall blocks hold their code alone, as the scheduler's
    // too-small blocks keep their walks in Problems.
    expect(found.length, `${width}px`).toBe(width < 640 ? 0 : 3);
    for (const f of found)
      expect(f, `${width}px ${f.under.join("; ")}`).toMatchObject({
        course: "CMSC351",
        clear: true,
        corner: true,
        inside: true,
      });
  }
});

// Owner, review round 15: "'Dis': no cut words anywhere, demo or app. A
// block label shows whole words only." A class's kind is the app's whole
// word (the app's own list, so a new kind is covered): beside its code
// where both fit one line, else on its own line under the code where the
// block has one, else not at all. Never "Dis", "Disc" or any piece.
const KIND_WORDS = MeetingKindSchema.options.map(
  (k) => meetingKindWords(k).long,
);

test("the demo says a class's kind whole, beside its code or under it, or not at all", async ({
  page,
}) => {
  await page.goto("/?stay");
  await ready(page);
  const placed = new Set<string>();
  for (const width of [320, 390, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const blocks = await page.locator("[data-week] .mk-block").evaluateAll(
      (els, kinds) =>
        els
          .filter((e) => e.getClientRects().length > 0)
          .map((block) => {
            const words = (block as HTMLElement).innerText.split(/[^A-Za-z]+/);
            const pieces = words.filter(
              (w) =>
                w.length >= 2 &&
                !kinds.includes(w) &&
                kinds.some((k) => k.startsWith(w)),
            );
            const kind = [
              ...block.querySelectorAll<HTMLElement>("[data-kind]"),
            ].find((k) => k.getClientRects().length > 0);
            const inner =
              block.getBoundingClientRect().right -
              Number.parseFloat(getComputedStyle(block).paddingRight) +
              0.5;
            let at: string | null = null;
            let whole = true;
            if (kind) {
              const r = document.createRange();
              r.selectNodeContents(kind);
              const box = r.getBoundingClientRect();
              whole = box.right <= inner;
              const code = block
                .querySelector(".mk-code")
                ?.getBoundingClientRect();
              at = code && box.top >= code.bottom - 0.5 ? "below" : "beside";
            }
            return {
              course: (block as HTMLElement).dataset.course,
              pieces,
              kind: kind?.innerText.trim() ?? null,
              at,
              whole,
            };
          }),
      KIND_WORDS,
    );
    for (const b of blocks) {
      expect(b.pieces, `${width}px ${b.course}`).toEqual([]);
      if (b.kind === null) continue;
      expect(KIND_WORDS, `${width}px ${b.course}`).toContain(b.kind);
      expect(b.whole, `${width}px ${b.course} "${b.kind}"`).toBe(true);
      placed.add(b.at ?? "");
    }
  }
  // The demo's discussions are never wide enough to share the code's line
  // (68 to 88px): on the line under it from 1024px, where the blocks have
  // a second line; the code alone on a phone's one-line blocks.
  expect([...placed]).toEqual(["below"]);
});

test("the screen's bar is one line, its parts side by side, at every width", async ({
  page,
}) => {
  await page.goto("/?stay");
  await ready(page);
  for (const width of [640, 768, 1024, 1280, 1440, 1920]) {
    await page.setViewportSize({ width, height: 900 });
    // "16" over "credits" beside one-line neighbours at 1280, and the
    // tabs under the credits at 1024 (review round 10). The credits are
    // gone with the app's (review round 14); its parts still never wrap.
    const bar = await page.evaluate(() => {
      const box = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left, right: r.right, height: r.height };
      };
      const shown = (el: Element) => el.getClientRects().length > 0;
      const root = document.querySelector(".mk-bar");
      return {
        parts: [...(root?.children ?? [])].filter(shown).map(box),
        tabs: [...document.querySelectorAll(".mk-bar [data-plan-tab]")].map(
          box,
        ),
        heights: [...(root?.children ?? [])]
          .filter(shown)
          .map((el) => el.getBoundingClientRect().height),
        room: root?.clientHeight ?? 0,
      };
    });
    // Each part inside the bar's one line, none taller for words wrapped.
    for (const height of bar.heights)
      expect(height, `${width}px`).toBeLessThanOrEqual(bar.room);
    const lastTab = bar.tabs.at(-1);
    const end = bar.parts.at(-1);
    expect(lastTab && end && lastTab.right <= end.left, `${width}px`).toBe(
      true,
    );
    for (let i = 1; i < bar.parts.length; i++)
      expect(
        (bar.parts[i]?.left ?? 0) >= (bar.parts[i - 1]?.right ?? 0) - 0.5,
        `${width}px, part ${i}`,
      ).toBe(true);
  }
});

// Nothing in the demo is cut short: its blocks fit what they show (two
// classes side by side show their code, and their start time where it
// fits), and its cards' rows say their words whole. "9:30a…", "IRB 0…",
// "Organization of Programming La…" and "Tue 11:59…" were cut at 1024
// and 1280px (review round 11); "9:30a…" stayed at 1280, a fraction of a
// pixel over, and "CMSC330" ran into the block's padding (review round 12).
for (const width of [1024, 1100, 1280, 1440])
  test(`no words in the demo are cut short at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop's demo");
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/?stay");
    await ready(page);
    for (const n of [0, 5]) {
      await scrollToStep(page, n);
      await expect(stageOf(page)).toHaveAttribute("data-stage", String(n));
      await page.waitForTimeout(600);
      const cut = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".mk-screen *")]
          .filter(
            (e) =>
              e instanceof HTMLElement &&
              e.getClientRects().length > 0 &&
              getComputedStyle(e).display !== "inline" &&
              getComputedStyle(e).overflowX !== "visible" &&
              e.innerText.trim() !== "" &&
              e.scrollWidth > e.clientWidth + 1,
          )
          .map((e) => e.innerText.slice(0, 40)),
      );
      expect(cut, `stage ${n}`).toEqual([]);
      // Every word on a block sits inside its padding, as the scheduler's
      // blocks keep theirs (6px a side, 4 in a narrow lane): measured by the words'
      // own box, which a fraction of a pixel over still shows, where the
      // box's whole-pixel scrollWidth doesn't.
      const crowded = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".mk-block")].flatMap(
          (block) => {
            const box = block.getBoundingClientRect();
            const style = getComputedStyle(block);
            const left =
              box.left +
              Number.parseFloat(style.borderLeftWidth) +
              Number.parseFloat(style.paddingLeft);
            const right =
              box.right -
              Number.parseFloat(style.borderRightWidth) -
              Number.parseFloat(style.paddingRight);
            const bottom =
              box.bottom - Number.parseFloat(style.borderBottomWidth);
            const out: string[] = [];
            const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
            for (let node = walk.nextNode(); node; node = walk.nextNode()) {
              const words = node.textContent?.trim() ?? "";
              const range = document.createRange();
              range.selectNodeContents(node);
              if (words === "" || range.getClientRects().length === 0) continue;
              const r = range.getBoundingClientRect();
              if (
                Number.parseFloat(style.paddingLeft) <
                  (block.dataset.lanes === "2" ? 4 : 6) ||
                r.left < left - 0.01 ||
                r.right > right + 0.01 ||
                r.bottom > bottom + 0.01
              )
                out.push(
                  `${block.dataset.course} "${words}": ${(right - r.right).toFixed(1)}px to the padding`,
                );
            }
            return out;
          },
        ),
      );
      expect(crowded, `stage ${n}`).toEqual([]);
      // Every time a block shows is said whole, as the app says it, with
      // its am or pm ("9:30am", "10–10:50am"), or isn't shown: never
      // "9:30" beside "10–10:50am" (review round 13).
      const times = await page.evaluate(() =>
        [...document.querySelectorAll<HTMLElement>(".mk-block .tnum")]
          .filter((e) => e.getClientRects().length > 0)
          .map((e) => e.innerText.trim()),
      );
      for (const time of times)
        expect(time, `stage ${n}`).toMatch(
          /^\d{1,2}(:\d\d)?([ap]m)?(–\d{1,2}(:\d\d)?)?[ap]m$/,
        );
    }
    // Plan's card ends above Todo's, so neither covers the other's words.
    const plan = await page.locator(".mk-piece-plan").boundingBox();
    const todo = await page.locator(".mk-piece-todo").boundingBox();
    expect((plan?.y ?? 0) + (plan?.height ?? 0)).toBeLessThanOrEqual(
      todo?.y ?? 0,
    );
  });

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("the demos work from the keyboard, with nothing animating", async ({
    page,
    isMobile,
  }) => {
    await page.goto("/?stay");
    await ready(page);
    const steps = page.getByRole("navigation", { name: "Steps" });

    // Schedule: the Problems tab. The walking conflict first.
    await steps.getByRole("button", { name: "Schedule" }).focus();
    await page.keyboard.press("Enter");
    const walk = page.getByRole("button", { name: "Switch STAT400 to 0201" });
    await walk.focus();
    await page.keyboard.press("Enter");
    await expect(walk).toHaveCount(0);
    await expect(page.locator('[data-week] [data-walk="badge"]')).toHaveCount(
      0,
    );
    await expect(
      page.getByRole("button", { name: "Schedule A has 2 problems" }),
    ).toBeVisible();
    await expect(page.getByText("Switched STAT400 to 0201")).toBeVisible();
    // Undo puts it back.
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(
      page.getByRole("button", { name: "Schedule A has 3 problems" }),
    ).toBeVisible();
    await expect(page.locator('[data-week] [data-walk="badge"]')).toHaveCount(
      3,
    );

    // The seat watch.
    const watch = page.getByRole("button", {
      name: "Watch CMSC351 0301 for a seat",
    });
    await watch.focus();
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("button", { name: "Watching CMSC351 0301" }),
    ).toHaveAttribute("aria-pressed", "true");

    // Chat: send a message.
    await steps.getByRole("button", { name: "Chat" }).click();
    const box = page.getByRole("textbox", { name: "Message CMSC351 0301" });
    await box.fill("Room?");
    await box.press("Enter");
    const log = page.getByRole("list", { name: "Messages in CMSC351 0301" });
    await expect(log.getByText("Room?")).toBeVisible();
    await expect(log.getByText("Sounds good, see you there.")).toBeVisible();

    // Todo: check one off.
    await steps.getByRole("button", { name: "Todo" }).click();
    const hw = page.getByRole("checkbox", { name: "Done: Homework 4" });
    await hw.focus();
    await page.keyboard.press("Space");
    await expect(hw).toBeChecked();

    // Start over puts the sample back (over the screen on a desktop; a
    // phone's screen has no room for it, and Undo is there).
    const schedule = steps.getByRole("button", { name: "Schedule" });
    await schedule.focus();
    await page.keyboard.press("Enter");
    if (!isMobile) {
      // Tab gets there from the step, past the screen's own controls, and
      // Enter works with the last change's toast still up.
      const startOver = page.getByRole("button", { name: "Start over" });
      const focused = () =>
        startOver.evaluate((button) => button === document.activeElement);
      for (let tabs = 0; tabs < 20 && !(await focused()); tabs++)
        await page.keyboard.press("Tab");
      await expect(startOver).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("button", { name: "Watch CMSC351 0301 for a seat" }),
      ).toBeVisible();
    }

    expect(
      await page.evaluate(
        () =>
          document.getAnimations().filter((a) => a.playState === "running")
            .length,
      ),
    ).toBe(0);
  });
});

test("Start over takes a click with a toast still up, on a short laptop", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone's screen has no room for Start over");
  // Under the screen, the toast's Undo covered it at this size.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto("/?stay");
  await ready(page);
  await page
    .getByRole("navigation", { name: "Steps" })
    .getByRole("button", { name: "Schedule" })
    .click();
  await page.getByRole("button", { name: "Switch STAT400 to 0201" }).click();
  await expect(page.getByText("Switched STAT400 to 0201")).toBeVisible();
  // Sooner than the toast goes: waiting it out would hide it in the way.
  await page
    .getByRole("button", { name: "Start over" })
    .click({ timeout: 2_000 });
  await expect(
    page.getByRole("button", { name: "Schedule A has 3 problems" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Start over" })).toHaveCount(0);
});

test("View schedule goes to the scheduler; sign-in is a plain link", async ({
  page,
}) => {
  await page.goto("/?stay");
  await ready(page);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Sign in with UMD" }),
  ).toHaveAttribute("href", "/signin");
  // One filled action, the hero's; the closing one says it again in outline.
  const views = page.getByRole("main").getByRole("link", {
    name: "View schedule",
  });
  await expect(views.first()).toHaveAttribute("data-variant", "default");
  await expect(views.last()).toHaveAttribute("data-variant", "outline");
  await expect(
    page
      .getByRole("main")
      .locator('[data-slot="button"][data-variant="default"]'),
  ).toHaveCount(1);
  await views.first().click();
  await settledOnSchedule(page);
  await expect(
    page.getByRole("region", { name: "Week calendar" }),
  ).toBeVisible();
});

test("what search engines and link previews read", async ({
  page,
  request,
}) => {
  // React escapes apostrophes in text; read them back.
  const html = (await (await request.get("/?stay")).text()).replace(
    /&#x27;/g,
    "'",
  );
  // Server-rendered: the headline, every step's words and the week.
  expect(html).toContain(HEADLINE);
  for (const id of ["schedule", "reviews", "chat", "plan", "todo"])
    expect(html).toContain(`id="${id}"`);
  expect(html).toContain(
    "Build next semester's week from every section on Testudo",
  );
  expect(html).toContain("Schedule A's week: CMSC351 0301");
  expect(html.match(/<h1\b/g)).toHaveLength(1);
  // The contact address never appears whole.
  expect(html).not.toContain(["admin", "terpsicle.com"].join("@"));

  await page.goto("/?stay");
  await expect(page).toHaveTitle(TITLE);
  const meta = (selector: string) =>
    page.locator(`head ${selector}`).getAttribute("content");
  expect(await meta('meta[name="description"]')).toMatch(/UMD class schedule/);
  await expect(page.locator('head link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://terpsicle.com/",
  );
  expect(await meta('meta[property="og:title"]')).toBe(TITLE);
  expect(await meta('meta[property="og:image"]')).toBe(
    "https://terpsicle.com/og.png",
  );
  expect(await meta('meta[property="og:image:width"]')).toBe("1200");
  expect(await meta('meta[name="twitter:card"]')).toBe("summary_large_image");
  const ld = JSON.parse(
    (await page
      .locator('head script[type="application/ld+json"]')
      .textContent()) ?? "{}",
  ) as { "@graph": { "@type": string; url: string }[] };
  expect(ld["@graph"].map((n) => n["@type"])).toEqual([
    "WebSite",
    "Organization",
    "WebApplication",
  ]);
  // The headline's font and the week's mono face are preloaded.
  const preloads = await page
    .locator('head link[rel="preload"][as="font"]')
    .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
  expect(preloads.some((h) => /geist-latin-wght/.test(h))).toBe(true);
  expect(preloads.some((h) => /geist-mono-latin-wght/.test(h))).toBe(true);
  const og = await request.get("/og.png");
  expect(og.status()).toBe(200);
  expect(og.headers()["content-type"]).toContain("image/png");
});

test("robots.txt and the sitemap", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.headers()["content-type"]).toContain("text/plain");
  // Not production: nothing here should be indexed.
  expect(await robots.text()).toBe("User-agent: *\nDisallow: /\n");
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.headers()["content-type"]).toContain("application/xml");
  const xml = await sitemap.text();
  for (const path of ["/", "/schedule", "/reviews", "/privacy"])
    expect(xml).toContain(`<loc>https://terpsicle.com${path}</loc>`);
});

for (const theme of ["light", "dark"] as const) {
  test(`is accessible in ${theme}, at every stage`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/?stay");
    await expect(
      page.getByRole("heading", { level: 1, name: HEADLINE }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveClass(
      theme === "dark" ? /dark/ : /^$/,
    );
    await ready(page);
    await scan(page, `marketing, ${theme}`);
    // Each step's tint and each piece, as they land.
    for (const n of [1, 3, 5]) {
      await scrollToStep(page, n);
      await expect(stageOf(page)).toHaveAttribute("data-stage", String(n));
      await scan(page, `marketing step ${n}, ${theme}`);
    }
  });
}
