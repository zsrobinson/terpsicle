import { expect, type Page, test } from "@playwright/test";
import { TEST_FEED_TOKENS, testFeedLink } from "../src/core/todo/test-feed";
import { accountArea } from "./account";
import { liveToasts } from "./toasts";

// Home (docs/PRODUCT-MODEL.md §3, "/home") on `pnpm dev:mock`: the date as
// its title; Now in the wide column and Next and beyond in the narrow one
// on a desktop, one column in that order on a phone; the bar's wordmark
// going Home; today's classes with the next one marked and the walk
// between buildings; the term you register for with its problems; one
// callout at most, decided before the page paints (signing in, signed
// out; a setup callout chosen on one visit and shown on the next), closed
// and staying closed; an empty device's one way in; and signed in, this
// week's deadlines by class, checked off with Undo.

// Home reads the person's own clock (review r10: one today with the
// scheduler), so these run as a student in College Park, on New York's.
test.use({ timezoneId: "America/New_York" });

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const section = (page: Page, name: string | RegExp) =>
  page.locator("section").filter({
    has: page.getByRole("heading", {
      name,
      exact: typeof name === "string",
    }),
  });

const callout = (page: Page, id: string) =>
  page.locator(`[data-home-callout="${id}"]`);

const column = (page: Page, which: "now" | "next") =>
  page.locator(`[data-home-column="${which}"]`);

/** The demo's plans (Spring 2027, the mock catalog's term) on this device. */
async function withDemoPlans(page: Page) {
  await page.goto("/schedule/courses?demo=1");
  // The plan is open once it can be shared (the family bar's Share).
  await expect(
    page.getByRole("banner").getByRole("button", { name: "Share" }),
  ).toBeVisible();
  // Saved to IndexedDB, which Home reads.
  await page.waitForTimeout(1000);
}

/** A fresh test-mode person, signed in on this device. */
async function signIn(page: Page) {
  await page.goto("/privacy");
  const userId = `e2e${Math.random().toString(36).slice(2, 12)}`;
  const next = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/privacy" }),
    });
    return ((await response.json()) as { return?: string }).return ?? "";
  }, userId);
  await page.goto(next);
}

