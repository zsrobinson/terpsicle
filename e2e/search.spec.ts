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
      const contents = face ? range.getBoundingClientRect() : null;
      const inner = [
        style.paddingLeft,
        style.paddingRight,
        style.borderLeftWidth,
        style.borderRightWidth,
      ].reduce((sum, v) => sum + Number.parseFloat(v), 0);
      // What medium words take over regular ones, in the font the page is
      // drawn in (Geist, or its fallback on a first visit): the room an off
      // chip keeps for its "on" face (docs/RULES.md, R-C).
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
    await expect(result).toContainText("4 sections · 1 fit");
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
    await expect(page.getByText(/^\d+ courses?$/)).toBeVisible();
  });

  // A result's title is whole, wrapping to as many lines as it takes, at
  // every width (docs/RULES.md, R-E; review round 20: "Special Topics in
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
              // The title: the line after the code's.
              const title = row.querySelector<HTMLElement>(
                ":scope > div > span:nth-of-type(2)",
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
        rows.some((r) => r.bottom - r.top > 80),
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

    await page.getByRole("button", { name: "Level" }).click();
    await page.getByRole("menuitemcheckbox", { name: "400-level" }).click();
    await page.keyboard.press("Escape");
    await expect.poll(() => matchCount(page)).toBeLessThan(all);
    for (const code of await page
      .locator("[data-course-result]")
      .evaluateAll((rows) =>
        rows.map((r) => r.getAttribute("data-course-result")),
      ))
      expect(code).toMatch(/^CMSC4/);

    const narrowed = await matchCount(page);
    await page.getByRole("button", { name: "Open seats" }).click();
    await expect(
      page.getByRole("button", { name: "Open seats" }),
    ).toHaveAttribute("aria-pressed", "true");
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
    await expect(results(page)).toBeVisible();
    const all = await matchCount(page);
    for (const code of await page
      .locator("[data-course-result]")
      .evaluateAll((rows) =>
        rows.map((r) => r.getAttribute("data-course-result")),
      ))
      expect(code).toMatch(/^CMSC4/);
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

  test("every filter chip shows whole at the sidebar's usual width", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    const row = await page.getByTestId("search-filters").boundingBox();
    if (!row) throw new Error("no filter row");
    const chips = page.getByTestId("search-filters").getByRole("button");
    await expect(chips).toHaveCount(5);
    const lines = new Set<number>();
    for (const chip of await chips.all()) {
      const box = await chip.boundingBox();
      if (!box) throw new Error("no chip");
      // Nothing cut off (QA S9: "Leve"): each chip whole inside the row.
      expect(box.x).toBeGreaterThanOrEqual(row.x - 0.5);
      expect(box.x + box.width).toBeLessThanOrEqual(row.x + row.width + 0.5);
      lines.add(Math.round(box.y));
    }
    // They wrap where they don't fit, never a sideways scroll: two lines at
    // the sidebar's usual width (docs/RULES.md, C1).
    expect(lines.size).toBeLessThanOrEqual(2);
  });

  // A chip holds no blank room for a check or a word it isn't showing,
  // and toggling it changes no chip's size (docs/RULES.md, R-C). Off,
  // "Open" was 73px for 36px of words, with room for a check and " 0"
  // (review round 8). A pick-many chip says its picks instead of its label
  // (C1; review round 11: "Level" alone said nothing), so it alone takes
  // its words' new width, and the summary line says only the count.
  test("filter chips hug their words, say their picks, and the toggles keep their size", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const before = await chipFits(page);
    expect(before).toHaveLength(5);
    // Only the pixels medium words take over regular ones, in the page's
    // font (Geist's 3px; more in the fallback a first visit can draw).
    for (const chip of before)
      expect(chip.slack, chip.name).toBeLessThanOrEqual(chip.medium + 1);

    await page.getByRole("button", { name: "Open seats" }).click();
    await page.getByRole("button", { name: "Fits my schedule" }).click();
    expect((await chipFits(page)).map((c) => c.width)).toEqual(
      before.map((c) => c.width),
    );
    await page.getByRole("button", { name: "Level" }).click();
    await page.getByRole("menuitemcheckbox", { name: "400-level" }).click();
    await page.keyboard.press("Escape");
    const one = page.getByRole("button", { name: "Level: 400s" });
    await expect(one).toBeVisible();
    await expect(one.locator(":scope > :not([aria-hidden])")).toHaveText(
      "400s",
    );
    await one.click();
    await page.getByRole("menuitemcheckbox", { name: "300-level" }).click();
    await page.keyboard.press("Escape");
    const two = page.getByRole("button", { name: "Level: 300s, 400s" });
    await expect(two).toBeVisible();
    await expect(two.locator(":scope > :not([aria-hidden])")).toHaveText(
      "300s, 400s",
    );
    const after = await chipFits(page);
    // Every chip but Level the width it was; Level its words'.
    expect(after.slice(0, 4).map((c) => c.width)).toEqual(
      before.slice(0, 4).map((c) => c.width),
    );
    for (const chip of after)
      expect(chip.slack, chip.name).toBeLessThanOrEqual(chip.medium + 1);
    // The count alone: the chips say what's on.
    await expect(page.getByTestId("result-count")).toHaveText(
      /^\d+ courses?(\s· \d+ not offered this term)?$/,
    );
  });

  // A pick in a chip's menu moves nothing beside or under the open menu: the
  // chip keeps its words and width and turns on (its check) at once, the
  // menu's row saying what was picked, and the results bar keeps its
  // height, so the list stays put; the chip says its picks, at their width,
  // as the menu closes, the row settling in one step (the owner, round 13;
  // docs/RULES.md, R-A; review round 12: "2 credits" widened Credits 103 to
  // 113px under the menu and moved the results 32px; round 13: words cut to
  // "2 cred…" read as broken, and the count going from two lines to one
  // moved the first result 216 to 200).
  test("a chip's row and the results hold still while its menu is open, and the chip says its picks as it closes", async ({
    page,
  }) => {
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    await page.getByRole("button", { name: "Level" }).click();
    await page.getByRole("menuitemcheckbox", { name: "300-level" }).click();
    await page.getByRole("menuitemcheckbox", { name: "400-level" }).click();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Level: 300s, 400s" }),
    ).toBeVisible();
    const layout = () =>
      page.evaluate(`(() => {
        const row = document.querySelector("[data-testid='search-filters']");
        const count = document.querySelector("[data-testid='result-count']");
        const first = document.querySelector("#search-results [role='option']");
        const credits = [...row.querySelectorAll("[data-chip]")].find((c) =>
          (c.getAttribute("aria-label") ?? "").startsWith("Credits"));
        return {
          row: Math.round(row.getBoundingClientRect().height),
          results: Math.round(count.getBoundingClientRect().top),
          first: Math.round(first.getBoundingClientRect().top),
          credits: Math.round(credits.getBoundingClientRect().width),
        };
      })()`);
    const before = await layout();
    const credits = page.locator("[data-chip][aria-label^='Credits']");
    const words = credits.locator(":scope > :not([aria-hidden])");
    const check = credits.locator("[data-chip-check]").first();
    await credits.click();
    await page.getByRole("menuitemcheckbox", { name: "2 credits" }).click();
    await expect(
      page.getByRole("menuitemcheckbox", { name: "2 credits" }),
    ).toBeChecked();
    // On at once; its words as they were, never cut.
    await expect(check).toHaveAttribute("data-chip-check", "on");
    await expect(words).toHaveText("Credits");
    expect(await layout(), "one pick, menu open").toEqual(before);
    await page.getByRole("menuitemcheckbox", { name: "3 credits" }).click();
    await expect(
      page.getByRole("menuitemcheckbox", { name: "3 credits" }),
    ).toBeChecked();
    await expect(words).toHaveText("Credits");
    expect(await layout(), "two picks, menu open").toEqual(before);
    expect(
      await words.evaluate((el) => el.scrollWidth <= el.clientWidth),
      "the chip's words are whole",
    ).toBe(true);
    await page.keyboard.press("Escape");
    const picked = page.getByRole("button", { name: "Credits: 2, 3" });
    await expect(picked.locator(":scope > :not([aria-hidden])")).toHaveText(
      "2, 3 credits",
    );
    // Closed, the chip hugs its words again.
    await expect
      .poll(() =>
        picked.evaluate((chip) => {
          const words = chip.querySelector(":scope > :not([aria-hidden])");
          return words ? words.scrollWidth <= words.clientWidth : false;
        }),
      )
      .toBe(true);
  });

  // Review round 13, at the reviewer's 1920px: "75 courses · 3 not offered
  // this term" takes two lines beside Sort; "2 credits" brought it to one,
  // "7 courses", and the first result rose 216 to 200 beside the open menu.
  // The results bar keeps its height until the menu closes.
  test("the results don't move under an open chip menu when the count loses a line", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1920, height: 1080 });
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
    await page.locator("[data-chip][aria-label^='Credits']").click();
    await page.getByRole("menuitemcheckbox", { name: "2 credits" }).click();
    await expect(count).toHaveText(/^\d+ courses?$/);
    expect(await top(), "the first result, menu open").toBe(before.top);
    await page.keyboard.press("Escape");
    // Closed, the bar takes the count's one line.
    await expect.poll(top).toBeLessThan(before.top);
    expect(before.lines, "the count took two lines to begin with").toBe(2);
  });

  // Two lines of chips at the 320px sidebar, never Level alone on a third,
  // and a result line that wraps rather than stopping short ("5 not
  // offered thi…"; review round 8).
  test("at the 320px sidebar, the chips take two lines and the result line is whole", async ({
    page,
  }) => {
    await page.getByRole("separator", { name: "Sidebar width" }).focus();
    await page.keyboard.press("Home");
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
      .toBe(320);
    await page.keyboard.press("/");
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    await page.getByRole("button", { name: "Level" }).click();
    await page.getByRole("menuitemcheckbox", { name: "400-level" }).click();
    await page.keyboard.press("Escape");
    await expect(
      page.getByRole("button", { name: "Level: 400s" }),
    ).toBeVisible();
    for (const on of [false, true]) {
      if (on) await page.getByRole("button", { name: "Open seats" }).click();
      const chips = await chipFits(page);
      expect(new Set(chips.map((c) => c.top)).size, `${on}`).toBe(2);
      const line = await resultLine(page);
      expect(line.cut, line.text).toBe(false);
      expect(line.overflows, line.text).toBe(false);
    }
  });

  // Sort and Clear
  // filters keep to the count's line at every width: they sat on a second
  // line of their own, and at 360px the line took exactly its 327px. Where
  // the words don't fit beside them, the words wrap (review round 9).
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
      await page.getByRole("button", { name: "Level" }).click();
      await page.getByRole("menuitemcheckbox", { name: "400-level" }).click();
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: "Open seats" }).click();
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
      // The count alone: the chips say what's on (review round 11).
      await expect(page.getByTestId("result-count")).toHaveText(
        /^\d+ courses?(\s· \d+ not offered this term)?$/,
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
      .getByRole("button", { name: /^Farid Kincaid/ })
      .getByText("Farid Kincaid", { exact: true });
    await expect(name).toBeVisible();
    // QA S8: it read "Farid Kinc…" while the rating and GPA kept their room.
    expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    // "Reviews" opens what students say in place; the way to every review
    // is a View link of its own (QA S3).
    const header = page
      .getByRole("button", { name: /^Farid Kincaid/ })
      .locator("xpath=..");
    await header.getByRole("button", { name: /^Reviews/ }).click();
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
    await expect(grades).toContainText("got an A or B");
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

  // A 320px phone: two lines of chips, and the result line whole.
  test("at 320px, the chips take two lines and the result line is whole", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await searchTab(page).tap();
    await searchBox(page).fill("cmsc");
    await expect(results(page)).toBeVisible();
    const chips = await chipFits(page);
    expect(chips).toHaveLength(5);
    expect(new Set(chips.map((c) => c.top)).size).toBe(2);
    const line = await resultLine(page);
    expect(line.cut, line.text).toBe(false);
    expect(line.overflows, line.text).toBe(false);
  });

  test("search and open a course in the drawer", { tag: "@phone" }, async ({
    page,
  }) => {
    await searchTab(page).tap();
    // A finger taps to open; only a mouse hovers to preview.
    await expect(page.getByTestId("search-hint-tap")).toBeVisible();
    await expect(page.getByTestId("search-hint-hover")).toBeHidden();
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
    // A phone says tap (QA S12), in the hint's short form: its one line
    // has no room for the whole words (docs/RULES.md, L9).
    await expect(
      page.getByText("Every section of CMSC351 · tap one to switch"),
    ).toBeVisible();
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
