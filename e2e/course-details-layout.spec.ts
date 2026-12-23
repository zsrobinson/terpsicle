import { expect, type Locator, type Page, test } from "@playwright/test";
import { MeetingKindSchema } from "../src/core/schema";
import { encodeShare } from "../src/core/share/share";
import { meetingKindWords } from "../src/features/course-details/words";
import { openScheduleTool, raiseDrawer } from "./sidebar";

// Course details and the Courses tab at the sidebar's narrowest and default
// widths, on `pnpm dev:mock` (docs/RULES.md §1, §12): neighbours wrap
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
  // The sidebar's first width comes with the page's code, which a loaded
  // CI runner can take past the 5s default to run (shard failure on
  // 95e85d1, passing on re-run).
  await expect.poll(() => widthOf(page), { timeout: 15_000 }).toBe(360);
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

    // Each label on one line, on its value's baseline: its 12px line a few
    // pixels into the value's 20px one, never under it.
    for (const fact of layout.facts) {
      expect(fact.labelLines).toBe(1);
      expect(Math.abs(fact.labelTop - fact.valueTop)).toBeLessThanOrEqual(8);
    }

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
    // Inside the row, whole.
    expect(fit.over).toBeLessThanOrEqual(0.5);
  });
}

/** Each section row's height and whether its rooms sit under its times. */
async function sectionLayout(page: Page) {
  // A fresh page's sections arrive with its term's data: on a loaded CI
  // runner that's past the 5s default (shard failures on 95e85d1 and
  // ac9aaf3, passing on re-run).
  await expect(page.locator("[data-section]").first()).toBeVisible({
    timeout: 15_000,
  });
  // Its first few rows draw with the course's title; the rest of a list this
  // long comes with Grades, under it.
  await expect(page.getByTestId("grades")).toBeVisible();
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
// seats on a line of their own, and nothing a choice turns on is cut short:
// no days, times or seats are lost to an ellipsis.
for (const width of [320, 360, 480]) {
  test(`every Courses row's words get the same width, none cut short, at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/courses?demo=1", width);
    await rowsDrawn(page);
    const found = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>("[data-testid^=course-row-]"),
      ].map((button) => {
        const row = button.closest("li");
        const cut = [...(row?.querySelectorAll<HTMLElement>("*") ?? [])].filter(
          (e) => {
            // Words only: not the screen reader's copy or the meter's bar.
            if (e.closest(".sr-only, [aria-hidden=true], svg")) return false;
            // The title gives way with an ellipsis, said whole in a tooltip:
            // the times, the instructor, the seats and the problem never.
            if (e.closest("[data-course-title]")) return false;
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

// The title block's first line is the code and the credits, with the
// course's color dot before them once it's placed: the dot's room is kept.
test("the course's line never moves as a section goes in and out", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop sidebar");
  await openAt(page, "/schedule/course/CMSC132?demo=1", 360);
  const line = page
    .locator("[data-layer][data-active] header")
    .filter({ hasText: "CMSC132" })
    .first();
  await expect(line).toContainText("CMSC132", { timeout: 20_000 });
  const code = line.locator(".tnum").first();
  await expect(code).toHaveText(/credits?$/);
  const x = async () => (await code.boundingBox())?.x ?? -1;
  const before = await x();

  await page.locator('[data-section] [data-row-action="add"]').first().click();
  await expect(page.locator('[data-row-action="remove"]')).toHaveCount(1);
  expect(await x()).toBe(before);

  await page.locator('[data-row-action="remove"]').first().click();
  await expect(page.locator('[data-row-action="remove"]')).toHaveCount(0);
  expect(await x()).toBe(before);
});

// The description is one text, clamped or whole: opening it only takes the
// clamp off, so the lines already shown stay where they are, and it closes.
test("the description opens and closes without moving or restyling a line", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await openAt(page, "/schedule/course/CMSC351?demo=1", 320);
  const looks = (text: Locator) =>
    text.evaluate((el) => {
      const s = getComputedStyle(el);
      // From the title, since a press can scroll its button into view.
      const title = el.closest("header")?.querySelector("h2");
      return {
        size: s.fontSize,
        leading: s.lineHeight,
        color: s.color,
        top: Math.round(
          el.getBoundingClientRect().top -
            (title?.getBoundingClientRect().top ?? Number.NaN),
        ),
      };
    });
  // Its height once it has opened or shut: an accordion takes --dur-slow.
  const height = async () => {
    await description.evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished)),
    );
    return (await description.boundingBox())?.height ?? 0;
  };
  const description = page
    .getByTestId("about-course")
    .getByText(/^A systematic study/);
  await expect(description).toBeVisible();
  const closed = { ...(await looks(description)), height: await height() };
  await page.getByRole("button", { name: "Show more" }).click();
  const less = page.getByRole("button", { name: "Show less" });
  await expect(less).toHaveAttribute("aria-expanded", "true");
  const { height: was, ...look } = closed;
  // The same text as Prerequisite's above it, not a smaller or tighter one.
  const prerequisite = await looks(
    sidebar(page).getByText(/^Minimum grade of C-/),
  );
  expect([look.size, look.leading]).toEqual([
    prerequisite.size,
    prerequisite.leading,
  ]);
  expect(await looks(description)).toEqual(look);
  expect(await height()).toBeGreaterThan(was);
  await less.press("Enter");
  await expect(page.getByRole("button", { name: "Show more" })).toBeVisible();
  expect({ ...(await looks(description)), height: await height() }).toEqual(
    closed,
  );
  // The same button, still focused: the next Tab goes on from here.
  await expect(page.getByRole("button", { name: "Show more" })).toBeFocused();

  // Shut again before it has finished opening: the button stays, keeps focus
  // and still works, rather than leaving the words cut with no way to open.
  const more = page.getByRole("button", { name: "Show more" });
  await more.dblclick();
  await expect(more).toBeFocused();
  // Its last moment is the worst: the height of every line, already clamped.
  await more.click();
  await description.evaluate((el) => {
    for (const fold of el.getAnimations()) {
      fold.pause();
      fold.currentTime = Number(fold.effect?.getTiming().duration) - 1;
    }
  });
  await less.press("Enter");
  await expect(more).toBeFocused();
  expect(await height()).toBe(was);
  await expect(more).toBeFocused();
  await more.click();
  await expect(less).toBeFocused();
  expect(await height()).toBeGreaterThan(was);
});

// A Mac with a mouse draws classic scrollbars, which take their width out of
// the panel: at the 320px sidebar the Sections header ran 6px past it
// ("Grades ↓" cut off) and the panel scrolled sideways (review round 8).
// Headless Chromium hides scrollbars, so this launches one that shows them.
test("course details fit the 320px sidebar beside a classic scrollbar", {
  tag: "@critical",
}, async ({ playwright, launchOptions, baseURL, isMobile }) => {
  test.skip(isMobile, "the desktop sidebar");
  // Three first loads of the demo (768, 1280, 1920), each allowed 20s: 30s
  // for all three ran out on a slow runner while the page was still loading.
  test.setTimeout(90_000);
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
      // Below 1024px the sidebar holds 320px and has no edge to drag
      // (owner, review round 14).
      if (width >= 1024) {
        await page.getByRole("separator", { name: "Sidebar width" }).focus();
        await page.keyboard.press("Home");
      }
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

// Generate's course rows give their words the room (docs/RULES.md §12):
// "Introduction to / Linear Algebra" wrapped beside an 88px "Required"
// (review round 8). Nothing on a line beside a row's control wraps.
for (const width of [320, 360]) {
  test(`no Generate course's words wrap beside its control at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/courses?demo=1", width);
    await openScheduleTool(page, false, "Generate");
    const rows = page.locator('[data-testid^="gen-course-"]');
    await expect(rows.first()).toBeVisible({ timeout: 20_000 });
    const found = await rows.evaluateAll((lis) =>
      lis.flatMap((li) => {
        const control = li.querySelector<HTMLElement>("[role=combobox]");
        if (!control) return [`${li.dataset.testid}: no Required or Optional`];
        const c = control.getBoundingClientRect();
        const out: string[] = [];
        // Every run of words in the row: its code and its title.
        const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const el = n.parentElement;
          if (!el || control.contains(el) || !n.textContent?.trim()) continue;
          // A course's own button is its words; the controls are beside it.
          if (el.closest("[data-row-actions] button")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          const lines = new Set(
            [...range.getClientRects()].map((r) => Math.round(r.top)),
          );
          const box = range.getBoundingClientRect();
          // Beside the control: on a line it shares.
          const beside = box.top < c.bottom - 1 && box.bottom > c.top + 1;
          if (beside && lines.size > 1)
            out.push(
              `${li.dataset.testid}: "${n.textContent.trim()}" wraps beside its control`,
            );
        }
        return out;
      }),
    );
    expect(await rows.count()).toBeGreaterThan(2);
    expect(found).toEqual([]);
    // A title on two lines at most, then clamped, as the Courses list's
    // (the owner, review round 16; it wrapped to 60 and 76px rows).
    const tall = await rows.evaluateAll((lis) =>
      lis
        .map((li) => li.querySelector<HTMLElement>("[data-row-detail]"))
        .filter((d): d is HTMLElement => d !== null)
        .map((d) => Math.round(d.getBoundingClientRect().height))
        .filter((h) => h > 32),
    );
    expect(tall).toEqual([]);
  });
}

