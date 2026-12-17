import { expect, type Page, test } from "@playwright/test";
import { clearGenerateCourses } from "./generate-form";
import { OPEN_VIEW } from "./sidebar";

// Generate on `pnpm dev:mock?demo=1` (SPEC §3.9): start from Schedule A's
// courses, generate, re-rank with Prefer, preview a result on the calendar
// and add it as Schedule C; and when nothing fits, apply a suggested relaxation.

test.skip(({ isMobile }) => isMobile, "desktop flows");

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/schedule?demo=1");
  // The first load compiles the app and reads every department of the mock
  // term; with several workers on one dev server that can take a while.
  await expect(
    calendar(page)
      .getByRole("button", { name: /^CMSC351 0301/ })
      .first(),
  ).toBeVisible({ timeout: 20_000 });
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });
const planTabs = (page: Page) =>
  page.getByRole("navigation", { name: "Schedules" }).getByRole("listitem");
const courseField = (page: Page) =>
  page.getByRole("combobox", { name: "Add a course" });

async function addCourse(page: Page, code: string) {
  await courseField(page).fill(code);
  await expect(
    page
      .getByRole("listbox", { name: "Suggested courses" })
      .getByRole("option")
      .first(),
  ).toContainText(code);
  await courseField(page).press("Enter");
  await expect(page.getByTestId(`gen-course-${code}`)).toBeVisible();
}

test("generate from Schedule A's courses, re-rank with Prefer, and add one as Schedule C", {
  tag: "@critical",
}, async ({ page }) => {
  // `+` → Generate schedules… opens the tab with the course field focused.
  await page.getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /Generate schedules/ }).click();
  await expect(courseField(page)).toBeFocused();

  // It starts with Schedule A's courses: placed ones required, bookmarked ones
  // optional. Keep four.
  await expect(page.getByText(/^From Schedule A/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "CMSC351, required" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "MUSC130, optional" }),
  ).toBeVisible();
  for (const code of ["ECON200", "MUSC130", "PHIL140"]) {
    await page.getByRole("button", { name: `Remove ${code}` }).click();
    await expect(page.getByTestId(`gen-course-${code}`)).toHaveCount(0);
  }
  for (const code of ["CMSC351", "CMSC330", "STAT400", "ENGL393"])
    await expect(page.getByTestId(`gen-course-${code}`)).toBeVisible();
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const results = page.getByRole("list", { name: "Generated schedules" });
  await expect(results.getByRole("listitem").first()).toBeVisible();

  // Prefer sits over the results; changing it re-ranks them in place.
  const heading = page.getByRole("heading", { name: /^\d+ schedules?$/ });
  await expect(heading).toBeVisible();
  await page.getByRole("combobox", { name: "Prefer: Compact days" }).click();
  await page.getByRole("option", { name: "Later starts" }).click();
  const prefer = page.getByRole("combobox", { name: "Prefer: Later starts" });
  await expect(prefer).toBeVisible();
  await expect(page).toHaveURL(/prefer=later-starts/);
  await expect(results).toHaveAttribute("aria-busy", "false");
  await expect(
    results
      .getByTestId("rank-marks")
      .first()
      .getByText(/ avg start$/),
  ).toBeVisible();

  // Hovering Prefer opens its card: how the plans spread out on what it
  // ranks by, the top plan marked.
  await heading.hover();
  await prefer.hover();
  const card = page.getByRole("tooltip");
  await expect(card).toContainText("Average start of a class day");
  await expect(card.getByTestId("chip-spread")).toBeVisible();
  await expect(card).toContainText(/Your top schedule:.* avg start/);
  await heading.hover();
  await expect(card).toHaveCount(0);

  // Hovering a result previews it, like Search; moving away ends it.
  await results.getByTestId("generated-plan").nth(1).hover();
  await expect(page.getByText("Previewing Option 2.")).toBeVisible();
  await heading.hover();
  await expect(page.getByText("Previewing Option 2.")).toHaveCount(0);

  // So does arrowing through them.
  await results.getByRole("button", { name: /^Option 1: / }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByText("Previewing Option 2.")).toBeVisible();
  await page.keyboard.press("ArrowUp");
  await expect(page.getByText("Previewing Option 1.")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByText("Previewing Option 1.")).toHaveCount(0);

  // A result's arrow previews it and opens every course and section.
  await results.getByRole("button", { name: /^Option 1: / }).click();
  await expect(page.getByText("Previewing Option 1.")).toBeVisible();
  await expect(page.locator(OPEN_VIEW)).toContainText("Option 1");
  await expect(page.getByText("Compared with Schedule A")).toBeVisible();
  // A row per section, then the courses from Schedule A it leaves out.
  const sections = page.getByRole("list", { name: "Courses and sections" });
  await expect(sections.locator("[data-testid^=result-section-]")).toHaveCount(
    4,
  );
  await expect(sections.getByText("Left out of this schedule")).toHaveCount(3);

  // Back to the list: the preview goes away with the details. (With the
  // mouse off the list: over a result, it would preview that one. And off
  // the classes too: the calendar's middle is a previewed class, whose
  // tooltip takes the first Escape, as a tooltip should; the grid's empty
  // corner over the hours has none.)
  await calendar(page).hover({ position: { x: 4, y: 4 } });
  await page.keyboard.press("Escape");
  await expect(page.getByText("Previewing Option 1.")).toHaveCount(0);

  // The second one, added: it's the next plan, and it opens: its tab, or
  // the overflow control naming it where its tab has no room (the bar
  // brings tabs back as the room allows, review round 20).
  await results.getByRole("button", { name: /^Option 2: / }).click();
  await page.getByRole("button", { name: "Add as Schedule C" }).click();
  const open = (name: string) =>
    planTabs(page)
      .getByRole("button", { name, exact: true })
      .or(
        page
          .getByRole("navigation", { name: "Schedules" })
          .getByRole("button", {
            name: new RegExp(`^\\d+ more schedules?, ${name} open$`),
          }),
      );
  const planC = open("Schedule C");
  await expect(planC).toHaveAttribute("aria-current", "true");
  const toast = page.locator("[data-sonner-toast]");
  await expect(toast).toContainText("Added Schedule C");

  // Undo takes it away again, back to Schedule A.
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(planC).toHaveCount(0);
  await expect(open("Schedule A")).toHaveAttribute("aria-current", "true");
});

