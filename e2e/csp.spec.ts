import { expect, type Page, test } from "@playwright/test";
import { signInNewUser } from "./test-user";

// The enforced CSP (docs/V2.md §12, src/server/security/headers.ts) against
// every product's main page: `/` (with its returning check), the
// scheduler's main flows on `/schedule?demo=1` (search, adding a section,
// Problems' walks and a route's map), then, signed in, Plan, Todo and a
// course's chat room with its live socket. None may trip it. Chrome logs a
// violation to the console (the wording varies by version) and fires
// `securitypolicyviolation`; this test watches both, and on each page
// first proves it would see one.
//
// Mock mode draws the route without MapLibre (no tiles offline); MapLibre's
// sources (its blob: worker and images, /data range requests) are in the
// policy and checked against live data by hand.

test.skip(({ isMobile }) => isMobile, "desktop flows");

type Watched = Window & { __cspViolations?: string[] };

async function watchCsp(page: Page) {
  const logged: string[] = [];
  page.on("console", (message) => {
    if (message.text().includes("Content Security Policy"))
      logged.push(message.text());
  });
  await page.addInitScript(() => {
    const w = window as Watched;
    w.__cspViolations = [];
    document.addEventListener("securitypolicyviolation", (event) => {
      // Where from, so a failure says what to fix.
      w.__cspViolations?.push(
        `${event.effectiveDirective} ${event.blockedURI} ${event.disposition} ${event.sourceFile}:${event.lineNumber}`,
      );
    });
  });
  const events = () =>
    page.evaluate(() => (window as Watched).__cspViolations ?? []);
  return { logged, events };
}

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" });

/**
 * Proves the watch works on this page, then that nothing else tripped the
 * policy: an inline script the policy doesn't allow must be blocked and
 * caught, so an empty list means none happened, not that none were seen.
 */
async function expectNoViolations(
  page: Page,
  csp: Awaited<ReturnType<typeof watchCsp>>,
) {
  await page.evaluate(() => {
    const script = document.createElement("script");
    script.textContent = "window.__cspControl = 1;";
    document.head.append(script);
  });
  const control = expect.stringMatching(/^script-src-elem inline enforce /);
  await expect.poll(csp.events).toContainEqual(control);
  await expect.poll(() => csp.logged.length).toBeGreaterThan(0);
  // Enforced: the control never ran.
  expect(
    await page.evaluate(
      () => (window as Window & { __cspControl?: number }).__cspControl,
    ),
  ).toBeUndefined();

  // Only the control: nothing the app did tripped the policy.
  expect(await csp.events()).toEqual([control]);
  // The console has only the control's line too. Its wording changes with
  // the Chrome version, so only the words every version uses are checked.
  expect(csp.logged).toEqual([expect.stringMatching(/inline script/i)]);
  csp.logged.length = 0;
}

test("/, then search, add a section, Problems and a route map: no CSP violations", {
  tag: "@critical",
}, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const csp = await watchCsp(page);

  // A first visit to /: the marketing page, after its head script's check.
  const landing = await page.goto("/");
  // The policy is really there and enforced, with a nonce for TanStack's
  // scripts and hashes for ours.
  expect(
    await landing?.headerValue("content-security-policy-report-only"),
  ).toBeNull();
  const policy = (await landing?.headerValue("content-security-policy")) ?? "";
  expect(policy).toMatch(/script-src 'self' 'nonce-[^']+' 'sha256-/);
  await expect(
    page.getByRole("heading", {
      name: "Free planning tools for UMD students",
      level: 1,
    }),
  ).toBeVisible();
  await expectNoViolations(page, csp);

  await page.goto("/schedule?demo=1");
  // "/" needs the scheduler with the demo in, which its plan's rows show,
  // waited for as an action would (on a cold page that can take most of
  // 5 s). The calendar's blocks wait for the term's catalog too; nothing
  // here needs them, and the clicks below wait for what they click.
  await page.getByTestId("course-row-CMSC351").waitFor();

  // Search, and add a section.
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Search courses" }).fill("engl 101");
  await page.locator('[data-course-result="ENGL101"]').click();
  await page
    .getByTestId("sections")
    .locator('[data-section="0101"]')
    .getByRole("button", { name: "Add 0101" })
    .click();
  await expect(page.getByTestId("your-section")).toContainText("In Schedule A");

  // Problems' walks, and a connection's route drawn on its map.
  await page
    .getByRole("navigation", { name: "Sidebar tabs" })
    .getByRole("button", { name: "Problems" })
    .click();
  await sidebar(page)
    .getByRole("button", { name: /^CMSC330 to ECON200/ })
    .first()
    .click();
  await expect(page.getByTestId("route-drawing")).toBeVisible();

  await expectNoViolations(page, csp);
  expect(errors).toEqual([]);
});

test("signed in, Plan, Todo and a chat room with its socket: no CSP violations", {
  tag: "@critical",
}, async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const csp = await watchCsp(page);
  await signInNewUser(page, "/plan");

  await expect(
    page.getByRole("heading", { name: "Start your four-year plan" }),
  ).toBeVisible();
  await expectNoViolations(page, csp);

  await page.goto("/todo");
  // A new account's week, with ELMS not connected yet.
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/ – /);
  await expectNoViolations(page, csp);

  // A course's everyone room, which anyone signed in can open. Its socket
  // is the one connection that isn't a fetch; a blocked one never opens.
  // ENGL101 so this room is never one chat.spec.ts is talking in.
  // Listening before the page loads: the server's first frame can come
  // before anything on screen does.
  const heard = new Promise<void>((resolve) => {
    page.on("websocket", (socket) =>
      socket.on("framereceived", () => resolve()),
    );
  });
  await page.goto("/chat/ENGL101/everyone");
  await expect(
    page.getByRole("textbox", { name: /^Message ENGL101/ }),
  ).toBeVisible();
  await heard;
  await expectNoViolations(page, csp);
  expect(errors).toEqual([]);
});
