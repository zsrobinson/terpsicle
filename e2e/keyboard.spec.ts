import { expect, type Page, test } from "@playwright/test";
import { openClassBlock } from "./schedule-calendar";
import { signInNewUser } from "./test-user";

// The app without a mouse: skip links, drill-ins that take focus and
// give it back on Esc, the calendar's blocks and ghosts, menus, the color
// picker and filter chips.

test.skip(({ isMobile }) => isMobile, "keyboard on desktop");

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/schedule?demo=1");
  await expect(
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });
const focused = (page: Page) => page.locator(":focus");
const drillIn = (page: Page, name: string) =>
  page.getByRole("region", { name, exact: true });

async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error("never reached the target with Tab");
}

test("skip links lead past the top bar", async ({ page }) => {
  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to calendar" });
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
  // The next stop is the calendar (Share is in the family bar).
  await page.keyboard.press("Tab");
  await expect(focused(page)).toHaveAttribute("data-course", /.+/);
});

test("Enter on a search result opens its details; Esc returns to the search box", async ({
  page,
}) => {
  await page.keyboard.press("/");
  const box = page.getByRole("combobox", { name: "Search courses" });
  await box.fill("cmsc 351");
  await expect(page.locator('[data-course-result="CMSC351"]')).toBeVisible();
  await box.press("Enter");
  await expect(drillIn(page, "CMSC351")).toBeFocused();
  // Tab moves on into the details, starting at Back.
  await page.keyboard.press("Tab");
  await expect(
    drillIn(page, "CMSC351").getByRole("button", { name: "Back to Search" }),
  ).toBeFocused();
  // The first Esc dismisses Back's tooltip (WCAG 1.4.13); the
  // next goes back.
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(drillIn(page, "CMSC351")).toHaveCount(0);
  await expect(box).toBeFocused();
});

