import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "./sidebar";

// Tooltips where they add something (docs/RULES.md, K3): every control with
// no words of its own (an icon) has one, and no tooltip only repeats its
// control's visible words. The kit's `WithTooltip` is the one way to give
// one: it marks its trigger with `data-tooltip`, holding its words. This
// walks each product's pages, signed out and signed in, and lists the
// visible controls that break either half.
//
// A row's tooltip counts as a repeat too when its words are already on the
// row (the nearest `[data-glide-item]` or `li`): "Open CMSC351" on a row
// that says CMSC351's name and problem covered the row above and said
// nothing new. A tooltip with a shortcut, or on words cut short, keeps it.
//
// Items inside an open menu or listbox (`menuitem`, `option`) are the
// exception: their text is their whole label, the menu's trigger has the
// tooltip, and one per option would cover the next (docs/decisions.md,
// "Tooltips on controls, not on menu options").

test.describe.configure({ timeout: 180_000 });

// Each full load asks /api/me, which has a per-IP hourly limit the whole
// suite shares: the scheduler's tabs are visited in place, not loaded.
const TABS = [
  "Courses",
  "Search",
  "Problems",
  "Travel",
  "Blocks",
  "Generate",
  "Register",
];

const SIGNED_OUT = [
  "/?stay",
  "/schedule/course/CMSC351?demo=1",
  "/reviews",
  "/reviews/cmsc351",
  "/chat",
  "/plan",
  "/todo",
  "/privacy",
  "/terms",
  "/signin",
  "/home",
  "/settings",
  "/settings/travel-times",
];

const SIGNED_IN = [
  "/chat",
  "/chat/CMSC351/everyone",
  "/todo",
  "/todo/connect",
  "/settings",
  "/settings/account",
  "/settings/notifications",
  "/settings/seat-alerts",
  "/settings/travel-times",
  "/settings/connected-apps",
  "/settings/your-data",
  "/reviews/mine",
  "/home",
];

const CONTROLS = [
  "button",
  "a[href]",
  "input:not([type=hidden])",
  "select",
  "textarea",
  "summary",
  ...[
    "button",
    "link",
    "tab",
    "checkbox",
    "radio",
    "switch",
    "combobox",
    "slider",
  ].map((role) => `[role=${role}]`),
].join(", ");

/**
 * Visible controls with no words and no tooltip, and tooltips that only
 * repeat their control's words, as "tag "name"".
 */
async function untipped(page: Page): Promise<string[]> {
  return page.evaluate((selector) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(selector)) {
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (getComputedStyle(el).visibility === "hidden") continue;
      if (el.closest("[aria-hidden=true], [inert]")) continue;
      // The exception above: an open menu's items and a listbox's options.
      if (el.closest("[role=menu], [role=listbox]")) continue;
      const norm = (text: string | undefined) =>
        (text ?? "").trim().replace(/\s+/g, " ").toLowerCase();
      const words = (el.innerText ?? "").trim().replace(/\s+/g, " ");
      const tip = el.closest<HTMLElement>("[data-tooltip]");
      const label = norm(tip?.dataset.tooltip);
      // Words cut short keep a tooltip that says them whole.
      const cut =
        tip !== null &&
        [tip, ...tip.querySelectorAll<HTMLElement>("*")].some(
          (e) => e.scrollWidth > e.clientWidth + 1,
        );
      if (tip && !tip.dataset.shortcut && !cut && label !== "") {
        // A tooltip that only says the control's own words adds nothing
        // (one that shows a shortcut does).
        if (words !== "" && label === norm(words)) {
          out.push(
            `${el.tagName.toLowerCase()} "${words.slice(0, 60)}" repeats its words`,
          );
          continue;
        }
        // Nor one whose words are already on its row.
        const row = tip.closest<HTMLElement>("[data-glide-item], li");
        if (row && norm(row.innerText).includes(label)) {
          out.push(
            `${el.tagName.toLowerCase()} "${(tip.dataset.tooltip ?? "").slice(0, 60)}" repeats its row`,
          );
          continue;
        }
      }
      // Its own tooltip, or its label's (a checkbox inside one, or a hidden
      // file input whose label is the box you press).
      if (tip) continue;
      // Words of its own say what it is: no tooltip needed.
      if (words !== "" || (el as HTMLInputElement).placeholder) continue;
      const labels = (el as HTMLInputElement).labels;
      if (labels && [...labels].some((l) => l.closest("[data-tooltip]")))
        continue;
      const name = (
        el.getAttribute("aria-label") ??
        el.textContent ??
        el.getAttribute("placeholder") ??
        ""
      )
        .trim()
        .replace(/\s+/g, " ")
        .slice(0, 60);
      out.push(`${el.tagName.toLowerCase()} "${name}"`);
    }
    return out;
  }, CONTROLS);
}

async function settle(page: Page) {
  await page.waitForLoadState("load");
  // Skeletons give way to what they stand for.
  await expect(
    page.locator("[data-slot=row-skeleton], [data-slot=page-skeleton]"),
  ).toHaveCount(0, { timeout: 20_000 });
  await page.waitForTimeout(500);
}

async function audit(page: Page, paths: readonly string[]) {
  const missing: string[] = [];
  for (const path of paths) {
    await page.goto(path);
    await settle(page);
    for (const control of await untipped(page))
      missing.push(`${path}: ${control}`);
  }
  expect(missing, "icons without a tooltip, or tooltips that repeat").toEqual(
    [],
  );
}

test("every icon in the scheduler has a tooltip and none repeats its control, on every tab", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  const missing: string[] = [];
  await page.goto("/schedule?demo=1");
  await settle(page);
  for (const tab of TABS) {
    // The rail's tab on desktop, the tool strip (or its More) on phones.
    await openScheduleTool(page, isMobile, tab);
    await settle(page);
    for (const control of await untipped(page))
      missing.push(`${tab}: ${control}`);
  }
  expect(missing, "icons without a tooltip, or tooltips that repeat").toEqual(
    [],
  );
});

test("every icon has a tooltip and none repeats its control, signed out", {
  tag: "@critical",
}, async ({ page }) => {
  await audit(page, SIGNED_OUT);
});

test("every icon has a tooltip and none repeats its control, signed in", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  // Each project is its own person, as in the other signed-in specs.
  const userId = isMobile ? "tadmin" : "tstudent";
  await page.goto("/privacy");
  const status = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/settings" }),
    });
    return response.status;
  }, userId);
  expect(status).toBe(200);
  await audit(page, SIGNED_IN);
});

test("every icon in Notifications has a tooltip and none repeats its control", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  const userId = isMobile ? "tadmin" : "tstudent";
  await page.goto("/privacy");
  const status = await page.evaluate(async (id) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id, return: "/reviews" }),
    });
    return response.status;
  }, userId);
  expect(status).toBe(200);
  await page.goto("/reviews");
  await settle(page);
  if (isMobile) {
    // A phone's bell is in the account menu.
    await page.getByRole("button", { name: /^Account: / }).click();
    await page.getByRole("menuitem", { name: /^Notifications/ }).click();
  } else await page.getByTestId("notifications-bell").click();
  await expect(
    page.getByRole("dialog", { name: "Notifications" }),
  ).toBeVisible();
  await settle(page);
  expect(await untipped(page), "controls without a tooltip").toEqual([]);
});
