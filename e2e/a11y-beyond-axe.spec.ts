import { expect, type Locator, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { clearGenerateCourses } from "./generate-form";
import { showPlanBoard } from "./plan-drawer";
import {
  demoPlanOnScreen,
  ghostsDrawn,
  openClassBlock,
} from "./schedule-calendar";

// Accessibility past what axe can see (docs/ACCESSIBILITY.md): the calendar
// from the keyboard, focus never hidden under sticky headers, forced colors,
// reflow at 320px, the page title and undo toasts that wait for you.

let errors: string[] = [];

async function open(page: Page, path = "/schedule?demo=1") {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(path);
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible({
    timeout: 20_000,
  });
  if (path.startsWith("/schedule") && path.includes("demo")) {
    await demoPlanOnScreen(page);
  }
}

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });
const focused = (page: Page) => page.locator(":focus");
const activeLayer = (page: Page) =>
  page.locator("#sidebar-panel > [data-layer][data-active]");

async function openCourse(page: Page, query: string, code: string) {
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Search courses" }).fill(query);
  await page.locator(`[data-course-result="${code}"]`).click();
  await expect(page.getByTestId("sections")).toBeVisible();
}

/**
 * True when the focused element's middle can be seen: nothing sticky (a
 * header, a footer, the drawer) is drawn over it (WCAG 2.4.11).
 */
