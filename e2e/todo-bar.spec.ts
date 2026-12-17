import { expect, type Page, test } from "@playwright/test";
import { TEST_FEED_TOKENS, testFeedLink } from "../src/core/todo/test-feed";
import { accountArea } from "./account";
import { newTestUserId } from "./test-user";

// Todo's part of the bar: the week's buttons, its dates and ELMS's line
// (src/features/todo/todo-bar.tsx), signed in, on `pnpm dev:mock`.

const bar = (page: Page) => page.locator('[data-slot="app-bar"]');

/**
 * Signs a new test user in, its session sent as a header with every
 * request (./landing.spec.ts does the same for page loads).
 */
async function signInAnywhere(page: Page, path: string): Promise<void> {
  const userId = newTestUserId();
  // From the site's own origin, as the page would ask.
  await page.goto("/privacy");
  const response = await page.request.post("/api/auth/test-sign-in", {
    data: { userId, return: path },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok(), `test sign-in: ${response.status()}`).toBe(true);
  const cookies = response
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value.split(";")[0]);
  expect(cookies.length).toBeGreaterThan(0);
  // The header alone, in every engine: what Chromium kept goes.
  await page.context().clearCookies();
  await page.context().setExtraHTTPHeaders({ Cookie: cookies.join("; ") });
  await page.goto(path);
  await expect(
    accountArea(page).getByRole("button", {
      name: `Account: E2E ${userId.slice(3)}`,
      exact: true,
    }),
  ).toBeVisible();
}

