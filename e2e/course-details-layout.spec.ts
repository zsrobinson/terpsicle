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
    // And every row of the list one way: 0201 inline beside 0101 stacked
    // made rows of two heights (review round 7).
    expect(
      new Set(layout.rows.flatMap((row) => row.roomsUnder)).size,
      JSON.stringify(layout.rows.map((r) => [r.section, r.roomsUnder])),
    ).toBeLessThanOrEqual(1);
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
      if (!line) throw new Error("no problem line");
      return {
        cut: line.scrollWidth > line.clientWidth + 1,
        over:
          line.getBoundingClientRect().right -
          button.getBoundingClientRect().right,
      };
    });
    expect(fit.cut).toBe(false);
    // Inside the row's words, never under its ⋯.
    expect(fit.over).toBeLessThanOrEqual(0.5);
  });
}

/** Each section row's height and whether its rooms sit under its times. */
async function sectionLayout(page: Page) {
  await expect(page.locator("[data-section]").first()).toBeVisible();
  // A frame for the list to measure itself after a resize.
  await page.waitForTimeout(300);
  return page.evaluate(() =>
    [...document.querySelectorAll("[data-section]")].map((row) => {
      const stacked = [...row.querySelectorAll("[data-line]")].some((line) => {
        const parts = line.querySelectorAll("[data-part]");
        const when = parts[parts.length - 2];
        const room = parts[parts.length - 1];
        return (
          parts.length >= 2 &&
          !!when &&
          !!room &&
          room.getBoundingClientRect().top >
            when.getBoundingClientRect().bottom - 2
        );
      });
      return {
        section: row.getAttribute("data-section"),
        height: Math.round(row.getBoundingClientRect().height),
        stacked,
      };
    }),
  );
}

/** The sidebar dragged from where it is to `width`. */
async function dragTo(page: Page, width: number) {
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  const box = await handle.boundingBox();
  if (!box) throw new Error("no resize handle");
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + width - (await widthOf(page)), y, { steps: 6 });
  await page.mouse.up();
  await expect.poll(() => widthOf(page)).toBe(width);
  await page.mouse.move(1200, 880);
}

// Every section row of a list takes one layout, and a resize lays them out
// again either way: widened from 320 to 480, MATH240's rows stayed stacked,
// 128px tall in a 463px row, where a fresh one at 480 is 88 (review round 7).
for (const code of ["MATH240", "CMSC131"]) {
  test(`${code}'s section rows lay out as a fresh list at every width they're resized to`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    const path = `/schedule/course/${code}?demo=1`;
    const fresh = new Map<number, Awaited<ReturnType<typeof sectionLayout>>>();
    for (const width of [320, 480, 360]) {
      if (width === 320) await openAt(page, path, 320);
      else {
        await dragTo(page, width);
        // The saved width, read back on a fresh load.
        await page.reload();
        await expect.poll(() => widthOf(page)).toBe(width);
      }
      const layout = await sectionLayout(page);
      expect(
        new Set(layout.map((r) => r.stacked)).size,
        `${width}: ${JSON.stringify(layout)}`,
      ).toBe(1);
      fresh.set(width, layout);
    }
    // Now resized in place, narrower and wider, from 360.
    for (const width of [320, 480, 360]) {
      await dragTo(page, width);
      expect(await sectionLayout(page), `resized to ${width}`).toEqual(
        fresh.get(width),
      );
    }
  });
}

// The Courses tab's rows (the owner, Dec 9: "why would the course name wrap
// and not also the seat info"): every row's words get the same width, the
// seats on a line of their own, and nothing in a row is cut short, so no
// instructor or days are lost to an ellipsis.
for (const width of [320, 360, 480]) {
  test(`every Courses row's words get the same width, none cut short, at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/courses?demo=1", width);
    const rows = page.locator("[data-testid^=course-row-]");
    await expect(rows.first()).toBeVisible();
    const found = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>("[data-testid^=course-row-]"),
      ].map((button) => {
        const row = button.closest("li");
        const cut = [...(row?.querySelectorAll<HTMLElement>("*") ?? [])].filter(
          (e) => {
            // Words only: not the screen reader's copy or the meter's bar.
            if (e.closest(".sr-only, [aria-hidden=true], svg")) return false;
            if (getComputedStyle(e).display === "inline") return false;
            // Words: an icon button's negative margin isn't a line cut short.
            if (e.innerText.trim() === "") return false;
            return (
              e.scrollWidth > e.clientWidth + 1 ||
              e.scrollHeight > e.clientHeight + 1
            );
          },
        );
        return {
          code: button.dataset.testid,
          width: Math.round(button.getBoundingClientRect().width * 2) / 2,
          cut: cut.map((e) => e.innerText.slice(0, 40)),
        };
      }),
    );
    expect(found.length).toBeGreaterThan(1);
    expect(
      new Set(found.map((r) => r.width)).size,
      JSON.stringify(found.map((r) => [r.code, r.width])),
    ).toBe(1);
    for (const row of found) expect(row.cut, row.code).toEqual([]);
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
