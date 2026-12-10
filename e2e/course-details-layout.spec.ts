import { expect, type Page, test } from "@playwright/test";

// Course details and the Courses tab at the sidebar's narrowest and default
// widths, on `pnpm dev:mock` (docs/RULES.md, R-C and R-E): neighbours wrap
// together or none do, a separator never starts a line, the course's code
// never moves as a section goes in or out, and a row's problems are whole
// on the row with no tooltip over the next one.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const sidebar = (page: Page) =>
  page.getByRole("complementary", { name: "Sidebar" });

async function openAt(page: Page, path: string, width: number) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(path);
  await expect.poll(() => widthOf(page)).toBe(360);
  if (width === 360) return;
  // Dragged to it, as a person would (the saved width loads after paint).
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  const box = await handle.boundingBox();
  if (!box) throw new Error("no resize handle");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + width - 360, y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => widthOf(page)).toBe(width);
  // Off the handle, so nothing over the sidebar is hovered.
  await page.mouse.move(1200, 880);
}

const widthOf = async (page: Page) =>
  Math.round((await sidebar(page).boundingBox())?.width ?? 0);

for (const width of [320, 360]) {
  test(`course details lay neighbours out together at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/course/CMSC330?demo=1", width);
    await expect(page.locator("[data-section]").first()).toBeVisible();

    const layout = await page.evaluate(() => {
      const lines = (e: Element) =>
        Math.round(
          e.getBoundingClientRect().height /
            Number.parseFloat(getComputedStyle(e).lineHeight),
        );
      const facts = ["usually-offered", "average-gpa", "open-seats"].map(
        (id) => {
          const fact = document.querySelector(`[data-testid="${id}"]`);
          const dt = fact?.querySelector("dt");
          const dd = fact?.querySelector("dd");
          if (!dt || !dd) throw new Error(`no ${id}`);
          return {
            labelLines: lines(dt),
            labelTop: Math.round(dt.getBoundingClientRect().top),
            valueTop: Math.round(dd.getBoundingClientRect().top),
          };
        },
      );
      const rows = [...document.querySelectorAll("[data-section]")].map(
        (row) => ({
          section: row.getAttribute("data-section"),
          // For each meeting line: its room under its time, or beside it.
          roomsUnder: [...row.querySelectorAll("[data-line]")].flatMap(
            (line) => {
              const parts = line.querySelectorAll("[data-part]");
              const when = parts[parts.length - 2];
              const room = parts[parts.length - 1];
              if (parts.length < 2 || !when || !room) return [];
              return [
                room.getBoundingClientRect().top >
                  when.getBoundingClientRect().bottom - 2,
              ];
            },
          ),
          // The visible words of the meta and status lines, by line start.
          starts: [
            ...row.querySelectorAll<HTMLElement>(
              "[data-section-meta], [data-section-status]",
            ),
          ].map((e) => e.innerText.trim()),
        }),
      );
      return { facts, rows };
    });

    // The facts' labels: all on one line, one top; their values one top.
    for (const fact of layout.facts) expect(fact.labelLines).toBe(1);
    expect(new Set(layout.facts.map((f) => f.labelTop)).size).toBe(1);
    expect(new Set(layout.facts.map((f) => f.valueTop)).size).toBe(1);

    expect(layout.rows.length).toBeGreaterThan(0);
    for (const row of layout.rows) {
      // Every meeting's room under its time, or none.
      expect(
        new Set(row.roomsUnder).size,
        `${row.section}: ${row.roomsUnder}`,
      ).toBeLessThanOrEqual(1);
      for (const words of row.starts)
        expect(words, `${row.section}`).not.toMatch(/^·|\n\s*·/);
    }
  });

  test(`the Courses tab says a row's problems whole, with no tooltip, at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/courses?demo=1", width);
    const row = page.getByTestId("course-row-STAT400");
    await expect(row).toContainText("Tight connection to CMSC351");
    const box = await row.boundingBox();
    if (!box) throw new Error("no STAT400 row");
    await page.mouse.move(box.x + 30, box.y + 10);
    // Longer than a tooltip's delay.
    await page.waitForTimeout(1000);
    await expect(page.getByRole("tooltip")).toHaveCount(0);

    const fit = await row.evaluate((button) => {
      const line = [
        ...button.querySelectorAll<HTMLElement>(":scope > span"),
      ].at(-1);
      const trail = button
        .closest("li")
        ?.querySelector<HTMLElement>(".flex-col.items-end");
      if (!line || !trail) throw new Error("no problem line or seats");
      return {
        cut: line.scrollWidth > line.clientWidth + 1,
        gap:
          trail.getBoundingClientRect().left -
          line.getBoundingClientRect().right,
      };
    });
    expect(fit.cut).toBe(false);
    // Beside the seats, never under them.
    expect(fit.gap).toBeGreaterThanOrEqual(0);
  });
}

test("the course's code never moves as a section goes in and out", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop sidebar");
  await openAt(page, "/schedule/course/CMSC132?demo=1", 360);
  const code = page.locator("header [data-vt-course] .ident").first();
  await expect(code).toHaveText("CMSC132");
  const x = async () => (await code.boundingBox())?.x ?? -1;
  const before = await x();

  await page.locator('[data-section] [data-row-action="add"]').first().click();
  await expect(page.locator('[data-row-action="remove"]')).toHaveCount(1);
  expect(await x()).toBe(before);

  await page.locator('[data-row-action="remove"]').first().click();
  await expect(page.locator('[data-row-action="remove"]')).toHaveCount(0);
  expect(await x()).toBe(before);
});