/** The facts: labels that wrap, the columns' left edges, and anything cut. */
async function factsLayout(page: Page) {
  const facts = page.locator("[data-testid=course-facts]").first();
  await expect(facts).toBeVisible({ timeout: 20_000 });
  await expect(
    facts.locator("[data-testid=average-gpa] [data-slot=skeleton]"),
  ).toHaveCount(0);
  return facts.evaluate((el) => {
    const left = (e: Element) => Math.round(e.getBoundingClientRect().left);
    const labels = [...el.querySelectorAll<HTMLElement>("dt")];
    const values = [...el.querySelectorAll<HTMLElement>("dd")];
    return {
      rows: labels.length,
      labels: new Set(labels.map(left)).size,
      values: new Set(values.map(left)).size,
      off: [
        ...labels.filter((dt) => dt.getBoundingClientRect().height > 20),
        ...values.filter((dd) => dd.scrollWidth > dd.clientWidth + 1),
      ].map((e) => e.textContent),
    };
  });
}

/** One column of labels, each on one line, and one of values, none cut. */
function expectOneList(
  facts: Awaited<ReturnType<typeof factsLayout>>,
  where: string,
) {
  expect(facts.rows, where).toBeGreaterThan(2);
  expect(facts, where).toMatchObject({ labels: 1, values: 1, off: [] });
}

for (const width of [320, 360, 480]) {
  test(`the facts are one list of two columns at the ${width}px sidebar`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    // Pages loaded in a loop: three times the one journey's budget
    // (scripts/e2e-budgets.ts).
    test.slow();
    test.skip(isMobile, "the desktop sidebar's widths");
    await page.setViewportSize({ width: 1280, height: 900 });
    for (const code of ["CMSC351", "CMSC131"]) {
      await page.goto(`/schedule/course/${code}?demo=1`);
      await sidebarTo(page, width);
      expectOneList(await factsLayout(page), code);
    }
  });
}

for (const width of [375, 390]) {
  test(`the facts are one list of two columns on a ${width}px phone`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    // Pages loaded in a loop: three times the one journey's budget
    // (scripts/e2e-budgets.ts).
    test.slow();
    test.skip(!isMobile, "a phone's width");
    await page.setViewportSize({ width, height: 800 });
    for (const code of ["CMSC351", "CMSC131"]) {
      await page.goto(`/schedule/course/${code}?demo=1`);
      expectOneList(await factsLayout(page), code);
    }
  });
}

/** The sidebar set to 320, 360 or 480px from its handle's keys. */
async function sidebarTo(page: Page, width: 320 | 360 | 480 | number) {
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  if (width === 360) await handle.dblclick();
  else {
    await handle.focus();
    await page.keyboard.press(width === 320 ? "Home" : "End");
  }
  await expect.poll(() => widthOf(page)).toBe(width);
  // Off the handle, so nothing over the sidebar is hovered.
  await page.mouse.move(1200, 880);
}

