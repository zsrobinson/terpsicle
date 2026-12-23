import { expect, type Locator, type Page, test } from "@playwright/test";
import { accountArea, pageHydrated } from "./account";
import { OPEN_VIEW, raiseDrawer, scheduleTools } from "./sidebar";
import { signInContext } from "./test-user";

// Only a phone's push (going deeper) and pop (coming back) animate, and, at
// any width, going into the app from the marketing page, through the router's
// view transitions (docs/decisions.md, "Navigation is instant; only a phone's
// push and pop move" and "The sample grows into the app"). Everything else is
// instant: another
// product or tab, every navigation on a desktop, and anything under Reduce
// Motion. `<html data-vt-type>` names the running one; the page records
// every type it shows. Search params that stay on one screen (typing)
// never animate.

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as Window & { __vtTypes?: string[] }).__vtTypes = seen;
    new MutationObserver((records) => {
      for (const record of records) {
        const type = (record.target as HTMLElement).dataset.vtType;
        if (type) seen.push(type);
      }
    }).observe(document, {
      attributes: true,
      subtree: true,
      attributeFilter: ["data-vt-type"],
    });
  });
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Every transition type the page has shown, in order. */
const types = (page: Page) =>
  page.evaluate(
    () => (window as Window & { __vtTypes?: string[] }).__vtTypes ?? [],
  );
/** Waits for the next transition's type, and for it to finish. */
async function nextType(page: Page, before: number): Promise<string> {
  await expect.poll(async () => (await types(page)).length).toBe(before + 1);
  await expect(page.locator("html")).not.toHaveAttribute("data-vt-type");
  return (await types(page))[before] ?? "";
}

/** No transition started: the new page is simply there. */
async function noTransition(page: Page, before: number) {
  // Longer than any transition would have taken to start and finish.
  await page.waitForTimeout(600);
  expect(await types(page)).toHaveLength(before);
  await expect(page.locator("html")).not.toHaveAttribute("data-vt-type");
}

/** The page's code is running: "Sign in" appears once /api/me answers. */
async function hydrated(page: Page) {
  await pageHydrated(page);
  await expect(
    accountArea(page).getByRole("link", { name: "Sign in" }),
  ).toBeVisible();
}

const result = (page: Page, code: string) =>
  page.locator(`[data-course-result="${code}"]`).first();
const searchBox = (page: Page) =>
  page.getByRole("combobox", { name: "Search courses" });

async function openSearch(page: Page) {
  await page.goto("/schedule/search?demo=1&q=cmsc13");
  // A phone's drawer rests at peek on arrival: raised, the results show.
  if ((page.viewportSize()?.width ?? 0) < 768) await raiseDrawer(page);
  // Results wait for the term's whole catalog, after a cold page's modules:
  // waited for as the click on one will.
  await result(page, "CMSC131").waitFor();
}

const PHONE_ONLY = "the scheduler animates its own moves on phones only";

test("a course pushes in from search, Back pops it, and typing doesn't move", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, PHONE_ONLY);
  await openSearch(page);
  const start = (await types(page)).length;

  await result(page, "CMSC131").click();
  await expect(page.locator(OPEN_VIEW)).toHaveText("CMSC131");
  expect(await nextType(page, start)).toBe("push");
  // The row and the header shared a name only while it ran.
  await expect(page.locator('[style*="view-transition-name"]')).toHaveCount(0);

  await page.goBack();
  await expect(page.locator(OPEN_VIEW)).toHaveCount(0);
  expect(await nextType(page, start + 1)).toBe("pop");

  await searchBox(page).fill("cmsc4");
  await expect(page).toHaveURL(/q=cmsc4/);
  await searchBox(page).fill("math");
  await expect(page).toHaveURL(/q=math/);
  expect(await types(page)).toHaveLength(start + 2);
});

test("another rail tab switches instantly", async ({ page, isMobile }) => {
  test.skip(!isMobile, PHONE_ONLY);
  await openSearch(page);
  const start = (await types(page)).length;
  // A phone's strip: from Search to Courses.
  await scheduleTools(page)
    .getByRole("button", { name: "Courses", exact: true })
    .click();
  await expect(page).toHaveURL(/\/schedule\/courses/);
  await noTransition(page, start);
});

