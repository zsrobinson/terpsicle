import { expect, type Page, test } from "@playwright/test";
import { clearGenerateCourses } from "./generate-form";
import { OPEN_VIEW } from "./sidebar";
import { liveToasts } from "./toasts";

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
  await expect(page.getByText("From Schedule A.")).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "CMSC351: required" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "MUSC130: optional" }),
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
  await expect(page.getByText(/^\d+, compared with Schedule A$/)).toBeVisible();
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
  const toast = liveToasts(page);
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

  // The form gives way to the results.
  await expect(filters).toHaveCount(0);
  const nothing = page.getByTestId("nothing-fits");
  await expect(nothing).toContainText("No schedule fits both");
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

test("every result leads with its week, then what tells it apart, its words whole, and the whole row opens it", async ({
  page,
}) => {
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

  for (const width of [1280, 1024]) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(300);
    // Each row's words: none cut at its edge, its week's shape over the line
    // that tells it apart, the number it's ranked by after the classes that
    // moved, and no two rows alike.
    const found = await rows.evaluateAll((lis) =>
      lis.slice(0, 12).map((li) => {
        const open = li.querySelector("[data-result-open]");
        const box = (el: Element | null | undefined) =>
          el?.getBoundingClientRect() ?? null;
        const mark = li.querySelector("[data-testid=rank-marks]");
        const classes = [...li.querySelectorAll("[data-result-class]")];
        return {
          words: (li as HTMLElement).innerText.replace(/\s+\d+$/, ""),
          lead: (open as HTMLElement | null)?.innerText ?? null,
          leadBottom: box(open)?.bottom ?? null,
          factTops: [...classes, ...(mark ? [mark] : [])].map(
            (el) => box(el)?.top ?? null,
          ),
          marked: mark !== null,
          ordered: classes.every(
            (c) =>
              !mark ||
              Boolean(
                c.compareDocumentPosition(mark) &
                  Node.DOCUMENT_POSITION_FOLLOWING,
              ),
          ),
          cut: [...li.querySelectorAll("[data-phrase]")].filter(
            (phrase) =>
              phrase.getBoundingClientRect().right >
              (phrase.closest("[data-phrase-line]")?.getBoundingClientRect()
                .right ?? 0) +
                0.5,
          ).length,
        };
      }),
    );
    expect(found.length).toBeGreaterThan(2);
    for (const row of found) {
      const at = `${row.words} at ${width}px`;
      expect(row.lead, at).toMatch(/\d(:\d\d)?(am|pm)/);
      expect(row.factTops.length, at).toBeGreaterThan(0);
      for (const top of row.factTops)
        expect(top, at).toBeGreaterThanOrEqual((row.leadBottom ?? 1e9) - 1);
      expect(row.ordered, at).toBe(true);
      expect(row.cut, at).toBe(0);
    }
    // Prefer's number is on every row, or on none (said once over the list).
    expect(new Set(found.map((row) => row.marked)).size).toBe(1);
    expect(new Set(found.map((row) => row.words)).size).toBe(found.length);
  }

  // A press on its small week, away from its words, opens it too.
  await rows.nth(1).click({ position: { x: 24, y: 24 } });
  await expect(page.getByRole("heading", { name: "Option 2" })).toBeVisible();
});

test("a filter and a Required leave Filters where it is; a course added takes the list's source with it", {
  tag: "@critical",
}, async ({ page }) => {
  await page
    .getByRole("navigation", { name: "Sidebar tabs" })
    .getByRole("button", { name: "Generate" })
    .click();
  const from = page.getByText("From Schedule A.");
  await expect(from).toBeVisible({ timeout: 20_000 });
  // Below the form's first heading: a click can scroll the panel.
  const top = () =>
    page.evaluate(() => {
      const [courses, filters] = ["Courses to fit", "Filters"].map((words) =>
        [...document.querySelectorAll("aside h3")]
          .find((h) => h.textContent === words)
          ?.getBoundingClientRect(),
      );
      return courses && filters ? filters.top - courses.top : 0;
    });
  const rest = await top();
  expect(rest).toBeGreaterThan(0);
  await page
    .getByRole("combobox", { name: "No classes before: any time" })
    .click();
  await page.getByRole("option", { name: "10am" }).click();
  await expect(
    page.getByRole("combobox", { name: "No classes before: 10am" }),
  ).toBeVisible();
  expect(await top(), "after a filter").toBe(rest);
  // Every course Required, so no row is optional: what Optional means
  // stays said all the same.
  const optional = page.getByRole("combobox", { name: /: optional$/ });
  for (let left = await optional.count(); left > 0; left--) {
    await optional.first().click();
    await page.getByRole("option", { name: "Required" }).click();
    await expect(optional).toHaveCount(left - 1);
    // Its menu fades out: the next course's has a Required of its own.
    await expect(page.getByRole("option")).toHaveCount(0);
    expect(await top(), "after a Required").toBe(rest);
  }
  await expect(from).toBeVisible();
  await addCourse(page, "CMSC132");
  await expect(from).toHaveCount(0);
});

test("Courses to fit keeps its title whole and Add from… in the panel, at every width", {
  tag: "@critical",
}, async ({ page }) => {
  // With a four-year plan too, where the list came from is its longest:
  // beside the title it cut it to "Courses…" and pushed Add from… out.
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  await page.getByRole("searchbox", { name: "Search courses" }).fill("MATH240");
  await page
    .getByRole("button", { name: "Add MATH240 to Spring 2027", exact: true })
    .click();
  await page.goto("/schedule/generate");
  await expect(
    page.getByText("From Schedule A and your four-year plan."),
  ).toBeVisible({ timeout: 20_000 });
  const sidebar = page.getByRole("complementary", { name: "Sidebar" });
  const handle = page.getByRole("separator", { name: "Sidebar width" });
  for (const width of [320, 360, 480]) {
    if (width === 360) await handle.dblclick();
    else {
      await handle.focus();
      await page.keyboard.press(width === 320 ? "Home" : "End");
    }
    await expect
      .poll(async () => Math.round((await sidebar.boundingBox())?.width ?? 0))
      .toBe(width);
    const title = sidebar.getByRole("heading", { name: "Courses to fit" });
    expect(
      await title.evaluate((el) => el.scrollWidth - el.clientWidth),
      `the title at ${width}px`,
    ).toBeLessThanOrEqual(0);
    const add = await sidebar
      .getByRole("button", { name: "Add from…" })
      .boundingBox();
    const panel = await sidebar.boundingBox();
    if (!add || !panel) throw new Error("nothing to measure");
    expect(add.x + add.width, `Add from… at ${width}px`).toBeLessThanOrEqual(
      panel.x + panel.width - 8,
    );
  }
});
