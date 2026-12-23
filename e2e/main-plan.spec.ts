import { expect, type Page, test } from "@playwright/test";
import { liveToasts } from "./toasts";

// Main plans and term tags (docs/V2.md §5.5) on `pnpm dev:mock`: the main
// plan's tab carries the red square, a draft's Courses panel says which plan
// counts and makes it main with Undo, deleting the main schedule passes main to
// the next tab, and Generate fills its list from the four-year plan's
// semester. Nothing signs in.

test.skip(({ isMobile }) => isMobile, "desktop flows");

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // In Fall 2026, so Spring 2027 (the mock catalog's term) is Next.
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

const tabs = (page: Page) =>
  page.getByRole("navigation", { name: "Schedules" });
const toast = liveToasts;

test("the main schedule is marked, a draft says so, and Make main schedule has Undo", async ({
  page,
}) => {
  await page.goto("/schedule/courses?demo=1");
  // Schedule's term is the one you're planning: Next.
  await expect(page.getByRole("button", { name: "Spring 2027" })).toContainText(
    "Next",
  );
  const planA = tabs(page).getByRole("button", {
    name: "Schedule A",
    exact: true,
  });
  await expect(planA).toHaveAccessibleDescription("Your main schedule");
  await expect(
    page.getByRole("heading", { name: "Schedule A Main schedule" }),
  ).toBeVisible();

  await tabs(page)
    .getByRole("button", { name: "Schedule B", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Schedule B Draft" }),
  ).toBeVisible();
  const line = page.getByTestId("draft-line");
  await expect(line).toContainText(
    "Your main schedule for Spring 2027 is Schedule A.",
  );
  await line.getByRole("button", { name: "Make main schedule" }).click();
  await expect(toast(page)).toContainText(
    "Schedule B is your main schedule for Spring 2027",
  );
  await expect(
    page.getByRole("heading", { name: "Schedule B Main schedule" }),
  ).toBeVisible();
  await expect(
    tabs(page).getByRole("button", { name: "Schedule B", exact: true }),
  ).toHaveAccessibleDescription("Your main schedule");

  await toast(page).getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByRole("heading", { name: "Schedule B Draft" }),
  ).toBeVisible();

  // Deleting the main schedule hands main to the next tab.
  await planA.click();
  await page.getByRole("button", { name: "Schedule A options" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("menuitem", { name: "Delete Schedule A?" }).click();
  await expect(toast(page)).toContainText("Deleted Schedule A");
  await expect(toast(page)).toContainText(
    "Schedule B is your main schedule for Spring 2027 now.",
  );
  // One plan left: nothing to mark.
  await expect(page.getByRole("heading", { name: "Schedule B" })).toBeVisible();
  // On screen, that is: a panel you've left stays in the page as it was,
  // hidden and inert.
  await expect(
    page.getByTestId("draft-line").filter({ visible: true }),
  ).toHaveCount(0);
});

test("Generate starts from the four-year plan's semester and generates", async ({
  page,
}) => {
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  const spring = page.getByRole("region", { name: "Spring 2027", exact: true });
  // Plan tags its semesters the same way.
  await expect(spring.getByText("Next", { exact: true })).toBeVisible();
  for (const [query, name, row] of [
    ["CMSC351", "Add CMSC351 to Spring 2027", "CMSC351"],
    ["cmsc4xx", "Add CMSC4XX to Spring 2027", "Any CMSC 400-level"],
  ] as const) {
    await spring
      .getByRole("button", { name: "Add a course to Spring 2027" })
      .click();
    await page.getByRole("searchbox", { name: "Search courses" }).fill(query);
    await page.getByRole("button", { name, exact: true }).click();
    await expect(spring.getByText(row)).toBeVisible();
  }

  await page.goto("/schedule/generate?term=202701");
  // An empty schedule's list starts as the semester's courses (#416), so
  // "Add from…" has nothing of the four-year plan's left to offer.
  const list = page.getByRole("list", { name: "Courses" });
  await expect(list.getByText("CMSC351", { exact: true })).toBeVisible();
  await expect(list.getByText("Any CMSC 400-level")).toBeVisible();
  await expect(page.getByText("from your four-year plan")).toBeVisible();
  await page.getByRole("button", { name: /^Add from/ }).click();
  // Open first: "no such item" is also true of a menu on its way, and an
  // Escape then leaves it open over Generate.
  const menu = page.getByRole("menu");
  await expect(menu.getByRole("menuitem").first()).toBeVisible();
  await expect(
    menu.getByRole("menuitem", { name: /Four-year plan/ }),
  ).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.getByRole("button", { name: "Generate schedules" }).click();
  await expect(
    page.getByRole("list", { name: "Generated schedules" }),
  ).toContainText(/with CMSC4\d\d/);
});

// Review round 15: "Make Engineering heavy option (copy) main" wrapped to
// two lines, 42px, at the 320px sidebar. Control labels never wrap: the
// button says "Make main schedule", one line, on Courses and Register,
// at 768 and 1280 with the sidebar at its narrowest.
for (const width of [768, 1280])
  test(`a draft's Make main schedule is one line at the 320px sidebar, at ${width}px`, async ({
    page,
  }) => {
    // Schedule B opened where its tab shows, then the window at its width.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/courses?demo=1");
    const planB = tabs(page).getByRole("button", {
      name: "Schedule B",
      exact: true,
    });
    await expect(planB).toBeVisible({ timeout: 20_000 });
    await planB.click();
    await expect(
      page.getByRole("heading", { name: "Schedule B Draft" }),
    ).toBeVisible();
    await page.setViewportSize({ width, height: 900 });
    // At 768 the sidebar is 320px and fixed; at 1280 it's dragged there.
    const handle = page.getByRole("separator", { name: "Sidebar width" });
    if (width >= 1024) {
      await handle.focus();
      await page.keyboard.press("Home");
    }
    await page.mouse.move(width - 40, 880);
    for (const view of ["courses", "register"]) {
      if (view === "register")
        await page
          .getByRole("navigation", { name: "Sidebar tabs" })
          .getByRole("button", { name: "Register" })
          .click();
      // The tab on screen's: Courses stays mounted under Register.
      const line = page.getByTestId("draft-line").filter({ visible: true });
      const button = line.getByRole("button", { name: "Make main schedule" });
      await expect(button).toBeVisible();
      // Every control in the row: one line of words, never wrapped.
      const controls = await line.evaluate((el) =>
        [...el.querySelectorAll("button, a")].map((c) => {
          const range = document.createRange();
          range.selectNodeContents(c);
          const tops = new Set(
            [...range.getClientRects()]
              .filter((r) => r.width > 0)
              .map((r) => Math.round(r.top)),
          );
          return {
            words: (c as HTMLElement).innerText,
            lines: tops.size,
          };
        }),
      );
      // Settled: the sidebar slides to its new width as the window changes
      // (styles.css, `[data-slide-panel]`); measured mid-slide it read 321.
      await expect
        .poll(
          async () =>
            Math.round(
              (
                await page
                  .getByRole("complementary", { name: "Sidebar" })
                  .boundingBox()
              )?.width ?? 0,
            ),
          { message: view },
        )
        .toBe(320);
      const make = controls.find((c) => c.words === "Make main schedule");
      expect(make, JSON.stringify(controls)).toBeDefined();
      expect(make?.lines, `${view}: ${JSON.stringify(make)}`).toBe(1);
      for (const c of controls)
        expect(c.lines, `${view}: ${JSON.stringify(c)}`).toBe(1);
    }
  });
