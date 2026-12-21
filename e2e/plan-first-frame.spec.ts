import { expect, type Locator, type Page, test } from "@playwright/test";
import { QUERY_CACHE_DB_NAME } from "../src/core/schema/query-cache";
import { encodeFourYearShare } from "../src/core/share/four-year-share";
import { aFourYear, aFourYearEntry } from "../src/fixtures/builders";
import { signInContext } from "./test-user";

/**
 * A page's first load: a cold dev server in CI is slower than 5s. Plan's
 * figures wait longest: their courses are the mock data, a few hundred
 * modules it asks for once the page has drawn.
 */
const LOAD = { timeout: 20_000 };

// Plan's Progress draws its credits and GenEd rows where they'll stay, from
// the first frame (docs/RULES.md §1): a figure or a state that
// arrives with the catalog fills its place.

test("Progress's credits and GenEds paint where they stay", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.goto("/plan");
  await page.goto("/plan?demo=1");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");

  // Every frame's rows, from the first, on a fresh load.
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { frames: string[] }).frames = seen;
    const tick = () => {
      const at = (selector: string) =>
        [...document.querySelectorAll(selector)]
          .map((el) => {
            const r = el.getBoundingClientRect();
            return `${Math.round(r.right)},${Math.round(r.top)}`;
          })
          .join(" ");
      const rows = at('[aria-label="Credits by kind"] > li');
      const genEds = at('section[aria-label="GenEds"] li');
      if (rows || genEds) seen.push(`credits ${rows} | GenEds ${genEds}`);
      if (seen.length < 400) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  await page.goto("/plan");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");
  await page.waitForTimeout(1500);
  const frames = await page.evaluate(
    () => (window as unknown as { frames: string[] }).frames,
  );
  expect(frames.length).toBeGreaterThan(0);
  const last = frames.at(-1);
  // Each different frame, in order: one, the last.
  const kinds = frames.filter((f, i) => i === 0 || f !== frames[i - 1]);
  expect(kinds, `${kinds.length} layouts`).toEqual([last]);
});