test("when nothing fits, apply a suggested relaxation", async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Sidebar tabs" })
    .getByRole("button", { name: "Generate" })
    .click();
  await clearGenerateCourses(page);
  await addCourse(page, "CMSC351");
  await addCourse(page, "CMSC330");
  const filters = page.getByRole("group", { name: "Filters" });
  await filters
    .getByRole("combobox", { name: "No classes before: any time" })
    .click();
  await page.getByRole("option", { name: "1pm" }).click();
  await page.getByRole("button", { name: "Generate schedules" }).click();

  // The form gives way to the results: a line of the courses, under Prefer.
  await expect(page.getByText("2 courses", { exact: true })).toBeVisible();
  await expect(filters).toHaveCount(0);
  const nothing = page.getByTestId("nothing-fits");
  await expect(nothing).toContainText("No schedule fits both.");
  await expect(
    nothing
      .getByRole("list", { name: "Closest schedules" })
      .getByRole("listitem"),
  ).not.toHaveCount(0);
  const relax = nothing.getByRole("button", {
    name: /^Allow classes before 1pm/,
  });
  await expect(relax).toBeVisible();
  await relax.click();

  await expect(
    page
      .getByRole("list", { name: "Generated schedules" })
      .getByRole("listitem"),
  ).not.toHaveCount(0);
  // The loosened filter is off in the form.
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  await expect(
    page
      .getByRole("group", { name: "Filters" })
      .getByRole("combobox", { name: "No classes before: any time" }),
  ).toBeVisible();
});