function focusIsVisible(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!(el instanceof HTMLElement) || el === document.body) return true;
    const box = el.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return true;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const top = document.elementFromPoint(x, y);
    // A tooltip opened by the focus itself doesn't count.
    if (top?.closest("[data-slot=tooltip-content],[role=tooltip]")) return true;
    return top !== null && (el === top || el.contains(top));
  });
}

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "keyboard on desktop");

  test("the calendar is one Tab stop, with arrows between days and times", {
    tag: "@critical",
  }, async ({ page }) => {
    // Tall enough that Monday's 10-minute walk draws its pill.
    await page.setViewportSize({ width: 1280, height: 1300 });
    await open(page);
    // Walks are worked out after the classes are drawn.
    await expect(
      calendar(page)
        .getByRole("button", { name: /^8 min walk/ })
        .first(),
    ).toBeVisible();
    // Skip to the calendar; the next Tab lands on the week's first class
    // (Share is in the family bar).
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(focused(page)).toHaveAccessibleName(
      /^STAT400 0101, Monday 10am/,
    );
    // The keys are described once, as focus first arrives.
    await expect(focused(page)).toHaveAccessibleDescription(
      /Arrow keys move around the calendar/,
    );
    await expect(
      calendar(page).locator("[data-nav-key][tabindex='0']"),
    ).toHaveCount(1);

    // ↓ goes through Monday in time order, the travel pill included, and
    // it says its verdict in words.
    await page.keyboard.press("ArrowDown");
    await expect(focused(page)).toHaveAccessibleName(
      /^8 min walk, tight\. ESJ to CSI/,
    );
    await page.keyboard.press("ArrowDown");
    await expect(focused(page)).toHaveAccessibleName(
      /^CMSC351 0301, Monday 11am/,
    );
    // The end of the day stays put.
    await page.keyboard.press("ArrowDown");
    await expect(focused(page)).toHaveAccessibleName(
      /^CMSC351 0301, Monday 11am/,
    );
    // → goes to the nearest class in time on the next day.
    await page.keyboard.press("ArrowRight");
    await expect(focused(page)).toHaveAccessibleName(/, Tuesday 9:30am/);
    await page.keyboard.press("End");
    await expect(focused(page)).toHaveAccessibleName(
      /^ECON200 0101, Tuesday 2pm/,
    );
    await page.keyboard.press("Home");
    await expect(focused(page)).toHaveAccessibleName(/, Tuesday 9:30am/);

    // Shift+Tab leaves the calendar (for the sidebar's edge), and Tab comes
    // back to where you were.
    await page.keyboard.press("Shift+Tab");
    await expect(focused(page)).toHaveAccessibleName("Sidebar width");
    await page.keyboard.press("Tab");
    await expect(focused(page)).toHaveAccessibleName(/, Tuesday 9:30am/);
  });

  test("ghosts are reached with the arrows, preview on focus, and Enter switches", async ({
    page,
  }) => {
    await open(page);
    const block = calendar(page)
      .getByRole("button", { name: /^CMSC351 0301, Monday/ })
      .first();
    await openClassBlock(page, block, "keyboard");
    await expect(
      page.getByRole("region", { name: "CMSC351", exact: true }),
    ).toBeFocused();
    await ghostsDrawn(page);

    // Back on the calendar, the tab stop is the open course's class.
    await calendar(page).locator("[data-nav-key][tabindex='0']").focus();
    await expect(focused(page)).toHaveAccessibleName(/^CMSC351 0301, Monday/);
    // Monday: STAT400 10am (its ghost 0101 at 10 too), CMSC351 11am, then
    // ghosts 0401 at noon and 0201 at 2pm.
    await page.keyboard.press("ArrowDown");
    await expect(focused(page)).toHaveAccessibleName(/^Switch to 0401/);
    // Focusing a ghost previews it, like pointing at it.
    await expect(
      activeLayer(page).locator('[data-section="0401"]'),
    ).toHaveAttribute("data-state", "previewed");
    await page.keyboard.press("ArrowDown");
    await expect(focused(page)).toHaveAccessibleName(/^Switch to 0201/);
    await expect(
      activeLayer(page).locator('[data-section="0401"]'),
    ).not.toHaveAttribute("data-state", "previewed");

    // Enter switches, and focus moves to the class the ghost became.
    await page.keyboard.press("Enter");
    await expect(page.getByText("Switched CMSC351 to 0201")).toBeVisible();
    await expect(focused(page)).toHaveAccessibleName(
      /^CMSC351 0201, Monday 2pm/,
    );
  });

  test("the sidebar's ↑/↓/↵ still step through sections while a course is open", async ({
    page,
  }) => {
    await open(page);
    await openCourse(page, "cmsc 351", "CMSC351");
    await ghostsDrawn(page);
    await page.getByRole("button", { name: "Grades ↓" }).focus();
    await page.keyboard.press("ArrowDown");
    await expect(
      activeLayer(page).locator("[data-section][data-state='previewed']"),
    ).toHaveCount(1);
  });

  test("focus is never hidden under the sticky headers in a long list", async ({
    page,
  }) => {
    test.slow();
    await open(page);
    await openCourse(page, "engl 101", "ENGL101");
    // The whole list: its rows come in batches, and Grades with the last.
    await expect(activeLayer(page).getByTestId("grades")).toBeAttached();
    const body = activeLayer(page).locator("[data-panel-body]");
    await activeLayer(page).getByRole("button", { name: "Bookmark" }).focus();
    let checked = 0;
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press("Tab");
      const inside = await body.evaluate((el) =>
        el.contains(document.activeElement),
      );
      if (!inside) break;
      expect(
        await focusIsVisible(page),
        `Tab ${i + 1}: ${await focused(page).getAttribute("aria-label")}`,
      ).toBe(true);
      checked++;
    }
    // And coming back up, past the sticky group headers.
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press("Shift+Tab");
      expect(await focusIsVisible(page), `Shift+Tab ${i + 1}`).toBe(true);
    }
    expect(checked).toBeGreaterThan(30);
    expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  });

  test("generate results keep focus clear of the footer", async ({ page }) => {
    await open(page);
    await page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: "Generate" })
      .click();
    await clearGenerateCourses(page);
    const field = page.getByRole("combobox", { name: "Add a course" });
    for (const code of ["CMSC351", "CMSC330", "STAT400"]) {
      await field.fill(code);
      await expect(
        page
          .getByRole("listbox", { name: "Suggested courses" })
          .getByRole("option")
          .first(),
      ).toContainText(code);
      await field.press("Enter");
    }
    await page.getByRole("button", { name: "Generate schedules" }).click();
    const results = page.getByRole("list", { name: "Generated schedules" });
    await expect(results.getByRole("listitem").first()).toBeVisible();
    await results.getByRole("button").first().focus();
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (
        !(await results.evaluate((el) => el.contains(document.activeElement)))
      )
        break;
      expect(await focusIsVisible(page), `Tab ${i + 1}`).toBe(true);
    }
  });

  test("the page title says where you are", async ({ page }) => {
    await open(page);
    await expect(page).toHaveTitle("Schedule A · Spring 2027 · Terpsicle");
    await page
      .getByRole("navigation", { name: "Schedules" })
      .getByRole("button", { name: "Schedule B", exact: true })
      .click();
    await expect(page).toHaveTitle("Schedule B · Spring 2027 · Terpsicle");
    await openCourse(page, "cmsc 351", "CMSC351");
    await expect(page).toHaveTitle("CMSC351 Algorithms · Schedule · Terpsicle");
    // Back in Search, where it was opened.
    await page.keyboard.press("Escape");
    await expect(page).toHaveTitle("Search · Schedule B · Terpsicle");
  });

  test("an undo toast waits while its button has focus", async ({ page }) => {
    test.slow();
    await open(page);
    await page.getByRole("button", { name: "Actions for STAT400" }).click();
    await page.getByRole("menuitem", { name: /Remove/ }).click();
    const toast = page.locator("[data-sonner-toast]");
    await expect(toast).toContainText("Removed STAT400");
    // Tab order reaches it after the page (the toasts come last); sonner's
    // Alt+T jumps there too. Here it's focused directly.
    await toast.getByRole("button", { name: "Undo" }).focus();
    // Past its 10 seconds, it's still there.
    await page.waitForTimeout(11_000);
    await expect(toast).toContainText("Removed STAT400");
    await page.keyboard.press("Enter");
    await expect(
      calendar(page)
        .getByRole("button", { name: /^STAT400 0101/ })
        .first(),
    ).toBeVisible();
  });
});