test("signed out in the fall: the date, Spring 2027's plan and problems, and one sign-in callout", async ({
  page,
  isMobile,
}) => {
  // In Fall 2026, so Spring 2027 is Next and nothing of the demo's is Now.
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await page.goto("/home");

  await expect(page).toHaveTitle("Home · Terpsicle");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
    "content",
    "noindex",
  );
  // The date is the title; no greeting.
  await expect(
    page.getByRole("heading", { level: 1, name: "Monday, September 28" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(section(page, "Today")).toContainText(
    "No schedule for Fall 2026 on this device.",
  );
  const next = section(page, "Spring 2027 Next");
  await expect(next).toContainText("Schedule A");
  await expect(next).toContainText(/\d+ courses · \d+ credits/);
  await expect(next).toContainText(/\d+ problems?|No problems/);
  // Todo and Chat need an account: one callout says what signing in adds,
  // in their place, and it's the only one.
  await expect(callout(page, "sign-in")).toContainText("Sign in for more");
  await expect(
    callout(page, "sign-in").getByRole("link", { name: /^Sign in/ }),
  ).toBeVisible();
  await expect(page.locator("[data-home-callout]")).toHaveCount(1);
  await expect(column(page, "now").locator("[data-home-callout]")).toHaveCount(
    1,
  );
  // Nothing of the account's shows signed out.
  await expect(section(page, /^This week/)).toHaveCount(0);
  await expect(section(page, /^Unread chat/)).toHaveCount(0);
  // Near to far: the next term, then the four-year plan, then reviews.
  const tops = await Promise.all(
    [next, section(page, "Four-year plan"), section(page, "To review")].map(
      async (part) => (await part.boundingBox())?.y ?? Number.NaN,
    ),
  );
  expect(tops).toEqual([...tops].sort((a, b) => a - b));
  expect(new Set(tops).size).toBe(3);

  // No product is current on Home: Home is, the bar's wordmark (its link
  // to Home) from md, where the products are tabs beside it.
  await expect(
    page
      .getByRole("navigation", { name: "Products" })
      .locator("[aria-current=page]")
      .filter({ visible: true }),
  ).toHaveCount(0);
  if (!isMobile)
    await expect(
      page
        .getByRole("banner")
        .getByRole("link", { name: /Terpsicle/ })
        .filter({ visible: true })
        .first(),
    ).toHaveAttribute("aria-current", "page");

  await next.getByRole("link", { name: /^Schedule A/ }).click();
  await expect(page).toHaveURL(/\/schedule\/problems\?/);
});

// Home's count is the bar's: the same problems from the same inputs, the
// walks between buildings included (review round 12: Home said 14 where
// the bar said 18; it counted Next without the campus map).
test("Next's problem count is the scheduler's", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  const words = /^\d+ problems?$|^No problems$/;
  const bar = page
    .getByRole("banner")
    .getByRole("button", { name: words })
    .filter({ visible: true })
    .first();
  await expect(bar).toBeVisible();
  // Settled: the walks between buildings in.
  await page.waitForTimeout(1500);
  const barCount = await bar.getAttribute("aria-label");
  await page.goto("/home");
  const next = section(page, "Spring 2027 Next");
  await expect(next.getByText(words)).toHaveText(barCount ?? "");
  // And it stays so: no smaller number first, no change after.
  await page.waitForTimeout(1500);
  await expect(next.getByText(words)).toHaveText(barCount ?? "");
});

test("in the term: today's classes, the next one marked, with the walk between buildings", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the same page; one width is enough");
  // Monday Feb 1, 2027, 9am in College Park: Spring 2027 is Now.
  await page.clock.setFixedTime(new Date("2027-02-01T14:00:00Z"));
  await withDemoPlans(page);
  await page.goto("/home");

  const classes = section(page, "Today").getByRole("list", {
    name: "Today's classes",
  });
  await expect(classes.getByRole("listitem").first()).toBeVisible();
  await expect(classes).toContainText("CMSC351");
  await expect(classes).toContainText(/min walk from [A-Z]+/);
  // Nothing's under way at 9am: the first class is next.
  await expect(classes.locator('[data-class-status="next"]')).toHaveCount(1);
  await expect(classes.locator('[data-class-status="next"]')).toContainText(
    /Next/,
  );
  // The date is the title, and the status line says which week of the
  // term it is.
  await expect(
    page.getByRole("heading", { level: 1, name: "Monday, February 1" }),
  ).toBeVisible();
  await expect(page.locator("[data-slot=page-header]")).toContainText(
    /Week \d+ of Spring 2027|Spring 2027/,
  );
  // Next is Fall 2027, which the demo has no plan for: its section says so.
  await expect(section(page, "Fall 2027 Next")).toContainText(
    "No schedule for Fall 2027 yet.",
  );
});

test("desktop: Now takes two thirds, Next the last third", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the phone's layout is its own test");
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await page.goto("/home");
  await expect(section(page, "Spring 2027 Next")).toBeVisible();

  const now = await column(page, "now").boundingBox();
  const next = await column(page, "next").boundingBox();
  if (!now || !next) throw new Error("expected both columns");
  // Side by side, tops aligned, Now about twice as wide.
  expect(next.x).toBeGreaterThan(now.x + now.width);
  expect(Math.abs(next.y - now.y)).toBeLessThan(2);
  expect(now.width / next.width).toBeGreaterThan(1.8);
  expect(now.width / next.width).toBeLessThan(2.6);
});

test("phone: one column, Now first, then Next", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the desktop's layout is its own test");
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await page.goto("/home");
  await expect(section(page, "Spring 2027 Next")).toBeVisible();

  const now = await column(page, "now").boundingBox();
  const next = await column(page, "next").boundingBox();
  if (!now || !next) throw new Error("expected both columns");
  expect(Math.round(next.x)).toBe(Math.round(now.x));
  expect(Math.round(next.width)).toBe(Math.round(now.width));
  expect(next.y).toBeGreaterThanOrEqual(now.y + now.height);
  // Near to far: today, then signing in where the account's parts would
  // be, then Spring 2027's plan.
  await expect(callout(page, "sign-in")).toBeVisible();
  const today = await section(page, "Today").boundingBox();
  const suggestion = await callout(page, "sign-in").boundingBox();
  const spring = await section(page, "Spring 2027 Next").boundingBox();
  if (!today || !suggestion || !spring) throw new Error("expected all three");
  expect(suggestion.y).toBeGreaterThan(today.y + today.height);
  expect(spring.y).toBeGreaterThan(suggestion.y + suggestion.height);
  // No sideways scroll.
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("the wordmark goes Home, from any product", async ({ page, isMobile }) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  test.skip(isMobile, "phones reach Home from the tab bar");
  for (const path of ["/reviews", "/todo"]) {
    await page.goto(path);
    // Hydrated: the account's answer is in, so the tooltip's handlers are live.
    await expect(
      accountArea(page).getByRole("link", { name: "Sign in" }),
    ).toBeVisible();
    // The top bar's wordmark.
    const home = page
      .locator('[data-slot="app-bar"]')
      .locator('a[href="/home"]')
      .first();
    await expect(home).toBeVisible();
    await home.hover();
    await expect(page.getByRole("tooltip")).toHaveText("Home");
    await home.click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(
      page.getByRole("heading", { level: 1, name: /^\w+day, \w+ \d+$/ }),
    ).toBeVisible();
  }
});

