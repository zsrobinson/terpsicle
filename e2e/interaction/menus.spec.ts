import { expect, type Locator, type Page, test } from "@playwright/test";
import { expectGradeGrid } from "../grade-grid";
import { longPress, showPlanBoard } from "../plan-drawer";
import { openScheduleTool, raiseDrawer } from "../sidebar";

// Within one menu, every item has an icon or none does, and every row is
// one height; the same action has the same icon in every
// menu; and no menu scrolls sideways. A menu is as tall as its rows
// up to the room it has, and when it scrolls it shows a shade at the cut
// edge. This opens the app's menus, every ActionMenu a signed-out person
// can reach, and lists any that break one. (Chat's rooms and Todo's tasks
// need an account; their menus are ActionMenus drawn by the same kit.)

// The phone projects need their own viewport as well as touch input.
test.beforeEach(async ({ page, isMobile }) => {
  if (!isMobile) await page.setViewportSize({ width: 1440, height: 900 });
});

/**
 * The same action wears the same icon in every menu:
 * lucide's class for it, by the words its item starts with.
 */
const ACTION_ICONS: Record<string, string> = {
  Rename: "lucide-pencil",
  Duplicate: "lucide-copy",
  "Copy of": "lucide-copy",
  Delete: "lucide-trash-2",
};

/** In the open menu: each item's words' x, height, icon; and its scroll. */
function measure(page: Page) {
  // A sheet also has a hidden menu for the next level.
  const active = page.getByRole("menu").last();
  return active.evaluate((menu) => {
    const items = [
      ...menu.querySelectorAll<HTMLElement>(
        "[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]",
      ),
    ].filter(
      // Segments and the phone's filter chips form groups, not menu rows.
      (el) =>
        !el.closest("[data-menu-segments], [data-chip]") && el.offsetHeight > 0,
    );
    const firstWords = (el: HTMLElement) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.textContent?.trim()) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        if (r.width > 0) return Math.round(r.left);
      }
      return null;
    };
    const rows = items
      .map((el) => ({
        name: (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 30),
        x: firstWords(el),
        // Untransformed: the menu scales in as it opens.
        height: el.offsetHeight,
        // An item with a hint under its words is two lines by design.
        lines: el.querySelectorAll("[data-item-hint]").length > 0 ? 2 : 1,
        // Lucide's classes for it ("lucide-trash-2 lucide-trash"…).
        icon: [...(el.querySelector("svg")?.classList ?? [])]
          .filter((c) => c.startsWith("lucide-"))
          .join(" "),
      }))
      .filter((i) => i.x !== null);
    // The Theme row's label lines up too, and it's an item's height.
    const theme = menu.querySelector<HTMLElement>("[data-menu-segments]");
    if (theme)
      rows.push({
        name: "Theme row",
        x: firstWords(theme.querySelector("span") as HTMLElement),
        height: theme.offsetHeight,
        lines: 1,
        icon: "",
      });
    // Screen-reader labels and the check inside an unselected chip
    // are clipped on purpose. The chip itself must still fit.
    const sideways = [
      menu,
      ...menu.querySelectorAll<HTMLElement>(
        "*:not(.sr-only, [data-chip-check=off] *)",
      ),
    ]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .filter((el) => getComputedStyle(el).overflowX !== "visible")
      .map((el) => `${el.tagName} ${el.scrollWidth}>${el.clientWidth}`);
    return { rows, sideways };
  });
}

