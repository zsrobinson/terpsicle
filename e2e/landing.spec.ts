import { expect, type Page, test } from "@playwright/test";
import { openFeedback, pageHydrated } from "./account";
import { withDemoPlans } from "./demo-plans";
import { settledOnSchedule } from "./schedule-calendar";

// `/` and the pages around the scheduler (docs/V2.md §1–§2): first visits
// see the marketing page, and Back from the app returns to it; anyone with
// something of their own saved, or a session, goes straight to /schedule
// without the marketing page showing first; `/?stay` always shows it.

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const marketingHeading = (page: Page) =>
  page.getByRole("heading", {
    name: "Free planning tools for UMD students",
    level: 1,
  });
/** The scheduler's calendar: the week, or on a phone the day's agenda. */
const scheduler = (page: Page) =>
  page.getByRole("region", { name: /^(Week calendar|\w+day's classes)$/ });

/** The scheduler's own schedule, on screen: what a first visit to it makes. */
const firstSchedule = (page: Page) =>
  page
    .getByText("Schedule A", { exact: true })
    .filter({ visible: true })
    .first();

/** Resolves once this browser holds courses and the scheduler has set the flag. */
async function returning(page: Page): Promise<void> {
  await withDemoPlans(page);
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("terpsicle:returning")),
    )
    .toBe("1");
}

/**
 * Flags, across navigations in this tab, any moment the marketing page was
 * on screen. The check hides the page until it decides, so a redirect
 * must never set it.
 */
function watchForMarketing(): void {
  const check = () => {
    const shown =
      !document.documentElement.hasAttribute("data-landing") &&
      document.querySelector("[data-marketing]") !== null;
    if (shown) sessionStorage.setItem("saw-marketing", "1");
  };
  new MutationObserver(check).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
  });
}

async function sawMarketing(page: Page): Promise<boolean> {
  return page.evaluate(() => sessionStorage.getItem("saw-marketing") === "1");
}

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`a first visit reads the marketing page, looks at the scheduler, and Back returns to the page (motion: ${reducedMotion})`, {
    tag: "@critical",
  }, async ({ page }) => {
    await page.emulateMedia({ reducedMotion });
    await page.goto("/");
    await expect(marketingHeading(page)).toBeVisible();
    await expect(page).toHaveTitle(
      "Terpsicle: the UMD class scheduler, with reviews, chats and more",
    );
    // Still shown once the app has hydrated: the check never runs twice.
    await page.waitForLoadState("networkidle");
    await expect(page.locator("html")).not.toHaveAttribute("data-landing");
    await expect(marketingHeading(page)).toBeVisible();

    // The facts section's button, so there's a place on the page to return to.
    const entries = await page.evaluate(() => history.length);
    const view = page.getByRole("link", { name: "View schedule" }).last();
    await view.scrollIntoViewIfNeeded();
    await expect(view).toBeInViewport();
    const read = await page.evaluate(() => scrollY);
    expect(read).toBeGreaterThan(500);
    await view.click();
    await settledOnSchedule(page);
    // One step on, however many addresses it settled through.
    expect(await page.evaluate(() => history.length)).toBe(entries + 1);
    await expect(scheduler(page)).toBeVisible();
    // The empty schedule the scheduler makes isn't theirs.
    await expect(firstSchedule(page)).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(view).toBeInViewport();
    await expect
      .poll(() => page.evaluate((y) => Math.abs(scrollY - y), read))
      .toBeLessThan(80);
    // Forward and Back again: neither is ever sent on.
    await page.goForward();
    await expect(scheduler(page)).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/$/);
    await expect(marketingHeading(page)).toBeAttached();
    // And one more leaves the site.
    await page.goBack();
    await expect(page).toHaveURL("about:blank");
  });
}

test("with a schedule of their own, / opens the scheduler", {
  tag: "@critical",
}, async ({ page }) => {
  await returning(page);
  await page.addInitScript(watchForMarketing);
  // The redirect carries the query along; the scheduler's own address, once
  // settled, doesn't.
  const redirected = page.waitForRequest(
    (request) =>
      request.isNavigationRequest() &&
      request.url().endsWith("/schedule?utm_source=flyer"),
  );
  await page.goto("/?utm_source=flyer");
  await redirected;
  await settledOnSchedule(page);
  await expect(scheduler(page)).toBeVisible();
  expect(await sawMarketing(page)).toBe(false);
});