/**
 * Each instructor's two lines: what they show whole (the name, the rating
 * with its count, the GPA), and anything cut off or out of sight.
 */
async function instructorFacts(page: Page) {
  await expect(page.locator("[data-group]").first()).toBeVisible();
  await page.waitForTimeout(300);
  return page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("[data-group]")].map((group) => {
      const header = group;
      // Shown whole: inside every box between it and the header that
      // clips what overflows it.
      const whole = (e: Range) => {
        const r = e.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return false;
        for (
          let up = e.startContainer.parentElement;
          up && up !== header;
          up = up.parentElement
        ) {
          const style = getComputedStyle(up);
          if (style.overflowX === "visible" && style.overflowY === "visible")
            continue;
          const box = up.getBoundingClientRect();
          if (
            r.left < box.left - 0.5 ||
            r.right > box.right + 0.5 ||
            r.top < box.top - 0.5 ||
            r.bottom > box.bottom + 0.5
          )
            return false;
        }
        return true;
      };
      // Its words, piece by piece: the name, the rating and its count,
      // the GPA (not the screen reader's copy, or the dot between).
      const facts: { words: string; whole: boolean }[] = [];
      for (const part of group.querySelectorAll(
        "[data-group-toggle], [data-instructor-meta]",
      )) {
        const walker = document.createTreeWalker(part, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const words = n.textContent?.replace(/[\s()·]+/g, " ").trim();
          if (!words || n.parentElement?.closest(".sr-only")) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          facts.push({ words, whole: whole(range) });
        }
      }
      return {
        group: group.dataset.group ?? "",
        shown: facts.filter((f) => f.whole).map((f) => f.words),
        hidden: facts.filter((f) => !f.whole).map((f) => f.words),
      };
    }),
  );
}

// Every instructor shows the same facts at every width: their name, and
// under it their rating, its count and their GPA when PlanetTerp has them,
// all whole, so a narrower sidebar never shows less.
test("every instructor's header shows the same facts, whole, at every width", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "the desktop sidebar's widths");
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const code of ["CMSC351", "CMSC131"]) {
    const seen = new Map<string, string>();
    await page.goto(`/schedule/course/${code}?demo=1`);
    for (const width of [480, 360, 320]) {
      await sidebarTo(page, width);
      for (const header of await instructorFacts(page)) {
        expect(header.hidden, `${code} ${header.group} at ${width}`).toEqual(
          [],
        );
        const facts = JSON.stringify(header.shown);
        // The widest's, at every width.
        if (!seen.has(header.group)) seen.set(header.group, facts);
        expect(facts, `${code} ${header.group} at ${width}`).toBe(
          seen.get(header.group),
        );
      }
    }
    expect(seen.size, code).toBeGreaterThan(0);
  }
  // And at a wider page, the sidebar at its usual width.
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const header of await instructorFacts(page))
    expect(header.hidden, `1440: ${header.group}`).toEqual([]);
});