/** The semesters' boxes in every frame from here on, and frames with none. */
async function recordSemesters(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { boxes: string[] };
    w.boxes = [];
    const tick = () => {
      // Once the bar is whole: the page's HTML arrives in pieces.
      const drawn = [
        ...document.querySelectorAll("[data-bar-end-done] , [data-app-shell]"),
      ].length;
      const cards = [
        ...document.querySelectorAll(
          '[data-term]:not([data-term="before"]), [data-skeleton-card]:not([data-skeleton-card="before"])',
        ),
      ].filter((el) => el.checkVisibility());
      if (drawn > 0) {
        const box =
          cards
            .map((card) => {
              const r = card.getBoundingClientRect();
              return [r.left, r.top, r.width, r.height]
                .map(Math.round)
                .join(",");
            })
            .join(" ") || "blank";
        if (w.boxes.at(-1) !== box) w.boxes.push(box);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

test("the semesters' cards are there from the first frame, and stay put", {
  tag: "@phone",
}, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan?demo=1");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120", LOAD);
  await recordSemesters(page);
  await page.goto("/plan");
  await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120", LOAD);
  await expect(page.locator('[data-term="202608"]')).toBeVisible();
  const boxes = await page.evaluate(
    () => (window as unknown as { boxes: string[] }).boxes,
  );
  // One set of boxes all along: loading cards, then the semesters' own,
  // never a blank canvas between them.
  expect(boxes).toHaveLength(1);
  expect(boxes).not.toContain("blank");
});

/** Five courses from before UMD, then semesters no two of which are alike. */
const UNEVEN = aFourYear({
  name: "Uneven",
  firstTermId: "202608",
  entries: [
    ["before", ["MATH140", "MATH141", "ENGL101", "PSYC100", "ECON200"]],
    ["202608", ["CMSC131", "MATH240"]],
    ["202701", ["CMSC132", "CMSC250", "STAT400", "PHYS161", "GEOL204"]],
    ["202708", ["CMSC216"]],
  ].flatMap(([term, codes]) =>
    (codes as string[]).map((code) =>
      aFourYearEntry({ id: `entry_${code}`, term: term as string, code }),
    ),
  ),
});
const UNEVEN_LINK = `/plan/shared?plan=${encodeFourYearShare(UNEVEN)}`;

test("a plan with credit from before UMD stays put too, each semester at its own height", {
  tag: "@critical",
}, async ({ page }) => {
  await page.goto(UNEVEN_LINK);
  // Pressed before the browser's own plans are read, it does nothing.
  await page
    .locator('button:not([aria-disabled="true"])', { hasText: "Save a copy" })
    .click(LOAD);
  await expect(page.getByRole("region", { name: "Before UMD" })).toBeVisible(
    LOAD,
  );
  // This browser has noted that it has a plan, and what the plan holds.
  await expect(page.locator("html[data-boot-four-year]")).toBeVisible(LOAD);
  await recordSemesters(page);
  await page.goto("/plan");
  await expect(page.getByRole("region", { name: "Before UMD" })).toBeVisible(
    LOAD,
  );
  await expect(page.locator('[data-term="202608"]')).toBeVisible();
  const boxes = await page.evaluate(
    () => (window as unknown as { boxes: string[] }).boxes,
  );
  expect(boxes, boxes.join("\n")).toHaveLength(1);
  expect(boxes).not.toContain("blank");
});

/**
 * Forgets the published files this browser saved, so the next page asks again.
 * From an address with none of the app on it: a page of the app would still be
 * loading its code when the next one is asked for, and in WebKit the router
 * takes an import that leaving cut short for a missing file and reloads,
 * which cancels the way to the next page.
 */
async function forgetPublishedData(page: Page): Promise<void> {
  await page.goto("/robots.txt");
  await page.evaluate(
    (name) =>
      new Promise<void>((resolve) => {
        const request = indexedDB.deleteDatabase(name);
        request.onsuccess = () => resolve();
        request.onerror = () => resolve();
        // Done once the page that had it open is gone: the next one.
        request.onblocked = () => resolve();
      }),
    QUERY_CACHE_DB_NAME,
  );
}

test("a semester's loading rows hold the column its grades fill", {
  tag: "@phone",
}, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  // Asked for over the network, so its answer can be held.
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  await page.goto("/plan?demo=1");
  const fall = page.locator('[data-term="202608"]');
  await expect(fall.locator("[data-grade-cell]").first()).toBeVisible(LOAD);
  // This browser has noted what the plan holds, which waits on /api/me:
  // left before then, the next page draws the cards of a browser with no plan.
  await expect(page.locator("html[data-boot-four-year]")).toBeVisible(LOAD);
  await forgetPublishedData(page);
  let answer = (): void => {};
  const held = new Promise<void>((resolve) => {
    answer = resolve;
  });
  await page.route("**/data/catalog/terms.json*", async (route) => {
    await held;
    await route.continue();
  });
  await page.goto("/plan");
  await expect(
    page.getByRole("status", { name: "Loading your semesters" }),
  ).toBeVisible(LOAD);
  // The first box there is: none is had from an element asked for just as
  // the page's own frame takes the place of the server's.
  const middle = async (card: Locator, of: string): Promise<number | null> => {
    let at: number | null = null;
    await expect
      .poll(async () => {
        const box = await card.locator(of).first().boundingBox();
        at = box && Math.round(box.x + box.width / 2);
        return at;
      }, of)
      .not.toBeNull();
    return at;
  };
  const loading = page.locator('[data-skeleton-card="202608"]');
  const kept = await middle(loading, "[data-skeleton-grade]");
  // A semester still to come has none: its rows have no such column.
  const later = page.locator('[data-skeleton-card="202701"]');
  await expect(
    later.locator("[data-skeleton-grade]").first().locator(".."),
  ).toBeHidden();
  answer();
  await expect(fall.locator("[data-grade-cell]").first()).toBeVisible(LOAD);
  expect(await middle(fall, "[data-grade-cell]")).toBe(kept);
});

test("a shared plan's empty semesters keep their height as they load", {
  tag: "@phone",
}, async ({ page }) => {
  await recordSemesters(page);
  await page.goto(UNEVEN_LINK);
  await expect(page.getByText("No courses yet").first()).toBeVisible(LOAD);
  const boxes = await page.evaluate(
    () => (window as unknown as { boxes: string[] }).boxes,
  );
  // The page around them settles first (its title, its totals): their
  // heights are the semesters' own.
  const heights = boxes
    .filter((box) => box !== "blank")
    .map((box) => box.split(" ").map((one) => one.split(",").at(-1)));
  expect(new Set(heights.map(String)).size, boxes.join("\n")).toBe(1);
});

