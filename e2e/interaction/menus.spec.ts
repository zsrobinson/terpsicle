import { expect, type Page, test } from "@playwright/test";
import { longPress } from "../plan-drawer";
import { openScheduleTool } from "../sidebar";

// Within one menu, every item has an icon or none does, and every row is
// one height; the same action has the same icon in every
// menu; and no menu scrolls sideways. A menu is as tall as its rows
// up to the room it has, and when it scrolls it shows a shade at the cut
// edge. This opens the app's menus, every ActionMenu a signed-out person
// can reach, and lists any that break one. (Chat's rooms and Todo's tasks
// need an account; their menus are ActionMenus drawn by the same kit.)
// On a phone each is the kit's sheet of the same rows, and a course's opens
// by a long press (its tap opens the course).

test.use({
  viewport: ({ isMobile }, use) =>
    use(isMobile ? { width: 390, height: 844 } : { width: 1440, height: 900 }),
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
  return page.evaluate(() => {
    // The one that shows: a sheet keeps its submenu's place, hidden.
    const menu = [...document.querySelectorAll<HTMLElement>("[role=menu]")]
      .filter((el) => el.offsetHeight > 0)
      .at(-1);
    if (!menu) return null;
    const items = [
      ...menu.querySelectorAll<HTMLElement>(
        "[role=menuitem], [role=menuitemradio], [role=menuitemcheckbox]",
      ),
    ].filter(
      // A segmented row's segments are one control, not items in the list.
      (el) => !el.closest("[data-menu-segments]") && el.offsetHeight > 0,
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
    const sheet = menu.closest('[data-slot="action-sheet"]') !== null;
    const choices = [...menu.querySelectorAll("fieldset, [role=group]")];
    const rows = items
      .map((el) => ({
        // A sheet can hold a list of choices under a heading of its own
        // (a plan's "Starts in"), which a menu keeps in a submenu: a list
        // apart, with a column of its own.
        list: sheet
          ? choices.indexOf(el.closest("fieldset, [role=group]") as Element)
          : -1,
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
        list: -1,
        name: "Theme row",
        x: firstWords(theme.querySelector("span") as HTMLElement),
        height: theme.offsetHeight,
        // In a sheet its segments are a thumb tall, with the row's padding.
        lines: sheet ? 2 : 1,
        icon: "",
      });
    // Anything in it wider than it scrolls it sideways.
    const sideways = [menu, ...menu.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .filter((el) => getComputedStyle(el).overflowX !== "visible")
      // Words only a screen reader gets are clipped to nothing, by design.
      .filter((el) => !el.classList.contains("sr-only"))
      .map((el) => `${el.tagName} ${el.scrollWidth}>${el.clientWidth}`);
    return { rows, sideways };
  });
}

async function expectOneColumn(page: Page, menu: string) {
  await expect(page.getByRole("menu").last()).toBeVisible();
  const found = await measure(page);
  expect(found, menu).not.toBeNull();
  const rows = found?.rows ?? [];
  expect(rows.length, `${menu} has rows`).toBeGreaterThan(0);
  // One icon column: every label starts at one x.
  for (const list of new Set(rows.map((r) => r.list))) {
    const xs = new Set(rows.filter((r) => r.list === list).map((r) => r.x));
    expect(
      xs.size,
      `${menu}: labels start at ${[...xs].join(", ")}: ${JSON.stringify(rows)}`,
    ).toBe(1);
  }
  // One row height: every one-line item, the Theme row included.
  const heights = new Set(
    rows.filter((r) => r.lines === 1).map((r) => r.height),
  );
  expect(
    heights.size,
    `${menu}: one-line rows of ${[...heights].join(", ")}px: ${JSON.stringify(rows)}`,
  ).toBeLessThanOrEqual(1);
  // Never a sideways scroll in a menu.
  expect(found?.sideways, `${menu} scrolls sideways`).toEqual([]);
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

test("every menu in the scheduler is one column of labels", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  await page.goto("/schedule?demo=1");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  const bar = page.locator('[data-slot="app-bar"]');
  if (isMobile) {
    // The schedules are a sheet of their own there, not a menu.
    await bar.getByRole("button", { name: "More" }).tap();
    await expectOneColumn(page, "More");
    await openScheduleTool(page, isMobile, "Courses");
    await page
      .getByRole("button", { name: "Actions for Schedule A" })
      .filter({ visible: true })
      .tap();
    await expectOneColumn(page, "a schedule's actions");
    await longPress(page, page.getByTestId("course-row-CMSC351"));
    await expectOneColumn(page, "a course's actions");
    await page
      .getByRole("navigation", { name: "Tools" })
      .getByRole("button", { name: "Undo and Redo" })
      .tap();
    await expectOneColumn(page, "Undo and Redo");
  } else
    for (const [name, open] of [
      ["More", () => bar.getByRole("button", { name: "More" }).click()],
      [
        "the term",
        () =>
          bar
            .getByRole("button", { name: /^Spring 2027/ })
            .first()
            .click(),
      ],
      [
        "a plan's options",
        () =>
          bar
            .getByRole("button", { name: "Schedule A options" })
            .filter({ visible: true })
            .click(),
      ],
      [
        "New schedule",
        () => bar.getByRole("button", { name: "New schedule" }).click(),
      ],
      [
        "a course's actions",
        () => page.getByRole("button", { name: "Actions for CMSC351" }).click(),
      ],
    ] as const) {
      await open();
      await expectOneColumn(page, name);
    }

  // Search's filter chips and its sort.
  await openScheduleTool(page, isMobile, "Search");
  await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
  const filters = page.getByTestId("search-filters");
  for (const chip of ["Gen-eds", "Filters"]) {
    await filters.getByRole("button", { name: chip, exact: true }).click();
    await expectOneColumn(page, chip);
  }
  await page.getByRole("button", { name: /^Sort: / }).click();
  await expectOneColumn(page, "Sort by");

  // Generate's.
  await openScheduleTool(page, isMobile, "Generate");
  await page.getByRole("button", { name: "Add from…" }).click();
  await expectOneColumn(page, "Add courses from");
  await page.getByRole("button", { name: /^Days off/ }).click();
  await expectOneColumn(page, "No classes on");
});

test("a menu uses the room it has, and shows when it scrolls", {
  tag: "@critical",
}, async ({ page }) => {
  // A sheet has the whole screen: this is the menu's, at any size that has it.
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
  tag: "@critical",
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
  // A course's details: its semester, and its grade.
  await courseMenu(page, isMobile);
  await page.getByRole("menuitem", { name: /^About / }).click();
  await page.getByRole("button", { name: /\. Move / }).click();
  await expectOneColumn(page, "a course's semester");
  await page
    .getByRole("button", { name: /.s grade in / })
    .first()
    .click();
  await expectOneColumn(page, "a course's grade");
});

/** Opens a course row's menu on Plan's board: its ⋯, or a long press. */
async function courseMenu(page: Page, isMobile: boolean) {
  if (isMobile) {
    await longPress(page, page.getByRole("button", { name: /^CMSC131/ }));
    return;
  }
  const row = page
    .locator("li[data-entry-id]")
    .filter({ has: page.locator("[data-block-menu]") })
    .first();
  await row.hover();
  await row.locator("[data-block-menu]").click();
}

test("Plan's course menu is one column with Reviews on PlanetTerp", {
  tag: "@critical",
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