test("a page loaded by Back shows the marketing page, whatever's saved", async ({
  page,
}) => {
  await page.goto("/");
  await expect(marketingHeading(page)).toBeVisible();
  // Opened as its own page, so Back loads `/` anew.
  await returning(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/$/);
  await expect(marketingHeading(page)).toBeVisible();
});

test("without the returning flag, saved plans still skip the marketing page", {
  tag: "@critical",
}, async ({ page }) => {
  await returning(page);
  await page.evaluate(() => localStorage.removeItem("terpsicle:returning"));

  await page.addInitScript(watchForMarketing);
  await page.goto("/");
  await settledOnSchedule(page);
  await expect(scheduler(page)).toBeVisible();
  expect(await sawMarketing(page)).toBe(false);
  // Finding them put the flag back for next time.
  expect(
    await page.evaluate(() => localStorage.getItem("terpsicle:returning")),
  ).toBe("1");
});

/**
 * Sends a session cookie with every request. `__Host-` cookies need HTTPS
 * to be stored, and the dev server is plain HTTP; the Worker only checks
 * that the header carries one.
 */
async function signIn(page: Page): Promise<void> {
  await page.context().setExtraHTTPHeaders({ Cookie: "__Host-session=e2e" });
}

test("a session cookie goes straight to the scheduler", {
  tag: "@critical",
}, async ({ page }) => {
  await signIn(page);
  const response = await page.goto("/");
  expect(response?.url()).toMatch(/\/schedule$/);
  await expect(scheduler(page)).toBeVisible();
});

test("/?stay shows the marketing page, even to someone returning", {
  tag: "@critical",
}, async ({ page }) => {
  await returning(page);
  await signIn(page);
  await page.goto("/?stay");
  await expect(marketingHeading(page)).toBeVisible();
  await expect(page).toHaveURL(/\/\?stay$/);
});

for (const [path, heading, title] of [
  ["/reviews", "Reviews", "Reviews: UMD courses and instructors · Terpsicle"],
  ["/chat", "Chat rooms for your classes", "Chat · Terpsicle"],
  ["/privacy", "Privacy", "Privacy · Terpsicle"],
  ["/terms", "Terms of use", "Terms of use · Terpsicle"],
] as const) {
  test(`${path} is its own page, outside the scheduler`, async ({ page }) => {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: heading, level: 1 }),
    ).toBeVisible();
    await expect(page).toHaveTitle(title);
    await expect(page.locator("[data-app-shell]")).toHaveCount(0);
  });
}

// Admins only (V2 §10): a signed-out visit goes to sign in first. The
// admin's own page (outside the scheduler) and everyone else's 404 are in
// e2e/admin.spec.ts.
test("/admin sends a signed-out visitor to sign in, and back afterwards", {
  tag: "@critical",
}, async ({ page }) => {
  const response = await page.goto("/admin");
  await expect(page).toHaveURL(/\/signin\?return=%2Fadmin$/);
  expect(
    (await response?.request().redirectedFrom()?.response())?.status(),
  ).toBe(302);
  await expect(
    page.getByRole("heading", { name: "Sign in", level: 1 }),
  ).toBeVisible();
  await expect(page.locator("[data-app-shell]")).toHaveCount(0);
});

test("/privacy and /terms show the contact address in words, never whole", async ({
  page,
  request,
}) => {
  const address = ["admin", "terpsicle.com"].join("@");
  for (const path of ["/privacy", "/terms"]) {
    const html = await (await request.get(path)).text();
    expect(html).toContain("admin [at] terpsicle.com");
    expect(html).not.toContain(address);
  }

  await page.goto("/privacy");
  await expect(
    page.getByText(
      "We don't sell or share your data or link analytics to your account.",
    ),
  ).toBeVisible();
  // "Email us" builds the mailto: only on click, so the hydrated page
  // doesn't hold the address either.
  await expect(page.getByRole("button", { name: "Email us" })).toBeVisible();
  expect(await page.content()).not.toContain(address);
});