// The Courses tab's rows hold one layout (review round 9): every line under
// a row's code runs the row's whole width, under its ⋯ (a column for it
// beside every line wrapped the problems 36px short of the edge), and no
// line wraps before the width runs out (`text-wrap: pretty` wrapped one at
// 245px of 271), so rows of one width wrap alike.
for (const width of [320, 360, 480]) {
  test(`every Courses row's lines run the row's width at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/courses?demo=1", width);
    await rowsDrawn(page);
    await expect(page.getByTestId("course-row-STAT400")).toContainText(
      "Tight connection",
    );
    const found = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>("[data-testid^=course-row-]"),
      ].map((button) => {
        const row = button.closest("[data-glide-item]") as HTMLElement;
        const style = getComputedStyle(row);
        // The row's content edge: inside its own padding.
        const edge =
          row.getBoundingClientRect().right -
          Number.parseFloat(style.paddingRight);
        // Every line under the code's: the title, the section's, the
        // seats and the problems.
        const lines = [
          ...button.querySelectorAll<HTMLElement>(
            ":scope > :not(:first-child):not(.sr-only)",
          ),
        ].map((line) => {
          const box = line.getBoundingClientRect();
          // Its words on one line, measured as a copy beside it.
          const copy = line.cloneNode(true) as HTMLElement;
          copy.style.cssText =
            "position:absolute;visibility:hidden;white-space:nowrap;width:max-content";
          line.after(copy);
          const natural = copy.getBoundingClientRect().width;
          copy.remove();
          // Its lines of words: text a line's height apart (the seat
          // meter's bar beside its words is on theirs).
          const tops: number[] = [];
          const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
          for (let n = walker.nextNode(); n; n = walker.nextNode()) {
            if (!n.textContent?.trim()) continue;
            const range = document.createRange();
            range.selectNodeContents(n);
            for (const r of range.getClientRects()) tops.push(r.top);
          }
          tops.sort((a, b) => a - b);
          const count = tops.filter(
            (t, i) => i === 0 || t - (tops[i - 1] ?? t) > 8,
          ).length;
          return {
            words: line.textContent?.slice(0, 30),
            short: Math.round(edge - box.right),
            early: count > 1 && natural <= box.width,
          };
        });
        return { code: button.dataset.testid, lines };
      }),
    );
    expect(found.length).toBeGreaterThan(1);
    for (const row of found)
      for (const line of row.lines) {
        expect(line.short, `${row.code}: "${line.words}"`).toBeLessThanOrEqual(
          1,
        );
        expect(line.early, `${row.code}: "${line.words}"`).toBe(false);
      }
  });
}

// A row paints at the height it keeps (docs/RULES.md §1): three lines, and
// a fourth only where there's a problem to say, there from the first frame
// its row is. Problems that came in after their rows pushed the list down
// (review round 10). Each says it on one line of whole phrases, the rest
// behind "+N more". Eight courses with several problems each, in a shared
// link.
const EIGHT = encodeShare({
  v: 1,
  termId: "202701",
  sections: [
    "CMSC351-0301",
    "CMSC330-0103",
    "STAT400-0101",
    "ENGL393-0101",
    "ECON200-0101",
    "PSYC100-0101",
    "HIST200-0101",
    "MATH240-0101",
  ],
});

// A shared link's rows are your own rows, read-only (docs/RULES.md §3;
// review round 13): its dot sat on the title's line with the words at 98px,
// where your own rows put it on the code's line and the words at 102px.
test("a shared row lays out as your own: the dot on the code's line, the words at one x", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await page.setViewportSize({ width: 1440, height: 900 });
  const measure = async (path: string) => {
    await page.goto(path);
    await rowsDrawn(page);
    const row = page.getByTestId("course-row-CMSC351");
    return row.evaluate((button) => {
      const li = button.closest("li") as HTMLElement;
      const dot = li.querySelector("[style*='background']") as HTMLElement;
      const code = button.querySelector(".ident") as HTMLElement;
      const d = dot.getBoundingClientRect();
      const c = code.getBoundingClientRect();
      return {
        dotOnCodeLine:
          d.top + d.height / 2 > c.top && d.top + d.height / 2 < c.bottom,
        dotX: Math.round(d.left - li.getBoundingClientRect().left),
        textX: Math.round(c.left - li.getBoundingClientRect().left),
      };
    });
  };
  const own = await measure("/schedule/courses?demo=1");
  const shared = await measure(`/schedule/courses?plan=${EIGHT}`);
  expect(own.dotOnCodeLine, "your own row's dot").toBe(true);
  expect(shared).toEqual(own);
});

/**
 * The rows are in: the app has loaded, and so have the courses and what's
 * wrong with them. A cold page spends most of an assertion's 5s on the app's
 * modules alone, so this has the test's own time, not an assertion's.
 */
const rowsDrawn = (page: Page) =>
  page
    .getByTestId(/^course-row-/)
    .first()
    .waitFor();

for (const width of [1100, 1280, 1920]) {
  test(`the Courses tab's rows paint at the height they keep, at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width, height: 900 });
    // Every frame's row heights, from the first.
    await page.addInitScript(() => {
      const seen: number[][] = [];
      (window as unknown as { rowHeights: number[][] }).rowHeights = seen;
      const tick = () => {
        const rows = [
          ...document.querySelectorAll('ul[aria-label^="Courses in"] > li'),
        ].map((li) => Math.round(li.getBoundingClientRect().height));
        if (rows.length > 0) seen.push(rows);
        if (seen.length < 600) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto(`/schedule/courses?plan=${EIGHT}`);
    const lines = page.locator("[data-problem-line]");
    await rowsDrawn(page);
    await expect(page.getByTestId("course-row-STAT400")).toContainText(
      "Overlaps",
    );
    await page.waitForTimeout(500);
    const frames = await page.evaluate(
      () => (window as unknown as { rowHeights: number[][] }).rowHeights,
    );
    const last = frames.at(-1) ?? [];
    expect(last).toHaveLength(8);
    // Two heights, a row with a problem one line the taller.
    const withProblem = await page
      .locator('ul[aria-label^="Courses in"] > li')
      .evaluateAll((rows) =>
        rows.map((row) => row.querySelector("[data-problem-line]") !== null),
      );
    const short = Math.min(...last);
    expect(
      last.map((height) => height > short + 1),
      JSON.stringify(last),
    ).toEqual(withProblem);
    // And its height in every frame it showed in.
    for (const frame of frames)
      if (frame.length === 8)
        expect(frame, JSON.stringify(frames.slice(0, 3))).toEqual(last);

    // Every problems line one line high, of whole phrases, none ending on "·".
    const found = await lines.evaluateAll((els) =>
      els.map((line) => {
        const box = line.getBoundingClientRect();
        const shown = [...line.querySelectorAll<HTMLElement>("[data-phrase]")]
          .filter((p) => p.getBoundingClientRect().top < box.bottom - 1)
          .map((p) => ({
            text: p.textContent ?? "",
            lines: new Set(
              [...p.getClientRects()].map((r) => Math.round(r.top)),
            ).size,
          }));
        return {
          height: Math.round(box.height),
          shown,
          words: shown.map((p) => p.text).join(" "),
        };
      }),
    );
    for (const line of found) {
      expect(line.height, line.words).toBe(16);
      expect(line.words, line.words).not.toMatch(/·\s*$/);
      for (const phrase of line.shown)
        expect(phrase.lines, phrase.text).toBe(1);
    }
  });
}

// A long title is one line with an ellipsis, its whole words in a tooltip
// (docs/RULES.md §7), at every sidebar width: wrapped, HIST200's
// "…Beginnings to / 1877" made its row 120px beside 104s at the 320px
// sidebar (review round 11). GEOL204's is the mock catalog's longest.
const LONG = encodeShare({
  v: 1,
  termId: "202701",
  sections: ["CMSC351-0301", "GEOL204-0101", "STAT400-0101", "ENGL393-0101"],
});
const GEOL204 =
  "Dinosaurs, Early Humans, Ancestors, and Evolution; The Fossil Record of Vanished Worlds of the Prehistoric Past";

for (const [window, side] of [
  [1280, 320],
  [1280, 360],
  [1280, 480],
  [768, null],
  [1280, null],
] as const)
  test(`every Courses row's title is one line, whole in its tooltip, at a ${window}px window${side ? ` and the ${side}px sidebar` : ""}`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width: window, height: 900 });
    await page.goto(`/schedule/courses?plan=${LONG}`);
    await rowsDrawn(page);
    await expect(page.locator("[data-testid^=course-row-]")).toHaveCount(4);
    if (side) await sidebarTo(page, side);
    await page.waitForTimeout(300);
    const rows = await page.evaluate(() =>
      [
        ...document.querySelectorAll<HTMLElement>(
          'ul[aria-label^="Courses in"] > li',
        ),
      ].map((li) => {
        const title = li.querySelector<HTMLElement>("[data-course-title]");
        return {
          title: Math.round(title?.getBoundingClientRect().height ?? 0),
          cut: title ? title.scrollWidth > title.clientWidth + 1 : false,
        };
      }),
    );
    expect(rows).toHaveLength(4);
    for (const row of rows)
      expect(row.title, JSON.stringify(row)).toBeLessThanOrEqual(20);

    // Cut, its tooltip says it whole; whole, it has none (RULES §7).
    const long = page
      .getByTestId("course-row-GEOL204")
      .locator("[data-course-title]");
    if (rows[1]?.cut) {
      await long.hover();
      await expect(page.getByRole("tooltip")).toHaveText(GEOL204);
    }
    // Off it, and off the sidebar's handle the resize left focused.
    await page.mouse.move(window - 20, 880);
    await page.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await page
      .getByTestId("course-row-CMSC351")
      .locator("[data-course-title]")
      .hover();
    await page.waitForTimeout(800);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  });