test("on a desktop the scheduler moves without one, so the calendar takes a click at once", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop layout");
  await openSearch(page);
  const start = (await types(page)).length;
  // Everything a panel plays, on every frame: an animation, a transition or
  // a script's own `animate()`. It should simply be there.
  await page.evaluate(() => {
    const moves = new Set<string>();
    Object.assign(window, { __panelMoves: moves });
    const look = () => {
      for (const layer of document.querySelectorAll("[data-layer]"))
        for (const a of layer.getAnimations())
          moves.add(
            a instanceof CSSAnimation
              ? a.animationName
              : a instanceof CSSTransition
                ? a.transitionProperty
                : "animate()",
          );
      requestAnimationFrame(look);
    };
    look();
  });
  await result(page, "CMSC131").click();
  await expect(page.locator(OPEN_VIEW)).toHaveText("CMSC131");
  await page.goBack();
  await expect(page.locator(OPEN_VIEW)).toHaveCount(0);
  expect(
    await page.evaluate(() => [
      ...(window as unknown as { __panelMoves: Set<string> }).__panelMoves,
    ]),
  ).toEqual([]);
  // Right away, a point on the calendar is the calendar's: while a
  // transition plays, every point would be <html>'s instead.
  const hit = await page
    .getByRole("region", { name: "Week calendar" })
    .locator('[data-day="M"]')
    .evaluate((column) => {
      const box = column.getBoundingClientRect();
      const at = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return at !== null && column.contains(at);
    });
  expect(hit).toBe(true);
  expect(await types(page)).toHaveLength(start);
});

test("another product switches instantly", async ({ page, isMobile }) => {
  test.skip(isMobile, "the family bar's product links are the desktop's");
  await page.goto("/reviews");
  await hydrated(page);
  const start = (await types(page)).length;
  await page
    .getByRole("navigation", { name: "Products" })
    .getByRole("link", { name: "Plan" })
    .click();
  await expect(page).toHaveURL(/\/plan/);
  await noTransition(page, start);
});

test("a sheet and the drawer keep their own motion: no transition", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "the phone's term sheet and drawer");
  await openSearch(page);
  const start = (await types(page)).length;
  // The bar's term and plan open as a sheet on a phone.
  await page
    .locator("[data-family-bar]")
    .getByRole("button", { name: /^Spring 2027/ })
    .click();
  const sheet = page.locator('[data-slot="action-sheet"]');
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  const drawer = page.locator("[data-workbench-drawer]");
  const snap = await drawer.getAttribute("data-snap");
  await drawer.getByRole("button", { name: /the panel$/ }).click();
  await expect(drawer).not.toHaveAttribute("data-snap", snap ?? "");
  expect(await types(page)).toHaveLength(start);
});

test("a course in Reviews pushes its page on a phone, and Back pops it; a desktop's are instant", async ({
  page,
  isMobile,
}) => {
  await page.goto("/reviews");
  await hydrated(page);
  const row = page.getByRole("link", { name: /^CMSC351/ }).first();
  await expect(row).toBeVisible();
  const start = (await types(page)).length;
  await row.click();
  await expect(page).toHaveURL(/\/reviews\/cmsc351$/);
  if (isMobile) expect(await nextType(page, start)).toBe("push");
  else await noTransition(page, start);
  await page.goBack();
  await expect(page).toHaveURL(/\/reviews$/);
  if (isMobile) expect(await nextType(page, start + 1)).toBe("pop");
  else await noTransition(page, start);
});

/** Chat's finder, with CMSC131 as the top course: Enter opens its room. */
async function findCourse(page: Page, isMobile: boolean): Promise<Locator> {
  // A desktop's finder is already there, above its rooms.
  if (isMobile)
    await page.getByRole("button", { name: "Find a course" }).click();
  const box = page.getByRole("searchbox", { name: "Find a course's chat" });
  await box.fill("cmsc131");
  await expect(
    page.getByRole("list", { name: "Courses" }).getByRole("button").first(),
  ).toContainText("CMSC131");
  return box;
}

test("a Chat room opens with a push and closes with a pop on a phone, instantly on a desktop", async ({
  page,
  isMobile,
}) => {
  // Someone new, with no classes: the finder opens any course's room.
  await page.goto("/privacy");
  const userId = `e2evt${Math.random().toString(36).slice(2, 10)}`;
  const next = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/chat" }),
    });
    const body: { return?: string } = await response.json();
    return body.return ?? "";
  }, userId);
  await page.goto(next);
  const box = await findCourse(page, isMobile);
  const start = (await types(page)).length;
  await box.press("Enter");
  // Not joined yet, so it's the room's messages that show, over "Join".
  await expect(page.getByRole("log", { name: "Messages" })).toBeVisible();
  if (isMobile) expect(await nextType(page, start)).toBe("push");
  else await noTransition(page, start);
  // The room is in its place from the first frame: no slide of its own.
  expect(
    await page
      .getByRole("log", { name: "Messages" })
      .evaluate((log) => log.closest("section")?.getAnimations().length ?? 0),
  ).toBe(0);

  if (isMobile)
    await page
      .getByRole("link", { name: /Your classes/ })
      .first()
      .click();
  else await page.goBack();
  await expect(page).toHaveURL((url) => !url.searchParams.has("room"));
  if (isMobile) expect(await nextType(page, start + 1)).toBe("pop");
  else await noTransition(page, start);
});

