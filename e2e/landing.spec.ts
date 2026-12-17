import { expect, type Page, test } from "@playwright/test";
import { accountArea } from "./account";

// `/` and the pages around the scheduler (docs/V2.md §1–§2): first visits
// see the marketing page; anyone with a saved plan or a session goes straight
// to /schedule without the marketing page showing first; `/?stay` always
// shows it.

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
/** The scheduler's calendar: on screen on desktop and phones alike. */
/** The scheduler's calendar: the week, or on a phone the day's agenda. */
const scheduler = (page: Page) =>
  page.getByRole("region", { name: /^(Week calendar|\w+day's classes)$/ });

/** Resolves once the scheduler has saved its first plan and set the flag. */
async function returning(page: Page): Promise<void> {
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

test("a first visit sees the marketing page; after that, / opens the scheduler", async ({
  page,
}) => {
  await page.goto("/");
  await expect(marketingHeading(page)).toBeVisible();
  await expect(page).toHaveTitle(
    "Terpsicle: the UMD class scheduler, with reviews, chats and more",
  );
  // Still shown once the app has hydrated: the check never runs twice.
  await page.waitForLoadState("networkidle");
  await expect(page.locator("html")).not.toHaveAttribute("data-landing");
  await expect(marketingHeading(page)).toBeVisible();

  // The hero's button (the facts section repeats it).
  await page.getByRole("link", { name: "View schedule" }).first().click();
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(scheduler(page)).toBeVisible();
  // The scheduler saved a plan and set the returning flag.
  await returning(page);

  await page.addInitScript(watchForMarketing);
  await page.goto("/?utm_source=flyer");
  await expect(page).toHaveURL(/\/schedule\?utm_source=flyer$/);
  await expect(scheduler(page)).toBeVisible();
  expect(await sawMarketing(page)).toBe(false);
});

test("without the returning flag, saved plans still skip the marketing page", async ({
  page,
}) => {
  await page.goto("/schedule");
  await returning(page);
  await page.evaluate(() => localStorage.removeItem("terpsicle:returning"));

  await page.addInitScript(watchForMarketing);
  await page.goto("/");
  await expect(page).toHaveURL(/\/schedule$/);
  await expect(scheduler(page)).toBeVisible();
  expect(await sawMarketing(page)).toBe(false);
  // Counting plans put the flag back for next time.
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

test("a session cookie goes straight to the scheduler", async ({ page }) => {
  await signIn(page);
  const response = await page.goto("/");
  expect(response?.url()).toMatch(/\/schedule$/);
  await expect(scheduler(page)).toBeVisible();
});

test("/?stay shows the marketing page, even to someone returning", async ({
  page,
}) => {
  await page.goto("/schedule");
  await returning(page);
  await signIn(page);
  await page.goto("/?stay");
  await expect(marketingHeading(page)).toBeVisible();
  await expect(page).toHaveURL(/\/\?stay$/);
});

test("the sidebar names every product, and folded, its marks still do", async ({
  page,
  isMobile,
}) => {
  await page.goto("/schedule");
  const tabs = page.getByRole("navigation", { name: "Where to go" });
  if (isMobile) {
    // A phone's tab bar names them, Home first, where you are current;
    // Reviews is a part of Home there.
    await expect(tabs).toBeHidden();
    const bar = page.getByRole("navigation", { name: "Tab bar" });
    for (const name of ["Home", "Schedule", "Chat", "Todo"])
      await expect(bar.getByRole("link", { name })).toBeVisible();
    await expect(bar.getByRole("link", { name: "Reviews" })).toHaveCount(0);
    await expect(bar.getByRole("link", { name: "Schedule" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await bar.getByRole("link", { name: "Home" }).click();
    await page
      .getByRole("main")
      .getByRole("link", { name: "View reviews" })
      .click();
    await expect(
      page.getByRole("heading", {
        name: "Terpsicle Reviews",
        level: 1,
      }),
    ).toBeVisible();
    return;
  }
  // From md, the sidebar names them, Home first, where you are current.
  for (const name of ["Home", "Schedule", "Reviews", "Chat", "Plan", "Todo"])
    await expect(tabs.getByRole("link", { name })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Schedule" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  // Narrower, it folds to its marks, which keep their names.
  await page.setViewportSize({ width: 900, height: 800 });
  await expect(tabs.getByRole("link", { name: "Reviews" })).toBeVisible();
  await tabs.getByRole("link", { name: "Reviews" }).click();
  await expect(
    page.getByRole("heading", {
      name: "Terpsicle Reviews",
      level: 1,
    }),
  ).toBeVisible();
});

for (const [path, heading, title] of [
  [
    "/reviews",
    "Terpsicle Reviews",
    "UMD course and instructor reviews · Terpsicle",
  ],
  ["/chat", "Chat rooms for your classes", "Chat · Terpsicle"],
  ["/privacy", "Privacy", "Privacy · Terpsicle"],
  ["/terms", "Terms", "Terms · Terpsicle"],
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
test("/admin sends a signed-out visitor to sign in, and back afterwards", async ({
  page,
}) => {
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
      "We don't sell or share your data, and analytics are anonymous.",
    ),
  ).toBeVisible();
  // "Email us" builds the mailto: only on click, so the hydrated page
  // doesn't hold the address either.
  await expect(page.getByRole("button", { name: "Email us" })).toBeVisible();
  expect(await page.content()).not.toContain(address);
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
  await footer.getByRole("link", { name: "Terms" }).click();
  await expect(page).toHaveURL(/\/terms$/);
  await expect(
    page.getByRole("heading", { name: "Terms", level: 1 }),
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

test("an unknown path says so and offers the products", async ({ page }) => {
  const response = await page.goto("/schedule/nowhere");
  expect(response?.status()).toBe(404);
  await expect(
    page.getByRole("heading", { name: "Nothing's at this address", level: 1 }),
  ).toBeVisible();
  await expect(page.getByText("/schedule/nowhere")).toBeVisible();
  // Nothing here reads like a course or an instructor: no guess.
  await expect(page.getByText("Did you mean")).toHaveCount(0);
  // A broken link is what people report: the account menu keeps Feedback
  // and Support, at every width.
  await accountArea(page).getByRole("button").last().click();
  await expect(
    page.getByRole("menuitem", { name: "Send feedback" }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page
    .getByRole("navigation", { name: "Where to go" })
    .getByRole("link", { name: "Schedule" })
    .click();
  await expect(page).toHaveURL(/\/schedule$/);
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
