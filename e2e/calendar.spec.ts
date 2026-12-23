import { expect, type Page, test } from "@playwright/test";
import { ghostsDrawn, openClassBlock } from "./schedule-calendar";
import { OPEN_VIEW } from "./sidebar";

// The calendar on `pnpm dev:mock?demo=1` (the fixtures' demo plans): ghosts
// and switching, drag to block, course colors with undo, travel pills.

test.skip(({ isMobile }) => isMobile, "desktop interactions");

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/schedule?demo=1");
  await expect(
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  ).toBeVisible();
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });

test("open a course, see every section, and switch with a ghost", async ({
  page,
}) => {
  await openClassBlock(
    page,
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  );
  await expect(
    page.getByText("Showing every section of CMSC351. Click one to switch."),
  ).toBeVisible();
  await expect(page.locator(OPEN_VIEW)).toContainText("CMSC351");
  const ghost = calendar(page)
    .getByRole("button", { name: /^Switch to 0201/ })
    .first();
  await expect(ghost).toBeVisible();

  await ghost.click();
  await expect(page.getByText("Switched CMSC351 to 0201")).toBeVisible();
  await expect(
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0201/ })
      .first(),
  ).toBeVisible();

  // Esc closes the course, and the ghosts with it.
  await page.keyboard.press("Escape");
  await expect(page.getByText(/Showing every section of/)).toHaveCount(0);
  await expect(calendar(page).locator("[data-ghost]")).toHaveCount(0);
});

test("drag on empty time to block it, and label it", async ({ page }) => {
  const wednesday = calendar(page).locator('[data-day="W"]');
  const box = await wednesday.boundingBox();
  if (!box) throw new Error("no Wednesday column");
  // 8am–9am on Wednesday is free in the demo plan.
  await page.mouse.move(box.x + 30, box.y + 4);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + box.height * 0.08, { steps: 6 });
  // Before letting go, the outline says the time it covers, and follows
  // the pointer (review r8: the range showed only after release).
  const range = calendar(page).locator("[data-draft-range]");
  await expect(range).toHaveCount(1);
  await expect(range).toHaveText(/^8am–\d/);
  const first = await range.textContent();
  await page.mouse.move(box.x + 40, box.y + box.height * 0.16, { steps: 6 });
  await expect(range).not.toHaveText(first ?? "");
  await expect(range).toHaveText(/^8am–\d/);
  // Readable on the outline in both themes: ink on its fill.
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    const [ink, fill] = await range.evaluate((el) => [
      getComputedStyle(el).color,
      getComputedStyle(el.parentElement as Element).backgroundColor,
    ]);
    expect(ink, scheme).not.toBe(fill);
    expect(ink, scheme).toBe(
      await page.evaluate(() => getComputedStyle(document.body).color),
    );
  }
  await page.emulateMedia({ colorScheme: "light" });
  await page.mouse.up();

  const popup = page.getByRole("dialog", { name: "New block" });
  await expect(popup).toBeVisible();
  await expect(popup).toContainText("Wed · 8am–");
  await popup.getByRole("textbox", { name: "Name" }).fill("Office hours");
  await popup.getByRole("button", { name: "Add block" }).click();

  await expect(page.getByText('Added "Office hours"')).toBeVisible();
  await expect(
    calendar(page).getByRole("button", {
      name: /^Office hours, Wednesday 8am to /,
    }),
  ).toBeVisible();
});

/** A point on `day`'s column with nothing drawn on it (no class, ghost or pill). */
async function emptyPoint(page: Page, day: string) {
  const column = calendar(page).locator(`[data-day="${day}"]`);
  const point = await column.evaluate((el) => {
    const box = el.getBoundingClientRect();
    // Empty around the point too (a short drag's end): the hint floats over
    // the grid's top, and a press that ends on it isn't a press on the day.
    for (let y = box.top + 6; y < box.bottom - 6; y += 8) {
      const x = box.left + box.width / 2;
      if (
        document.elementFromPoint(x, y) === el &&
        document.elementFromPoint(x + 4, y + 8) === el
      )
        return { x, y };
    }
    return null;
  });
  if (!point) throw new Error(`nothing empty on ${day}`);
  return point;
}

test("while a course's sections show, a click on empty time closes them instead of blocking time", async ({
  page,
}) => {
  await openClassBlock(
    page,
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  );
  await expect(
    page.getByText(/Showing every section of CMSC351/),
  ).toBeVisible();
  await expect(page.locator(OPEN_VIEW)).toContainText("CMSC351");

  // A drag there doesn't start a block either.
  const from = await emptyPoint(page, "W");
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, from.y + 3, { steps: 3 });
  await page.mouse.up();
  await expect(page.getByRole("dialog", { name: "New block" })).toHaveCount(0);
  await expect(page.locator(OPEN_VIEW)).toHaveCount(0);
  await expect(page.getByText(/Showing every section of/)).toHaveCount(0);
  await expect(calendar(page).locator("[data-ghost]")).toHaveCount(0);

  // Back reopens it: closing a view is a place in history.
  await page.goBack();
  await expect(page.locator(OPEN_VIEW)).toContainText("CMSC351");
  await ghostsDrawn(page);

  // A plain click does the same.
  const at = await emptyPoint(page, "M");
  await page.mouse.click(at.x, at.y);
  await expect(page.locator(OPEN_VIEW)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "New block" })).toHaveCount(0);
});

