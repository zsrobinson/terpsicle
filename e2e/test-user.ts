import {
  type APIRequestContext,
  type BrowserContext,
  expect,
  type Page,
} from "@playwright/test";
import { accountArea, pageHydrated } from "./account";

/** A separate server-side identity for every test, including retries. */
export const newTestUserId = () =>
  `e2e${crypto.randomUUID().replaceAll("-", "").slice(0, 13)}`;

export async function signInNewUser(
  page: Page,
  path: string,
  userId = newTestUserId(),
): Promise<string> {
  await page.goto("/privacy");
  const next = await page.evaluate(
    async ({ userId, path }) => {
      const response = await fetch("/api/auth/test-sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId, return: path }),
      });
      if (!response.ok) throw new Error(`Test sign-in: ${response.status}`);
      const result: { return?: string } = await response.json();
      return result.return;
    },
    { userId, path },
  );
  expect(next).toBeTruthy();
  await page.goto(next ?? path);
  // The account menu appears after /api/me (from md, at the sidebar's
  // foot); the page's own links are hydrated once its bar has one too.
  await expect(
    accountArea(page).getByRole("button", {
      name: `Account: E2E ${userId.slice(3)}`,
      exact: true,
    }),
  ).toBeVisible();
  await pageHydrated(page);
  return userId;
}

/**
 * Signs a whole context in as someone new, in any browser, before it opens a
 * page. WebKit keeps no `Secure` cookie on http://localhost, so the session
 * goes on the app's API calls here, outside the browser, instead of in its
 * cookie jar. Those calls alone: WebKit fails a module script that goes
 * through a route. And no page is opened to sign in from: leaving one while
 * its scripts still load makes WebKit report them as failed. A socket can't
 * be given the session this way, so in WebKit a chat room has no messages.
 */
export async function signInContext(
  context: BrowserContext,
  request: APIRequestContext,
  baseURL: string,
): Promise<void> {
  const response = await request.post(`${baseURL}/api/auth/test-sign-in`, {
    headers: { Origin: new URL(baseURL).origin },
    data: { userId: newTestUserId(), return: "/" },
  });
  expect(response.ok(), `Test sign-in: ${response.status()}`).toBe(true);
  const cookie = response
    .headersArray()
    .filter((h) => h.name.toLowerCase() === "set-cookie")
    .map((h) => h.value.split(";")[0])
    .join("; ");
  await context.route("**/api/**", async (route) => {
    const headers = { ...(await route.request().allHeaders()), cookie };
    await route.fulfill({ response: await route.fetch({ headers }) });
  });
}

/** The mock catalog's term, Spring 2027. */
const CATALOG_TERM = "202701";

/**
 * Saves a plan with these courses to the signed-in account, so they have
 * rooms in Chat. The newest plan goes first in tab order.
 */
export async function syncPlan(
  page: Page,
  who: string,
  codes: readonly string[] = ["CMSC351", "CMSC330"],
) {
  const now = new Date().toISOString();
  // Chat reads rooms from the catalog; the snapshot only has to be valid.
  const snapshot = { instructors: [], delivery: "f2f", meetings: [] };
  const courses = codes.map((courseCode) => ({
    courseCode,
    sectionCode: "0101",
    snapshot,
  }));
  const id = `plan_e2e_${who}_${Date.now().toString(36)}`;
  const origin = new URL(page.url()).origin;
  const response = await page.request.post("/api/sync/push", {
    headers: { Origin: origin, "Sec-Fetch-Site": "same-origin" },
    data: {
      docs: [
        {
          kind: "plan",
          id,
          baseRev: 0,
          body: {
            id,
            termId: CATALOG_TERM,
            name: "Schedule A",
            order: -Date.now(),
            createdAt: now,
            updatedAt: now,
            courses,
          },
        },
      ],
    },
  });
  expect(response.status()).toBe(200);
  expect((await response.json()).results[0].status).toBe("ok");
}