async function expectOneColumn(page: Page, menu: string) {
  await expect(page.getByRole("menu").last()).toBeVisible();
  const found = await measure(page);
  const rows = found.rows;
  const xs = new Set(rows.map((s) => s.x));
  // One icon column: every label starts at one x.
  expect(
    xs.size,
    `${menu}: labels start at ${[...xs].join(", ")}: ${JSON.stringify(rows)}`,
  ).toBe(1);
  // One row height: every one-line item, the Theme row included.
  const heights = new Set(
    rows.filter((r) => r.lines === 1).map((r) => r.height),
  );
  expect(
    heights.size,
    `${menu}: one-line rows of ${[...heights].join(", ")}px: ${JSON.stringify(rows)}`,
  ).toBeLessThanOrEqual(1);
  // Never a sideways scroll in a menu.
  expect(found.sideways, `${menu} scrolls sideways`).toEqual([]);
  // The same action has the same icon everywhere.
  for (const row of rows)
    for (const [words, icon] of Object.entries(ACTION_ICONS))
      if (row.name.startsWith(words))
        expect(row.icon.split(" "), `${menu}: "${row.name}"'s icon`).toContain(
          icon,
        );
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/** The scheduler on the demo's courses, the drawer up on a phone. */
async function openDemo(page: Page, isMobile: boolean) {
  await page.goto("/schedule?demo=1");
  if (isMobile) await raiseDrawer(page);
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
}

// One test per place, not one for all ten menus: that one ran out of its
// time whenever the machine was slow.
test("every menu of the bar and a course is one column of labels", {
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  const bar = page.locator('[data-slot="app-bar"]');
  await bar.getByRole("button", { name: "More" }).click();
  await expectOneColumn(page, "More");
  await bar
    .getByRole("button", { name: /^Spring 2027/ })
    .first()
    .click();
  if (isMobile) {
    // One sheet combines the schedule picker, New schedule and the terms.
    await expect(
      page.getByRole("menuitem", { name: "New schedule" }),
    ).toBeVisible();
    await expect(
      page.getByRole("menuitemradio", { name: /^Spring 2027/ }),
    ).toBeVisible();
    await expectOneColumn(page, "Schedules");
    await page.getByRole("button", { name: "Actions for Schedule A" }).tap();
  } else {
    await expectOneColumn(page, "the term");
    await bar
      .getByRole("button", { name: "Schedule A options" })
      .filter({ visible: true })
      .click();
  }
  await expectOneColumn(page, "a plan's options");
  if (isMobile) {
    await rowSheet(page, page.getByTestId("course-row-CMSC351"));
  } else {
    await bar.getByRole("button", { name: "New schedule" }).click();
    await expectOneColumn(page, "New schedule");
    await page.getByRole("button", { name: "Actions for CMSC351" }).click();
  }
  await expectOneColumn(page, "a course's actions");
});

test("every menu of Search is one column of labels", {
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await openScheduleTool(page, isMobile, "Search");
  await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
  const filters = page.getByTestId("search-filters");
  for (const chip of ["Gen-eds", "Filters"]) {
    await filters.getByRole("button", { name: chip, exact: true }).click();
    if (isMobile && chip === "Filters") {
      for (const name of ["Credits", "Level"]) {
        const chips = page
          .getByRole("group", { name, exact: true })
          .getByRole("menuitemcheckbox");
        await expect(chips.first()).toBeVisible();
        const sizes = await chips.evaluateAll((els) =>
          els.map((el) => [el.clientWidth, el.clientHeight].join("x")),
        );
        expect(sizes.length).toBeGreaterThan(1);
        expect(new Set(sizes).size).toBe(1);
      }
    }
    await expectOneColumn(page, chip);
  }
  await page.getByRole("button", { name: /^Sort: / }).click();
  await expectOneColumn(page, "Sort by");
});

test("every menu of Generate is one column of labels", {
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  await openDemo(page, isMobile);
  await openScheduleTool(page, isMobile, "Generate");
  await page.getByRole("button", { name: "Add from…" }).click();
  await expectOneColumn(page, "Add courses from");
  await page.getByRole("button", { name: /^Days off/ }).click();
  await expectOneColumn(page, "No classes on");
});

test("a menu uses the room it has, and shows when it scrolls", {
  tag: "@critical",
}, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/schedule/search?demo=1");
  const genEds = page
    .getByTestId("search-filters")
    .getByRole("button", { name: "Gen-eds", exact: true });
  await genEds.click({ timeout: 20_000 });
  const menu = page.getByRole("menu").last();
  await expect(menu).toBeVisible();
  // With room for all thirteen, it shows all thirteen: no fixed cap.
  const roomy = await menu.evaluate((el) => ({
    scroll: el.scrollHeight,
    client: el.clientHeight,
  }));
  expect(roomy.scroll, "Gen-eds cut short with room to spare").toBe(
    roomy.client,
  );
  await page.keyboard.press("Escape");

  // Short of room, it fills what there is and scrolls, with a shade at the
  // cut edge: two covers that ride its ends and two shades that stay put.
  await page.setViewportSize({ width: 1280, height: 480 });
  await genEds.click();
  await expect(menu).toBeVisible();
  const tight = await menu.evaluate((el) => {
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    return {
      scrolls: el.scrollHeight > el.clientHeight,
      bottom: box.bottom,
      image: style.backgroundImage,
      attachment: style.backgroundAttachment,
    };
  });
  expect(tight.scrolls).toBe(true);
  expect(tight.bottom).toBeLessThanOrEqual(480);
  expect(tight.image.match(/radial-gradient/g)?.length ?? 0).toBe(2);
  // The last layer, the color, repeats the last attachment.
  expect(tight.attachment).toMatch(/^local, local, scroll, scroll\b/);
});