test("a result's lines are whole phrases, wrapping only between them, in the list and its details", async ({
  page,
}) => {
  // Review round 18: at the 359px sidebar the results' second lines were
  // cut ("1 hr 20 min gaps · Be…", "· CM…"), and at 320 the titles
  // ("5 days · 12:30pm–4:45…") and the details broke inside a phrase
  // ("5 / days on campus", "3.40 / average GPA", "meet at the same /
  // times · Show"). R-E: phrases joined by "·" wrap whole (PhraseLine).
  await page.getByRole("button", { name: "New schedule" }).click();
  await page.getByRole("menuitem", { name: /Generate schedules/ }).click();
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const results = page.getByRole("list", { name: "Generated schedules" });
  await expect(results.getByRole("listitem").first()).toBeVisible();
  await expect(results).toHaveAttribute("aria-busy", "false");
  /** What's cut in `root`: text ending in "…", or a phrase over two lines. */
  const faults = (selector: string) =>
    page.locator(selector).evaluateAll((roots) =>
      roots.flatMap((root) => [
        ...[...root.querySelectorAll<HTMLElement>("*")]
          .filter(
            (el) =>
              (el.textContent ?? "").trim() !== "" &&
              el.getBoundingClientRect().width > 0 &&
              el.scrollWidth > el.clientWidth + 1 &&
              getComputedStyle(el).textOverflow === "ellipsis",
          )
          .map((el) => `cut: ${(el.textContent ?? "").trim().slice(0, 40)}`),
        ...[...root.querySelectorAll<HTMLElement>("p, div, span")]
          .filter((el) => {
            // A line of phrases ("·") whose own words break across lines
            // between two of its words, outside a PhraseLine's phrase.
            if (el.closest("[data-phrase]")) return false;
            if (!(el.textContent ?? "").includes("·")) return false;
            const text = [...el.childNodes].filter(
              (n) =>
                n.nodeType === Node.TEXT_NODE &&
                /\S \S/.test(n.textContent ?? ""),
            );
            return text.some((n) => {
              const range = document.createRange();
              range.selectNodeContents(n);
              return range.getClientRects().length > 1;
            });
          })
          .map((el) => `broken: ${(el.textContent ?? "").trim().slice(0, 40)}`),
      ]),
    );
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    expect(
      await faults('[data-testid="generated-plan"]'),
      `the list at ${width}px`,
    ).toEqual([]);
  }
  await results.getByRole("button", { name: /^Option 2: / }).click();
  await expect(page.getByRole("heading", { name: "Option 2" })).toBeVisible();
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    expect(
      await faults('[data-testid^="result-section-"], h2 + p, h2 ~ p'),
      `the details at ${width}px`,
    ).toEqual([]);
  }
});