test("an empty device: one way in, and signing in's callout, closed and staying closed", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await page.goto("/home");

  // No plan anywhere: the kit's empty state stands where Today would be,
  // its button the page's one filled button.
  const empty = column(page, "now").locator('[data-slot="empty-state"]');
  await expect(empty).toContainText("Build your Spring 2027 schedule");
  await expect(section(page, "Today")).toHaveCount(0);
  await expect(
    empty.getByRole("link", { name: "View schedule" }),
  ).toHaveAttribute("href", /\/schedule\?term=202701/);
  // One callout: signing in. No setup callout beside the empty state.
  await expect(callout(page, "sign-in")).toBeVisible();
  await expect(page.locator("[data-home-callout]")).toHaveCount(1);

  await callout(page, "sign-in")
    .getByRole("button", { name: /^Close/ })
    .click();
  await expect(callout(page, "sign-in")).toHaveCount(0);
  await expect(liveToasts(page)).toContainText(
    "You won't see that on Home again",
  );
  // Nothing takes its place.
  await expect(page.locator("[data-home-callout]")).toHaveCount(0);

  await page.reload();
  await expect(empty).toBeVisible();
  await expect(page.locator("[data-home-callout]")).toHaveCount(0);
});

test("signed in: a setup callout is chosen on one visit and shown on the next", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await signIn(page);

  // The first visit decides, and shows nothing new after it paints.
  await page.goto("/home");
  const chosen = column(page, "next");
  await expect(chosen).not.toHaveAttribute("data-home-callout-next", "", {
    timeout: 10_000,
  });
  const id = await chosen.getAttribute("data-home-callout-next");
  expect(id).toBeTruthy();
  expect(id).not.toBe("none");
  await expect(page.locator("[data-home-callout]")).toHaveCount(0);

  // The next one shows it, at the end of Next and beyond, and only it.
  await page.goto("/home");
  const shown = callout(page, id ?? "");
  await expect(shown).toBeVisible();
  await expect(page.locator("[data-home-callout]")).toHaveCount(1);
  await expect(column(page, "next").locator("> *").last()).toHaveAttribute(
    "data-home-callout",
    id ?? "",
  );

  // Closed, it stays closed, and another waits for the visit after.
  await shown.getByRole("button", { name: /^Close/ }).click();
  await expect(shown).toHaveCount(0);
  await page.goto("/home");
  await expect(callout(page, id ?? "")).toHaveCount(0);
});

test("signed in: this week by class, checked off with Undo", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/home");

  // Before ELMS: the week says how to see it here.
  await expect(section(page, /^This week/)).toContainText(
    "Connect your ELMS calendar in Todo",
  );

  const connected = await page.evaluate(async (url) => {
    const response = await fetch("/api/todo/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    return ((await response.json()) as { status: string }).status;
  }, testFeedLink(TEST_FEED_TOKENS.calendar));
  expect(connected).toBe("connected");
  await page.goto("/home");

  const week = section(page, /^This week/);
  const first = week.locator("li[data-home-class]").first();
  await expect(first).toBeVisible();
  const key = await first.getAttribute("data-home-class");
  const row = week.locator(`li[data-home-class="${key}"]`);
  const meter = row.locator("[data-home-meter]");
  const before = (await meter.textContent()) ?? "";
  expect(before).toMatch(/^\d+ of \d+ done$/);

  // A click, not check(): the row moves on to the class's next deadline,
  // whose box is empty again.
  await row.getByRole("checkbox").click();
  await expect(meter).not.toHaveText(before);
  const toast = liveToasts(page);
  await expect(toast).toContainText("done");
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(meter).toHaveText(before);

  // No plan anywhere: the empty state where Today would be, and no
  // sign-in callout.
  await expect(
    column(page, "now").locator('[data-slot="empty-state"]'),
  ).toBeVisible();
  await expect(callout(page, "sign-in")).toHaveCount(0);
});

