import { expect, type Page, test } from "@playwright/test";
import { frameHydrated, pageHydrated } from "./account";
import { signInNewUser } from "./test-user";

// What you do while a page is still loading counts. A tab tapped takes you
// there, whatever the page you're leaving then says about its own address: it
// fixes it in place once its data is in (Chat opens your last room, Plan drops
// the demo's param), and that once took the place of where the tap was going.
// And a page scrolled before its code is in stays where it was scrolled.

/**
 * Holds every answer from an address until it's let go. A page's own code is
 * its route's split part (`tsr-split` from the dev server, a chunk of its own
 * in a build): the route itself comes with the app.
 */
async function hold(page: Page, url: RegExp, json?: unknown) {
  let letGo = () => {};
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await page.route(url, async (route) => {
    await held;
    await (json ? route.fulfill({ json }) : route.continue());
  });
  return { asked: page.waitForRequest(url), letGo };
}

test("a product's tab clicked while Chat loads its rooms goes there", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's /chat stays the list");
  await signInNewUser(page, "/reviews");
  const rooms = await hold(page, /\/api\/chat\/unread/, {
    rooms: [
      {
        room: "202701:GEOL204",
        courseCode: "GEOL204",
        lastSeq: 3,
        unread: 0,
        lastMessageAt: "2026-12-01T12:00:00.000Z",
        muted: false,
      },
    ],
  });
  const plan = await hold(
    page,
    /\/routes\/_app\/plan\..*tsr-split|\/assets\/plan-[\w-]{8}\.js/,
  );
  await page.goto("/chat");
  await frameHydrated(page);
  await rooms.asked;

  await page.locator('[data-product-tab="plan"]').click();
  await expect(page).toHaveURL(/\/plan$/);
  // Its rooms arrive while Plan's code is still on its way.
  const answered = page.waitForResponse(/\/api\/chat\/unread/);
  rooms.letGo();
  await (await answered).finished();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  plan.letGo();
  await expect(
    page.getByRole("heading", { level: 1, name: "Start your four-year plan" }),
  ).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/plan$/);
});

test("Plan's tab tapped while the demo opens goes to the view under the course", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "the phone's tab bar");
  // The mock app's published data, which Plan opens its plans after.
  const data = await hold(
    page,
    /\/fixtures\/mock\/data-source|\/assets\/fixtures-/,
  );
  const view = await hold(
    page,
    /\/routes\/_app\/plan\.search.*tsr-split|\/assets\/plan\.search-[\w-]{8}\.js/,
  );
  await page.goto("/plan/course/CMSC131?demo=1&tab=search");
  await frameHydrated(page);
  await data.asked;

  await page
    .locator("[data-tab-bar]")
    .getByRole("link", { name: /^Plan/ })
    .click();
  await expect(page).toHaveURL(/\/plan\/search/);
  data.letGo();
  // The page fixes its address with the view's code still on its way.
  await expect(
    page.getByRole("region", { name: "Fall 2026", exact: true }),
  ).toBeAttached({ timeout: 20_000 });
  view.letGo();
  await expect(
    page.getByRole("searchbox", { name: "Search courses" }),
  ).toBeAttached({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/plan\/search/);
});

test("a page scrolled before its code is in stays there, and Back returns to it", {
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  test.info().annotations.length;
  await page.addInitScript(() => {
    const w = window as any; const log: string[] = JSON.parse(sessionStorage.getItem("L") ?? "[]"); w.L = log;
    const say = (m: string) => { log.push(`${Math.round(performance.now())} ${m}`); sessionStorage.setItem("L", JSON.stringify(log.slice(-60))); };
    say(`--- document ${location.pathname}`);
    for (const n of ["scrollTo", "scrollBy", "scroll"]) { const was = w[n]; w[n] = (...a: any[]) => { say(`${n} ${JSON.stringify(a)} ${String(new Error().stack).split("\n").slice(1, 4).join(" < ").replace(/http:..localhost:\d+.assets/g, "").slice(0, 200)}`); return was.apply(w, a); }; }
    for (const n of ["pushState", "replaceState"] as const) { const was = history[n]; history[n] = function (...a: any) { say(`${n} ${a[2]} ${JSON.stringify(a[0])?.slice(0, 120)}`); return was.apply(history, a); }; }
    addEventListener("popstate", () => say("popstate"));
    let last = ""; const f = () => { const s = `y${Math.round(scrollY)} doc${document.documentElement?.scrollHeight} ${location.pathname} h1:${document.querySelector("h1")?.textContent?.slice(0, 20)}`; if (s !== last) { last = s; say(s); } requestAnimationFrame(f); }; f();
  });
  let letGo = () => {};
  const held = new Promise<void>((resolve) => {
    letGo = resolve;
  });
  await page.route("**/*", async (route) => {
    if (route.request().resourceType() === "script") await held;
    await route.continue();
  });
  // The stand-in face throughout. WebKit lays a page out in it before the web
  // font, which takes a line more above where this reads: the browser then
  // scrolls 24px to keep the text in view where it was, before our code runs.
  await page.route("**/*.woff2", (route) => route.abort());
  // Held scripts hold its load event too.
  await page.goto("/privacy", { waitUntil: "commit" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  try {
  const scrolled = () => page.evaluate(() => Math.round(scrollY));
  // The server's page streams in: long enough to scroll once it's here.
  await expect
    .poll(() =>
      page.evaluate(() => {
        scrollTo(0, 300);
        return Math.round(scrollY);
      }),
    )
    .toBe(300);

  letGo();
  await pageHydrated(page);
  expect(await scrolled()).toBe(300);

  // Another page starts at its top (Reviews' is long enough to show it; a
  // phone's bar has no tabs here), and Back is where this one was left.
  // By the mouse alone: Playwright's own click first scrolls the page to
  // where a link in the sticky bar would rest, its top.
  const link = await page
    .locator('[data-slot="app-bar"]')
    .getByRole("link", { name: isMobile ? /^Sign in/ : "Reviews" })
    .first()
    .boundingBox();
  if (!link) throw new Error("no link to click");
  await page.mouse.click(link.x + link.width / 2, link.y + link.height / 2);
  await expect(page).toHaveURL(isMobile ? /\/signin/ : /\/reviews$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Privacy" }),
  ).toHaveCount(0, { timeout: 20_000 });
  await expect.poll(scrolled).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/privacy$/);
  await expect.poll(scrolled).toBe(300);
  } catch (e) { console.log("WHY " + String(e).split("\n").filter((l) => /Error|Received/.test(l)).join(" ") + " " + /while-loading.spec.ts:\d+/.exec(String((e as Error).stack))?.[0] + "\nWHY   " + (await page.evaluate(() => (window as any).L)).join("\nWHY   ")); throw e; }
});
