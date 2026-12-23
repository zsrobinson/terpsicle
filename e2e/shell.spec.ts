import { expect, type Page, test } from "@playwright/test";
import { encodeShare } from "../src/core/share/share";
import { accountArea } from "./account";
import { raiseDrawer, scheduleTools } from "./sidebar";

// The M3 shell on `pnpm dev:mock`: first visit, plan tabs with undo, the
// collapsible sidebar, the shared-link pill and the phone drawer.

const TAB_LABELS = ["Courses", "Search", "Generate", "Problems", "Register"];

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function open(page: Page, path = "/schedule") {
  await page.goto(path);
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible();
}

const planTabs = (page: Page) =>
  page.getByRole("navigation", { name: "Schedules" }).getByRole("listitem");

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "desktop layout");

  test("first visit lands in the app with an empty Schedule A", async ({
    page,
  }) => {
    await open(page);
    await expect(planTabs(page)).toHaveText(["Schedule A"]);
    await expect(
      page.getByRole("button", { name: /Spring 2027/ }),
    ).toBeVisible();
    // The Courses tab is headed by the schedule it lists (exactly: the
    // canvas's empty state is a heading too, "Schedule A is empty").
    await expect(
      page.getByRole("heading", { name: "Schedule A", exact: true }),
    ).toBeVisible();
    await expect(page.getByTestId("first-visit")).toBeVisible();
    // The Courses panel's header says the credits, and an empty schedule
    // has none to say: "0 credits" is nowhere, however wide.
    await page.setViewportSize({ width: 1700, height: 900 });
    await expect(page.getByText(/\b0 credits/)).toHaveCount(0);
    await expect(
      page
        .getByRole("navigation", { name: "Sidebar tabs" })
        .getByRole("button"),
    ).toHaveText(TAB_LABELS);
  });

  test("the calendar fills its sheet, with nothing below it", async ({
    page,
  }) => {
    await open(page);
    const calendar = page.getByRole("region", { name: "Week calendar" });
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri"])
      await expect(calendar.getByText(day, { exact: true })).toBeVisible();
    const box = await calendar.boundingBox();
    const sheet = await page.locator("[data-sheet]").boundingBox();
    const viewport = page.viewportSize();
    if (!box || !sheet || !viewport)
      throw new Error("calendar, sheet or viewport not measured");
    // To the sheet's hairline, and the sheet to 8px from the window's
    // bottom (docs/RULES.md §2).
    expect(box.y + box.height).toBeCloseTo(sheet.y + sheet.height - 1, 0);
    expect(sheet.y + sheet.height).toBeCloseTo(viewport.height - 8, 0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("create, rename, duplicate and delete plans, with undo", async ({
    page,
  }) => {
    // Wide enough that every schedule has a tab, none behind "N more".
    await page.setViewportSize({ width: 1920, height: 900 });
    await open(page);
    await page.getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /Empty schedule/ }).click();
    await expect(planTabs(page)).toHaveText(["Schedule A", "Schedule B"]);

    await planTabs(page).filter({ hasText: "Schedule B" }).dblclick();
    await page.keyboard.type("Mornings off");
    await page.keyboard.press("Enter");
    await expect(planTabs(page)).toHaveText(["Schedule A", "Mornings off"]);

    await page.getByRole("button", { name: "Mornings off options" }).click();
    await page.getByRole("menuitem", { name: "Duplicate" }).click();
    await expect(planTabs(page)).toHaveText([
      "Schedule A",
      "Mornings off",
      "Copy of Mornings off",
    ]);

    await page
      .getByRole("button", { name: "Copy of Mornings off options" })
      .click();
    // Press twice: the first press asks in place.
    await page.getByRole("menuitem", { name: "Delete" }).click();
    await page
      .getByRole("menuitem", { name: "Delete Copy of Mornings off?" })
      .click();
    await expect(planTabs(page)).toHaveText(["Schedule A", "Mornings off"]);
    // No confirmation dialog, just a way back.
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByText("Deleted Copy of Mornings off")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(planTabs(page)).toHaveText([
      "Schedule A",
      "Mornings off",
      "Copy of Mornings off",
    ]);

    // Keyboard undo, then everything survives a reload.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(planTabs(page)).toHaveText(["Schedule A", "Mornings off"]);
    await page.reload();
    await expect(planTabs(page)).toHaveText(["Schedule A", "Mornings off"]);
  });

  test("at 1100px, plan tabs never run under the bar's status", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 720 });
    // Signed in, where the account and sync status take the most room.
    await page.goto("/privacy");
    await page.evaluate(async () => {
      await fetch("/api/auth/test-sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: `e2enarrow${Math.random().toString(36).slice(2, 8)}`,
          return: "/schedule",
        }),
      });
    });
    await open(page);
    await expect(
      accountArea(page).getByRole("button", { name: /^Account/ }),
    ).toBeVisible();
    for (let i = 0; i < 4; i++) {
      await page.getByRole("button", { name: "New schedule" }).click();
      await page.getByRole("menuitem", { name: /Empty schedule/ }).click();
    }
    // The plans' last control ends before the status starts: the nav's own
    // box stays in its column even when its tabs spill past it.
    const last = page
      .getByRole("navigation", { name: "Schedules" })
      .getByRole("button", { name: "New schedule" });
    // The status's start, whatever it holds: an empty plan has no problem
    // count (#297), and these plans are new.
    const statusStart = page.locator("[data-bar-end]");
    const end = await last.boundingBox();
    const status = await statusStart.boundingBox();
    expect(end && status && end.x + end.width <= status.x).toBe(true);
  });

  test("three schedule tabs show at 1440px, never under the status", async ({
    page,
  }) => {
    // Signed in (the account, bell and sync status take the most room), with
    // the demo's courses (credits and problems in the status) and three plans
    // loaded straight at 1440px, as someone opens the app.
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/privacy");
    await page.evaluate(async () => {
      await fetch("/api/auth/test-sign-in", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: `e2eroom${Math.random().toString(36).slice(2, 8)}`,
          return: "/schedule",
        }),
      });
    });
    await open(page, "/schedule?demo=1");
    await expect(
      accountArea(page).getByRole("button", { name: /^Account/ }),
    ).toBeVisible();
    await expect(planTabs(page)).toHaveText(["Schedule A", "Schedule B"]);
    const nav = page.getByRole("navigation", { name: "Schedules" });
    /** The names of the tabs on screen that show whole, not cut to "Pla…". */
    const wholeTabs = () =>
      nav.evaluate((el) =>
        [...el.querySelectorAll<HTMLElement>("li .truncate")]
          .filter(
            (name) =>
              name.checkVisibility() && name.scrollWidth <= name.clientWidth,
          )
          .map((name) => name.textContent),
      );
    // Two schedules both keep their tabs at 1280px, whole, with nothing in
    // "N more" (docs/decisions.md, "The top bar has one form per width").
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(wholeTabs).toEqual(["Schedule A", "Schedule B"]);
    await expect(
      nav.getByRole("button", { name: /more schedules?/ }),
    ).toHaveCount(0);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.getByRole("button", { name: "New schedule" }).click();
    await page.getByRole("menuitem", { name: /Empty schedule/ }).click();
    // The status's start, whatever it holds: the new plan is empty, which
    // has no problem count (#297).
    const statusStart = page.locator("[data-bar-end]");
    const clearOfStatus = async () => {
      const end = await nav
        .getByRole("button", { name: "New schedule" })
        .boundingBox();
      const status = await statusStart.boundingBox();
      return end !== null && status !== null && end.x + end.width <= status.x;
    };
    await expect(planTabs(page)).toHaveText([
      "Schedule A",
      "Schedule B",
      "Schedule C",
    ]);
    // All three, the longest names giving way rather than one going
    // behind "1 more" (the owner, review round 7).
    await expect(
      nav.getByRole("button", { name: /more schedules?$/ }),
    ).toHaveCount(0);
    expect(await clearOfStatus()).toBe(true);

    await page.setViewportSize({ width: 1280, height: 800 });
    // A tab is its whole name or behind "N more", never cut short.
    await expect(
      nav.getByRole("button", { name: /more schedules?/ }),
    ).toBeVisible();
    const whole = await wholeTabs();
    expect(whole.length).toBeGreaterThanOrEqual(1);
    expect(whole).toHaveLength(await planTabs(page).count());
    expect(await clearOfStatus()).toBe(true);

    await page.setViewportSize({ width: 1100, height: 720 });
    await expect.poll(clearOfStatus).toBe(true);
  });

  test("clicking the open tab collapses the sidebar; any tab reopens it", async ({
    page,
  }) => {
    await open(page);
    const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    const calendar = page.getByRole("region", { name: "Week calendar" });
    const before = (await calendar.boundingBox())?.width ?? 0;

    await rail.getByRole("button", { name: "Courses" }).click();
    await expect(sidebar).toBeHidden();
    expect((await calendar.boundingBox())?.width ?? 0).toBeGreaterThan(before);

    await rail.getByRole("button", { name: "Generate" }).click();
    await expect(sidebar).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Generate", exact: true }),
    ).toBeVisible();

    // Remembered on the next visit.
    await page.keyboard.press("4");
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Problems", exact: true }),
    ).toBeVisible();
  });

  test("on a short screen every rail tab can be reached", async ({ page }) => {
    // A phone on its side is wider than 768px, so it gets this layout, and
    // Chrome leaves it 304px of height (Pixel 7). The rail's last tabs ran
    // off the bottom with no way to scroll to them (the mobile lab's rotate
    // scenario on Android), and a phone has no keyboard for 6 and 7.
    await page.setViewportSize({ width: 863, height: 304 });
    await open(page);
    const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
    const last = rail.getByRole("button", { name: "Register" });
    // Scrolled the way a person can (a wheel or a finger), not by script.
    const box = await rail.boundingBox();
    if (!box) throw new Error("no rail");
    await page.mouse.move(box.x + box.width / 2, box.y + 100);
    await page.mouse.wheel(0, 400);
    await expect(last).toBeInViewport();
    await last.click();
    await expect(
      page.getByRole("heading", { name: "Register", exact: true }),
    ).toBeVisible();
  });

  // Review round 14: "18" covered a third of the Problems icon. The count
  // sits on the icon's corner, clear of its drawing, inside the rail.
  test("the Problems count sits on its icon's corner, covering little of it", async ({
    page,
  }) => {
    // Eight courses, three side by side at 10am: a two-digit count.
    const eight = encodeShare({
      v: 1,
      termId: "202701",
      sections: [
        "ENGL101-0101",
        "STAT400-0101",
        "CMSC351-0101",
        "PSYC100-0101",
        "MATH140-0111",
        "CMSC330-0102",
        "ECON200-0105",
        "ENGL393-0101",
      ],
    });
    await open(page, `/schedule?plan=${eight}`);
    const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
    const button = rail.getByRole("button", { name: "Problems" });
    const badge = button.locator("span.tnum");
    await expect(badge).toHaveText(/^\d\d$/, { timeout: 20_000 });
    const icon = await button.locator("svg").boundingBox();
    const count = await badge.boundingBox();
    const bounds = await rail.boundingBox();
    if (!icon || !count || !bounds) throw new Error("no icon or count");
    const overlap =
      Math.max(
        0,
        Math.min(icon.x + icon.width, count.x + count.width) -
          Math.max(icon.x, count.x),
      ) *
      Math.max(
        0,
        Math.min(icon.y + icon.height, count.y + count.height) -
          Math.max(icon.y, count.y),
      );
    const share = overlap / (icon.width * icon.height);
    expect(share, `covers ${Math.round(share * 100)}%`).toBeLessThanOrEqual(
      0.1,
    );
    // On the icon's top right, not off beside it.
    expect(count.x).toBeGreaterThan(icon.x + icon.width / 2);
    expect(count.y).toBeLessThan(icon.y + icon.height / 2);
    expect(count.x + count.width).toBeLessThanOrEqual(bounds.x + bounds.width);
  });

  // Review round 19: a hovered rail tab took the open one's fill and ink,
  // and at 11px only weight 400 against 500 told them apart, so two tabs
  // read as open. The open tab alone is ink; a hovered one keeps the
  // others' muted words under the gliding fill (docs/RULES.md §8).
  for (const colorScheme of ["light", "dark"] as const)
    test(`a hovered rail tab doesn't look open (${colorScheme})`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.setViewportSize({ width: 1280, height: 800 });
      await open(page, "/schedule/courses");
      const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
      const selected = rail.getByRole("button", {
        name: "Courses",
        pressed: true,
      });
      await expect(selected).toBeVisible({ timeout: 20_000 });
      const hovered = rail.getByRole("button", { name: "Register" });
      const resting = rail.getByRole("button", { name: "Search" });
      await hovered.hover();
      await page.waitForTimeout(400);
      const look = (button: typeof selected) =>
        button.evaluate((el) => {
          // Its label: the first span holds the icon and its count.
          const words = el.querySelector(":scope > span:last-child");
          const icon = el.querySelector("svg");
          if (!words || !icon) throw new Error("no words or icon");
          return {
            words: getComputedStyle(words).color,
            icon: getComputedStyle(icon).color,
            weight: getComputedStyle(words).fontWeight,
          };
        });
      const current = await look(selected);
      const over = await look(hovered);
      const rest = await look(resting);
      expect(current.weight).toBe("500");
      expect(over.weight).toBe("400");
      // Hover changes the fill alone: the hovered tab's words and icon are
      // the resting tabs' muted ones, not the open tab's ink.
      expect(over).toEqual(rest);
      expect(over.words).not.toBe(current.words);
      expect(over.icon).not.toBe(current.icon);
    });

  // Review round 19: on /plan, Year 2's course rows came 29px tall while
  // their credits waited on the catalog and 28px once "4 cr" came, so each
  // card's "Add a course" and the rows above it moved up 4–5px at 1.48s.
  // Every row and "Add a course" is where it'll stay from the first frame.
  test("Plan's semester cards draw at their loaded height", async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/plan");
    await page.goto("/plan?demo=1");
    await expect(page.getByTestId("plan-credits")).toHaveText("104 of 120");
    await page.waitForTimeout(1000);
    await page.addInitScript(() =>
      localStorage.setItem("terpsicle:mock-data", "http"),
    );
    // The catalog a while after the first frame, as a slow connection has it.
    await page.route("**/data/**", async (route) => {
      await new Promise((done) => setTimeout(done, 1500));
      await route.continue();
    });
    await page.addInitScript(() => {
      const seen: Record<string, string[]> = {};
      (window as unknown as { __cards: typeof seen }).__cards = seen;
      const look = () => {
        for (const card of document.querySelectorAll("section[data-term]")) {
          const term = card.getAttribute("data-term") ?? "";
          const rows = card.querySelectorAll("ul > li");
          if (rows.length === 0) continue;
          const top = card.getBoundingClientRect().y;
          // Each row's height, and "Add a course"'s place in its card.
          const add = [...card.querySelectorAll("button")].find((b) =>
            b.textContent?.includes("Add a course"),
          );
          const now = [
            ...[...rows].map((r) =>
              Math.round(r.getBoundingClientRect().height),
            ),
            add ? Math.round(add.getBoundingClientRect().y - top) : "-",
          ].join(" ");
          seen[term] ??= [];
          const list = seen[term];
          if (list.at(-1) !== now) list.push(now);
        }
        if (performance.now() < 9000) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.goto("/plan");
    // The catalog in: every semester's credits counted.
    await expect(page.locator("section[data-term] li").first()).toBeVisible();
    await expect(page.locator("[data-term-credits-skeleton]")).toHaveCount(0, {
      timeout: 15_000,
    });
    await page.waitForTimeout(1500);
    const cards = await page.evaluate(
      () =>
        (window as unknown as { __cards: Record<string, string[]> }).__cards,
    );
    expect(Object.keys(cards).length).toBeGreaterThanOrEqual(8);
    for (const [term, looks] of Object.entries(cards))
      expect(looks, `${term}'s rows and "Add a course"`).toHaveLength(1);
  });

  test("a shared link shows read-only, and Save a copy keeps it", {
    tag: "@critical",
  }, async ({ page }) => {
    const payload = {
      v: 1 as const,
      termId: "202605",
      name: "Alex's summer",
      sections: ["CMSC131-0101"],
    };
    const param = encodeShare(payload);
    await open(page, `/schedule?plan=${param}`);

    // The pill in the top bar, and the panel names it the same way (not the
    // sharer's name for it, which could read as one of your plans).
    await expect(
      page.getByRole("banner").getByText("Shared schedule"),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Shared schedule" }),
    ).toBeVisible();
    await expect(page.getByText("Summer 2026", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Schedules" }),
    ).toHaveCount(0);

    await page.getByRole("button", { name: "Save a copy" }).click();
    // Saving takes fresh snapshots from the plan's departments, which a cold
    // page may still be loading: waited for as a navigation would.
    await page.waitForURL((url) => !url.searchParams.has("plan"));
    // The pill and the heading, not the toast ("Saved a copy of the shared
    // schedule"), nor a tool drawn ahead and not opened yet, which catches up
    // as it opens (below).
    const shared = page
      .getByText("Shared schedule", { exact: true })
      .filter({ visible: true });
    await expect(shared).toHaveCount(0);
    await expect(planTabs(page)).toHaveText(["Alex's summer"]);
    await expect(
      page.getByRole("button", { name: /Summer 2026/ }),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: "Register" })
      .click();
    const panel = page.locator("[data-workbench-panel] [data-active]");
    await expect(
      panel.getByRole("heading", { name: "Register", exact: true }),
    ).toBeVisible();
    await expect(
      panel.getByText("Alex's summer", { exact: true }),
    ).toBeVisible();
    await expect(shared).toHaveCount(0);
  });

  test("✕ on a shared link goes back to your own plans", async ({ page }) => {
    const param = encodeShare({
      v: 1,
      termId: "202701",
      sections: ["CMSC351-0101"],
    });
    await open(page, `/schedule?plan=${param}`);
    await page.getByRole("button", { name: "Close shared schedule" }).click();
    await expect(page).toHaveURL((url) => !url.searchParams.has("plan"));
    await expect(planTabs(page)).toHaveText(["Schedule A"]);
  });
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout");

  const drawer = (page: Page) => page.locator("[data-workbench-drawer]");
  const drawerTop = async (page: Page) =>
    (await drawer(page).evaluate((el) => el.getBoundingClientRect().top)) ?? 0;

  // One load per test (scripts/e2e-budgets.ts). Safari's edge swipe is its
  // Back: the browser's Back here, and the mobile lab's on a real iPhone.
  for (const via of [
    "the browser's Back",
    "the details' own Back",
    "Back after lowering the course by hand",
  ] as const)
    test(`${via} leaves the same Search result under a finger, at the results' height`, {
      tag: "@phone",
    }, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 664 });
      await open(page, "/schedule/search?q=CMSC&demo=1");
      const results = page.locator("#search-results");
      await results.locator("[data-course-result]").first().waitFor();
      await raiseDrawer(page);
      await page.locator("[data-drawer-grabber]").tap();
      await expect(drawer(page)).toHaveAttribute("data-snap", "full");
      const row = results.locator('[data-course-result="CMSC330"]');
      // Move the results well past the first screen and pick a row in the
      // lower half, where the shorter course view would put it out of sight.
      await results.evaluate((el) => {
        el.scrollTop = el.clientHeight;
      });
      await expect(row).toBeInViewport({ ratio: 1 });
      await row.tap({ trial: true });
      const point = await row.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left + 24, y: r.top + r.height / 2 };
      });
      await page.touchscreen.tap(point.x, point.y);
      const back = page.getByRole("button", { name: "Back to Search" });
      await expect(back).toBeInViewport();
      await expect(drawer(page)).toHaveAttribute("data-snap", "half");
      await expect(page).toHaveURL(/\/course\/CMSC330/);
      if (via === "Back after lowering the course by hand") {
        // The course's own height: the results keep theirs.
        const grabber = page.locator("[data-drawer-grabber]");
        await grabber.tap();
        await expect(drawer(page)).toHaveAttribute("data-snap", "full");
        await grabber.tap();
        await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
      }
      if (via === "the details' own Back") await back.tap();
      else await page.goBack();
      await expect(drawer(page)).toHaveAttribute("data-snap", "full");
      await expect
        .poll(() =>
          row.evaluate(
            (el, { x, y }) => el.contains(document.elementFromPoint(x, y)),
            point,
          ),
        )
        .toBe(true);
    });

  test("a week pick names its conflict and brings the picked section above Undo", {
    tag: "@phone",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.clock.setFixedTime(new Date("2026-12-21T17:00:00Z"));
    await open(page, "/schedule/course/CMSC330?demo=1");
    const slot = page.locator('[data-ghost][aria-label*="Friday 10am"]');
    await expect(slot).toContainText("STAT400", { timeout: 20000 });
    await slot.tap();
    const picker = page.getByRole("dialog", { name: "Sections of CMSC330" });
    const choice = picker.getByRole("button", { name: /0302/ });
    await expect(choice).toContainText("Overlaps STAT400");
    await expect(choice).toContainText("TuTh 3:30pm–4:45pm");
    await choice.tap();
    await expect(picker).toBeHidden();
    await raiseDrawer(page);
    const row = page.locator('[data-section="0302"][aria-current="true"]');
    const clear = () =>
      row.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [r.top + 2, r.bottom - 2].every((y) =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)),
        );
      });
    await expect.poll(clear).toBe(true);
    await page.locator("[data-drawer-grabber]").tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "full");
    await expect.poll(clear).toBe(true);
  });

  test("a full option shows its problems before a student adds it", {
    tag: "@phone",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await open(page, "/schedule/generate?demo=1");
    await page.getByTestId("gen-course-STAT400").waitFor();
    await raiseDrawer(page);
    await page.locator("[data-drawer-grabber]").tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "full");
    await page.getByRole("button", { name: "Generate schedules" }).tap();
    const first = page.getByRole("button", { name: /^Option 1: / });
    await expect(first).toHaveAccessibleName(/1 full · 1 problem/);
    await first.tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "half");
    const facts = page.locator("[data-layer][data-active] dl").first();
    await expect(facts.getByText("Full", { exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(facts.getByText("Problems", { exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(
      page.getByRole("button", { name: /Add as Schedule/ }),
    ).toBeInViewport({ ratio: 1 });
  });

  test("the same shell, with the sidebar in a bottom drawer", async ({
    page,
  }) => {
    await open(page);
    // A first visit's plan is empty: the drawer rests at peek, and the
    // canvas is its empty state, both ways in on screen, over the week. No
    // Day | Week until there's a class to read either way.
    await page.getByTestId("first-visit").waitFor();
    await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
    await expect(
      page.getByRole("button", { name: "Search for a course" }),
    ).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Generate schedules" }),
    ).toBeInViewport();
    await expect(page.locator("[data-calendar-scroll]")).toBeVisible();
    await expect(
      page.getByRole("radiogroup", { name: "Calendar view" }),
    ).toHaveCount(0);

    // The strip is the rail turned sideways: every tool, the one you're in
    // pressed.
    await page.locator("[data-drawer-peek]").tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "half");
    const tools = scheduleTools(page);
    await expect(tools.getByRole("button")).toHaveCount(5);
    for (const [i, name] of [
      "Courses",
      "Search",
      "Generate",
      "Problems",
      "Register",
    ].entries())
      await expect(tools.getByRole("button").nth(i)).toHaveAccessibleName(name);
    await expect(
      tools.getByRole("button", { name: "Courses", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    // Undo and Redo are first in the schedule's own menu.
    await page
      .getByRole("button", { name: "Actions for Schedule A", exact: true })
      .filter({ visible: true })
      .tap();
    await expect(page.getByRole("menuitem").nth(0)).toHaveText(/^Undo/);
    await expect(page.getByRole("menuitem").nth(1)).toHaveText(/^Redo/);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toBeHidden();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  for (const by of ["the details' own Back", "the browser's Back"])
    test(`${by} puts the drawer back where a class on the week raised it from`, async ({
      page,
    }) => {
      await open(page, "/schedule?demo=1");
      await page.getByRole("radio", { name: "Week" }).tap({ timeout: 20_000 });
      const back = page.getByRole("button", { name: "Back to Courses" });
      await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
      await page
        .getByRole("region", { name: "Week calendar" })
        .getByRole("button", { name: /^CMSC351/ })
        .first()
        .tap();
      await expect(drawer(page)).toHaveAttribute("data-snap", "half");
      await expect(back).toBeInViewport();
      if (by === "the browser's Back") await page.goBack();
      else await back.tap();
      await expect(back).toBeHidden();
      await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
    });

  // The demo's term is Spring 2027, its classes January 27 to May 12.
  for (const [when, now, view] of [
    ["while the term is being planned", "2026-12-21T17:00:00Z", "Week"],
    ["while its classes are on", "2027-02-10T17:00:00Z", "Day"],
  ] as const)
    test(`a phone's calendar opens on the ${view.toLowerCase()} ${when}, and keeps the one you pick`, {
      tag: "@phone",
    }, async ({ page }) => {
      await page.clock.setFixedTime(new Date(now));
      await open(page, "/schedule?demo=1");
      const views = page.getByRole("radiogroup", { name: "Calendar view" });
      const shown = {
        Week: page.getByRole("region", { name: "Week calendar" }),
        Day: page.getByRole("region", { name: /^\w+day's classes$/ }),
      };
      // It keeps its skeleton until the plan's departments are in. The mock
      // builds them on the main thread: past 5s on a cold, busy CI runner
      // (8.4s at 4x CPU throttling, against 2.3s unthrottled).
      await expect(shown[view]).toBeVisible({ timeout: 20_000 });
      await expect(views.getByRole("radio", { name: view })).toBeChecked();
      await expect(page.getByTestId("first-visit")).toHaveCount(0);

      // A course opening and closing leaves the view alone.
      await shown[view]
        .getByRole("button", { name: /^CMSC351/ })
        .first()
        .tap();
      const back = page.getByRole("button", { name: "Back to Courses" });
      await expect(back).toBeInViewport();
      await expect(shown[view]).toBeVisible();
      await back.tap();
      await expect(back).toBeHidden();
      await expect(shown[view]).toBeVisible();

      const other = view === "Week" ? "Day" : "Week";
      await views.getByRole("radio", { name: other }).tap();
      await expect(shown[other]).toBeVisible();
      await page.reload();
      await expect(shown[other]).toBeVisible({ timeout: 20_000 });
      await expect(views.getByRole("radio", { name: other })).toBeChecked();
    });

  test("a link rests the drawer at peek; a tool is a tab, and the handle moves it", {
    tag: "@phone",
  }, async ({ page }) => {
    // With a populated plan there is no adaptive first-visit rise to race.
    await open(page, "/schedule?demo=1");
    const viewport = page.viewportSize();
    if (!viewport) throw new Error("no viewport");
    const tools = scheduleTools(page);
    const tabBar = page.getByRole("navigation", { name: "Tab bar" });
    // The drawer comes with the demo, which on a cold page can take most of
    // 5 s (the app's modules, unbundled): waited for as an action would.
    await drawer(page).waitFor();
    await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
    // At peek, one row: the tool and its status, and no strip.
    const peek = page.locator("[data-drawer-peek]");
    await expect(peek).toHaveAttribute(
      "aria-label",
      /^Courses, \d+ courses?, .+\. Raise the panel$/,
    );
    await expect(tools).toHaveCount(0);

    // The row raises it to half, the strip its header.
    await peek.tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "half");
    await expect
      .poll(() => drawerTop(page))
      .toBeCloseTo(viewport.height / 2, -1);

    // A tool is a tab: Search, where the drawer is.
    await tools.getByRole("button", { name: "Search", exact: true }).tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "half");
    await expect(
      tools.getByRole("button", { name: "Search", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");

    // Full is under the family bar, with the tab bar stepped aside; a tool
    // chosen there stays there.
    await page.getByRole("button", { name: "Raise the panel" }).tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "full");
    await expect.poll(() => drawerTop(page)).toBeCloseTo(48, -1);
    await expect(tabBar).toBeHidden();
    await tools.getByRole("button", { name: "Courses", exact: true }).tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "full");
    await page.getByRole("button", { name: "Lower the panel" }).tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
    await expect(tabBar).toBeVisible();

    // Tapping the search box raises the drawer all the way, so the results
    // aren't typed below the screen's edge or under the keyboard
    // (e2e/drawer-keyboard.spec.ts).
    await peek.tap();
    await tools.getByRole("button", { name: "Search", exact: true }).tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "half");
    await page.getByRole("combobox", { name: "Search courses" }).tap();
    await expect(drawer(page)).toHaveAttribute("data-snap", "full");
    await page.keyboard.type("cmsc 401");
    // Results wait for the term's whole catalog, which a cold page may still
    // be loading (PR #250): wait for this one as a tap on it would, then
    // see where it is.
    const result = page.locator('[data-course-result="CMSC401"]');
    await result.waitFor();
    await expect(result).toBeInViewport();
  });

  test("a shorter phone first visit shows both ways to start", {
    tag: "@phone",
  }, async ({ page }) => {
    await page.setViewportSize({ width: 393, height: 659 });
    await open(page);
    // The way in comes with Schedule A, which waits for the term list: on a
    // cold page that can take most of 5 s, so it's waited for as an action
    // would.
    await page.getByTestId("first-visit").waitFor();
    // On the canvas, above the resting drawer: nothing to raise.
    await expect(drawer(page)).toHaveAttribute("data-snap", "peek");
    await expect(
      page.getByRole("button", { name: "Search for a course" }),
    ).toBeInViewport();
    await expect(
      page.getByRole("button", { name: "Generate schedules" }),
    ).toBeInViewport();
  });
});