test("every result lays out the same parts on the same lines, and its tooltips sit by what they explain", async ({
  page,
}) => {
  // Review round 19: row 1 put "Best match" beside the gaps with "N ways"
  // alone under it, where the rows after it put what sets them apart and
  // their ways together on the third line. "N ways"'s tooltip, 26 section
  // numbers in a 177×156px box, lay over its own row's title, and the
  // chevron's sat 23px off it, beside the whole row, over the next title.
  await page
    .getByRole("navigation", { name: "Sidebar tabs" })
    .getByRole("button", { name: "Generate" })
    .click();
  await clearGenerateCourses(page);
  await addCourse(page, "ENGL101");
  await addCourse(page, "CMSC351");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const results = page.getByRole("list", { name: "Generated schedules" });
  await expect(results.getByRole("listitem").first()).toBeVisible();
  await expect(results).toHaveAttribute("aria-busy", "false");
  const rows = results.getByTestId("generated-plan");
  await expect(rows.getByText(/^\d+ ways$/).first()).toBeVisible();

  /** Each row's ranking mark, what sets it apart and its ways, by top. */
  const lines = () =>
    rows.evaluateAll((lis) =>
      lis.slice(0, 8).map((li) => {
        const phrases = [...li.querySelectorAll("[data-phrase]")];
        const top = (el: Element | undefined) =>
          el ? Math.round(el.getBoundingClientRect().top) : null;
        const why = phrases.find((p) =>
          p.querySelector("[data-testid=rank-marks]"),
        );
        const ways = phrases.findIndex((p) =>
          /\d+ ways$/.test(p.textContent ?? ""),
        );
        const apart = ways >= 0 ? phrases[ways - 1] : phrases.at(-1);
        return {
          row: (li.textContent ?? "").slice(0, 40),
          why: top(why),
          apart: top(apart),
          ways: ways >= 0 ? top(phrases[ways]) : null,
        };
      }),
    );
  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    const found = await lines();
    expect(found.length).toBeGreaterThan(2);
    for (const f of found) {
      const where = `${f.row} at ${width}px`;
      expect(f.why, where).not.toBeNull();
      // What sets it apart ("Best match" on the first) under the mark.
      expect(f.apart ?? 0, where).toBeGreaterThan(f.why ?? 0);
      // Its ways beside it, on that line.
      if (f.ways !== null) expect(f.ways, where).toBe(f.apart);
    }
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.waitForTimeout(300);
  const tip = page.getByRole("tooltip");
  /**
   * The open tooltip's gap from `trigger` on the side it's on, and the
   * words of the row it's in (its title and lines, not the trigger) it
   * lies over.
   */
  const placed = async (trigger: ReturnType<Page["locator"]>) => {
    const box = await tip.boundingBox();
    if (!box) throw new Error("no tooltip");
    return trigger.evaluate(
      (el, t) => {
        const r = el.getBoundingClientRect();
        const gap = Math.max(
          t.y - r.bottom,
          r.top - (t.y + t.height),
          t.x - r.right,
          r.left - (t.x + t.width),
        );
        const row = el.closest("li");
        const covered = [
          ...(row?.querySelectorAll("[data-phrase]") ?? []),
        ].filter((p) => {
          if (p.contains(el)) return false;
          const b = p.getBoundingClientRect();
          const x = Math.min(b.right, t.x + t.width) - Math.max(b.left, t.x);
          const y = Math.min(b.bottom, t.y + t.height) - Math.max(b.top, t.y);
          return x > 0.5 && y > 0.5;
        });
        return {
          gap: Math.round(gap),
          covered: covered.map((p) => (p.textContent ?? "").trim()),
        };
      },
      { x: box.x, y: box.y, width: box.width, height: box.height },
    );
  };
  const second = rows.nth(1);

  // "N ways": one short line saying what the ways are, under or beside its
  // words, 6px off, clear of its row's own words.
  const ways = second.getByText(/^\d+ ways$/);
  await page.mouse.move(1270, 890);
  await ways.hover();
  await expect(tip).toBeVisible();
  await page.waitForTimeout(200);
  await expect(tip).not.toHaveText(/\d{4}, \d{4}/);
  expect((await tip.boundingBox())?.height ?? 0).toBeLessThan(32);
  expect(await placed(ways)).toEqual({ gap: 6, covered: [] });

  // The chevron's: by the chevron, 6px off, clear of its row's words.
  const chevron = second.getByRole("button", { name: /^Option 2: / });
  await page.mouse.move(1270, 890);
  await expect(tip).toHaveCount(0);
  await chevron.hover();
  await expect(tip).toBeVisible();
  await page.waitForTimeout(200);
  expect(await placed(chevron)).toEqual({ gap: 6, covered: [] });

  // The whole row still opens its details.
  await second
    .getByText(/^\d+ days$/)
    .first()
    .click();
  await expect(page.getByRole("heading", { name: "Option 2" })).toBeVisible();
});
