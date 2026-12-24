import { expect, type Page, test } from "@playwright/test";
import { withDemoPlans } from "./demo-plans";
import { signInContext } from "./test-user";

/** A page's first load: a cold dev server in CI is slower than 5s. */
const LOAD = { timeout: 20_000 };

// Todo's and Chat's signed-out pages and Plan's first visit come from the
// Worker (~/features/site/first-visit), so they're read, scrolled and signed
// in from before any of the page's code is in, and stay put as it takes over.

/** Holds every script back until the test lets them through. */
async function holdScripts(page: Page): Promise<() => void> {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await held;
    await route.fallback();
  });
  return release;
}

/** Counts the frames with no page in them, once there's been one. */
async function watchForBlanks(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const w = window as unknown as { blanks: number };
    w.blanks = 0;
    let seen = false;
    const frame = () => {
      const drawn = [...document.querySelectorAll("main h1")].some((el) =>
        el.checkVisibility(),
      );
      if (seen && !drawn) w.blanks += 1;
      seen ||= drawn;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  return () =>
    page.evaluate(() => (window as unknown as { blanks: number }).blanks);
}

const DOORS = [
  { path: "/todo", title: "See what's due" },
  { path: "/chat", title: "Chat rooms for your classes" },
  { path: "/chat/CMSC351/0101?join=1", title: "CMSC351 chat" },
] as const;

for (const { path, title } of DOORS)
  test(`signed out, ${path} is there before its code, and stays put`, async ({
    page,
  }) => {
    // Short, so there's something to scroll.
    await page.setViewportSize({
      width: page.viewportSize()?.width ?? 1280,
      height: 480,
    });
    const blanks = await watchForBlanks(page);
    const release = await holdScripts(page);
    await page.goto(path, { waitUntil: "commit" });
    const heading = page.getByRole("heading", { level: 1, name: title });
    const signIn = page.getByRole("main").getByRole("link", {
      name: "Sign in (test mode)",
    });
    await expect(heading).toBeVisible(LOAD);
    await expect(signIn).toHaveAttribute(
      "href",
      new RegExp(`return=${encodeURIComponent(path)}$`),
    );
    await page.evaluate(() => window.scrollTo(0, 60));
    await expect
      .poll(() => page.evaluate(() => window.scrollY))
      .toBeGreaterThan(0);
    const places = async () => ({
      scroll: await page.evaluate(() => window.scrollY),
      heading: await heading.boundingBox(),
      signIn: await signIn.boundingBox(),
    });
    const before = await places();

    release();
    // The Worker's page gives way to the page's own, which is the same.
    await expect(page.locator("#first-frame-end")).toHaveCount(0, LOAD);
    await expect(signIn).toBeVisible();
    expect(await places()).toEqual(before);
    expect(await blanks()).toBe(0);
  });

for (const { path } of DOORS)
  test(`signed in, ${path} shows no signed-out page first`, async ({
    context,
    page,
    request,
    baseURL,
  }) => {
    await signInContext(context, request, baseURL ?? "", {
      pages: ["/todo", "/chat", "/chat/CMSC351/0101"],
    });
    await holdScripts(page);
    await page.goto(path, { waitUntil: "commit" });
    await expect(page.locator("#first-frame-end")).toBeAttached(LOAD);
    await expect(page.locator('[data-slot="google-button"]')).toHaveCount(0);
  });

test("Plan's first visit is there before its code, and its buttons come on where they are", async ({
  page,
}) => {
  const blanks = await watchForBlanks(page);
  const release = await holdScripts(page);
  await page.goto("/plan", { waitUntil: "commit" });
  const heading = page.getByRole("heading", {
    level: 1,
    name: "Start your four-year plan",
  });
  const start = page.getByRole("button", { name: "Start your plan" });
  const since = page.getByRole("combobox", { name: "I started at UMD in" });
  await expect(heading).toBeVisible(LOAD);
  await expect(start).toBeDisabled();
  await expect(since).toBeDisabled();
  const places = () =>
    Promise.all([heading, start, since].map((part) => part.boundingBox()));
  const before = await places();

  release();
  await expect(start).toBeEnabled(LOAD);
  await expect(since).toBeEnabled();
  expect(await places()).toEqual(before);
  expect(await blanks()).toBe(0);

  // Once there's a plan, the next load opens as it.
  await start.click();
  await expect(page).toHaveURL(/\/plan\/search/);
  await page.goto("/plan");
  await expect(heading).toHaveCount(0, LOAD);
});

test("the sample plan opens with no first visit before it", async ({
  page,
}) => {
  await holdScripts(page);
  await page.goto("/plan?demo=1", { waitUntil: "commit" });
  await expect(page.locator("#first-frame-end")).toBeAttached(LOAD);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(0);
});

test("an empty schedule's card is there before its code, and stays put", async ({
  page,
}) => {
  const release = await holdScripts(page);
  await page.goto("/schedule", { waitUntil: "commit" });
  const card = page.getByTestId("first-visit");
  const search = card.getByRole("button", { name: "Search for a course" });
  await expect(card).toBeVisible(LOAD);
  await expect(card).toContainText("Schedule A is empty");
  await expect(search).toBeDisabled();
  const places = async () => [
    await card.boundingBox(),
    await search.boundingBox(),
  ];
  const before = await places();

  release();
  await expect(search).toBeEnabled(LOAD);
  expect(await places()).toEqual(before);
  await search.click();
  await expect(page).toHaveURL(/\/schedule\/search/);
});

test("a schedule with classes never says it's empty first", async ({
  page,
}) => {
  await withDemoPlans(page);
  await holdScripts(page);
  await page.goto("/schedule", { waitUntil: "commit" });
  await expect(page.locator("#first-frame-end")).toBeAttached(LOAD);
  await expect(page.getByTestId("first-visit")).toBeHidden();
});

test("a shared schedule never says yours is empty first", async ({ page }) => {
  await holdScripts(page);
  await page.goto("/schedule?plan=x", { waitUntil: "commit" });
  await expect(page.locator("#first-frame-end")).toBeAttached(LOAD);
  await expect(page.getByTestId("first-visit")).toHaveCount(0);
});

for (const path of ["/todo", "/signin"])
  test(`a press on ${path}'s sign-in as the page takes over still signs in`, async ({
    page,
  }) => {
    await page.route("**/api/auth/google**", (route) =>
      route.fulfill({ contentType: "text/html", body: "Started" }),
    );
    const release = await holdScripts(page);
    await page.goto(path, { waitUntil: "commit" });
    const signIn = page
      .getByRole("main")
      .getByRole("link", { name: "Sign in (test mode)" });
    await signIn.hover(LOAD);
    await page.mouse.down();
    release();
    // Todo's own page is here, and sign-in knows nobody's signed in.
    await expect(page.locator("#first-frame-end")).toHaveCount(0, LOAD);
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
    await page.mouse.up();
    await expect(page).toHaveURL(/\/api\/auth\/google/);
  });

test("signed out, Settings is there before its code, and stays put", async ({
  page,
}) => {
  const release = await holdScripts(page);
  await page.goto("/settings", { waitUntil: "commit" });
  const last = page
    .getByRole("main")
    .getByRole("link", { name: "Travel times" });
  await expect(last).toBeVisible(LOAD);
  const before = await last.boundingBox();
  // Rows only an account has aren't offered.
  await expect(
    page.getByRole("main").getByRole("link", { name: "Notifications" }),
  ).toBeHidden();

  release();
  // Read from this device, so the page is its own by now.
  await expect(page.getByText("Typical pace")).toBeVisible(LOAD);
  expect(await last.boundingBox()).toEqual(before);
});