/** Connects test mode's ELMS feed, so the line says how it synced. */
async function connectElms(page: Page) {
  const status = await page.evaluate(async (url) => {
    const response = await fetch("/api/todo/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    return response.status;
  }, testFeedLink(TEST_FEED_TOKENS.calendar));
  expect(status).toBe(200);
}

/** Every word in the bar cut short: a box narrower than its words, its
 * end drawn as "…". */
function cutWords(page: Page) {
  return bar(page).evaluate((header) =>
    [...header.querySelectorAll<HTMLElement>("*")]
      .filter(
        (el) =>
          (el.textContent ?? "").trim() !== "" &&
          el.checkVisibility({ visibilityProperty: true }) &&
          el.getBoundingClientRect().width > 0 &&
          el.scrollWidth > el.clientWidth + 1 &&
          getComputedStyle(el).textOverflow === "ellipsis",
      )
      .map(
        (el) =>
          `${(el.textContent ?? "").trim().slice(0, 24)} (${Math.round(el.getBoundingClientRect().width)}px)`,
      ),
  );
}

test("a phone's bar cuts none of the week's words, its buttons in the bar or leading the page", {
  tag: "@phone",
}, async ({ page, browserName }) => {
  test.skip(
    browserName === "webkit",
    "test sign-in's __Host- session is Secure, which WebKit keeps none of on http://localhost, and a Cookie header didn't sign its page in either (CI, round 18); Chromium's phone project runs it",
  );
  // Review round 18: at 320px "De…" and "Syn…", 31px each; at 375 and 390
  // "Dec 14 – Dec…" (86 and 101px), the line under it cut too.
  test.slow();
  await signInAnywhere(page, "/todo");
  await connectElms(page);
  for (const width of [390, 375, 320]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/todo");
    const title = bar(page).locator("h1");
    await expect(title).toHaveText(/^[A-Z][a-z]{2} \d/, { timeout: 20_000 });
    await expect(page.getByText(/Synced|ELMS/).first()).toBeAttached();
    expect(await cutWords(page), `${width}px`).toEqual([]);
    // Back, Today and Ahead: once, in the bar or at the page's top.
    await expect(
      page.getByRole("navigation", { name: "Weeks" }),
      `${width}px`,
    ).toHaveCount(1);
  }
});

test("a phone's bar holds ELMS's line's place from its first frame", {
  tag: "@phone",
}, async ({ page, browserName }) => {
  test.skip(
    browserName === "webkit",
    "test sign-in's __Host- session is Secure, which WebKit keeps none of on http://localhost, and a Cookie header didn't sign its page in either (CI, round 18); Chromium's phone project runs it",
  );
  // Screens, round 18: "Loading your deadlines…" didn't fit at 390, so the
  // line was out of the bar's flow; "Synced just now" did, and the dates
  // moved up 8px at about 1.9s as the bar took its second line.
  test.slow();
  await signInAnywhere(page, "/todo");
  await connectElms(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { __tops: number[] }).__tops = seen;
    const look = () => {
      const title = document.querySelector('[data-slot="app-bar"] h1');
      if (title) {
        const top = Math.round(title.getBoundingClientRect().top);
        if (seen.at(-1) !== top) seen.push(top);
      }
      if (performance.now() < 10_000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  // The feed held a while, so the line says it's loading first.
  await page.route("**/api/todo/list*", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.goto("/todo");
  await expect(
    bar(page)
      .getByText(/Synced/)
      .first(),
  ).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForTimeout(500);
  const tops = await page.evaluate(
    () => (window as unknown as { __tops: number[] }).__tops,
  );
  expect(new Set(tops).size, tops.join(" → ")).toBe(1);
});

test("Todo's bar folds for the week's dates, never for ELMS's line, signed in at 1280px", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 18: "Loading your deadlines…" (137px) under the dates
  // folded the Early access chip, the product tabs jumping 81px left at
  // 1.2s and back at 1.65s as "ELMS synced just now" (126px) came. The
  // line takes the room the bar leaves it, and adds none to what the bar
  // needs: any words in it, the bar's whole width is the same.
  await page.setViewportSize({ width: 1280, height: 900 });
  await signInAnywhere(page, "/todo");
  await connectElms(page);
  await page.goto("/todo");
  const line = bar(page).locator("h1 + div");
  await expect(line).toHaveText(/Synced|ELMS/);
  const need = (words: string) =>
    bar(page).evaluate((header, text) => {
      const status = header.querySelector<HTMLElement>("h1 + div");
      const words = status?.querySelector<HTMLElement>(".tnum");
      if (!status || !words) return -1;
      // Its own words put back after: the bar decides again as they change.
      const said = words.textContent;
      words.textContent = text;
      const was = header.style.width;
      header.style.width = "max-content";
      const width = header.getBoundingClientRect().width;
      header.style.width = was;
      words.textContent = said;
      return width;
    }, words);
  const short = await need("Synced");
  expect(short).toBeGreaterThan(0);
  expect(await need("Loading your deadlines and the week's tasks…")).toBe(
    short,
  );
  // Still drawn whole where the bar has room for it.
  await expect(line).toBeVisible();
});

test("the week's dates sit on the bar's centre line wherever ELMS's line is hidden", {
  tag: "@critical",
}, async ({ page }) => {
  // Review round 19: at 375 and 768 "Dec 14–20" sat at y6–24, its middle
  // 9px above the bar's controls', over the height of a line held hidden.
  // Then with ELMS not connected, whose words are wider than "Synced just
  // now": the line shows its fewest words where it has room, so the dates
  // neither sit over an unseen line nor move as it loads (Screens, round
  // 19: 8px at 1.9s at 390).
  test.slow();
  await signInAnywhere(page, "/todo");
  for (const connected of [false, true])
    for (const width of [320, 375, 390, 768, 1024, 1280]) {
      if (connected && width === 320) await connectElms(page);
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/todo");
      const title = bar(page).locator("h1");
      await expect(title).toHaveText(/^[A-Z][a-z]{2} \d/, { timeout: 20_000 });
      await expect(
        bar(page)
          .getByText(connected ? /synced/i : /connected/i)
          .first(),
      ).toBeAttached();
      await page.evaluate(() => document.fonts.ready);
      const faults = await bar(page).evaluate((header) => {
        const middle = (el: Element) => {
          const r = el.getBoundingClientRect();
          return r.top + r.height / 2;
        };
        const line = header.querySelector("[data-week-status]");
        const shown =
          line instanceof HTMLElement &&
          line.checkVisibility({ visibilityProperty: true });
        const title = header.querySelector("h1");
        const centre = middle(header);
        // Shown, the dates and the line are one block on the centre line;
        // hidden, the dates alone are.
        const block = shown ? title?.parentElement : title;
        if (!block) return ["no title"];
        const off = Math.abs(middle(block) - centre);
        return off > 1.5
          ? [`${shown ? "with" : "without"} the line, ${off.toFixed(1)}px off`]
          : [];
      });
      expect(faults, `${width}px${connected ? "" : ", not connected"}`).toEqual(
        [],
      );
    }
});
