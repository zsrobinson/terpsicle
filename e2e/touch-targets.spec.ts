import { expect, type Page, test } from "@playwright/test";
import { signInContext } from "./test-user";

// On a phone, every control in the family bar takes a tap anywhere across
// the bar's height, is at least 44px wide and 8px from the next, while its
// icon keeps its size (docs/ACCESSIBILITY.md, "Touch targets"). The
// scheduler's bar is the crowded one: the term and schedules, problems and
// the account all share 390px, with Share in the schedules' menu.

test.skip(({ isMobile }) => !isMobile, "The hit areas are for touch");

/** Each visible bar control, and whether a tap near its top and bottom lands. */
async function barTargets(page: Page) {
  return page.evaluate(() => {
    const bar = document.querySelector('[data-slot="app-bar"]');
    if (!bar) return [];
    const barBox = bar.getBoundingClientRect();
    return [...bar.querySelectorAll<HTMLElement>("a[href], button")]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const box = el.getBoundingClientRect();
        const x = box.left + box.width / 2;
        // 4px inside the bar's top and bottom hairlines.
        const hits = [barBox.top + 4, barBox.bottom - 5].map((y) => {
          const at = document.elementFromPoint(x, y);
          return at !== null && (at === el || el.contains(at));
        });
        return {
          name: el.getAttribute("aria-label") ?? el.textContent?.trim() ?? "",
          words: el.innerText.trim(),
          left: box.left,
          right: box.right,
          width: Math.round(box.width),
          hits,
        };
      })
      .sort((a, b) => a.left - b.left);
  });
}

type Target = Awaited<ReturnType<typeof barTargets>>[number];

/** Targets too small for a thumb, or closer than 8px to the one before. */
function cramped(targets: Target[]) {
  return targets.flatMap((t, i) => {
    const before = targets[i - 1];
    const gap = before ? Math.round(t.left - before.right) : null;
    return t.width < 44 || !t.hits.every(Boolean) || (gap !== null && gap < 8)
      ? [{ name: t.name, width: t.width, gap, hits: t.hits }]
      : [];
  });
}

for (const path of ["/schedule?demo=1", "/reviews", "/todo"]) {
  test(`the bar's controls are thumb-sized on ${path}`, {
    tag: "@phone",
  }, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator('[data-slot="app-bar"]')).toBeVisible({
      timeout: 20_000,
    });
    // The page's own heading, and the account's placeholder gone: the page and
    // /api/me have answered, so the bar holds what it will.
    await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible({
      timeout: 20_000,
    });
    await expect(page.getByTestId("account-placeholder")).toHaveCount(0, {
      timeout: 20_000,
    });
    await page.waitForLoadState("networkidle");
    if (path.startsWith("/schedule"))
      await expect(page.locator("[data-workbench-drawer]")).toBeVisible({
        timeout: 20_000,
      });
    const targets = await barTargets(page);
    // Every phone bar ends with the account (the bell and Feedback are in
    // its menu), so it's always measured; the scheduler's has more.
    // Its words, never an arrow alone.
    expect(targets.find((t) => t.name === "Sign in")?.words).toBe("Sign in");
    if (path.startsWith("/schedule")) expect(targets.length).toBeGreaterThan(1);
    expect(cramped(targets)).toEqual([]);
  });
}

test("a phone's Share is in the schedules' menu, and opens as a sheet", {
  tag: "@phone",
}, async ({ page }) => {
  await page.goto("/schedule?demo=1");
  const bar = page.locator('[data-slot="app-bar"]');
  const plans = bar.getByRole("button", { name: /^Spring 2027, / });
  await expect(plans).toBeVisible({ timeout: 20_000 });
  await expect(bar.getByRole("button", { name: "Share" })).toBeHidden();
  await plans.tap();
  await page.getByRole("menuitem", { name: /^Share Schedule A/ }).tap();
  const sheet = page.getByRole("dialog", { name: "Share Schedule A" });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByRole("textbox", { name: "Share link" })).toHaveValue(
    /\/schedule\?/,
  );
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
});

test("signed in, the account is thumb-sized too", { tag: "@phone" }, async ({
  page,
  context,
  request,
  baseURL,
}) => {
  await signInContext(context, request, baseURL ?? "");
  await page.goto("/reviews");
  // The bell is in the account menu on a phone: the avatar is the bar's
  // signed-in control.
  await expect(page.getByRole("button", { name: /^Account: / })).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByTestId("notifications-bell").filter({ visible: true }),
  ).toHaveCount(0);
  const targets = await barTargets(page);
  expect(targets.map((t) => t.name)).toContainEqual(
    expect.stringMatching(/^Account: /),
  );
  expect(cramped(targets)).toEqual([]);
  // A call still on its way as the test ends isn't its failure.
  await context.unrouteAll({ behavior: "ignoreErrors" });
});
