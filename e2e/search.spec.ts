import { expect, type Page, test } from "@playwright/test";
import { OPEN_VIEW, raiseDrawer, scheduleTools } from "./sidebar";

// Search and course details on `pnpm dev:mock?demo=1`: hover a result for
// its ghosts, open it, switch from the section list; filter chips; course
// details at one, a few and many sections, with grades;
// and the same on a phone, inside the drawer.

let errors: string[] = [];
/**
 * Opens the demo and waits until it's ready for what the group does first:
 * by default the calendar's CMSC351, which needs the term's catalog too.
 * Called from each group's beforeEach, after its skip, so a skipped test
 * never loads the page.
 */
async function open(
  page: Page,
  ready: (page: Page) => Promise<void> = (p) =>
    expect(
      calendar(p)
        .getByRole("button", { name: /^CMSC351 0301/ })
        .first(),
    ).toBeVisible(),
) {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/schedule?demo=1");
  await ready(page);
}
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });
const searchBox = (page: Page) =>
  page.getByRole("combobox", { name: "Search courses" });
/** The phone strip's Search: the tool, where the drawer is. */
const searchTab = (page: Page) =>
  scheduleTools(page).getByRole("button", { name: "Search", exact: true });
/**
 * The demo plan's rows: the scheduler is up with the demo in. On a cold page
 * that alone can take most of 5 s (the app's modules, unbundled), so it's
 * waited for as an action would, not asserted.
 */
const demoRows = (page: Page) =>
  page.getByTestId("course-row-CMSC351").waitFor();
const results = (page: Page) => page.getByRole("listbox");
const matchCount = async (page: Page) =>
  Number((await results(page).getAttribute("aria-label"))?.split(" ")[0]);

/**
 * Each filter chip's width, and its slack: the room in it beyond its
 * visible face, its padding and its border (reserved blank, if any).
 */
const chipFits = (page: Page) =>
  page.getByTestId("search-filters").evaluate((row) =>
    [...row.querySelectorAll<HTMLElement>("[data-chip]")].map((chip) => {
      const face = chip.querySelector<HTMLElement>(
        ":scope > :not([aria-hidden])",
      );
      const style = getComputedStyle(chip);
      const box = chip.getBoundingClientRect();
      const range = document.createRange();
      if (face) range.selectNodeContents(face);
      // Filters at rest is its icon alone.
      const contents = face
        ? range.getBoundingClientRect()
        : chip.querySelector(":scope > svg")?.getBoundingClientRect();
      const inner = [
        style.paddingLeft,
        style.paddingRight,
        style.borderLeftWidth,
        style.borderRightWidth,
      ].reduce((sum, v) => sum + Number.parseFloat(v), 0);
      // What medium words take over regular ones, in the font the page is
      // drawn in (Geist, or its fallback on a first visit): the room an off
      // chip keeps for its "on" face (docs/RULES.md §1).
      const probe = (weight: string) => {
        const span = document.createElement("span");
        span.textContent = face?.textContent ?? "";
        span.style.cssText = `position:absolute;visibility:hidden;white-space:nowrap;font:${getComputedStyle(face ?? chip).font};font-weight:${weight}`;
        document.body.append(span);
        const w = span.getBoundingClientRect().width;
        span.remove();
        return w;
      };
      return {
        name: chip.getAttribute("aria-label") ?? chip.textContent ?? "",
        width: Math.round(box.width * 10) / 10,
        top: Math.round(box.top),
        // What the face's contents take, not the face, which stretches
        // to the chip's width.
        slack:
          Math.round((box.width - inner - (contents?.width ?? 0)) * 10) / 10,
        medium: Math.round((probe("500") - probe("400")) * 10) / 10,
      };
    }),
  );

