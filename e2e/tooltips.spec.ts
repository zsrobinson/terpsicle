import { expect, type Locator, type Page, test } from "@playwright/test";
import { openFeedback } from "./account";
import { openScheduleTool } from "./sidebar";

// Tooltips where they add something (docs/RULES.md §7): every control with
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
const TABS = ["Courses", "Search", "Generate", "Problems", "Register"];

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
      // A press anywhere on a row, laid over it, has the row's words.
      const said = el.matches("[data-row-open]") ? el.closest("li") : el;
      const words = (said?.innerText ?? "").trim().replace(/\s+/g, " ");
      const tip = el.closest<HTMLElement>("[data-tooltip]");
      const label = norm(tip?.dataset.tooltip);
      // Words cut short keep a tooltip that says them whole.
      const cut =
        tip !== null &&
        [tip, ...tip.querySelectorAll<HTMLElement>("*")].some(
          (e) => e.scrollWidth > e.clientWidth + 1,
        );
      // Nor is one that opens only while its words don't show (`wordless`).
      const quiet =
        tip !== null &&
        "tooltipWordless" in tip.dataset &&
        tip.innerText.trim() !== "";
      const repeats = tip && !quiet && !cut;
      if (repeats && !tip.dataset.shortcut && label !== "") {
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
      // Or a label in words beside it (Feedback's checks), drawn, not one
      // for screen readers alone.
      if (
        labels &&
        [...labels].some((l) => l.innerText.trim() !== "" && l.offsetWidth > 1)
      )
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
  // Nor is what comes after them, on a page that waits without one: the
  // words on it stop changing.
  let last: string | null = null;
  await expect(async () => {
    const before = last;
    last = await page.locator("body").innerText();
    expect(last).toBe(before);
    expect(last).not.toBe("");
  }).toPass({ intervals: [1_000], timeout: 20_000 });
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
  // Feedback's checks have their words beside them.
  await openFeedback(page);
  await expect(page.getByTestId("feedback-context")).toBeVisible();
  for (const control of await untipped(page))
    missing.push(`Feedback: ${control}`);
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

/**
 * What an open sidebar tooltip does wrong: leaving the sidebar, covering a
 * control or a label on screen other than its trigger's own, or what its
 * trigger acts on (`aria-controls`: the description "More about this
 * course" opens), or sitting off its trigger's centre where the sidebar's
 * edge doesn't make it. Its own row's controls count too (the "Remove 0101"
 * tooltip lay over its row's bell; review round 9), all but the one as big
 * as half its row: that's the row. A label is a form's (Generate's "Days
 * off", under the "Only open seats" switch's tooltip; review round 10) or
 * a field's (`data-label`), measured by its words.
 */
function coverage(trigger: Locator): Promise<string[]> {
  return trigger.evaluate((el) => {
    const tipEl = document.querySelector<HTMLElement>("[role=tooltip]");
    const region = el.closest("aside");
    if (!tipEl || !region) return ["no tooltip or sidebar"];
    // Its positioner too: it's as big as the tooltip, and would hide
    // what's under it from the hit test below.
    const layer = tipEl.closest<HTMLElement>("[data-floating]") ?? tipEl;
    const t = tipEl.getBoundingClientRect();
    const r = region.getBoundingClientRect();
    const e = el.getBoundingClientRect();
    const out: string[] = [];
    const name = (el.getAttribute("data-tooltip") || el.textContent || "")
      .trim()
      .slice(0, 40);
    if (
      t.left < r.left - 0.5 ||
      t.right > r.right + 0.5 ||
      t.top < r.top - 0.5 ||
      t.bottom > r.bottom + 0.5
    )
      out.push(`"${name}" leaves the sidebar`);
    // Centred on its trigger, along the side it's on, unless the sidebar's
    // edge holds it in: Walk settings' "+5 min" sat 159px left of its segment.
    const above = t.bottom <= e.top + 0.5 || t.top >= e.bottom - 0.5;
    // A cut title's hangs from the title's start instead (`under`).
    const under = el.hasAttribute("data-tooltip-under");
    const off = above
      ? under
        ? t.left - e.left
        : (t.left + t.right) / 2 - (e.left + e.right) / 2
      : (t.top + t.bottom) / 2 - (e.top + e.bottom) / 2;
    const held = above
      ? t.left <= r.left + 8 || t.right >= r.right - 8
      : t.top <= r.top + 8 || t.bottom >= r.bottom - 8;
    if (Math.abs(off) > 2 && !held)
      out.push(
        `"${name}" sits ${Math.round(off)}px off its trigger's ${under ? "start" : "centre"}`,
      );
    // Its gap to its trigger (review round 15, the owner): 6px where a side
    // keeps it, 2px where none does, never less, never touching or on it.
    // A 2px one is listed (`FALLBACK`) for the reviewer, not a failure.
    // From what it sits beside: the part of a whole-row trigger it names
    // (`data-tooltip-anchor`: a switch row's switch), else the trigger.
    const anchor = el.getAttribute("data-tooltip-anchor");
    const a = (
      (anchor && el.querySelector(anchor)) ||
      el
    ).getBoundingClientRect();
    const gap = Math.max(
      a.top - t.bottom,
      t.top - a.bottom,
      a.left - t.right,
      t.left - a.right,
    );
    if (gap < 1.5)
      out.push(`"${name}" is ${Math.round(gap * 10) / 10}px from its trigger`);
    else if (gap < 5.5)
      out.push(`FALLBACK "${name}" ${Math.round(gap * 10) / 10}px`);
    // Over it at all: the "Remove 0101" tooltip ran 6px over "Switch to
    // 0201" below it. Touching is fine.
    const near = (b: DOMRect) =>
      Math.min(t.right, b.right) - Math.max(t.left, b.left) > 0.5 &&
      Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top) > 0.5;
    const shown = (c: Element, b: DOMRect) => {
      // On screen where it is: the top thing at its middle, tooltip aside.
      layer.style.visibility = "hidden";
      const hit = document.elementFromPoint(
        b.left + b.width / 2,
        b.top + b.height / 2,
      );
      layer.style.visibility = "";
      return hit !== null && (c.contains(hit) || hit.contains(c));
    };
    const CONTROLS =
      "button, a[href], [role=button], [role=tab], [role=switch], input, select";
    // Its own label ("Days off" beside its menu) is a part of it.
    const own = (c: Element) =>
      c.contains(el) ||
      el.contains(c) ||
      (c instanceof HTMLLabelElement && c.control === el);
    const row = el.closest("li, [data-glide-item]")?.getBoundingClientRect();
    for (const c of document.querySelectorAll<HTMLElement>(CONTROLS)) {
      if (own(c)) continue;
      const b = c.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (
        row &&
        el.closest("li, [data-glide-item]")?.contains(c) &&
        b.width * b.height >= (row.width * row.height) / 2
      )
        continue;
      if (shown(c, b) && near(b))
        out.push(
          `"${name}" covers "${(c.getAttribute("aria-label") || c.textContent || "").trim().slice(0, 30)}"`,
        );
    }
    for (const c of region.querySelectorAll<HTMLElement>(
      "label, legend, [data-label]",
    )) {
      if (own(c) || c.closest(CONTROLS)) continue;
      const range = document.createRange();
      range.selectNodeContents(c);
      const b = range.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (shown(c, b) && near(b))
        out.push(
          `"${name}" covers the label "${(c.textContent ?? "").trim().slice(0, 30)}"`,
        );
    }
    for (const id of (el.getAttribute("aria-controls") ?? "").split(/\s+/)) {
      const target = id ? document.getElementById(id) : null;
      if (target && near(target.getBoundingClientRect()))
        out.push(`"${name}" covers what it opens`);
    }
    return out;
  });
}