/** The marketing page, once its links open the app without a page load. */
async function marketing(page: Page): Promise<Locator> {
  await page.goto("/?stay");
  await expect(page.locator('[data-marketing="ready"]')).toBeAttached();
  const links = page
    .getByRole("main")
    .getByRole("link", { name: "View schedule" });
  // The scheduler's modules, on a cold dev server.
  await expect(links.first()).toHaveAttribute("data-app-link", "ready", {
    timeout: 30_000,
  });
  return links;
}
const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });

test("the marketing page's sample grows into the app, and Back is instant", async ({
  page,
}) => {
  const links = await marketing(page);
  const start = (await types(page)).length;
  await links.first().click();
  await expect(calendar(page)).toBeVisible({ timeout: 20_000 });
  expect(await nextType(page, start)).toBe("enter");
  // The sample and the page shared a name only while it ran.
  await expect(page.locator('[style*="view-transition-name"]')).toHaveCount(0);

  await page.goBack();
  await expect(page.locator("[data-vt-sample]")).toBeVisible();
  await noTransition(page, start + 1);
});

test("with no sample on screen, the app is simply there", async ({ page }) => {
  const links = await marketing(page);
  const start = (await types(page)).length;
  // The way in after the facts, past the story and its sample.
  const last = links.last();
  await last.scrollIntoViewIfNeeded();
  await last.focus();
  await expect(last).toHaveAttribute("data-app-link", "ready");
  await last.press("Enter");
  await expect(calendar(page)).toBeVisible({ timeout: 20_000 });
  await noTransition(page, start);
});

/**
 * Whether `pane` slides by itself where the browser has no typed transitions:
 * the rule that stops it elsewhere (src/styles/transitions.css) is taken out
 * first, so this says the same in every browser.
 */
const slidesItself = (pane: Locator) =>
  pane.evaluate((el) => {
    for (const sheet of document.styleSheets)
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (
          rule instanceof CSSSupportsRule &&
          rule.cssText.includes("[data-vt-fallback]")
        )
          sheet.deleteRule(i);
      }
    return getComputedStyle(el).animationName !== "none";
  });

test("without typed transitions, Chat's panes slide themselves on a phone, but not as the page opens", {
  tag: "@phone",
}, async ({ page, context, request, baseURL, isMobile }) => {
  test.skip(!isMobile, "a desktop's panes are side by side");
  await signInContext(context, request, baseURL ?? "");
  await page.goto("/chat");
  const box = await findCourse(page, isMobile);
  const list = page.getByRole("navigation", { name: "Rooms" });
  // By its way back, there before its messages are: those come over a socket,
  // which WebKit opens signed out (signInContext), and the pane slides first.
  const roomIn = (at: Page) =>
    at
      .locator("section")
      .filter({ has: at.getByRole("link", { name: /Your classes/ }) });
  const room = roomIn(page);
  // docs/RULES.md §10: nothing animates on first paint.
  expect(await slidesItself(list)).toBe(false);
  await box.press("Enter");
  await expect(room).toBeVisible();
  expect(await slidesItself(room)).toBe(true);
  const link = page.url();
  await page
    .getByRole("link", { name: /Your classes/ })
    .first()
    .click();
  await expect(list).toBeVisible();
  expect(await slidesItself(list)).toBe(true);

  // The room's own link, opened as a page of its own.
  const linked = await context.newPage();
  linked.on("pageerror", (error) => errors.push(error.message));
  await linked.goto(link);
  // A page of its own loads all of Chat's modules from the dev server,
  // one request each: about 2 s here, over 5 s on CI's runners.
  await expect(roomIn(linked)).toBeVisible({ timeout: 20_000 });
  expect(await slidesItself(roomIn(linked))).toBe(false);
  // A poll still on its way as the test ends isn't its failure.
  await context.unrouteAll({ behavior: "ignoreErrors" });
});

test.describe("under Reduce Motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("push and pop are instant: no transition starts", async ({
    page,
    isMobile,
  }) => {
    test.skip(!isMobile, PHONE_ONLY);
    await openSearch(page);
    const start = (await types(page)).length;
    await result(page, "CMSC131").click();
    await expect(page.locator(OPEN_VIEW)).toHaveText("CMSC131");
    await noTransition(page, start);
    await page.goBack();
    await expect(page.locator(OPEN_VIEW)).toHaveCount(0);
    await noTransition(page, start);
  });

  test("the app is simply there from the marketing page", async ({ page }) => {
    const links = await marketing(page);
    const start = (await types(page)).length;
    await links.first().click();
    await expect(calendar(page)).toBeVisible({ timeout: 20_000 });
    await noTransition(page, start);
  });

  test("another tab is instant too", async ({ page, isMobile }) => {
    test.skip(!isMobile, PHONE_ONLY);
    await openSearch(page);
    const start = (await types(page)).length;
    await scheduleTools(page)
      .getByRole("button", { name: "Courses", exact: true })
      .click();
    await expect(page).toHaveURL(/\/schedule\/courses/);
    await noTransition(page, start);
  });
});