// "Terms of use" is long enough that the footer's four links wrapped there.
test("/terms on the narrowest phone: the footer on one line, and its name in the bar", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/terms");
  await pageHydrated(page);
  const links = page.getByRole("contentinfo").getByRole("link");
  await expect(links).toHaveCount(4);
  const lines = await links.evaluateAll((all) =>
    all.map((link) => {
      const words = document.createRange();
      words.selectNodeContents(link);
      return words.getClientRects().length;
    }),
  );
  expect(lines).toEqual([1, 1, 1, 1]);
  // Scrolled past its title, the bar names the page by the same words.
  await links.last().scrollIntoViewIfNeeded();
  await expect(page.locator("[data-slot=app-bar] [data-page-name]")).toHaveText(
    "Terms of use",
  );
});

// The terms sit beside the privacy page in every reading page's footer.
// Nothing asks anyone to accept them: sign-in links Privacy for the
// details, and that's all (docs/decisions.md, "Privacy and terms: plain
// words, nothing to accept").
test("/terms is a footer link away from /privacy, and sign-in asks nobody to agree", async ({
  page,
}) => {
  await page.goto("/privacy");
  const footer = page.getByRole("contentinfo");
  await footer.getByRole("link", { name: "Terms of use" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(
    page.getByRole("heading", { name: "Terms of use", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByText("There's nothing to sign or accept."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "No guarantees", level: 2 }),
  ).toBeVisible();
  await footer.getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect(
    page.getByRole("heading", { name: "Privacy", level: 1 }),
  ).toBeVisible();

  await page.goto("/signin");
  await expect(page.getByRole("main").getByText(/agree/i)).toHaveCount(0);
  await expect(
    page.getByRole("main").getByRole("link", { name: "Privacy" }).first(),
  ).toHaveAttribute("href", "/privacy");
});

test("an unknown path says so and offers the products", {
  tag: "@critical",
}, async ({ page }) => {
  const response = await page.goto("/schedule/nowhere");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Nothing's at this address", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("/schedule/nowhere")).toBeVisible();
  // Nothing here reads like a course or an instructor: no guess.
  await expect(page.getByText("Did you mean")).toHaveCount(0);
  // A broken link is what people report: Feedback is here, at every width.
  await openFeedback(page);
  const feedback = page.getByRole("dialog", { name: "Send feedback" });
  await expect(feedback).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(feedback).toBeHidden();
  await page
    .getByRole("navigation", { name: "Where to go" })
    .getByRole("link", { name: "Schedule" })
    .click();
  await settledOnSchedule(page);
});

test("a dead address that names a course offers it", async ({ page }) => {
  const response = await page.goto("/class/cmsc-351");
  expect(response?.status()).toBe(404);
  // In the server's page: the match is never added after the first paint.
  await expect(page.getByText(/Did you mean CMSC351/)).toBeVisible();
  await page.getByRole("link", { name: "View CMSC351" }).click();
  await expect(page).toHaveURL(/\/schedule\/course\/CMSC351/);
});

test("a dead address that names an instructor offers their reviews", async ({
  page,
}) => {
  const response = await page.goto("/professor/ashdown-keiko");
  expect(response?.status()).toBe(404);
  await expect(page.getByText(/Did you mean .*Ashdown/)).toBeVisible();
  await expect(
    page.getByRole("link", { name: "View reviews" }),
  ).toHaveAttribute("href", "/reviews/ashdown-keiko");
});

test("the missing page's products are drawn once, the list the size it stays", async ({
  page,
}) => {
  // Review round 18: on a first visit to /generate the list of products
  // grew a row as the account's flags came, and moved 58px at 0.8–1.3s.
  await page.route("**/api/me", async (route) => {
    await new Promise((done) => setTimeout(done, 1500));
    await route.continue();
  });
  await page.addInitScript(() => {
    const seen: number[] = [];
    (window as unknown as { __heights: number[] }).__heights = seen;
    const look = () => {
      const list = document.querySelector('nav[aria-label="Where to go"] ul');
      const h = list ? Math.round(list.getBoundingClientRect().height) : 0;
      if (h > 0 && seen.at(-1) !== h) seen.push(h);
      if (performance.now() < 8000) requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto("/generate");
  await expect(
    page.getByRole("heading", { name: "Nothing's at this address", level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Where to go" }).getByRole("link", {
      name: /^Plan/,
    }),
  ).toBeVisible({ timeout: 10_000 });
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(
      () => (window as unknown as { __heights: number[] }).__heights,
    ),
  ).toHaveLength(1);
});