test("the phone's summary says its GenEds are planned, on one line", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a desktop's has room for the whole line");
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan?demo=1");
  const summary = page.getByRole("region", { name: "Plan summary" });
  await expect(summary.locator('[data-figure="GenEds"]')).toHaveText(
    "11 of 11 GenEds planned",
    LOAD,
  );
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const line = await summary
      .locator('[data-figure="GenEds"]')
      .evaluate((el) => {
        const range = document.createRange();
        const last = [...el.childNodes].at(-1);
        if (!last) return null;
        range.selectNodeContents(last);
        const words = range.getBoundingClientRect();
        return {
          says: last.textContent,
          right: words.right,
          wide: words.width,
        };
      });
    expect(line?.says, `${width}`).toContain("planned");
    // Drawn, not only said to a screen reader, and inside the page's edge.
    expect(line?.wide, `${width}`).toBeGreaterThan(80);
    expect(line?.right, `${width}`).toBeLessThanOrEqual(width - 16);
  }
});

/**
 * What the bar's account corner holds, and its box, in every frame drawn
 * from here on: "placeholder 343,38", then "account 343,38", each once while
 * it stays. In the page, not by a locator: the server's frame gives way to
 * the page's own while /api/me is out, a new element in the same place, and
 * a box asked for across the swap is asked of the one that has gone.
 */
async function recordAccountCorner(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { corners: string[] };
    w.corners = [];
    const tick = () => {
      // Once the bar is whole: the page's HTML arrives in pieces.
      const end = [...document.querySelectorAll("[data-bar-end-done]")].find(
        (el) => el.closest('[data-slot="app-bar"]')?.checkVisibility(),
      );
      const bar = end?.closest('[data-slot="app-bar"]');
      if (bar) {
        const drawn = (selector: string, text = "") =>
          [...bar.querySelectorAll(selector)].find(
            (el) => el.textContent?.includes(text) && el.checkVisibility(),
          );
        const held = Object.entries({
          account: drawn('button[aria-label^="Account: "]'),
          placeholder: drawn('[data-testid="account-placeholder"]'),
          // Its words, there for a screen reader where only its icon shows.
          "sign in": drawn("span:not(:has(*))", "Sign in"),
        }).flatMap(([name, el]) => {
          if (!el) return [];
          const r = el.getBoundingClientRect();
          return [`${name} ${Math.round(r.x)},${Math.round(r.width)}`];
        });
        const corner = held.join(" and ") || "nothing";
        if (w.corners.at(-1) !== corner) w.corners.push(corner);
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

for (const path of [
  "/plan",
  "/schedule",
  "/todo",
  "/chat",
  "/reviews",
  "/home",
  "/settings",
])
  test(`${path} never offers Sign in to someone signed in, in a browser new to them`, {
    tag: "@phone",
  }, async ({ page, context, request, baseURL }) => {
    // A session, and nothing kept in this browser.
    await signInContext(context, request, baseURL ?? "", { pages: [path] });
    // Held until the first frames' bar has been drawn.
    let answer = (): void => {};
    const held = new Promise<void>((resolve) => {
      answer = resolve;
    });
    await page.route("**/api/me", async (route) => {
      await held;
      // On to the session's own route (`signInContext`).
      await route.fallback();
    });
    await recordAccountCorner(page);
    const asked = page.waitForRequest("**/api/me");
    await page.goto(path);
    await asked;
    const corners = () =>
      page.evaluate(() => (window as unknown as { corners: string[] }).corners);
    // Drawn before there's an answer.
    await expect.poll(corners, LOAD).toHaveLength(1);
    answer();
    const bar = page.locator('[data-slot="app-bar"]:visible').first();
    await expect(bar.getByRole("button", { name: /^Account: / })).toBeVisible(
      LOAD,
    );
    // The account's place, then the account in it to the pixel: never
    // "Sign in", and never a frame with neither.
    await expect
      .poll(async () =>
        (await corners()).map((c) => c.replace(/ -?\d+,\d+/g, "")),
      )
      .toEqual(["placeholder", "account"]);
    const boxes = (await corners()).map((c) => c.split(" ").at(-1));
    expect(new Set(boxes).size, boxes.join(" then ")).toBe(1);
  });