// An instructor's name starts where its sections' codes do, whether it
// heads a group that collapses (its chevron after the words) or is a
// single instructor's line: a group's chevron before its name set it 15px
// in from the codes (review round 11).
for (const code of ["CMSC351", "MATH240"])
  test(`${code}'s instructor names line up with its section codes`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/schedule/course/${code}?demo=1`);
    await expect(
      page.getByTestId("sections").locator("li").first(),
    ).toBeVisible();
    await page.waitForTimeout(300);
    const xs = await page.getByTestId("sections").evaluate((list) => {
      const textLeft = (el: Element) => {
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          return Math.round(range.getBoundingClientRect().left);
        }
        return -1;
      };
      const names = [
        ...list.querySelectorAll("[data-group-toggle], [data-instructor-line]"),
      ].map(textLeft);
      const codes = [...list.querySelectorAll("li")].map(textLeft);
      return { names, codes };
    });
    expect(xs.names.length, JSON.stringify(xs)).toBeGreaterThan(0);
    expect(new Set([...xs.names, ...xs.codes]).size, JSON.stringify(xs)).toBe(
      1,
    );
  });

// A group's chevron sits right after the instructor's name, on the name's
// line, whether the facts are beside the name or under it: after the
// facts, it sat after "GPA 2.96", centred between the two lines (review
// round 12).
for (const width of [320, 360, 480])
  test(`an instructor group's chevron follows the name on its line, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar's widths");
    await openAt(page, "/schedule/course/CMSC351?demo=1", width);
    await expect(
      page.locator("[data-group] [data-instructor-meta] [data-slot=skeleton]"),
    ).toHaveCount(0);
    await expect(page.locator("[data-group-toggle]").first()).toBeVisible();
    await page.waitForTimeout(300);
    const heads = await page.evaluate<
      {
        name: string;
        gap: number;
        centre: number;
        top: number;
        bottom: number;
      }[]
    >(`[...document.querySelectorAll("[data-group-toggle]")].map((toggle) => {
      const title = toggle.querySelector("[data-instructor-title]");
      const name = title?.querySelector(":scope > [data-part]");
      const walker = document.createTreeWalker(name ?? toggle, NodeFilter.SHOW_TEXT);
      let text = null;
      for (let n = walker.nextNode(); n; n = walker.nextNode())
        if (n.textContent.trim()) { text = n; break; }
      const range = document.createRange();
      if (text) range.selectNodeContents(text);
      const words = range.getBoundingClientRect();
      const chevron = toggle.querySelector("svg.lucide-chevron-down").getBoundingClientRect();
      return {
        name: text ? text.textContent : "",
        gap: Math.round((chevron.left - words.right) * 10) / 10,
        centre: chevron.top + chevron.height / 2,
        top: words.top,
        bottom: words.bottom,
      };
    })`);
    expect(heads.length).toBeGreaterThan(0);
    for (const head of heads) {
      expect(head.gap, head.name).toBeGreaterThanOrEqual(0);
      expect(head.gap, head.name).toBeLessThanOrEqual(8);
      expect(head.centre, head.name).toBeGreaterThanOrEqual(head.top);
      expect(head.centre, head.name).toBeLessThanOrEqual(head.bottom);
    }
  });

// Course details paint in their loaded shape (docs/RULES.md §1): the
// facts' rows, every instructor's header and the first section sit where
// they'll stay from the first frame they show in. The facts' rows shrank
// 2-4px as their values came, a header grew from one line to two as its
// PlanetTerp facts came, and Chat's way in arrived 36px tall above them
// (review round 10).
for (const code of ["PSYC100", "CMSC351"])
  test(`course details hold their shape as ${code}'s data comes in`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { shapes: string[] }).shapes = seen;
      const tick = () => {
        const facts = ["usually-offered", "average-gpa", "open-seats"].map(
          (id) => {
            const el = document.querySelector(`[data-testid=${id}]`);
            return el ? Math.round(el.getBoundingClientRect().height) : null;
          },
        );
        const heads = [
          ...document.querySelectorAll(
            "[data-group-toggle], [data-instructor-line]",
          ),
        ].map((el) => Math.round(el.getBoundingClientRect().top));
        const first = document.querySelector("[data-section]");
        const top = first
          ? Math.round(first.getBoundingClientRect().top)
          : null;
        // From the first frame the sections show in.
        if (top !== null) {
          const key = JSON.stringify({ facts, heads, top });
          if (seen.at(-1) !== key) seen.push(key);
        }
        if (seen.length < 50) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    await page.goto(`/schedule/course/${code}?demo=1`);
    await expect(page.locator("[data-section]").first()).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByTestId("average-gpa")).toContainText(/\d|None/);
    await expect(
      page.locator("[data-group] [data-instructor-meta] [data-slot=skeleton]"),
    ).toHaveCount(0);
    await page.waitForTimeout(1500);
    const shapes = await page.evaluate(
      () => (window as unknown as { shapes: string[] }).shapes,
    );
    expect(shapes, shapes.join(" | ")).toHaveLength(1);
  });

// A calendar block's code is whole in a split column:
// at 768px a three-way split read "CM$ 33(" and a ghost "PSYC…" and "0301
// ×", parts cut by the block's edge (review round 10). Every code line on
// the week sits inside its block's padding edge, where the block clips,
// at 12px, or 10px where 12px can't hold it. Lanes too narrow to name their classes fold into a "+N"
// block that names what it can (review round 14), whose lines are held to
// the same edge.
/** Every class, section and "+N" block on the week, and its code lines' overhang. */
function weekBlocks(page: Page) {
  return page
    .getByRole("region", { name: "Week calendar" })
    .locator("button[data-course], [data-ghost], [data-more]")
    .evaluateAll((all) =>
      all.map((block) => {
        const box = block.getBoundingClientRect();
        const style = getComputedStyle(block);
        const right = box.right - Number.parseFloat(style.borderRightWidth);
        return {
          more: block.hasAttribute("data-more"),
          text: (block.textContent ?? "").trim(),
          width: Math.round(box.width),
          // Inside its border and 2px a side, a code's least padding.
          room: block.clientWidth - 4,
          lines: [...block.querySelectorAll("[data-code-line]")].map((line) => {
            const range = document.createRange();
            range.selectNodeContents(line);
            return {
              words: line.textContent ?? "",
              over: range.getBoundingClientRect().right - right,
              wide: range.getBoundingClientRect().width,
              size: Number.parseFloat(getComputedStyle(line).fontSize),
            };
          }),
        };
      }),
    );
}