// The facts card's tooltips where they first show, the panel unscrolled:
// above the card they sat over the course's Remove and Bookmark (review
// round 8), which the test above, hovering each trigger in the middle of
// the panel, never saw. A course on the schedule (CMSC351: Remove) and one
// that isn't (MATH240: Bookmark).
test("a course's facts tooltips cover none of its controls", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  test.skip(isMobile, "the desktop sidebar");
  await page.setViewportSize({ width: 1280, height: 800 });
  const tip = page.getByRole("tooltip");
  const bad: string[] = [];
  for (const code of ["CMSC351", "MATH240"]) {
    await page.goto(`/schedule/course/${code}?demo=1`);
    await settle(page);
    for (const id of ["usually-offered", "average-gpa", "open-seats"]) {
      const cell = page.getByTestId(id);
      await page.mouse.move(1270, 790);
      await expect(tip).toHaveCount(0);
      // Where it is, not scrolled anywhere first.
      const box = await cell.boundingBox();
      if (!box) throw new Error(`${code}: no ${id}`);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await expect(tip).toBeVisible();
      await page.waitForTimeout(150);
      for (const f of await coverage(cell))
        if (f.startsWith("FALLBACK"))
          console.log(`${f} at /schedule/course/${code}, 1280px`);
        else bad.push(`${code} ${id}: ${f}`);
    }
  }
  expect(bad, "facts tooltips that cover a control").toEqual([]);
});

/**
 * How a shown tooltip sits by `trigger`: its gap to the trigger (negative
 * where it lies over it), and the sibling rows of the trigger's list it
 * lies over by more than rounding.
 */