test("change a course's color from its block's tool strip, then undo it", async ({
  page,
}) => {
  const block = calendar(page)
    .getByRole("button", { name: /^CMSC351 0301/ })
    .first();
  await block.click();
  const strip = page.getByRole("toolbar", { name: "CMSC351 tools" });
  await expect(strip).toBeVisible();
  // The block keeps the sidebar as it was: no course opened under you.
  await expect(page.locator(OPEN_VIEW)).toHaveCount(0);
  await strip.getByRole("button", { name: "Color" }).click();
  await page.getByRole("button", { name: "Green", exact: true }).click();
  await expect(page.getByText("Changed CMSC351's color")).toBeVisible();
  await expect(strip).toHaveCount(0);
  await expect(block).toBeFocused();
  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("button", { name: "CMSC351 color: Green" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("button", { name: "CMSC351 color: Violet" }),
  ).toBeVisible();
});

test("a block's tool strip: names open on hover, a second click shuts it, a double click opens the course", async ({
  page,
}) => {
  const block = calendar(page)
    .getByRole("button", { name: /^CMSC351 0301/ })
    .first();
  await block.click();
  const strip = page.getByRole("toolbar", { name: "CMSC351 tools" });
  const bookmark = strip.getByRole("button", { name: "Bookmark instead" });
  await expect(bookmark).not.toHaveAttribute("data-open");
  // The box is as wide as its tools: four icons at rest, with no empty run
  // after the last one.
  const fits = () =>
    strip.evaluate((el) => {
      const box = el.closest('[data-slot="popover-content"]');
      if (!box) throw new Error("The strip isn't in a popover");
      const last = el.querySelector("button:last-of-type");
      if (!last) throw new Error("The strip has no tools");
      const name = (b: Element) =>
        b.querySelector("[data-tool-name] span span");
      return {
        after: Math.round(
          box.getBoundingClientRect().right -
            last.getBoundingClientRect().right,
        ),
        // A name that's open shows whole: its button isn't squeezed.
        cut: [...el.querySelectorAll("button[data-open]")].filter((b) => {
          const words = name(b);
          const clip = words?.parentElement;
          return !words || !clip || clip.clientWidth < words.scrollWidth - 1;
        }).length,
      };
    });
  expect(await fits()).toEqual({ after: 4, cut: 0 });
  await bookmark.hover();
  await expect(bookmark).toHaveAttribute("data-open", "");
  // And it grows with the names, every one of them open at once.
  const tools = strip.getByRole("button");
  for (let i = 0; i < (await tools.count()); i++) await tools.nth(i).hover();
  await expect(strip.locator("button[data-open]")).toHaveCount(
    await tools.count(),
  );
  await expect.poll(fits).toEqual({ after: 4, cut: 0 });
  await block.click();
  await expect(strip).toHaveCount(0);

  await block.dblclick();
  await expect(page.locator(OPEN_VIEW)).toContainText("CMSC351");
  await expect(strip).toHaveCount(0);
});

// The demo's walks are in 10-minute gaps, and a pill is drawn only where
// its gap holds it whole: a week tall enough for them.
test.describe("travel pills", () => {
  test.use({ viewport: { width: 1280, height: 1300 } });

  test("a travel pill marks the demo's tight connection", async ({ page }) => {
    const pill = calendar(page).locator('[data-verdict="tight"]').first();
    await expect(pill).toBeVisible();
    await expect(pill).toHaveText("8 min");
    await pill.hover();
    await expect(page.getByRole("tooltip")).toContainText(
      "Tight: about 8 min walk, 10 min between",
    );
    await pill.click();
    await expect(page.locator(OPEN_VIEW)).toContainText("Connection");
  });

  test("travel pills step aside while a course's sections show", async ({
    page,
  }) => {
    const pills = calendar(page).locator("[data-verdict]");
    await expect(pills.first()).toBeVisible();
    await openClassBlock(
      page,
      calendar(page)
        .getByRole("button", { name: /^CMSC351 0301/ })
        .first(),
    );
    await expect(calendar(page).locator("[data-ghost]").first()).toBeVisible();
    await expect(pills).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(pills.first()).toBeVisible();
  });
});

test("a class's right-click menu is its row's, and Remove has Undo", async ({
  page,
}) => {
  // On a phone a long press opens the same items as a sheet (the kit's
  // ActionContextMenu; e2e/phone-menus.spec.ts).
  await calendar(page)
    .getByRole("button", { name: /^ECON200 0101/ })
    .first()
    .click({ button: "right" });
  const menu = page.getByRole("menu");
  await expect(
    menu.getByRole("menuitem", { name: "Sections", exact: true }),
  ).toBeVisible();
  await expect(
    menu.getByRole("menuitem", { name: "Bookmark instead" }),
  ).toBeVisible();
  await menu.getByRole("menuitem", { name: "Remove", exact: true }).click();
  await expect(
    calendar(page).getByRole("button", { name: /^ECON200 0101/ }),
  ).toHaveCount(0);
  // The class's own Undo, where it was on the calendar.
  await calendar(page)
    .getByRole("button", { name: "Undo removing ECON200" })
    .first()
    .click();
  await expect(
    calendar(page)
      .getByRole("button", { name: /^ECON200 0101/ })
      .first(),
  ).toBeVisible();
});