/** Every code line inside its block's edge, at 10px only where 12px doesn't fit. */
function expectWholeCodes(blocks: Awaited<ReturnType<typeof weekBlocks>>) {
  const found = blocks.flatMap((b) => {
    // 10px is only for a block too small for 12px (docs/RULES.md, §4): its
    // widest line as drawn, at 12px, against the block's own room.
    const at12 = Math.max(0, ...b.lines.map((l) => (l.wide * 12) / l.size));
    return b.lines.map((line) => ({
      ...line,
      width: b.width,
      roomy: at12 + 1 <= b.room,
    }));
  });
  expect(found.length).toBeGreaterThan(10);
  for (const line of found) {
    expect(line.over, `"${line.words}" in ${line.width}px`).toBeLessThanOrEqual(
      0.5,
    );
    expect(
      line.size,
      `"${line.words}" in ${line.width}px`,
    ).toBeGreaterThanOrEqual(line.roomy ? 12 : 10);
  }
}

// Three classes at once on MWF at 10am: a three-way split, too narrow to
// name at 768px (e2e/calendar-lanes.spec.ts's eight courses).
const THREE_AT_ONCE = encodeShare({
  v: 1,
  termId: "202701",
  sections: [
    "ENGL101-0101",
    "STAT400-0101",
    "CMSC351-0101",
    "PSYC100-0101",
    "MATH140-0111",
    "CMSC330-0102",
    "ECON200-0105",
    "ENGL393-0101",
  ],
});

for (const width of [768, 1280])
  test(`every calendar block's code is whole in a split column, at ${width}px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the desktop week");
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/schedule/course/CMSC131?plan=${EIGHT}`);
    const week = page.getByRole("region", { name: "Week calendar" });
    await expect(week.locator("[data-ghost]").first()).toBeVisible({
      timeout: 30_000,
    });
    await page.waitForTimeout(800);
    const blocks = await weekBlocks(page);
    expectWholeCodes(blocks);
    // The split lanes are there, where a day has room for two that name
    // their classes at 12px (at 768px a day is 68px wide, and they fold).
    if (width >= 1000)
      expect(blocks.some((b) => !b.more && b.width < 60)).toBe(true);
    // No class or section in a lane too narrow to name it (34px inside its
    // margins): those fold into "+N".
    for (const b of blocks.filter((b) => !b.more))
      expect(b.width, b.text).toBeGreaterThanOrEqual(34);
    if (width >= 1000) return;

    // A three-way split at 768px: its lanes fold into a "+N" block that
    // says something, never a bare number, its lines held to the same
    // edge (review rounds 13 and 14: blank lozenges, then a bare "3").
    // The plan's own week, with no course's sections over it.
    await page.goto(`/schedule?plan=${THREE_AT_ONCE}`);
    await expect(week.locator("[data-course]").first()).toBeVisible({
      timeout: 30_000,
    });
    if (await week.locator("[data-ghost]").count())
      await page.keyboard.press("Escape");
    await expect(week.locator("[data-ghost]")).toHaveCount(0);
    await expect(week.locator("[data-more]").first()).toBeVisible();
    await page.waitForTimeout(800);
    const folded = await weekBlocks(page);
    expectWholeCodes(folded);
    expect(folded.filter((b) => b.more).length).toBeGreaterThan(0);
    for (const b of folded) {
      expect(b.text, `a block ${b.width}px wide`).toMatch(/\D/);
      if (!b.more) expect(b.width, b.text).toBeGreaterThanOrEqual(34);
    }
  });

// A block's course code is the whole code, its department over its number,
// or nothing: never the number alone (owner, round 12).
// At 320px course details' week read "351", "400", "240" in 15 of its 25
// blocks, a number that names no course. Every class's and ghost's code
// lines, at every width from a phone's to a laptop's, windows 640 to 900px
// tall.
for (const width of [320, 390, 768, 1024, 1280])
  for (const [name, path] of [
    ["CMSC351 in eight courses", `/schedule/course/CMSC351?plan=${EIGHT}`],
    ["MATH240's sections", "/schedule/course/MATH240?demo=1"],
  ] as const)
    test(`no calendar block shows a bare course number: ${name} at ${width}px`, {
      tag: "@critical",
    }, async ({ page, isMobile }) => {
      test.skip(isMobile, "set by the window's width here");
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const week = page.getByRole("region", { name: "Week calendar" });
      await expect(week.locator("[data-ghost]").first()).toBeVisible({
        timeout: 30_000,
      });
      const found: { code: string; lines: string[]; height: number }[] = [];
      for (const height of [900, 760, 640]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        const codes = await week
          .locator("button[data-course], [data-ghost]")
          .evaluateAll((all) =>
            all.map((block) => ({
              code:
                block.getAttribute("data-course") ??
                block.getAttribute("data-ghost") ??
                "",
              lines: [
                ...block.querySelectorAll(
                  ":scope [data-ghost-course] [data-code-line], :scope > div > span > [data-code-line]",
                ),
              ].map((line) => (line.textContent ?? "").trim()),
            })),
          );
        found.push(...codes.map((c) => ({ ...c, height })));
      }
      expect(found.length).toBeGreaterThan(10);
      for (const { code, lines, height } of found) {
        const words = lines.join("");
        expect(
          lines.length === 0 || /^[A-Z]{4}\d{3}[A-Z]?$/.test(words),
          `${code} shows ${JSON.stringify(lines)} at ${width}x${height}`,
        ).toBe(true);
      }
    });

