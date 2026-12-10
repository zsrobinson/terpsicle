import { expect, type Page, test } from "@playwright/test";
import { openScheduleTool } from "./sidebar";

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
  await page.mouse.move(x + width - 360, y, { steps: 2 });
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
  // Two steps: each lays the page out again (~20ms of React on a dev
  // server, far more on a loaded CI runner), and what's checked is where
  // the drag lands, not the way there.
  await page.mouse.move(x + width - (await widthOf(page)), y, { steps: 2 });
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
    // Three fresh loads and six drags: ~17s on a quiet machine (the same
    // on round 7's code), past the default 30s on CI's busier runner. No
    // loop: each drag step is one re-render of the page and its calendar.
    test.setTimeout(90_000);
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

// A Mac with a mouse draws classic scrollbars, which take their width out of
// the panel: at the 320px sidebar the Sections header ran 6px past it
// ("Grades ↓" cut off) and the panel scrolled sideways (review round 8).
// Headless Chromium hides scrollbars, so this launches one that shows them.
test("course details fit the 320px sidebar beside a classic scrollbar", {
  tag: "@critical",
}, async ({ playwright, launchOptions, baseURL, isMobile }) => {
  test.skip(isMobile, "the desktop sidebar");
  const browser = await playwright.chromium.launch({
    ...launchOptions,
    ignoreDefaultArgs: ["--hide-scrollbars"],
  });
  try {
    const page = await browser.newPage({ baseURL });
    await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
    const bad: string[] = [];
    for (const width of [768, 1280, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      // CMSC131: enough sections for "Only fits", and instructors' groups.
      await page.goto("/schedule/course/CMSC131?demo=1");
      await expect(
        page.getByTestId("sections").getByRole("button", { name: "Only fits" }),
      ).toBeVisible({ timeout: 20_000 });
      await page.getByRole("separator", { name: "Sidebar width" }).focus();
      await page.keyboard.press("Home");
      await expect.poll(() => widthOf(page)).toBe(320);
      await page.mouse.move(width - 10, 890);
      const found = await sidebar(page).evaluate((aside) => {
        const out: string[] = [];
        const words = (e: Element) =>
          (e.getAttribute("aria-label") || e.textContent || "")
            .trim()
            .slice(0, 30);
        for (const el of aside.querySelectorAll<HTMLElement>("*")) {
          if (!el.checkVisibility() || el.clientWidth === 0) continue;
          const { overflowX } = getComputedStyle(el);
          if (
            /auto|scroll/.test(overflowX) &&
            el.scrollWidth > el.clientWidth + 1
          )
            out.push(
              `${el.className.slice(0, 40)} scrolls sideways (${el.scrollWidth} in ${el.clientWidth})`,
            );
        }
        // Every control whole inside the panel's visible width.
        for (const c of aside.querySelectorAll<HTMLElement>(
          "button, a[href], [role=button]",
        )) {
          if (!c.checkVisibility() || c.offsetWidth === 0) continue;
          let clip = c.parentElement;
          while (
            clip &&
            clip !== aside &&
            getComputedStyle(clip).overflowX === "visible"
          )
            clip = clip.parentElement;
          if (!clip) continue;
          const box = clip.getBoundingClientRect();
          const right = box.left + clip.clientLeft + clip.clientWidth;
          const b = c.getBoundingClientRect();
          if (b.right > right + 0.5 || b.left < box.left - 0.5)
            out.push(
              `"${words(c)}" cut off (${Math.round(b.left)}–${Math.round(b.right)} in ${Math.round(box.left)}–${Math.round(right)})`,
            );
        }
        return out;
      });
      for (const f of found) bad.push(`${width}px: ${f}`);
    }
    expect(bad).toEqual([]);
  } finally {
    await browser.close();
  }
});

// Generate's course rows give their words the room (docs/RULES.md, R-E):
// "Introduction to / Linear Algebra" wrapped beside an 88px "Required"
// (review round 8). Nothing on a line beside a row's chip wraps.
for (const width of [320, 360]) {
  test(`no Generate course's words wrap beside its chip at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/courses?demo=1", width);
    await openScheduleTool(page, false, "Generate");
    const rows = page.locator('[data-testid^="gen-course-"]');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    const found = await rows.evaluateAll((lis) =>
      lis.flatMap((li) => {
        const chip = li.querySelector<HTMLElement>("[data-chip]");
        if (!chip) return [];
        const c = chip.getBoundingClientRect();
        const out: string[] = [];
        // Every run of words in the row: its code and its title.
        const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          if (!el || chip.contains(el) || !n.textContent?.trim()) continue;
          if (el.closest("button")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const lines = new Set(
            [...range.getClientRects()].map((r) => Math.round(r.top)),
          );
          const box = range.getBoundingClientRect();
          // Beside the chip: on a line it shares.
          const beside = box.top < c.bottom - 1 && box.bottom > c.top + 1;
          if (beside && lines.size > 1)
            out.push(
              `${li.dataset.testid}: "${n.textContent.trim()}" wraps beside its chip`,
            );
        }
        return out;
      }),
    );
    expect(await rows.count()).toBeGreaterThan(2);
    expect(found).toEqual([]);
  });
}