test("a course row opens its details, and Esc goes back to that row", async ({
  page,
}) => {
  const row = page.getByTestId("course-row-STAT400");
  await tabTo(page, row);
  await page.keyboard.press("Enter");
  await expect(drillIn(page, "STAT400")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
});

test("a calendar block opens its course; arrows preview, Enter switches, Esc goes back", async ({
  page,
}) => {
  const block = calendar(page)
    .getByRole("button", { name: /^CMSC351 0301, Monday/ })
    .first();
  await openClassBlock(page, block, "keyboard");
  await expect(drillIn(page, "CMSC351")).toBeFocused();
  await expect(calendar(page).locator("[data-ghost]").first()).toBeVisible();
  // Ghosts are options, named as such.
  await expect(
    calendar(page).getByRole("button", {
      name: /^Switch to 0201, another section of CMSC351: Monday/,
    }),
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(block).toBeFocused();
  await expect(calendar(page).locator("[data-ghost]")).toHaveCount(0);
});

test("the plan menu works from the keyboard and gives focus back", async ({
  page,
}) => {
  const options = page.getByRole("button", { name: "Schedule A options" });
  await options.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(options).toBeFocused();
  // No tooltip pops up over the page as focus comes back.
  await page.waitForTimeout(500);
  await expect(page.getByRole("tooltip")).toHaveCount(0);

  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Duplicate" })).toBeFocused();
  await page.keyboard.press("Enter");
  // The copy is open: its tab, or behind "N more" where it has no room
  // (docs/RULES.md §2), so the page's title says so.
  await expect(page).toHaveTitle(/^Copy of Schedule A/);
});

test("Tab goes from a course to its ⋯ to the next course, never to its color dot", async ({
  page,
}) => {
  const first = page.getByTestId(/^course-row-/).first();
  const code = (await first.locator(".ident").first().innerText()).trim();
  await tabTo(page, first);
  await page.keyboard.press("Tab");
  const menu = page.getByRole("button", { name: `Actions for ${code}` });
  await expect(menu).toBeFocused();
  // Drawn while it's focused: what hides it at rest is the box around it.
  const shown = () =>
    menu.evaluate((el) => {
      let opacity = 1;
      for (let up: Element | null = el; up; up = up.parentElement)
        opacity *= Number(getComputedStyle(up).opacity);
      return opacity;
    });
  await expect.poll(shown).toBe(1);
  const next = page.getByTestId(/^course-row-/).nth(1);
  await page.keyboard.press("Tab");
  await expect(next).toBeFocused();
  await expect.poll(shown).toBe(0);
  // Color is in the ⋯.
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Color" })).toBeVisible();
});

test("the context-menu key opens a course's menu, what its ⋯ holds", async ({
  page,
}) => {
  const row = page.getByTestId(/^course-row-/).first();
  const code = (await row.locator(".ident").first().innerText()).trim();
  const items = page.getByRole("menuitem");
  await row.focus();
  await page.keyboard.press("Shift+F10");
  await expect(items.first()).toBeVisible();
  const pressed = await items.allInnerTexts();
  await page.keyboard.press("Escape");
  await expect(items).toHaveCount(0);
  await expect(row).toBeFocused();
  await page.getByRole("button", { name: `Actions for ${code}` }).focus();
  await page.keyboard.press("Enter");
  await expect(items).toHaveText(pressed, { useInnerText: true });
});

test("a course opened from Plan's search gives focus back to its result", async ({
  page,
}) => {
  await page.goto("/plan/search?demo=1&q=cmsc3");
  // The result, not the plan's own CMSC330, which is there before results are.
  const result = page.locator('[data-opens="course:CMSC330"]');
  await expect(result).toBeVisible({ timeout: 20_000 });
  await result.focus();
  await page.keyboard.press("Enter");
  // Into the details, whose first stop is Back.
  await expect(
    page.getByRole("region", { name: "About CMSC330" }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(result).toBeFocused();
});

test("the color picker works from the keyboard", async ({ page }) => {
  const dot = page.getByRole("button", { name: /^CMSC351 color:/ });
  await dot.focus();
  await page.keyboard.press("Enter");
  const green = page.getByRole("button", { name: "Green", exact: true });
  await expect(green).toBeVisible();
  await tabTo(page, green);
  await page.keyboard.press("Enter");
  await expect(dot).toHaveAccessibleName("CMSC351 color: Green");
  await expect(dot).toBeFocused();
});

test("filter chips open and close from the keyboard, without a tooltip after", async ({
  page,
}) => {
  await page.keyboard.press("/");
  await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
  const chip = page.getByRole("button", { name: "Gen-eds" });
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu")).toBeVisible();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Gen-eds/ })).toBeFocused();
  await page.waitForTimeout(500);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("every focused control shows a ring", async ({ page }) => {
  // A sample across the shell: rail, plan tabs, a calendar block, a panel button.
  for (const target of [
    page.getByRole("navigation", { name: "Sidebar tabs" }).getByRole("button", {
      name: "Search",
    }),
    page.getByRole("button", { name: "Schedule A", exact: true }),
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
    page.getByRole("button", { name: "New schedule" }),
  ]) {
    await target.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(target).toBeFocused();
    // Either ring: the fallback outline, or a kit control's Rhea ring (its
    // border and a halo drawn as a box shadow, over an outline kept
    // transparent for forced colors).
    const ring = await target.evaluate((el) => {
      // A row's, or a schedule's tab's, is on the row (docs/RULES.md §8).
      const row = el.matches(".row-cover")
        ? el.closest("[data-glide-item]")
        : null;
      const style = getComputedStyle(row ?? el);
      return {
        outline:
          style.outlineStyle !== "none" &&
          style.outlineWidth !== "0px" &&
          !/transparent|rgba\(0, 0, 0, 0\)/.test(style.outlineColor),
        halo: style.boxShadow !== "none",
      };
    });
    expect(ring.outline || ring.halo).toBe(true);
  }
});

test("course details open up from the keyboard", async ({ page }) => {
  await page.keyboard.press("/");
  const box = page.getByRole("combobox", { name: "Search courses" });
  await box.fill("cmsc 351");
  await expect(page.locator('[data-course-result="CMSC351"]')).toBeVisible();
  await box.press("Enter");
  const more = page.getByRole("button", { name: "Show more" });
  await more.focus();
  await page.keyboard.press("Enter");
  // Open, it offers the way back, and focus stays on it.
  const less = page.getByRole("button", { name: "Show less" });
  await expect(less).toHaveAttribute("aria-expanded", "true");
  await expect(less).toBeFocused();
  await page.getByRole("button", { name: "Grades ↓" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByTestId("grade-bars")).toBeInViewport();
});

test("the search key selects what's in every product's search, so typing replaces it", async ({
  page,
}) => {
  // Pages loaded in a loop: three times one journey's budget.
  test.slow();
  const replaces = async (key: string, name: string | RegExp) => {
    const box = page
      .getByRole("combobox", { name })
      .or(page.getByRole("searchbox", { name }))
      .filter({ visible: true });
    await expect(async () => {
      await page.keyboard.press(key);
      await expect(box).toBeFocused({ timeout: 1000 });
    }).toPass({ timeout: 20_000 });
    await box.fill("cmsc351");
    if (key.length === 1)
      await page.evaluate(() =>
        (document.activeElement as HTMLElement | null)?.blur(),
      );
    await page.keyboard.press(key);
    await expect(box).toBeFocused();
    await page.keyboard.type("stat4");
    await expect(box).toHaveValue("stat4");
    // A click puts the caret where it lands, with nothing selected.
    await page.evaluate(() =>
      (document.activeElement as HTMLElement | null)?.blur(),
    );
    await box.click();
    expect(
      await box.evaluate((el) => {
        const input = el as HTMLInputElement;
        return input.selectionStart === input.selectionEnd;
      }),
    ).toBe(true);
  };
  // Search's own key, 2, is one of them.
  for (const key of ["ControlOrMeta+k", "/", "2"])
    await replaces(key, "Search courses");
  await page.goto("/plan?demo=1");
  for (const key of ["ControlOrMeta+k", "/", "2"])
    await replaces(key, "Search courses");
  await page.goto("/reviews");
  await replaces("ControlOrMeta+k", "Search instructors and courses");
  await signInNewUser(page, "/chat");
  await replaces("ControlOrMeta+k", "Find a course's chat");
});

test("Esc in Search's empty box goes back to where its key was pressed", async ({
  page,
}) => {
  const box = page.getByRole("combobox", { name: "Search courses" });
  const row = page.getByTestId("course-row-STAT400");
  await tabTo(page, row);
  await page.keyboard.press("ControlOrMeta+k");
  await expect(box).toBeFocused();
  // Words go first, then the box.
  await page.keyboard.type("algo");
  await page.keyboard.press("Escape");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await expect(page).toHaveURL(/\/schedule\/courses/);

  // From a course's details, into them again.
  await page.keyboard.press("Enter");
  await expect(drillIn(page, "STAT400")).toBeFocused();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(box).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drillIn(page, "STAT400")).toBeFocused();

  // From nothing in particular, Search stays, and so does your place in it.
  await page.reload();
  // A whole load again, given what the first one is (beforeEach).
  await expect(calendar(page).locator("[data-course]").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.keyboard.press("/");
  await expect(box).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(
    page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: "Search" }),
  ).toBeFocused();
  await expect(box).toBeVisible();
});

test("Keyboard shortcuts opens at its top, with Done in reach, on a short window", async ({
  page,
}) => {
  const list = page.getByRole("dialog", { name: "Keyboard shortcuts" });
  const title = list.getByRole("heading", { name: "Keyboard shortcuts" });
  const done = list.getByRole("button", { name: "Done" });
  for (const size of [
    { width: 1024, height: 768 },
    { width: 390, height: 664 },
  ]) {
    await page.setViewportSize(size);
    await page.keyboard.press("?");
    await expect(done).toBeFocused();
    await expect(title).toBeInViewport({ ratio: 1 });
    await expect(done).toBeInViewport({ ratio: 1 });
    // The keyboard scrolls it, and Done stays.
    await page.keyboard.press("End");
    await expect(title).not.toBeInViewport();
    await expect(done).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("Enter");
    await expect(list).toHaveCount(0);
  }
});