// A block shows only whole lines (owner, round 11): no
// line cut by the block's height or width. At 1280 a three-way split read
// "CMSC" / "330" over a time line cut in half, at 1024 and 768 nearly every
// split block did, and MATH240's preview showed "MATH" / "240" / "0221"
// with a fourth line's letter tops under it. Every text line in every
// class, block and ghost on course details' week sits inside its block's
// content box (inside its border and padding), on both axes: a line with
// an ellipsis by its own box, any other by its words.
for (const width of [390, 768, 1024, 1280])
  for (const [name, path] of [
    ["MATH240's sections", "/schedule/course/MATH240?demo=1"],
    ["a three-way split", `/schedule/course/CMSC131?plan=${EIGHT}`],
  ] as const)
    test(`every calendar block shows whole lines only: ${name} at ${width}px`, {
      tag: "@critical",
    }, async ({ page, isMobile }) => {
      test.skip(isMobile, "set by the window's width here");
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path);
      const week = page.getByRole("region", { name: "Week calendar" });
      await expect(week.locator("[data-ghost]").first()).toBeVisible({
        timeout: 30_000,
      });
      // Windows of several heights: the hours fit the window, so each gives
      // the blocks other heights (a 50-minute class 44-50px tall had room
      // for two whole lines and drew a third cut in half).
      const found: {
        words: string;
        block: string;
        over: number;
        height: number;
      }[] = [];
      for (const height of [900, 820, 760, 700, 640]) {
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(400);
        found.push(
          ...(await week
            .locator(
              "button[data-course], [data-ghost], button.stripes, [data-calendar-grid] > * [aria-hidden=true].absolute",
            )
            .evaluateAll((all) =>
              all.flatMap((block) => {
                const b = block.getBoundingClientRect();
                const s = getComputedStyle(block);
                const px = (v: string) => Number.parseFloat(v) || 0;
                const box = {
                  top: b.top + px(s.borderTopWidth) + px(s.paddingTop),
                  bottom:
                    b.bottom - px(s.borderBottomWidth) - px(s.paddingBottom),
                  left: b.left + px(s.borderLeftWidth) + px(s.paddingLeft),
                  right: b.right - px(s.borderRightWidth) - px(s.paddingRight),
                };
                const out: {
                  words: string;
                  block: string;
                  over: number;
                }[] = [];
                const walker = document.createTreeWalker(
                  block,
                  NodeFilter.SHOW_TEXT,
                );
                for (let n = walker.nextNode(); n; n = walker.nextNode()) {
                  const words = (n.textContent ?? "").trim();
                  const parent = n.parentElement;
                  if (!words || !parent || parent.closest(".sr-only")) continue;
                  // Its line: the nearest box that isn't inline.
                  let line: Element = parent;
                  while (
                    line !== block &&
                    getComputedStyle(line).display === "inline" &&
                    line.parentElement
                  )
                    line = line.parentElement;
                  const ellipsis =
                    getComputedStyle(line).textOverflow === "ellipsis";
                  const range = document.createRange();
                  range.selectNodeContents(n);
                  const across = ellipsis
                    ? line.getBoundingClientRect()
                    : range.getBoundingClientRect();
                  const down = line.getBoundingClientRect();
                  out.push({
                    words,
                    block: `${block.getAttribute("data-course") ?? block.getAttribute("data-ghost") ?? "block"} ${Math.round(b.width)}x${Math.round(b.height)}`,
                    over: Math.max(
                      box.top - down.top,
                      down.bottom - box.bottom,
                      box.left - across.left,
                      across.right - box.right,
                    ),
                  });
                }
                return out;
              }),
            )
            .then((lines) => lines.map((l) => ({ ...l, height })))),
        );
      }
      expect(found.length).toBeGreaterThan(10);
      for (const line of found)
        expect(
          line.over,
          `"${line.words}" in ${line.block} at ${width}x${line.height}`,
        ).toBeLessThanOrEqual(0.5);
    });

// Review round 15: at 1680 the reviews popover started at y 27, over the
// bar (which ends at 48), hiding "/ Plan A". Popovers and menus never
// cover the top bar: the bar's bottom edge is where their room starts.
for (const [width, height] of [
  [1680, 724],
  [1280, 720],
  [1440, 900],
] as const)
  test(`an instructor's reviews popover stays under the bar, at ${width}×${height}`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await page.setViewportSize({ width, height });
    await page.goto("/schedule/course/CMSC351?demo=1");
    const buttons = page
      .getByRole("complementary", { name: "Sidebar" })
      .getByRole("button", { name: /^\d+ reviews? of / });
    await expect(buttons.first()).toBeVisible({ timeout: 20_000 });
    const bar = await page.locator('[data-slot="app-bar"]').boundingBox();
    if (!bar) throw new Error("no bar");
    const bad: string[] = [];
    const count = await buttons.count();
    for (let i = 0; i < count; i++) {
      const button = buttons.nth(i);
      await button.scrollIntoViewIfNeeded();
      await button.click();
      const popup = page.getByRole("dialog", { name: /'s reviews$/ });
      await expect(popup).toBeVisible();
      await page.waitForTimeout(300);
      const box = await popup.boundingBox();
      if (box && box.y < bar.y + bar.height)
        bad.push(
          `${i}: top ${Math.round(box.y)} over the bar's ${bar.y + bar.height}`,
        );
      await page.keyboard.press("Escape");
      await expect(popup).toHaveCount(0);
    }
    expect(bad).toEqual([]);
  });

// Owner, review round 15: "no cut words anywhere, demo or app. … Never
// 'Dis', 'Disc' or any fragment." A section row says its meeting's kind as
// the whole word ("Discussion"), on its line, never cut or wrapped, or
// not at all where the row can't hold it; its name and the section's
// details still say it.
const KIND_WORDS = MeetingKindSchema.options.map(
  (k) => meetingKindWords(k).long,
);

async function sectionKinds(page: Page) {
  return page.locator("[data-meeting-lines]").evaluateAll(
    (boxes, words) =>
      boxes.flatMap((box) =>
        [...box.querySelectorAll<HTMLElement>("[data-line]")].flatMap(
          (line) => {
            const kind = line.querySelector<HTMLElement>("[data-kind]");
            if (!kind || kind.getClientRects().length === 0) return [];
            const said = kind.innerText.trim();
            const range = document.createRange();
            range.selectNodeContents(kind);
            const text = range.getBoundingClientRect();
            const box = kind.getBoundingClientRect();
            const rects = [...range.getClientRects()].filter(
              (r) => r.width > 0,
            );
            return [
              {
                said,
                whole: (words as string[]).includes(said),
                cut: text.right > box.right + 0.5,
                lines: new Set(rects.map((r) => Math.round(r.top))).size,
              },
            ];
          },
        ),
      ),
    KIND_WORDS,
  );
}

for (const width of [320, 360, 480])
  test(`a section row's kind is a whole word or none, at the ${width}px sidebar`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await openAt(page, "/schedule/course/CMSC330?demo=1", width);
    await expect(page.locator("[data-section]").first()).toBeVisible();
    await page.waitForTimeout(300);
    const kinds = await sectionKinds(page);
    const bad = kinds.filter((k) => !k.whole || k.cut || k.lines !== 1);
    expect(bad, JSON.stringify(kinds.slice(0, 6))).toEqual([]);
    // Where there's room, it's said.
    if (width === 480) expect(kinds.length).toBeGreaterThan(0);
  });