test.describe("forced colors", () => {
  test.use({ forcedColors: "active" });
  test.skip(({ isMobile }) => isMobile, "desktop");

  // The shared scan (./axe), in forced colors: every rule the other specs
  // check, the landmark rule's exemption for floating layers alone (the
  // owner, review round 15: this scan had turned the landmark rule off).

  const style = (el: Locator, props: string[]) =>
    el.evaluate((node, names) => {
      const s = getComputedStyle(node);
      return Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n)]));
    }, props);

  test("ghosts, rings and selected states stay visible", async ({ page }) => {
    await open(page);
    await scan(page, "the week");
    await openCourse(page, "cmsc 351", "CMSC351");
    await scan(page, "course details with ghosts");

    // Ghosts keep their dashed border; the course's own class, whose ring
    // is a shadow forced colors drop, gets a thicker border.
    const ghost = calendar(page).locator("[data-ghost]").first();
    expect(await style(ghost, ["border-top-style"])).toEqual({
      "border-top-style": "dashed",
    });
    const current = calendar(page)
      .getByRole("button", { name: /^CMSC351 0301, Monday/ })
      .first();
    expect(await style(current, ["border-top-width"])).toEqual({
      "border-top-width": "3px",
    });
    // The selected rail tab and the current section row are outlined.
    const rail = page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: "Search" });
    expect((await style(rail, ["outline-style"]))["outline-style"]).toBe(
      "solid",
    );
    const row = activeLayer(page).locator('[data-section="0301"]');
    expect((await style(row, ["outline-style"]))["outline-style"]).toBe(
      "solid",
    );
    // The open schedule's tab, focused, is told from itself at rest: the
    // line round it is outside, where the open one's own is inside.
    const tab = page
      .locator("li[data-plan-id]")
      .filter({ has: page.locator("button[aria-current=true]") });
    const drawn = () =>
      style(tab, ["outline-style", "outline-width", "outline-offset"]);
    expect(await drawn()).toEqual({
      "outline-style": "solid",
      "outline-width": "2px",
      "outline-offset": "-2px",
    });
    await page.keyboard.press("Tab");
    await tab.locator("button[aria-current=true]").focus();
    expect(await drawn()).toEqual({
      "outline-style": "solid",
      "outline-width": "2px",
      "outline-offset": "1px",
    });
    // A focused ghost shows the focus ring.
    await calendar(page).locator("[data-nav-key][tabindex='0']").focus();
    await page.keyboard.press("ArrowDown");
    await expect(focused(page)).toHaveAttribute("data-ghost", /.+/);
    // After its 150ms fade-in: mid-animation Chrome reports a thinner ring.
    await page.waitForTimeout(300);
    const ring = await style(focused(page), ["outline-style", "outline-width"]);
    expect(ring["outline-style"]).toBe("solid");
    expect(Number.parseFloat(ring["outline-width"] ?? "0")).toBeGreaterThan(1);
    // Seat meters and grade bars keep a visible fill.
    const bar = activeLayer(page).locator("[data-grade]").first();
    expect(await style(bar, ["forced-color-adjust"])).toEqual({
      "forced-color-adjust": "none",
    });
  });
});

