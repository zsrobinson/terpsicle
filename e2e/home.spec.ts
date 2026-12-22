import { expect, type Page, test } from "@playwright/test";
import { TEST_FEED_TOKENS, testFeedLink } from "../src/core/todo/test-feed";
import { accountArea } from "./account";
import { withDemoPlans } from "./demo-plans";
import { liveToasts } from "./toasts";

// Home (docs/PRODUCT-MODEL.md §3, "/home") on `pnpm dev:mock`: the date as
// its title; Now in the wide column and Next and beyond in the narrow one
// on a desktop, one column in that order on a phone; the bar's wordmark
// going Home; today's classes with the next one marked and the walk
// between buildings; the term you register for with its problems; what
// isn't set up, a row each in one "Set up" group at the end, closed and
// staying closed; a part with nothing to show left out; an empty device's
// one way in; and signed in, this week's deadlines by class, checked off
// with Undo.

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

test("signed out in the fall: the date, Spring 2027's plan and problems, and signing in under Set up", async ({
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
  // Today names one term and opens it. Fall 2026 isn't on the mock's
  // Testudo list, so Schedule can't open it: Today is about the next term
  // to start with a plan here, the demo's. The status line names the same
  // term and says when it starts, so Today doesn't.
  await expect(page.locator("[data-slot=page-header]")).toContainText(
    "Spring 2027 starts Wednesday, January 27",
  );
  await expect(page.locator("[data-slot=page-header]")).not.toContainText(
    "Fall 2026",
  );
  const today = section(page, "Today");
  await expect(today.getByText("No classes today.")).toBeVisible();
  await expect(today).not.toContainText("starts");
  await expect(
    today.getByRole("link", { name: "View schedule" }),
  ).toHaveAttribute("href", /[?&]term=202701(&|$)/);
  const next = section(page, "Spring 2027 Next");
  await expect(next).toContainText("Schedule A");
  await expect(next).toContainText(/\d+ courses · \d+ credits/);
  await expect(next).toContainText(/\d+ problems?|No problems/);
  // Todo and Chat need an account: signing in leads Set up, a row whose
  // link says what it adds; the four-year plan, not started, is a row too.
  const setup = section(page, "Set up");
  await expect(setup.locator("[data-home-callout]").first()).toHaveAttribute(
    "data-home-callout",
    "sign-in",
  );
  await expect(
    callout(page, "sign-in").getByRole("link", { name: /^Sign in for/ }),
  ).toBeVisible();
  await expect(callout(page, "plan")).toBeVisible();
  await expect(section(page, "Four-year plan")).toHaveCount(0);
  await expect(column(page, "now").locator("[data-home-callout]")).toHaveCount(
    0,
  );
  // Nothing of the account's shows signed out.
  await expect(section(page, /^This week/)).toHaveCount(0);
  await expect(section(page, /^Unread chat/)).toHaveCount(0);
  // The demo's summer classes are over: their instructors, to review.
  const review = section(page, "To review");
  await expect(
    review.getByRole("list", { name: "Instructors to review" }),
  ).toBeVisible();
  // Near to far: the next term, then reviews, then what isn't set up.
  const tops = await Promise.all(
    [next, review, setup].map(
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

test("a return visit draws Today from what the last one read, without waiting for the terms", {
  tag: "@phone",
}, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-02-01T14:00:00Z"));
  await withDemoPlans(page);
  await page.goto("/home");
  const classes = section(page, "Today").getByRole("list", {
    name: "Today's classes",
  });
  await expect(classes).toContainText("CMSC351");
  // The code that reads Testudo's list and the calendars (from the disk
  // or the network) never comes this time: Today comes from the last
  // visit's, with the title, not after a first visit's 3-second hold.
  await page.route("**/src/features/home/data.ts*", () => {});
  await page.addInitScript(() => {
    const seen: Record<string, number> = {};
    Object.assign(window, { seen });
    new MutationObserver(() => {
      if (!seen.title && document.querySelector("h1"))
        seen.title = performance.now();
      if (!seen.today && document.querySelector("[data-class-status]"))
        seen.today = performance.now();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.reload();
  await expect(classes).toContainText("CMSC351");
  const seen = await page.evaluate(
    () =>
      (window as unknown as { seen: { title: number; today: number } }).seen,
  );
  expect(seen.today - seen.title).toBeLessThan(1500);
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
  await expect(classes).toContainText(/bout \d+ min walk/);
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
  // Next is Fall 2027, which the demo has no plan for: no part of its own
  // (starting it is Set up's, when registration's near).
  await expect(section(page, /^Fall 2027/)).toHaveCount(0);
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
  // Near to far: today, then Spring 2027's plan, then what isn't set up,
  // signing in first.
  await expect(callout(page, "sign-in")).toBeVisible();
  const today = await section(page, "Today").boundingBox();
  const spring = await section(page, "Spring 2027 Next").boundingBox();
  const suggestion = await callout(page, "sign-in").boundingBox();
  if (!today || !suggestion || !spring) throw new Error("expected all three");
  expect(spring.y).toBeGreaterThan(today.y + today.height);
  expect(suggestion.y).toBeGreaterThan(spring.y + spring.height);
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

test("an empty device: what Terpsicle is, one way in, and the other products under it", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await page.goto("/home");

  // No plan anywhere, signed out: the kit's empty state is the page, its
  // button the page's one filled button.
  const empty = page.locator('[data-slot="empty-state"]');
  await expect(empty).toContainText("Build your Spring 2027 schedule");
  // The line under the date names the same term, not the one Testudo
  // doesn't list.
  await expect(page.locator("[data-slot=page-header]")).toContainText(
    "Spring 2027 starts Wednesday, January 27",
  );
  await expect(page.locator("[data-slot=page-header]")).not.toContainText(
    "Fall 2026",
  );
  await expect(section(page, "Today")).toHaveCount(0);
  await expect(column(page, "now")).toHaveCount(0);
  await expect(
    empty.getByRole("link", { name: "Build your schedule" }),
  ).toHaveAttribute("href", /\/schedule\?term=202701/);
  // The other products, a quiet row of links under it.
  const others = page.getByRole("navigation", { name: "The other products" });
  await expect(others.getByRole("link", { name: "Todo" })).toBeVisible();
  await expect(others.getByRole("link", { name: "Schedule" })).toHaveCount(0);
  // Nothing to set up beside it: the empty state is the one way in.
  await expect(page.locator("[data-home-callout]")).toHaveCount(0);
});

test("signed in: what isn't set up is a row each, closed and staying closed", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await signIn(page);
  await page.goto("/home");

  // Set up is the last part of Next and beyond, a row per thing, and
  // signed in, signing in isn't one of them.
  const setup = section(page, "Set up");
  const first = setup.locator("[data-home-callout]").first();
  await expect(first).toBeVisible({ timeout: 10_000 });
  await expect(
    column(page, "next").locator("> section").last(),
  ).toHaveAttribute(
    "aria-labelledby",
    (await setup.getAttribute("aria-labelledby")) ?? "",
  );
  await expect(callout(page, "sign-in")).toHaveCount(0);
  const id = (await first.getAttribute("data-home-callout")) ?? "";
  expect(id).not.toBe("");
  // Each row says what you'd get on its own line, not only on hover.
  await expect(callout(page, "plan")).toContainText("Lay out every semester");

  // Its row leads where it's set up; closed, it stays closed.
  await expect(first.getByRole("link")).toHaveAttribute("href", /^\//);
  await first.getByRole("button", { name: /^Close/ }).click();
  await expect(callout(page, id)).toHaveCount(0);
  // The first sign-in's "saved to your account" can still be up beside it.
  await expect(
    liveToasts(page).filter({ hasText: "You won't see that on Home again" }),
  ).toBeVisible();
  await page.goto("/home");
  // Set up's rows show once the closed ones are read: then it's missing.
  await expect(setup.locator("[data-home-callout]").first()).toBeVisible({
    timeout: 10_000,
  });
  await expect(callout(page, id)).toHaveCount(0);
});

test("desktop: one 720px column when Next and beyond has one part, kept for the visit", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone is always one column");
  // In Spring 2027, with no Fall 2027 plan and no four-year plan: Next and
  // beyond is To review (the demo's summer classes) and Set up's rows.
  await page.clock.setFixedTime(new Date("2027-02-01T14:00:00Z"));
  await withDemoPlans(page);
  await page.goto("/home");
  const setup = section(page, "Set up");
  await expect(setup.locator("[data-home-callout]").first()).toBeVisible();
  const before = await column(page, "now").boundingBox();
  if (!before) throw new Error("expected Now");

  // Closing every row leaves To review alone, but this visit keeps the
  // columns it painted with.
  while ((await setup.locator("[data-home-callout]").count()) > 0) {
    const row = setup.locator("[data-home-callout]").first();
    const id = (await row.getAttribute("data-home-callout")) ?? "";
    await row.getByRole("button", { name: /^Close/ }).click();
    await expect(callout(page, id)).toHaveCount(0);
  }
  expect((await column(page, "now").boundingBox())?.width).toBe(before.width);

  // The next visit paints one column, To review under Now.
  await page.goto("/home");
  await expect(section(page, "To review")).toBeVisible();
  const now = await column(page, "now").boundingBox();
  const next = await column(page, "next").boundingBox();
  if (!now || !next) throw new Error("expected both parts of the page");
  expect(now.width).toBeLessThanOrEqual(720);
  expect(Math.round(next.x)).toBe(Math.round(now.x));
  expect(next.y).toBeGreaterThanOrEqual(now.y + now.height);
  await expect(page.locator("[data-home-callout]")).toHaveCount(0);
});

test("a first visit, signed in: nothing painted moves, and the columns are the first paint's", {
  tag: "@critical",
}, async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await signIn(page);
  // Where the title's left edge stood at every change from its first
  // frame, and where each part of Home stood the moment the parts were
  // first drawn: React commits, the observer measures, and only then does
  // it paint.
  await page.addInitScript(() => {
    const lefts = new Set<number>();
    (window as unknown as { homeTitleLefts: Set<number> }).homeTitleLefts =
      lefts;
    new MutationObserver(() => {
      const title = document.querySelector("main h1");
      if (title) lefts.add(Math.round(title.getBoundingClientRect().left));
    }).observe(document, { childList: true, subtree: true });
  });
  await page.addInitScript(() => {
    type Part = { column: string; title: string; top: number };
    // Drawn ones: on a phone Next and beyond waits hidden under Now, and a
    // hidden part measures at the page's top without ever being painted.
    const parts = (): Part[] =>
      [...document.querySelectorAll("[data-home-column] > section")]
        .filter((section) => section.checkVisibility())
        .map((section) => ({
          column: section.parentElement?.getAttribute("data-home-column") ?? "",
          title:
            document.getElementById(
              section.getAttribute("aria-labelledby") ?? "",
            )?.textContent ?? "",
          top: section.getBoundingClientRect().top + window.scrollY,
        }));
    const width = () =>
      document.querySelector("[data-reading-column]")?.getBoundingClientRect()
        .width ?? 0;
    const store = window as unknown as {
      homeFirstPaint?: { parts: Part[]; width: number };
      homeParts?: () => { parts: Part[]; width: number };
    };
    store.homeParts = () => ({ parts: parts(), width: width() });
    const observer = new MutationObserver(() => {
      if (!document.querySelector("[data-home-column] > section")) return;
      store.homeFirstPaint = { parts: parts(), width: width() };
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  });
  await page.goto("/home");

  // Everything in: Todo's and Chat's answers, and who's left to review.
  await expect(callout(page, "todo")).toBeVisible({ timeout: 10_000 });
  await expect(
    section(page, "To review").getByRole("list", {
      name: "Instructors to review",
    }),
  ).toBeVisible();

  type Shape = {
    parts: { column: string; title: string; top: number }[];
    width: number;
  };
  const [first, last] = await page.evaluate(() => {
    const store = window as unknown as {
      homeFirstPaint: Shape;
      homeParts: () => Shape;
    };
    return [store.homeFirstPaint, store.homeParts()] as const;
  });
  expect(first.parts.length).toBeGreaterThan(0);
  // The same columns, the same width.
  expect(last.width).toBe(first.width);
  for (const part of last.parts) {
    const painted = first.parts.find(
      (p) => p.column === part.column && p.title === part.title,
    );
    if (painted) {
      // Painted at the first paint: still where it was.
      expect(Math.abs(part.top - painted.top), part.title).toBeLessThan(1);
    } else {
      // Arrived later: under everything painted in its column.
      for (const p of first.parts.filter((p) => p.column === part.column))
        expect(part.top, `${part.title} under ${p.title}`).toBeGreaterThan(
          p.top,
        );
    }
  }

  // The title never moved, from its first frame: the columns it painted
  // in were the ones the page kept.
  const titleLefts = () =>
    page.evaluate(() => [
      ...(window as unknown as { homeTitleLefts: Set<number> }).homeTitleLefts,
    ]);
  const firstVisit = await titleLefts();
  expect(firstVisit).toHaveLength(1);

  // Coming back, the title paints where the settled page had it, before
  // the plans and the terms are read, and stays there.
  await page.reload();
  await expect(callout(page, "todo")).toBeVisible({ timeout: 10_000 });
  await expect(section(page, "To review")).toBeVisible();
  const settled = await page
    .getByRole("main")
    .getByRole("heading", { level: 1 })
    .boundingBox();
  if (!settled) throw new Error("expected the title");
  expect(await titleLefts()).toEqual([Math.round(settled.x)]);
});

test("signed in: this week by class, checked off with Undo", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/home");

  // Before ELMS: no week to show, and Set up's row says how to see it here.
  await expect(callout(page, "todo")).toContainText(
    "Connect ELMS to see what's due",
    { timeout: 10_000 },
  );
  await expect(section(page, /^This week/)).toHaveCount(0);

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

  // A task of your own is under "Your tasks", said whole beside its title.
  const saved = await page.evaluate(async () => {
    const dueDate = new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/New_York",
    }).format(new Date());
    const response = await fetch("/api/todo/save-task", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        uid: `own-${crypto.randomUUID()}`,
        title: "Buy a calculator",
        courseCode: null,
        dueDate,
        dueTime: 23 * 60,
      }),
    });
    return ((await response.json()) as { status: string }).status;
  });
  expect(saved).toBe("saved");
  await page.goto("/home");
  const yours = week
    .locator("li[data-home-class]")
    .filter({ hasText: "Buy a calculator" })
    .getByText("Your tasks", { exact: true });
  await expect(yours).toBeVisible();
  expect(await yours.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );

  // No plan anywhere: Today is one row that starts your schedule, on the
  // column's edge, saying so once, and there's no sign-in row.
  const today = section(page, "Today");
  await expect(today).toContainText("No classes planned yet");
  const start = today.getByRole("link", { name: /^Build your .*schedule$/ });
  await expect(start).toHaveAttribute("href", /^\/schedule/);
  await expect(today.getByText(/Build your .*schedule/)).toHaveCount(1);
  await expect(page.locator('[data-slot="empty-state"]')).toHaveCount(0);
  await expect(callout(page, "sign-in")).toHaveCount(0);
  // No classes over, so nobody to review: To review is still there, a
  // phone's way to Reviews, its title, its link and one quiet line.
  const review = section(page, "To review");
  await expect(review).toContainText("Nobody to review.");
  await expect(review.getByRole("link")).toHaveCount(1);
});

test("signed in with plans, everyone reviewed: nobody to review, in one quiet line", async ({
  page,
}) => {
  await page.clock.setFixedTime(new Date("2026-09-28T13:00:00Z"));
  await withDemoPlans(page);
  await signIn(page);
  await page.goto("/home");
  // The demo's summer classes are over: their instructors are to review.
  const review = section(page, "To review");
  const list = review.getByRole("list", { name: "Instructors to review" });
  await expect(list).toBeVisible({ timeout: 10_000 });
  const people = await list.locator("li[data-glide-item]").evaluateAll((rows) =>
    rows.map((row) => ({
      name: row.querySelector("[data-private]")?.textContent ?? "",
      course: row.querySelector(".ident")?.textContent ?? "",
    })),
  );
  expect(people.length).toBeGreaterThan(0);

  // You've written a review of each, waiting for a person to read it.
  await page.route("**/api/reviews/mine", (route) =>
    route.fulfill({
      json: {
        reviews: people.map(({ name, course }, i) => ({
          id: `review${String(i).padStart(16, "0")}`,
          instructorId: name.toLowerCase().replaceAll(" ", "-"),
          instructorName: name,
          reviewedName: name,
          course,
          termId: null,
          rating: 4,
          grade: null,
          body: "Clear lectures.",
          status: "held",
          reason: null,
          pendingEdit: null,
          createdAt: "2026-09-20T12:00:00.000Z",
          publishedAt: null,
          editedAt: null,
        })),
      },
    }),
  );
  await page.reload();
  // To review stays, the phone's way to Reviews: its title, its link and
  // one quiet line, in the row its list held.
  await expect(review).toContainText("Nobody to review.", { timeout: 10_000 });
  await expect(list).toHaveCount(0);
  await expect(review.getByRole("link")).toHaveCount(1);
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
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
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
  // one width in the stand-in mono and another once Geist Mono came (it
  // swaps in, unpreloaded), and the title beside it moved 3px at 0.83s. The
  // stand-in takes Geist Mono's room: 58.8px for seven letters at 14px
  // (src/styles/fonts.css).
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