test("a section row's kind is a whole word or none, on a phone", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's width");
  await page.goto("/schedule/course/CMSC330?demo=1");
  await raiseDrawer(page);
  await expect(page.locator("[data-section]").first()).toBeAttached({
    timeout: 20_000,
  });
  await page.waitForTimeout(300);
  const kinds = await sectionKinds(page);
  const bad = kinds.filter((k) => !k.whole || k.cut || k.lines !== 1);
  expect(bad, JSON.stringify(kinds.slice(0, 6))).toEqual([]);
});

// The same in Generate's result details (owner, review round 15: no cut
// words, never "Dis"): every meeting's kind a whole word, on one line,
// uncut, with its time beside it, inside its row.
async function resultKinds(page: Page) {
  return page
    .getByRole("list", { name: "Courses and sections" })
    .locator("li")
    .evaluateAll(
      (rows, words) =>
        rows.flatMap((row) =>
          [
            ...row.querySelectorAll<HTMLElement>(
              "[data-kind], span.w-7.text-muted.text-xs",
            ),
          ]
            .filter((k) => k.getClientRects().length > 0)
            .map((kind) => {
              const line = kind.parentElement as HTMLElement;
              const time = kind.nextElementSibling as HTMLElement | null;
              const r = row.getBoundingClientRect();
              const range = document.createRange();
              range.selectNodeContents(kind);
              const text = range.getBoundingClientRect();
              const k = kind.getBoundingClientRect();
              const t = time?.getBoundingClientRect();
              const said = kind.innerText.trim();
              return {
                said,
                whole: (words as string[]).includes(said),
                cut: text.right > k.right + 0.5,
                lines: new Set(
                  [...range.getClientRects()]
                    .filter((c) => c.width > 0)
                    .map((c) => Math.round(c.top)),
                ).size,
                inside:
                  k.left >= r.left - 0.5 &&
                  (t ? t.right : k.right) <= r.right + 0.5,
                // The room the line has, and what the kind and time take.
                room: Math.round(line.getBoundingClientRect().width),
                need: Math.round((t ? t.right : k.right) - k.left),
              };
            }),
        ),
      KIND_WORDS,
    );
}

async function openResult(page: Page, isMobile: boolean) {
  await openScheduleTool(page, isMobile, "Generate");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const results = page.getByRole("list", { name: "Generated schedules" });
  await expect(results.getByRole("listitem").first()).toBeVisible({
    timeout: 20_000,
  });
  await results.getByRole("button", { name: /^Option 1: / }).click();
  await expect(
    page.getByRole("list", { name: "Courses and sections" }),
  ).toBeVisible();
  await page.waitForTimeout(300);
}

for (const width of [320, 360, 480])
  test(`a generated result's kinds are whole words in their rows, at the ${width}px sidebar`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop sidebar");
    await openAt(page, "/schedule?demo=1", width);
    await openResult(page, false);
    const kinds = await resultKinds(page);
    expect(kinds.length).toBeGreaterThan(0);
    const bad = kinds.filter(
      (k) => !k.whole || k.cut || k.lines !== 1 || !k.inside,
    );
    expect(bad, JSON.stringify(kinds.slice(0, 4))).toEqual([]);
  });

test("a generated result's kinds are whole words in their rows, on a phone", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's width");
  await page.goto("/schedule?demo=1");
  await openResult(page, true);
  const kinds = await resultKinds(page);
  expect(kinds.length).toBeGreaterThan(0);
  const bad = kinds.filter(
    (k) => !k.whole || k.cut || k.lines !== 1 || !k.inside,
  );
  expect(bad, JSON.stringify(kinds.slice(0, 4))).toEqual([]);
});

// A row is its own words' height (docs/RULES.md, §8): the same padding over
// its words as under them, with no slot held for a line it doesn't have.
test("course details' section rows are their words' height at the 320px sidebar", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop sidebar");
  await openAt(page, "/schedule/course/CMSC351?demo=1", 320);
  const rows = page.locator("[data-section]");
  await expect(rows.first()).toBeVisible({ timeout: 20_000 });
  const off = await rows.evaluateAll((lis) =>
    lis.flatMap((li) => {
      const r = li.getBoundingClientRect();
      let top = Number.POSITIVE_INFINITY;
      let bottom = 0;
      const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!n.textContent?.trim()) continue;
        const el = n.parentElement;
        if (!el || el.closest(".invisible, [aria-hidden=true]")) continue;
        const range = document.createRange();
        range.selectNodeContents(n);
        const b = range.getBoundingClientRect();
        if (b.height === 0) continue;
        top = Math.min(top, b.top);
        bottom = Math.max(bottom, b.bottom);
      }
      const above = Math.round(top - r.top);
      const below = Math.round(r.bottom - bottom);
      // The same padding above and below its words, give or take a line's
      // leading (a pixel or two).
      return below - above > 4
        ? [
            `${li.getAttribute("data-section")}: ${above}px above, ${below}px below`,
          ]
        : [];
    }),
  );
  expect(off).toEqual([]);
});