test.describe("reflow", () => {
  // 1280px at 400% zoom: 320 wide. Nothing scrolls sideways, and everything
  // can still be reached.
  test.use({ viewport: { width: 320, height: 640 } });

  const noSidewaysScroll = (page: Page) =>
    page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    );

  test("at 320px wide, nothing scrolls sideways", { tag: "@phone" }, async ({
    page,
  }) => {
    await open(page);
    expect(await noSidewaysScroll(page)).toBe(true);
    await page.keyboard.press("/");
    await page
      .getByRole("combobox", { name: "Search courses" })
      .fill("cmsc 330");
    // The last of the filters is on screen, not off the edge.
    const last = page.getByRole("button", { name: "Filters" });
    await expect(last).toBeInViewport({ ratio: 1 });
    expect(await noSidewaysScroll(page)).toBe(true);
    await page.locator('[data-course-result="CMSC330"]').click();
    // The drawer's details are the same Sections list, test id and all
    // (course-details/sections.tsx); a cold CI page takes longer than the
    // default 5s to bring the course's department in.
    await expect(page.getByTestId("sections")).toBeVisible({ timeout: 20_000 });
    expect(await noSidewaysScroll(page)).toBe(true);
  });

  // 200% text (WCAG 1.4.4): the type scale is in rem, so a doubled root is
  // what a phone's largest text setting does to it. The page grows in full
  // and never scrolls sideways (docs/ACCESSIBILITY.md); the grade chart,
  // wider than a phone then, scrolls in its own frame, all of it inside.
  for (const [name, path] of [
    ["Reviews", "/reviews"],
    ["a course's reviews", "/reviews/courses/CMSC351"],
    ["an instructor's reviews", "/reviews/instructors/ashdown_keiko"],
  ] as const) {
    test(`${name} at 200% text, 320 and 360 wide, never scrolls sideways`, {
      tag: "@phone",
    }, async ({ page }) => {
      await page.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
          document.documentElement.style.fontSize = "200%";
        });
      });
      await open(page, path);
      const chart = page.getByTestId("grade-bars").first();
      await expect(chart).toBeVisible({ timeout: 20_000 });
      for (const width of [320, 360]) {
        await page.setViewportSize({ width, height: 640 });
        expect(await noSidewaysScroll(page), `${width} wide`).toBe(true);
        const frame = await chart.evaluate((figure) => {
          const box = figure.getBoundingClientRect();
          const scroller = figure.firstElementChild as HTMLElement;
          return {
            inside: box.left >= 0 && box.right <= window.innerWidth,
            fits: scroller.scrollWidth <= scroller.clientWidth,
            scrolls: getComputedStyle(scroller).overflowX === "auto",
            clipped: scroller.scrollHeight > scroller.clientHeight,
          };
        });
        expect(frame.inside, `the chart is on the page at ${width}`).toBe(true);
        expect(
          frame.fits || frame.scrolls,
          `the chart fits, or scrolls in its frame, at ${width}`,
        ).toBe(true);
        expect(frame.clipped, `nothing cut off the chart at ${width}`).toBe(
          false,
        );
      }
    });
  }

  // The same 200% text on a small phone's Schedule, week and Plan: one test
  // a page, each at 320 and 360 wide.
  const largeText = (page: Page) =>
    page.addInitScript(() => {
      document.addEventListener("DOMContentLoaded", () => {
        document.documentElement.style.fontSize = "200%";
      });
    });

  test("Schedule's search at 200% text shows a whole result under the field", {
    tag: "@phone",
  }, async ({ page, isMobile }) => {
    await largeText(page);
    await open(page);
    const field = page.getByRole("combobox", { name: "Search courses" });
    if (!isMobile) {
      // "/" raises the drawer all the way for a finger's keyboard, and to
      // half for a mouse, where the room is short until it's raised.
      await page.keyboard.press("/");
      await expect(field).toBeFocused();
      await page.locator("[data-drawer-grabber]").press("Enter");
    }
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 });
      await page.keyboard.press("/");
      // A new query each time: the list starts at its first row.
      await field.fill("");
      await field.fill("cmsc");
      const first = page
        .locator("#search-results [data-course-result]")
        .first();
      await expect(first).toBeVisible({ timeout: 20_000 });
      // Still, with nothing scrolled by hand: whole, and under the field.
      await expect(first).toBeInViewport({ ratio: 1 });
      const [row, box] = await Promise.all([
        first.boundingBox(),
        field.boundingBox(),
      ]);
      expect(row && box && row.y >= box.y + box.height, `${width} wide`).toBe(
        true,
      );
      expect(await noSidewaysScroll(page), `${width} wide`).toBe(true);
      // The count whole, on a line of its own if Sort leaves it no room.
      const count = page.getByTestId("result-count");
      expect(
        await count.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
        `the count isn't cut at ${width} wide`,
      ).toBe(true);
    }
  });

  test("Schedule's search from an address at 200% text starts at its first row once the drawer is up", {
    tag: "@phone",
  }, async ({ page, isMobile }) => {
    await largeText(page);
    await page.setViewportSize({ width: 360, height: 640 });
    await open(page, "/schedule/search?q=CMSC&demo=1");
    const drawer = page.locator("[data-workbench-drawer]");
    const first = page.locator("#search-results [data-course-result]").first();
    await first.waitFor({ state: "attached", timeout: 20_000 });
    const press = (el: Locator) => (isMobile ? el.tap() : el.click());
    // Raised as a person does: the resting row, then the handle.
    await press(page.locator("[data-drawer-peek]"));
    await expect(drawer).toHaveAttribute("data-snap", "half");
    await press(page.locator("[data-drawer-grabber]"));
    await expect(drawer).toHaveAttribute("data-snap", "full");
    await expect(first).toBeInViewport({ ratio: 1 });
  });

  test("the drawer's resting line at 200% text cuts no word", {
    tag: "@phone",
  }, async ({ page }) => {
    await largeText(page);
    await page.setViewportSize({ width: 360, height: 640 });
    // A course's code and the week's hint: the longest resting line.
    await open(page, "/schedule/course/CMSC330?demo=1");
    const words = page.locator("[data-drawer-peek] .truncate");
    await expect(words).toHaveCount(2, { timeout: 20_000 });
    await expect(words.last()).toHaveText(/Tap a section/);
    for (const el of await words.all())
      expect(
        await el.evaluate(
          (s) =>
            s.scrollWidth <= s.clientWidth + 1 &&
            s.scrollHeight <= s.clientHeight + 1,
        ),
        `${await el.textContent()} is whole`,
      ).toBe(true);
  });

  test("the week at 200% text cuts no hour and no course code", {
    tag: "@phone",
  }, async ({ page }) => {
    await largeText(page);
    // A course's sections: the week, which a phone's day stands in for
    // otherwise at this size.
    await open(page, "/schedule/course/CMSC330?demo=1");
    await expect(page.locator("[data-ghost]").first()).toBeVisible({
      timeout: 20_000,
    });
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 });
      const { labels, cut } = await page.evaluate(() => {
        const grid = document.querySelector("[data-hour-height]");
        const rail = grid?.firstElementChild;
        if (!grid || !rail) return { labels: ["no week"], cut: [] };
        const edge = rail.getBoundingClientRect();
        // Every hour's label inside the rail.
        const labels = [...rail.querySelectorAll("span")]
          .filter((label) => {
            const box = label.getBoundingClientRect();
            return box.left < edge.left - 0.5 || box.right > edge.right + 0.5;
          })
          .map((label) => label.textContent ?? "");
        // Every word on a block inside what clips it: whole, or not there.
        const cut: string[] = [];
        const walker = document.createTreeWalker(grid, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent?.trim();
          const parent = node.parentElement;
          if (!text || !parent || rail.contains(parent)) continue;
          if (getComputedStyle(parent).visibility === "hidden") continue;
          let clip: HTMLElement | null = parent;
          while (clip && getComputedStyle(clip).overflowX === "visible")
            clip = clip.parentElement;
          const frame = clip?.getBoundingClientRect();
          // Words for a screen reader only, drawn nowhere.
          if (!frame || frame.width <= 1) continue;
          const range = document.createRange();
          range.selectNodeContents(node);
          const box = range.getBoundingClientRect();
          if (box.width === 0) continue;
          if (box.left < frame.left - 0.5 || box.right > frame.right + 0.5)
            cut.push(text);
        }
        return { labels, cut };
      });
      expect(labels, `hours cut at ${width}`).toEqual([]);
      expect(cut, `words cut at ${width}`).toEqual([]);
      expect(await noSidewaysScroll(page), `${width} wide`).toBe(true);
    }
  });

  test("Plan at 200% text keeps its summary and semesters on the page", {
    tag: "@phone",
  }, async ({ page }) => {
    await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
    await largeText(page);
    await open(page, "/plan?demo=1");
    await showPlanBoard(page);
    const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
    await expect(fall).toContainText("14 credits", { timeout: 20_000 });
    // A grade, for a GPA.
    await fall.getByRole("button", { name: "Set a grade for MATH140" }).click();
    await page
      .getByRole("dialog", { name: "Grade for MATH140" })
      .getByRole("radio", { name: "B+", exact: true })
      .click();
    const gpa = page.getByTestId("plan-gpa");
    await expect(gpa).toHaveText("3.30");
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 });
      await page.locator("main").evaluate((board) => board.scrollTo(0, 0));
      const sideways = await page.evaluate(() =>
        [document.documentElement, ...document.querySelectorAll("main")].some(
          (el) => el.scrollWidth > el.clientWidth,
        ),
      );
      expect(sideways, `${width} wide`).toBe(false);
      // A semester's name whole beside its tag and credits, or over them.
      const name = fall.getByRole("heading", { name: "Fall 2026" });
      expect(
        await name.evaluate((h) => h.scrollWidth <= h.clientWidth),
        `Fall 2026's name at ${width}`,
      ).toBe(true);
    }
    // The summary is the panel's: raised, its figures are whole. (At rest
    // it's laid out behind the resting row, in the viewport but unseen.)
    // All the way: at half, a phone this small shows a line of it.
    const drawer = page.locator("[data-workbench-drawer]");
    await page.locator("[data-drawer-peek]").click();
    await expect(drawer).toHaveAttribute("data-snap", "half");
    // By the keyboard: the grade's toast is over the handle.
    await page.locator("[data-drawer-grabber]").press("Enter");
    await expect(drawer).toHaveAttribute("data-snap", "full");
    const summary = page.getByRole("region", { name: "Plan summary" });
    const credits = summary.getByTestId("plan-credits");
    for (const width of [320, 360]) {
      await page.setViewportSize({ width, height: 640 });
      await expect(credits).toBeInViewport({ ratio: 1 });
      await expect(gpa).toBeInViewport({ ratio: 1 });
      // The GPA beside it once broke "104 of 120" in two.
      expect(
        await credits.evaluate((el) => el.getClientRects().length),
        `the credits' lines at ${width}`,
      ).toBe(1);
      expect(
        await summary.evaluate((el) => el.scrollWidth <= el.clientWidth),
        `the summary at ${width}`,
      ).toBe(true);
    }
  });

  test("at 320×256, raising the drawer shows the panel and its list", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 256 });
    await open(page);
    await page.keyboard.press("/");
    await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
    // Half the screen couldn't show anything under the tabs: the drawer
    // opens all the way, and the panel scrolls as a whole.
    const first = page.locator("[data-course-result]").first();
    await first.scrollIntoViewIfNeeded();
    await expect(first).toBeInViewport();
    await first.click();
    await expect(page.getByTestId("sections")).toBeAttached();
    expect(await noSidewaysScroll(page)).toBe(true);
  });
});