/** Turns one of the Filters menu's filters on or off, and closes the menu. */
async function pickFilter(page: Page, name: string) {
  await page.getByRole("button", { name: /^Filters/ }).click();
  await page.getByRole("menuitemcheckbox", { name }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/** The result line's words: whole, or cut short (wider than it shows). */
const resultLine = (page: Page) =>
  page
    .getByText(/^\d+ courses?\b/)
    .first()
    .evaluate((count) => {
      const bar = count.parentElement;
      return {
        text: count.textContent ?? "",
        cut:
          count.scrollWidth > count.clientWidth + 1 ||
          getComputedStyle(count).textOverflow === "ellipsis",
        overflows: bar ? bar.scrollWidth > bar.clientWidth + 1 : true,
      };
    });

test.describe("desktop, from the demo's arrival", () => {
  test.skip(({ isMobile }) => isMobile, "desktop interactions");
  // "/" needs the scheduler with the demo in, which its plan's rows show;
  // they come before the term's catalog. The calendar's first paint waits
  // for the catalog (PR #250), as do Search's results, which the hover
  // waits for.
  test.beforeEach(({ page }) => open(page, demoRows));

  test("search, hover for ghosts, open, and switch from the list", {
    tag: "@critical",
  }, async ({ page }) => {
    await page.keyboard.press("/");
    await expect(searchBox(page)).toBeFocused();
    await searchBox(page).fill("cmsc 351");
    const result = page.locator('[data-course-result="CMSC351"]');
    await result.hover();
    await expect(result).toContainText("On your schedule");
    await expect(
      page.getByText("Showing every section of CMSC351. Open it to pick one."),
    ).toBeVisible();
    await expect(calendar(page).locator("[data-ghost]").first()).toBeVisible();

    await result.click();
    await expect(page.locator(OPEN_VIEW)).toContainText("CMSC351");
    await expect(
      page.getByRole("heading", { name: "Algorithms" }),
    ).toBeVisible();

    const row = page.locator('[data-section="0401"]');
    await expect(row).toContainText("Overlaps CMSC330");
    await row.getByRole("button", { name: "Switch" }).click();
    await expect(page.getByText("Switched CMSC351 to 0401")).toBeVisible();
    await expect(
      calendar(page)
        .getByRole("button", { name: /^CMSC351 0401/ })
        .first(),
    ).toBeVisible();
    await expect(row).toContainText("In Schedule A");
  });
});

test.describe("desktop", () => {
  test.skip(({ isMobile }) => isMobile, "desktop interactions");
  test.beforeEach(({ page }) => open(page));

  test("hovering results never moves the calendar", async ({ page }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    const block = calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first();
    const before = await block.boundingBox();
    const rows = page.locator("[data-course-result]");
    for (const i of [0, 1, 2]) {
      await rows.nth(i).hover();
      await expect(page.getByText(/^Showing /)).toBeVisible();
      expect(await block.boundingBox()).toEqual(before);
    }
    // Leaving the results keeps the hint's row; the day names never hide.
    await page.mouse.move(0, 0);
    await expect(page.getByText(/^Showing /)).toHaveCount(0);
    expect(await block.boundingBox()).toEqual(before);
  });

  test("a one-section course says when it meets", async ({ page }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc425");
    const result = page.locator('[data-course-result="CMSC425"]');
    await expect(result).toContainText("TuTh 2pm–3:15pm");
    const count = page.getByTestId("result-count");
    await expect(count).toHaveText(/^\d+ courses?$/);
    await expect(count).toBeVisible();
  });

  // A result's title is whole, wrapping to as many lines as it takes, at
  // every width (docs/RULES.md §12; review round 20: "Special Topics in
  // History; Global Environmental H…" cut at 327px of 353 from 1024 to
  // 1920), and its row grows to hold it, never into the next.
  test("every result's title is whole, its row holding it, at every width", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("special topics");
    await expect(page.locator("[data-course-result]").first()).toBeVisible();
    const sidebarAt = async (width: number) => {
      const handle = page.getByRole("separator", { name: "Sidebar width" });
      if (width === 360) await handle.dblclick();
      else {
        await handle.focus();
        await page.keyboard.press(width === 320 ? "Home" : "End");
      }
      await expect
        .poll(async () =>
          Math.round(
            (
              await page
                .getByRole("complementary", { name: "Sidebar" })
                .boundingBox()
            )?.width ?? 0,
          ),
        )
        .toBe(width);
    };
    for (const [window, sidebar] of [
      [1024, 360],
      [1280, 360],
      [1440, 360],
      [1920, 360],
      [1280, 320],
      [1280, 480],
    ] as const) {
      await page.setViewportSize({ width: window, height: 900 });
      await sidebarAt(sidebar);
      await page.waitForTimeout(300);
      const rows = await page
        .locator("[data-course-result]")
        .evaluateAll((els) =>
          els
            .map((row) => {
              const box = row.getBoundingClientRect();
              const title = row.querySelector<HTMLElement>(
                "[data-result-title]",
              );
              const style = title ? getComputedStyle(title) : null;
              return {
                code: row.getAttribute("data-course-result") ?? "",
                title: title?.textContent ?? "",
                top: box.top,
                bottom: box.bottom,
                cut:
                  !title ||
                  title.scrollWidth > title.clientWidth + 1 ||
                  style?.textOverflow === "ellipsis" ||
                  style?.whiteSpace === "nowrap",
                // Its words inside its row.
                spills: title
                  ? title.getBoundingClientRect().bottom > box.bottom + 0.5
                  : true,
              };
            })
            .sort((a, b) => a.top - b.top),
        );
      const where = `${window}px, ${sidebar}px sidebar`;
      expect(rows.length, where).toBeGreaterThan(3);
      // Some title wraps here: the check isn't of short ones alone.
      expect(
        rows.some((r) => r.bottom - r.top > 70),
        where,
      ).toBe(true);
      for (const [i, r] of rows.entries()) {
        expect(r.cut, `${r.code} "${r.title}" at ${where}`).toBe(false);
        expect(r.spills, `${r.code} at ${where}`).toBe(false);
        const next = rows[i + 1];
        if (next)
          expect(
            next.top,
            `${next.code} under ${r.code} at ${where}`,
          ).toBeGreaterThanOrEqual(r.bottom);
      }
    }
  });

  test("filter chips narrow the results", async ({ page }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const all = await matchCount(page);

    await pickFilter(page, "400-level");
    await expect.poll(() => matchCount(page)).toBeLessThan(all);
    for (const code of await page
      .locator("[data-course-result]")
      .evaluateAll((rows) =>
        rows.map((r) => r.getAttribute("data-course-result")),
      ))
      expect(code).toMatch(/^CMSC4/);

    const narrowed = await matchCount(page);
    await pickFilter(page, "Open seats");
    await expect(
      page.getByRole("button", { name: "Filters: Open seats, 400s" }),
    ).toBeVisible();
    await expect.poll(() => matchCount(page)).toBeLessThanOrEqual(narrowed);

    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect.poll(() => matchCount(page)).toBe(all);
  });

  test("a typed GenEd becomes its chip, x is a digit, and results sort", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    // "DSNS " is the Gen-eds chip, and the box is free again.
    await searchBox(page).pressSequentially("dsns ");
    await expect(searchBox(page)).toHaveValue("");
    await expect(
      page.getByRole("button", { name: "Gen-eds: DSNS" }),
    ).toBeVisible();
    await expect(page.locator('[data-course-result="PSYC100"]')).toBeVisible();
    // Backspace in the empty box takes it off.
    await searchBox(page).press("Backspace");
    await expect(page.getByRole("button", { name: "Gen-eds" })).toBeVisible();

    // cmsc4xx: every CMSC 400-level, and cmsc4x reads the same.
    await searchBox(page).fill("cmsc4xx");
    // The list follows the box a frame later: its rows first, then the count.
    await expect
      .poll(async () => {
        const codes = await page
          .locator("[data-course-result]")
          .evaluateAll((rows) =>
            rows.map((r) => r.getAttribute("data-course-result") ?? ""),
          );
        return codes.length > 0 && codes.every((c) => c.startsWith("CMSC4"));
      })
      .toBe(true);
    const all = await matchCount(page);
    await searchBox(page).fill("cmsc4x");
    await expect.poll(() => matchCount(page)).toBe(all);

    // Sorted by open seats, each row says its count, most first.
    await page.getByRole("button", { name: "Sort: Best match" }).click();
    await page.getByRole("menuitemradio", { name: /^Open seats/ }).click();
    await expect(page).toHaveURL(/sort=seats/);
    const open = await page
      .locator("[data-course-result]")
      .evaluateAll((rows) =>
        rows.map((r) => Number(/(\d+) open/.exec(r.textContent ?? "")?.[1])),
      );
    expect(open.length).toBeGreaterThan(1);
    expect(open).toEqual([...open].sort((a, b) => b - a));
  });

  test("the filters are one line of whole chips at every sidebar width", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    const filters = page.getByTestId("search-filters");
    const chips = filters.getByRole("button");
    await expect(chips).toHaveCount(3);
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    for (const key of [null, "Home", "End"]) {
      if (key) {
        await handle.focus();
        await page.keyboard.press(key);
        await page.waitForTimeout(300);
      }
      const row = await filters.boundingBox();
      if (!row) throw new Error("no filter row");
      const lines = new Set<number>();
      for (const chip of await chips.all()) {
        const box = await chip.boundingBox();
        if (!box) throw new Error("no chip");
        // Nothing cut off: each chip whole inside the row.
        expect(box.x).toBeGreaterThanOrEqual(row.x - 0.5);
        expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width + 0.5);
        lines.add(Math.round(box.y));
      }
      expect(lines.size, `${key}`).toBe(1);
    }
  });

  // A chip holds no blank room for a check or a word it isn't showing, and
  // toggling it doesn't change its size (docs/RULES.md §1).
  test("filter chips hug their words, say their picks, and the toggle keeps its size", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const before = await chipFits(page);
    expect(before).toHaveLength(3);
    // Only the pixels medium words take over regular ones, in the page's
    // font (Geist's 3px; more in the fallback a first visit can draw).
    for (const chip of before)
      expect(chip.slack, chip.name).toBeLessThanOrEqual(chip.medium + 1);

    await page.getByRole("button", { name: "Fits my schedule" }).click();
    expect((await chipFits(page))[0]?.width).toBe(before[0]?.width);
    await page.getByRole("button", { name: "Gen-eds" }).click();
    await page.getByRole("menuitemcheckbox", { name: /^DSSP/ }).click();
    await page.keyboard.press("Escape");
    const picked = page.getByRole("button", { name: "Gen-eds: DSSP" });
    await expect(picked.locator(":scope > :not([aria-hidden])")).toHaveText(
      "DSSP",
    );
    for (const chip of await chipFits(page))
      expect(chip.slack, chip.name).toBeLessThanOrEqual(chip.medium + 1);
  });

  // A pick in an open menu moves nothing beside or under it: the chip keeps
  // its words and width and turns on at once, and the list stays put; the
  // chip says its picks as the menu closes (docs/RULES.md §1).
  test("a chip's row and the results hold still while its menu is open, and the chip says its picks as it closes", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const layout = () =>
      page.evaluate(`(() => {
        const row = document.querySelector("[data-testid='search-filters']");
        const count = document.querySelector("[data-testid='result-count']");
        const chips = [...row.querySelectorAll("[data-chip]")];
        return {
          row: Math.round(row.getBoundingClientRect().height),
          results: Math.round(count.getBoundingClientRect().top),
          first: Math.round(
            document.querySelector("#search-results [role='option']")
              .getBoundingClientRect().top),
          genEds: Math.round(chips[1].getBoundingClientRect().width),
        };
      })()`);
    const before = await layout();
    const genEds = page.locator("[data-chip][aria-label^='Gen-eds']");
    const words = genEds.locator(":scope > :not([aria-hidden])");
    await genEds.click();
    await page.getByRole("menuitemcheckbox", { name: /^DSSP/ }).click();
    await expect(
      page.getByRole("menuitemcheckbox", { name: /^DSSP/ }),
    ).toBeChecked();
    // On at once; its words as they were, never cut.
    await expect(genEds.locator("[data-chip-check]").first()).toHaveAttribute(
      "data-chip-check",
      "on",
    );
    await expect(words).toHaveText("Gen-eds");
    expect(await layout(), "menu open").toEqual(before);
    await page.keyboard.press("Escape");
    await expect(words).toHaveText("DSSP");
    // Closed, the chip hugs its words again.
    await expect
      .poll(() => words.evaluate((el) => el.scrollWidth <= el.clientWidth))
      .toBe(true);
  });

  // At a 330px sidebar "75 courses · 3 not offered this term" takes two
  // lines beside Sort, and "2 credits" brings it to one: the bar keeps its
  // height until the menu closes, so the first result never rises beside
  // the open menu. (Not 320px, where the second fits by a third of a pixel,
  // which one machine's fonts round up and another's down.)
  test("the results don't move under the open Filters menu when the count loses a line", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
    const edge = page.getByRole("separator", { name: "Sidebar width" });
    await edge.focus();
    await page.keyboard.press("Home");
    await expect(edge).toHaveAttribute("aria-valuenow", "320");
    const at = await edge.boundingBox();
    if (!at) throw new Error("No edge to drag");
    const [x, y] = [at.x + at.width / 2, at.y + at.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 10, y, { steps: 2 });
    await page.mouse.up();
    await expect(edge).toHaveAttribute("aria-valuenow", "330");
    await page.keyboard.press("/");
    await searchBox(page).fill("CMSC");
    await expect(results(page)).toBeVisible();
    const count = page.getByTestId("result-count");
    const first = results(page).getByRole("option").first();
    const top = async () => Math.round((await first.boundingBox())?.y ?? -1);
    const lines = async () =>
      // Its 6px above and below, then 16px lines.
      Math.round((((await count.boundingBox())?.height ?? 0) - 12) / 16);
    const before = { top: await top(), lines: await lines() };
    expect(before.lines, "the count takes two lines to begin with").toBe(2);
    await page.getByRole("button", { name: "Filters" }).click();
    await page.getByRole("menuitemcheckbox", { name: "2 credits" }).click();
    await expect(count).toHaveText(/^\d+ courses?\s*· 2 credits$/);
    expect(await top(), "the first result, menu open").toBe(before.top);
    await page.keyboard.press("Escape");
    // Closed, the bar takes the count's one line.
    await expect.poll(top).toBeLessThan(before.top);
  });

  // Sort and Clear filters keep to the count's line at every width. Where
  // the words don't fit beside them, the words wrap.
  for (const width of [320, 360, 480]) {
    test(`at the ${width}px sidebar, Sort and Clear stay on the line the result words name`, async ({
      page,
    }) => {
      const handle = page.getByRole("separator", { name: "Sidebar width" });
      if (width === 360) await handle.dblclick();
      else {
        await handle.focus();
        await page.keyboard.press(width === 320 ? "Home" : "End");
      }
      await expect
        .poll(async () =>
          Math.round(
            (
              await page
                .getByRole("complementary", { name: "Sidebar" })
                .boundingBox()
            )?.width ?? 0,
          ),
        )
        .toBe(width);
      await page.keyboard.press("/");
      await searchBox(page).fill("cmsc");
      await expect(results(page)).toBeVisible();
      await pickFilter(page, "400-level");
      await pickFilter(page, "Open seats");
      await expect(
        page.getByRole("button", { name: "Clear filters" }),
      ).toBeVisible();
      const bar = await page.getByTestId("results-bar").evaluate((el) => {
        const count = el.querySelector<HTMLElement>(
          "[data-testid=result-count]",
        );
        // Its first words: the first text in it, its phrases being boxes.
        const walker = count
          ? document.createTreeWalker(count, NodeFilter.SHOW_TEXT)
          : null;
        let text = walker?.nextNode() ?? null;
        while (text && !text.textContent?.trim())
          text = walker?.nextNode() ?? null;
        const range = document.createRange();
        if (text) range.selectNodeContents(text);
        const first = [...range.getClientRects()][0];
        return {
          // The middle of the words' first line, and each button's.
          words: first ? first.top + first.height / 2 : -1,
          buttons: [...el.querySelectorAll("button")].map((b) => {
            const r = b.getBoundingClientRect();
            return {
              name: b.getAttribute("aria-label") ?? "",
              middle: r.top + r.height / 2,
            };
          }),
        };
      });
      expect(bar.buttons.map((b) => b.name)).toEqual([
        "Clear filters",
        expect.stringMatching(/^Sort: /),
      ]);
      for (const b of bar.buttons)
        expect(Math.abs(b.middle - bar.words), b.name).toBeLessThanOrEqual(2);
      const line = await resultLine(page);
      expect(line.cut, line.text).toBe(false);
      expect(line.overflows, line.text).toBe(false);
      // Then what the Filters menu narrows to: it has no chip to say it.
      await expect(page.getByTestId("result-count")).toHaveText(
        /^\d+ courses?\s*· Open seats\s*· 400s$/,
      );
    });
  }

  test("a professor's name stays whole beside their rating", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc131");
    await page.locator('[data-course-result="CMSC131"]').click();
    const name = page
      .getByTestId("sections")
      .locator("[data-group-toggle], [data-instructor-line]")
      .getByText("Farid Kincaid", { exact: true });
    await expect(name).toBeVisible();
    // QA S8: it read "Farid Kinc…" while the rating and GPA kept their room.
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    // Their review count opens what students say in place.
    await page
      .getByRole("button", { name: /^\d+ reviews? of Farid Kincaid/ })
      .click();
    await expect(
      page.locator('[data-instructor="Farid Kincaid"]'),
    ).toContainText(/reviews on PlanetTerp/);
  });

  test("course details: facts first, Grades a click away", async ({ page }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc 351");
    await page.keyboard.press("Enter");
    const sidebar = page.getByRole("complementary", { name: "Sidebar" });
    // The prerequisite shows without scrolling, and there are no tabs.
    await expect(sidebar.getByText("Prerequisite")).toBeInViewport();
    await expect(sidebar.getByRole("tab")).toHaveCount(0);

    await page.getByRole("button", { name: "Grades ↓" }).click();
    const grades = page.getByTestId("grades");
    await expect(grades.getByTestId("grade-bars")).toBeInViewport();
    await expect(grades).toContainText("of letter grades were A or B");
    await grades.locator("[data-grade]").first().hover();
    await expect(page.getByRole("tooltip")).toContainText(/students · \d+%/);
  });

  test("course details at one and many sections", async ({ page }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc 401");
    await page.locator('[data-course-result="CMSC401"]').click();
    // One section: the same row as any other course, with a plus to add it.
    const sections = page.getByTestId("sections");
    const only = sections.locator('[data-section="0101"]');
    await expect(only).toContainText("TuTh 12:30–1:45pm");
    await expect(only).toContainText("ESJ 1309");
    await only.getByRole("button", { name: "Add 0101" }).click();
    await expect(only).toContainText("In Schedule A");
    await expect(
      only.getByRole("button", { name: "Remove 0101 from Schedule A" }),
    ).toBeVisible();

    // Many: one list (nobody's named yet), your section pinned on top.
    await page.keyboard.press("/");
    await searchBox(page).fill("engl 101");
    await page.locator('[data-course-result="ENGL101"]').click();
    await expect(
      sections.getByText(
        "Testudo hasn't named a professor for these sections yet.",
      ),
    ).toBeVisible();
    await sections
      .locator('[data-section="0101"]')
      .getByRole("button", { name: "Add 0101" })
      .click();
    await expect(page.getByTestId("your-section")).toContainText(
      "In Schedule A",
    );
    const rows = sections.locator("[data-section]");
    // The rows past the first few come in just after the course's title.
    await expect(rows).toHaveCount(92);
    const before = await rows.count();
    await page.getByRole("button", { name: "Only fits" }).click();
    await expect.poll(() => rows.count()).toBeLessThan(before);
  });
});