async function besideItsRow(trigger: Locator) {
  return trigger.evaluate((el) => {
    const tip = document.querySelector("[role=tooltip]");
    if (!tip) return null;
    const t = tip.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const gap = Math.max(
      r.top - t.bottom,
      t.top - r.bottom,
      r.left - t.right,
      t.left - r.right,
    );
    const row =
      el.closest("li, [role=row], [data-glide-item]") ??
      (el.parentElement?.matches("dl, ul, ol") ? el : null);
    const over = [...(row?.parentElement?.children ?? [])]
      .filter((c) => c !== row)
      .map((c) => {
        const b = c.getBoundingClientRect();
        const x = Math.min(t.right, b.right) - Math.max(t.left, b.left);
        const y = Math.min(t.bottom, b.bottom) - Math.max(t.top, b.top);
        return x > 0.5 && y > 0.5
          ? (c as HTMLElement).innerText.slice(0, 30)
          : "";
      })
      .filter(Boolean);
    return { gap: Math.round(gap * 10) / 10, over };
  });
}

// Review round 16, the owner: "Tooltips anchor 6px from their trigger."
// "Avg GPA"'s tooltip sat 71px below its row, over Prerequisite, moved to
// the card's edge to clear the other facts (round 15). Every stat's tooltip
// sits 6px from its own fact (2px only where no side keeps 6), never
// farther; it may lie over a neighbouring fact rather than leave its own.
for (const side of [320, 360, 480])
  test(`every stat's tooltip sits 6px from its fact, at the ${side}px sidebar`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/course/CMSC351?demo=1");
    await settle(page);
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    if (side === 360) await handle.dblclick();
    else {
      await handle.focus();
      await page.keyboard.press(side === 320 ? "Home" : "End");
      // Its own tooltip goes with its focus.
      await handle.blur();
    }
    await page.mouse.move(1270, 890);
    await page.waitForTimeout(300);
    const tip = page.getByRole("tooltip");
    const bad: string[] = [];
    for (const id of ["usually-offered", "average-gpa", "open-seats"]) {
      const cell = page.getByTestId(id);
      await page.mouse.move(1270, 890);
      await expect(tip).toHaveCount(0);
      const box = await cell.boundingBox();
      if (!box) throw new Error(`no ${id}`);
      await page.mouse.move(box.x + 8, box.y + box.height / 2);
      await expect(tip).toBeVisible();
      await page.waitForTimeout(150);
      const look = await besideItsRow(cell);
      if (!look) throw new Error(`${id}: no tooltip`);
      const at6 = Math.abs(look.gap - 6) <= 0.5;
      const at2 = Math.abs(look.gap - 2) <= 0.5;
      if (!at6 && !at2) bad.push(`${id}: ${look.gap}px from its fact`);
    }
    expect(bad).toEqual([]);
  });

// A sidebar tooltip stays in the sidebar and covers none of its controls
// (docs/RULES.md §7): the facts card's "Offered" one sat over the course's
// Remove and Bookmark and ran over the rail. Every trigger in the sidebar
// is hovered in turn, in the middle of the panel, on the Courses tab,
// Generate and course details (its facts, sections and grades). A row is
// one target: its own tooltip may lie over the rest of it.
const SIDEBAR_VIEWS: readonly {
  path: string;
  tab?: string;
  about?: boolean;
}[] = [
  { path: "/schedule/courses?demo=1" },
  { path: "/schedule/courses?demo=1", tab: "Generate" },
  // "+5 min": centred on its segment, clear of the field's label and "How?".
  { path: "/schedule/walk-settings?demo=1" },
  { path: "/schedule/course/CMSC351?demo=1" },
  // "Less about this course": its tooltip clear of what it opened.
  { path: "/schedule/course/CMSC351?demo=1", about: true },
  { path: "/schedule/course/MATH240?demo=1" },
];

