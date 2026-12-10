import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "../sidebar";

// Within one menu, every item has an icon or none does, and every row is
// one height (docs/RULES.md, K5); the same action has the same icon in every
// menu (K6); and no menu scrolls sideways. A menu is as tall as its rows
// up to the room it has, and when it scrolls it shows a shade at the cut
// edge. This opens the app's menus, every ActionMenu a signed-out person
// can reach, and lists any that break one. (Chat's rooms and Todo's tasks
// need an account; their menus are ActionMenus drawn by the same kit.)

test.use({ viewport: { width: 1440, height: 900 } });

/**
 * The same action wears the same icon in every menu (docs/RULES.md, K6):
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
    const menu = [...document.querySelectorAll<HTMLElement>("[role=menu]")].at(
      -1,
    );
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
    // Anything in it wider than it scrolls it sideways.
    const sideways = [menu, ...menu.querySelectorAll<HTMLElement>("*")]
      .filter((el) => el.scrollWidth > el.clientWidth + 1)
      .filter((el) => getComputedStyle(el).overflowX !== "visible")
      .map((el) => `${el.tagName} ${el.scrollWidth}>${el.clientWidth}`);
    return { rows, sideways };
  });
}

async function expectOneColumn(page: Page, menu: string) {
  await expect(page.getByRole("menu").last()).toBeVisible();
  const found = await measure(page);
  expect(found, menu).not.toBeNull();
  const rows = found?.rows ?? [];
  const xs = new Set(rows.map((s) => s.x));
  // One icon column (K5): every label starts at one x.
  expect(
    xs.size,
    `${menu}: labels start at ${[...xs].join(", ")}: ${JSON.stringify(rows)}`,
  ).toBe(1);
  // One row height (K5): every one-line item, the Theme row included.
  const heights = new Set(
    rows.filter((r) => r.lines === 1).map((r) => r.height),
  );
  expect(
    heights.size,
    `${menu}: one-line rows of ${[...heights].join(", ")}px: ${JSON.stringify(rows)}`,
  ).toBeLessThanOrEqual(1);
  // Never a sideways scroll in a menu.
  expect(found?.sideways, `${menu} scrolls sideways`).toEqual([]);
  // The same action has the same icon everywhere (K6).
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
}, async ({ page }) => {
  await page.goto("/schedule?demo=1");
  await expect(page.getByTestId("course-row-CMSC351")).toBeVisible({
    timeout: 20_000,
  });
  const bar = page.locator('[data-slot="app-bar"]');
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
  await openScheduleTool(page, false, "Search");
  await page.getByRole("combobox", { name: "Search courses" }).fill("cmsc");
  const filters = page.getByTestId("search-filters");
  for (const chip of ["Gen-eds", "Credits", "Level"]) {
    await filters.getByRole("button", { name: chip, exact: true }).click();
    await expectOneColumn(page, chip);
  }
  await page.getByRole("button", { name: /^Sort: / }).click();
  await expectOneColumn(page, "Sort by");

  // Generate's.
  await openScheduleTool(page, false, "Generate");
  await page.getByRole("button", { name: "Add from…" }).click();
  await expectOneColumn(page, "Add courses from");
  await page.getByRole("button", { name: /^Days off/ }).click();
  await expectOneColumn(page, "No classes on");
});

test("a menu uses the room it has, and shows when it scrolls", {
  tag: "@critical",
}, async ({ page }) => {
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
}, async ({ page }) => {
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  const bar = page.locator('[data-slot="app-bar"]');
  await bar
    .getByRole("button", { name: /My plan/ })
    .first()
    .click();
  await expectOneColumn(page, "My plan");
  await courseMenu(page);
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
  // A department's color, in the plan's summary.
  await page
    .getByRole("button", { name: /^CMSC color: / })
    .first()
    .click();
  await expectOneColumn(page, "CMSC's color");
  // A course's details: its grade.
  await courseMenu(page);
  await page.getByRole("menuitem", { name: /^About / }).click();
  await page
    .getByRole("button", { name: /.s grade in / })
    .first()
    .click();
  await expectOneColumn(page, "a course's grade");
});

/** Opens a course row's ⋯ menu on Plan's board. */
async function courseMenu(page: Page) {
  const row = page
    .locator("li[data-entry-id]")
    .filter({ has: page.locator("[data-block-menu]") })
    .first();
  await row.hover();
  await row.locator("[data-block-menu]").click();
}

test("Plan's course menu is one column with Reviews on PlanetTerp", {
  tag: "@critical",
}, async ({ page }) => {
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
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click({ timeout: 20_000 });
  await page
    .getByRole("button", { name: "Computer Science", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await courseMenu(page);
  await expect(
    page.getByRole("menuitem", { name: "Reviews on PlanetTerp" }),
  ).toBeVisible();
  await expectOneColumn(page, "a course's menu, Reviews on PlanetTerp");
});