test("the four-year plan's row is its loaded height from the first frame", async ({
  page,
}) => {
  // Review round 18: signed in at 1280, "104 of 120 credits" over its bar
  // came 26px tall where a 12px placeholder was, the row moving 7px, and
  // "No problems" came 106px wide where its placeholder was 96.
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await withDemoPlans(page);
  // A four-year plan on this device, from Plan's empty sample.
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
  await expect(page.getByRole("button", { name: /^My plan/ })).toBeVisible();
  await page.waitForTimeout(1000);
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  // The catalog a while after the first frame, as a slow connection has it.
  await page.route("**/data/**", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.addInitScript(() => {
    const seen: Record<string, string[]> = {};
    (window as unknown as { __rows: typeof seen }).__rows = seen;
    const look = () => {
      for (const name of ["Four-year plan", "Spring 2027 Next"]) {
        const section = [...document.querySelectorAll("section")].find((s) =>
          s.querySelector("h2, h3")?.textContent?.trim().startsWith(name),
        );
        const row = section?.querySelector("li");
        if (!row) continue;
        const r = row.getBoundingClientRect();
        const trail = row.lastElementChild?.getBoundingClientRect();
        // Its height and its trail's: their words' width is the figure's.
        const now = `${Math.round(r.height)} ${trail ? Math.round(trail.height) : 0}`;
        seen[name] ??= [];
        const list = seen[name];
        if (list.at(-1) !== now) list.push(now);
      }
      if (performance.now() < 9000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/home");
  await expect(section(page, "Four-year plan")).toContainText(/credits/, {
    timeout: 15_000,
  });
  await expect(section(page, "Spring 2027 Next")).toContainText(
    /\d+ problems?|No problems/,
  );
  await page.waitForTimeout(500);
  const rows = await page.evaluate(
    () => (window as unknown as { __rows: Record<string, string[]> }).__rows,
  );
  expect(rows["Four-year plan"], "the four-year plan's row").toHaveLength(1);
});

test("from 1024px the bar's end is one width whatever the bar has folded", async ({
  page,
}) => {
  // Screens, round 18: "/home · offline · desktop · light" had the bar's end
  // grow 77px at 407 ms. The first paint folded Sign in's word (fold 6) and
  // the account's place took the icon's width, then the bar had the room and
  // it took the word's. From 1024px Sign in keeps its word (R-E's primary
  // action), so no fold the bar comes to can move the end.
  await page.setViewportSize({ width: 1440, height: 900 });
  // The account never answers: its place stays held.
  await page.route("**/api/me*", () => new Promise(() => {}));
  await page.goto("/home");
  const end = page.locator("[data-bar-end]").first();
  await expect(page.getByTestId("account-placeholder")).toBeVisible();
  const widthWith = (crowd: string | null) =>
    end.evaluate((el, crowd) => {
      const root = document.documentElement;
      if (crowd === null) root.removeAttribute("data-bar-crowd");
      else root.setAttribute("data-bar-crowd", crowd);
      return Math.round(el.getBoundingClientRect().width);
    }, crowd);
  const open = await widthWith(null);
  expect(await widthWith("6")).toBe(open);
  expect(await widthWith("1 2 3 6")).toBe(open);
});

test("a first visit's bar end holds still when the account's first ask fails", async ({
  page,
}) => {
  // Screens, CI (round 18): "/home · empty · phone · dark" had the bar's end
  // go 28 → 60px at 475 ms. On a busy server /api/me's first ask failed: a
  // first visit then counted as signed out with every product off, Sign in
  // among them, and More stood alone until the second ask brought it back.
  // What isn't known yet stays as the head script drew it.
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  let asks = 0;
  await page.route("**/api/me*", async (route) => {
    asks += 1;
    if (asks === 1) return route.abort("failed");
    await new Promise((done) => setTimeout(done, 1200));
    return route.continue();
  });
  for (const width of [390, 1440]) {
    asks = 0;
    await page.setViewportSize({ width, height: 844 });
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __ends: string[] }).__ends = seen;
      const look = () => {
        const end = document.querySelector("[data-bar-end]");
        if (end) {
          const r = end.getBoundingClientRect();
          const now = `${Math.round(r.x)} ${Math.round(r.width)}`;
          if (r.width > 0 && seen.at(-1) !== now) seen.push(now);
        }
        if (performance.now() < 10_000) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto("/home");
    await expect.poll(() => asks, { message: `${width}px` }).toBeGreaterThan(1);
    await expect(
      page.locator("[data-bar-end]").getByRole("link", { name: "Sign in" }),
    ).toBeVisible();
    await page.waitForTimeout(1500);
    const ends = await page.evaluate(
      () => (window as unknown as { __ends: string[] }).__ends,
    );
    expect(ends, `${width}px`).toHaveLength(1);
    await page.context().clearCookies();
    await page.evaluate(() => localStorage.clear());
  }
});

test("Next's problem count draws once, at its own size and place", async ({
  page,
}) => {
  // Review round 19: signed in at 1280, Spring 2027's count came as a
  // placeholder as wide as "No problems" (106px), then grew to "7 problems
  // · 1 note" (142px) and moved 36px left at 0.9s. Nothing known before
  // the catalog says how wide its words will be, so it's drawn once known.
  await page.setViewportSize({ width: 1280, height: 900 });
  await withDemoPlans(page);
  await page.addInitScript(() =>
    localStorage.setItem("terpsicle:mock-data", "http"),
  );
  // The catalog a while after the first frame, as a slow connection has it.
  await page.route("**/data/**", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __trail: string[] }).__trail = seen;
    const look = () => {
      const section = [...document.querySelectorAll("section")].find((s) =>
        s
          .querySelector("h2, h3")
          ?.textContent?.trim()
          .startsWith("Spring 2027"),
      );
      // The plan's row's trail: what's drawn there, at its box.
      const trail = section
        ?.querySelector("li")
        ?.querySelector(":scope > .tnum");
      const r = trail?.getBoundingClientRect();
      if (r && r.width > 0) {
        const now = `${Math.round(r.x)} ${Math.round(r.width)}`;
        if (seen.at(-1) !== now) seen.push(now);
      }
      if (performance.now() < 9000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/home");
  const next = section(page, "Spring 2027 Next");
  await expect(next).toContainText(/\d+ problems?|No problems/, {
    timeout: 15_000,
  });
  await page.waitForTimeout(1500);
  const trail = await page.evaluate(
    () => (window as unknown as { __trail: string[] }).__trail,
  );
  expect(trail, "the count's x and width, each frame it changed").toHaveLength(
    1,
  );
});

test("this week's rows draw at their loaded place from the first frame", async ({
  page,
}) => {
  // Review round 20: signed in at 1280, each Todo row's course code was
  // 59px in the system mono, then 56px once Geist Mono came (it swaps in,
  // unpreloaded), and the title beside it moved 3px left at 0.83s. The
  // stand-in takes Geist Mono's room (src/styles/fonts.css).
  test.slow();
  await page.setViewportSize({ width: 1280, height: 900 });
  await signIn(page);
  const connected = await page.evaluate(async (url) => {
    const response = await fetch("/api/todo/connect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    return ((await response.json()) as { status: string }).status;
  }, testFeedLink(TEST_FEED_TOKENS.calendar));
  expect(connected).toBe("connected");
  // Geist Mono well after the rows first draw, as a first visit has it.
  await page.route("**/*geist-mono*.woff2*", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { __rows: string[] }).__rows = seen;
    const look = () => {
      const rows = [...document.querySelectorAll("li[data-home-class]")];
      const now = rows
        .map((li) =>
          [...li.querySelectorAll("a")]
            .map((a) => {
              const r = a.getBoundingClientRect();
              return `${Math.round(r.x)} ${Math.round(r.width)}`;
            })
            .join(","),
        )
        .join(" | ");
      if (now && seen.at(-1) !== now) seen.push(now);
      if (performance.now() < 9000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/home");
  const week = section(page, /^This week/);
  await expect(week.locator("li[data-home-class]").first()).toBeVisible({
    timeout: 15_000,
  });
  await page.waitForFunction(() =>
    document.fonts.check('600 14px "Geist Mono Variable"'),
  );
  await page.waitForTimeout(500);
  const rows = await page.evaluate(
    () => (window as unknown as { __rows: string[] }).__rows,
  );
  expect(rows, "the rows' links, each frame they changed").toHaveLength(1);
});