test("a sidebar tooltip stays in the sidebar and covers none of its controls", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop sidebar");
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const tip = page.getByRole("tooltip");
  const bad: string[] = [];
  for (const view of SIDEBAR_VIEWS) {
    await page.goto(view.path);
    await settle(page);
    if (view.tab) {
      await openScheduleTool(page, false, view.tab);
      await settle(page);
    }
    if (view.about)
      await page.getByRole("button", { name: "Show more" }).click();
    // The default width, set rather than assumed: the instructors' rows
    // and their section buttons as the review found them (round 9).
    await page.getByRole("separator", { name: "Sidebar width" }).dblclick();
    await expect
      .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
      .toBe(360);
    // Not the resize handle: it's the sidebar's edge, its tooltip over the canvas.
    // Counted before any scroll and held by a mark: a drill-in's header gains
    // its title's as the panel scrolls, which would shift every later one.
    const marked = (from: number) =>
      sidebar.evaluate((root, start) => {
        let next = start;
        // Only what's shown: the other tools are drawn ahead, hidden.
        for (const el of root.querySelectorAll(
          "[data-tooltip]:not([role=separator], [data-tip-at])",
        ))
          if (el.checkVisibility({ visibilityProperty: true }))
            el.setAttribute("data-tip-at", String(next++));
        return next;
      }, from);
    let n = await marked(0);
    for (let i = 0; i < n; i++) {
      // The header's, once it's there.
      n = await marked(n);
      const trigger = sidebar.locator(`[data-tip-at="${i}"]`);
      if ((await trigger.count()) === 0) continue;
      // In the middle of the panel, on screen and under the pointer.
      const at = await trigger.evaluate((el) => {
        el.scrollIntoView({ block: "center" });
        const box = el.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return null;
        const x = box.left + box.width / 2;
        const y = box.top + box.height / 2;
        const hit = document.elementFromPoint(x, y);
        if (!hit || !(el.contains(hit) || hit.contains(el))) return null;
        return { x, y };
      });
      if (!at) continue;
      // Off everything first, so the next tooltip is this trigger's.
      await page.mouse.move(1270, 890);
      await expect(tip).toHaveCount(0);
      await page.mouse.move(at.x, at.y);
      // A trigger that opens for the keyboard only has none on hover.
      const opened = await tip
        .waitFor({ state: "visible", timeout: 1000 })
        .then(() => true)
        .catch(() => false);
      if (!opened) continue;
      await page.waitForTimeout(150);
      const found = await coverage(trigger);
      const where = `${view.path}${view.tab ? ` ${view.tab}` : ""}${view.about ? " about" : ""}`;
      for (const f of found)
        if (f.startsWith("FALLBACK")) console.log(`${f} at ${where}, 1280px`);
        else bad.push(`${where}: ${f}`);
    }
  }
  expect(bad, "sidebar tooltips that leave it or cover a control").toEqual([]);
});

// A section row's small buttons, a full one's copy under its code and its
// bell across from it, with the next row's and its own switch above and
// under: where no side takes a tooltip on one line, its words wrap into the
// room beside it rather than lie over a button.
for (const side of [320, 360, 480])
  test(`a section row's copy and bell say what they do and cover neither, at the ${side}px sidebar`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "hover");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/course/CMSC351?demo=1");
    await settle(page);
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    if (side === 360) await handle.dblclick();
    else {
      await handle.focus();
      await page.keyboard.press(side === 320 ? "Home" : "End");
      await handle.blur();
    }
    const tip = page.getByRole("tooltip");
    // 0101 is full, 0201 and 0301 low, 0301 the schedule's own.
    for (const code of ["0101", "0201", "0301"]) {
      const row = page.locator(`[data-section="${code}"]`);
      await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
      for (const [name, words] of [
        [`Copy section number ${code}`, `Copy section number ${code}`],
        [
          /^Watch for a seat/,
          /^Watch for a seat: we'll let you know .* again$|opens$/,
        ],
        ...(code === "0301"
          ? ([[/^Remove 0301/, /^Remove 0301\. You can undo this$/]] as const)
          : []),
      ] as const) {
        await page.mouse.move(1270, 890);
        await expect(tip).toHaveCount(0);
        const button = row.getByRole("button", { name });
        await button.hover();
        await expect(tip).toBeVisible();
        await expect(tip).toHaveText(words);
        await page.waitForTimeout(150);
        const found = await coverage(button);
        expect(
          found.filter((f) => !f.startsWith("FALLBACK")),
          code,
        ).toEqual([]);
        // Whole, however many lines it takes.
        expect(
          await tip.evaluate((el) => el.scrollWidth - el.clientWidth),
        ).toBeLessThanOrEqual(1);
        // A low section's bell has the most to say: more than a line of it.
        if (
          code !== "0101" &&
          name instanceof RegExp &&
          name.test("Watch for a seat")
        )
          expect((await tip.boundingBox())?.height).toBeGreaterThan(30);
      }
    }
  });

// A switch's label presses it, so hovering the words opens its tooltip too:
// Generate's "Only open seats" said nothing until the pointer reached the
// switch itself (review round 9).
test("a Generate switch's tooltip opens on its label too", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "hover");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/courses?demo=1");
  await settle(page);
  await openScheduleTool(page, false, "Generate");
  await settle(page);
  const label = page.locator("label", { hasText: /^Only open seats$/ });
  await page.mouse.move(1270, 890);
  await label.hover();
  await expect(page.getByRole("tooltip")).toContainText(
    "Every section has a seat open",
  );
});