test("every menu in Plan is one column of labels", {
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  await page.goto("/plan");
  await page.goto("/plan?demo=1");
  const bar = page.locator('[data-slot="app-bar"]');
  await bar
    .getByRole("button", { name: /My plan/ })
    .first()
    .click();
  await expectOneColumn(page, "My plan");
  await courseMenu(page, isMobile);
  await expect(
    page.getByRole("menuitem", { name: "View reviews" }),
  ).toBeVisible();
  await expectOneColumn(page, "a course's menu");
  for (const semester of ["Fall 2026"]) {
    await page
      .getByRole("button", { name: `${semester} options`, exact: true })
      .first()
      .click();
    await expectOneColumn(page, `${semester}'s ⋯`);
  }
  // A course's details: its semester's menu, and its grade's grid.
  await courseMenu(page, isMobile);
  await page.getByRole("menuitem", { name: /^About / }).click();
  await page.getByRole("button", { name: /\. Move / }).click();
  await expectOneColumn(page, "a course's semester");
  await page
    .getByRole("button", { name: /.s grade in / })
    .first()
    .click();
  // The picker is a grid, not a menu.
  const picker = page.getByRole("dialog", { name: /^Grade for / });
  await expect(picker).toBeVisible();
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expectGradeGrid(picker);
  await page.keyboard.press("Escape");
  await expect(picker).toHaveCount(0);
});

/** A finger held on the row. WebKit has no CDP touch input. */
async function rowSheet(page: Page, row: Locator) {
  await row.evaluate((el) => el.scrollIntoView({ block: "center" }));
  if (page.context().browser()?.browserType().name() === "webkit") {
    await row.dispatchEvent("touchstart", {
      touches: [{ identifier: 1, clientX: 40, clientY: 40 }],
    });
    await expect(page.getByRole("menu")).toBeVisible();
    await row.dispatchEvent("touchend");
  } else {
    await longPress(page, row);
  }
  await expect(page.getByRole("dialog")).toHaveAttribute(
    "data-slot",
    "action-sheet",
  );
}

/** Opens a course row's actions on Plan's board. */
async function courseMenu(page: Page, isMobile: boolean) {
  const row = page
    .locator("li[data-entry-id]")
    .filter({ has: page.locator("[data-block-menu]") })
    .first();
  if (isMobile) {
    await showPlanBoard(page);
    await rowSheet(page, row);
    return;
  }
  await row.hover();
  await row.locator("[data-block-menu]").click();
}

test("Plan's course menu is one column with Reviews on PlanetTerp", {
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  // Production's Reviews: our pages off, so the row's menu links out to
  // PlanetTerp, its mark and an arrow beside its words (review round 7: a
  // 37px row among 32px ones).
  await page.route("**/api/me", async (route) => {
    const response = await route.fetch().catch(() => route.fetch());
    const json = await response.json();
    json.flags.reviewsPages = false;
    await route.fulfill({ response, json });
  });
  await page.goto("/plan");
  await page.goto("/plan?demo=1");
  await courseMenu(page, isMobile);
  await expect(
    page.getByRole("menuitem", { name: "Reviews on PlanetTerp" }),
  ).toBeVisible();
  await expectOneColumn(page, "a course's menu, Reviews on PlanetTerp");
});