test.describe("phone", () => {
  test.skip(({ isMobile }) => !isMobile, "phone layout");
  // Each test starts by raising the drawer from peek and tapping the
  // strip's Search, which come with the demo, before the term's catalog:
  // waited for as the taps will. The
  // calendar's first paint waits for the catalog, and on a cold WebKit page
  // that took most of an assertion's 5 s (PR #250). Search's results wait
  // for it too, and the taps on them wait for them.
  test.beforeEach(({ page }) =>
    open(page, async (p) => {
      await raiseDrawer(p);
      await searchTab(p).waitFor();
    }),
  );

  test("at 320px, the chips take one line and the result line is whole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await searchTab(page).tap();
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const chips = await chipFits(page);
    expect(chips).toHaveLength(3);
    expect(new Set(chips.map((c) => c.top)).size).toBe(1);
    const line = await resultLine(page);
    expect(line.cut, line.text).toBe(false);
    expect(line.overflows, line.text).toBe(false);
  });

  test("Filters is a sheet of chips that says what it'll show, and Back or its handle closes it", async ({
    page,
  }) => {
    await searchTab(page).tap();
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const before = await page.evaluate(() => history.length);
    await page.getByRole("button", { name: /^Filters/ }).tap();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    const credits = sheet.getByRole("group", { name: "Credits" });
    await credits.getByRole("menuitemcheckbox", { name: "3 credits" }).tap();
    await credits.getByRole("menuitemcheckbox", { name: "4 credits" }).tap();
    await expect(page).toHaveURL(/credits=3%2C4/);
    // Two picks in one visit, one step back.
    expect(await page.evaluate(() => history.length)).toBe(before + 1);
    const show = sheet.getByRole("button", { name: /^Show \d+ courses$/ });
    await expect(show).toBeVisible();
    // In reach of a thumb: the sheet's last thing, at the screen's foot.
    const box = await show.boundingBox();
    const height = page.viewportSize()?.height ?? 0;
    expect(box && box.y + box.height).toBeGreaterThan(height - 80);

    // Back closes the sheet, and keeps what was picked.
    await page.goBack();
    await expect(sheet).toBeHidden();
    await expect(page).toHaveURL(/credits=3%2C4/);
    // The next Back undoes the picks.
    await page.goBack();
    await expect(page).not.toHaveURL(/credits=/);

    await page.getByRole("button", { name: /^Filters/ }).tap();
    await expect(sheet).toBeVisible();
    await sheet.locator('[data-slot="sheet-handle"]').tap();
    await expect(sheet).toBeHidden();
    await page.getByRole("button", { name: /^Filters/ }).tap();
    await show.tap();
    await expect(sheet).toBeHidden();

    // A visit that ends where it began leaves no step, so the next Back
    // isn't one that seems to do nothing.
    const at = () =>
      page.evaluate(
        () =>
          (
            window as unknown as {
              navigation: { currentEntry: { index: number } };
            }
          ).navigation.currentEntry.index,
      );
    const began = await at();
    await page.getByRole("button", { name: /^Filters/ }).tap();
    const three = credits.getByRole("menuitemcheckbox", { name: "3 credits" });
    await three.tap();
    await expect(page).toHaveURL(/credits=3/);
    await three.tap();
    await expect(page).not.toHaveURL(/credits=/);
    await show.tap();
    await expect(sheet).toBeHidden();
    await expect.poll(at).toBe(began);
    await expect(page).toHaveURL(/q=cmsc/);
  });

  test("search and open a course in the drawer", { tag: "@phone" }, async ({
    page,
  }) => {
    await searchTab(page).tap();
    await expect(
      page.getByRole("heading", { name: "Find a course" }),
    ).toBeVisible();
    // A tap's focus opens no tooltip over the tabs (QA S11).
    await searchBox(page).tap();
    await expect(searchBox(page)).toBeFocused();
    await page.waitForTimeout(500);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await searchBox(page).fill("cmsc 351");
    await page.locator('[data-course-result="CMSC351"]').tap();

    const drawer = page.locator("[data-workbench-drawer]");
    await expect(
      drawer.getByRole("heading", { name: "Algorithms" }),
    ).toBeVisible();
    await expect(drawer.getByTestId("sections")).toBeVisible();
    // A phone says tap (QA S12), in the drawer: nothing floats over the days
    // it's about.
    await expect(drawer.getByText("Tap a section to switch")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test("a section added off-screen scrolls into view", async ({ page }) => {
    await searchTab(page).tap();
    await searchBox(page).fill("cmsc131");
    await page.locator('[data-course-result="CMSC131"]').tap();
    const drawer = page.locator("[data-workbench-drawer]");
    const row = drawer.getByTestId("sections").locator('[data-section="0102"]');
    await row.getByRole("button", { name: "Add 0102" }).tap();
    await expect(row).toContainText("In Schedule A");
    // QA S13: its 12:30 and 1pm classes landed under the drawer.
    const top = async () => (await drawer.boundingBox())?.y ?? 0;
    await expect
      .poll(async () => {
        const blocks = await calendar(page)
          .getByRole("button", { name: /^CMSC131 0102/ })
          .all();
        const boxes = await Promise.all(blocks.map((b) => b.boundingBox()));
        const cut = await top();
        return boxes.some((b) => b !== null && b.y + b.height <= cut);
      })
      .toBe(true);
  });
});
