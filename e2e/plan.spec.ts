import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";
import { scan } from "./axe";
import { lowerPlanDrawer, showPlanBoard } from "./plan-drawer";

// Terpsicle Plan (docs/V3.md §2.13) on `pnpm dev:mock`: the first visit,
// adding a course and a placeholder from Search, moving a block with the
// keyboard through its menu, and undo, on desktop and a phone. Local first:
// nothing here signs in.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  // In Fall 2026: a plan from Fall 2025 has done, in-progress and planned semesters.
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

/** Axe in both themes, with the shared rules (./axe). */
async function axe(page: Page, what: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await scan(page, `${what} (${colorScheme})`);
  }
  await page.emulateMedia({ colorScheme: "light" });
}

/** Whether `what` shows above a phone's drawer (the whole page on a desktop). */
async function aboveDrawer(page: Page, what: ReturnType<Page["getByText"]>) {
  const drawer = await page.locator("[data-workbench-drawer]").boundingBox();
  const box = await what.boundingBox();
  if (!box) return false;
  return !drawer || box.y + box.height <= drawer.y;
}

/**
 * A semester's card. A phone stacks every semester on the page
 * (docs/design/hybrid.md §2): it's brought into view, as a person scrolls.
 */
async function semester(page: Page, isMobile: boolean, name: string) {
  const region = page.getByRole("region", { name, exact: true });
  // To the top of the board, as a person scrolls a semester up to use it:
  // low on the screen, its Add would sit under the drawer's resting strip.
  if (isMobile)
    await region.evaluate((el) => el.scrollIntoView({ block: "start" }));
  return region;
}

test("starts a plan, adds a course and a placeholder, moves with the keyboard, and undoes", async ({
  page,
  isMobile,
}) => {
  await page.goto("/plan");
  await expect(
    page.getByRole("heading", { name: "Start your four-year plan" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Import your transcript" }),
  ).toBeVisible();
  await axe(page, "first visit");

  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Empty semesters", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(page.getByRole("button", { name: /^My plan/ })).toBeVisible();

  // A course, from the semester's own "Add a course".
  const spring = await semester(page, isMobile, "Spring 2027");
  await spring
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  const search = page.getByRole("searchbox", { name: "Search courses" });
  await expect(search).toBeFocused();
  await search.fill("CMSC351");
  await page
    .getByRole("button", { name: "Add CMSC351 to Spring 2027", exact: true })
    .click();
  await expect(spring.getByText("CMSC351")).toBeVisible();
  await expect(spring.getByText("Algorithms")).toBeVisible();
  // On a phone the drawer comes down to half, so the semester shows the
  // course above it (QA P1), and Search stays open for the next one.
  if (isMobile) {
    await expect(page.locator("[data-workbench-drawer]")).toHaveAttribute(
      "data-snap",
      "half",
    );
    await expect
      .poll(() => aboveDrawer(page, spring.getByText("CMSC351")))
      .toBe(true);
  }
  // Already there: "Added", not a second Add.
  await expect(
    page.getByRole("button", {
      name: "Add CMSC351 to Spring 2027",
      exact: true,
    }),
  ).toHaveCount(0);
  await expect(page.getByTestId("plan-search-added")).toBeVisible();

  // Titles by the start of their words, as in Schedule's Search (owner,
  // 2026-09-28: "intro psych" found nothing here).
  await search.fill("intro psych");
  await expect(
    page.getByRole("button", {
      name: "Add PSYC100 to Spring 2027",
      exact: true,
    }),
  ).toBeVisible();
  // A GenEd typed with a space is the Gen-eds chip, which offers its
  // placeholder; Backspace takes it off.
  await search.fill("");
  await search.pressSequentially("dshs ");
  await expect(search).toHaveValue("");
  await expect(
    page.getByRole("button", { name: "Gen-eds: DSHS" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: "Add Any DSHS course to Spring 2027",
    }),
  ).toBeVisible();
  await search.press("Backspace");
  await expect(page.getByRole("button", { name: "Gen-eds" })).toBeVisible();

  // A placeholder: typing a pattern offers one first.
  await search.fill("cmsc4xx");
  await page
    .getByRole("button", { name: "Add CMSC4XX to Spring 2027", exact: true })
    .click();
  await expect(spring.getByText("Any CMSC 400-level")).toBeVisible();
  // The credits' one home: the summary line over the semesters, not the bar.
  await expect(page.getByTestId("plan-credits")).toHaveText("6 of 120");
  await expect(page.getByRole("banner").getByText(/of 120/)).toHaveCount(0);

  // Move CMSC351 with the keyboard alone: its menu, Move to…, Fall 2027.
  await spring.getByRole("button", { name: "CMSC351 options" }).focus();
  await page.keyboard.press("Enter");
  const moveTo = page.getByRole("menuitem", { name: "Move to…" });
  await expect(moveTo).toBeVisible();
  await moveTo.focus();
  await page.keyboard.press("ArrowRight");
  const fall2027 = page.getByRole("menuitem", { name: /^Fall 2027/ });
  await expect(fall2027).toBeVisible();
  await fall2027.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Moved CMSC351 to Fall 2027")).toBeVisible();

  if (isMobile) await lowerPlanDrawer(page);
  const fall = await semester(page, isMobile, "Fall 2027");
  await expect(fall.getByText("CMSC351")).toBeVisible();

  // Undo with the keyboard: it goes back where it was.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.getByText("Undone")).toBeVisible();
  await expect(fall.getByText("CMSC351")).toHaveCount(0);
  const back = await semester(page, isMobile, "Spring 2027");
  await expect(back.getByText("CMSC351")).toBeVisible();
  await axe(page, "a plan");

  // Saved in this browser.
  await page.reload();
  // The reload keeps Search; a phone's drawer rests at peek, over nothing.
  if (isMobile) await showPlanBoard(page);
  const again = await semester(page, isMobile, "Spring 2027");
  await expect(again.getByText("CMSC351")).toBeVisible();
  await expect(again.getByText("Any CMSC 400-level")).toBeVisible();

  // Enter adds the top result, like its Add button.
  await again
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  await expect(search).toBeFocused();
  await search.fill("CMSC330");
  await expect(
    page.getByRole("button", {
      name: "Add CMSC330 to Spring 2027",
      exact: true,
    }),
  ).toBeVisible();
  await search.press("Enter");
  await expect(again.getByText("CMSC330")).toBeVisible();
  await expect(page.getByTestId("plan-search-added")).toBeVisible();
});

test("the plan's summary fits beside a tablet's sidebar, every figure whole", async ({
  page,
  isMobile,
}) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  test.skip(isMobile, "a tablet's width, beside the sidebar");
  // Review round 14: at 768 the sidebar is held at 320px, leaving the board
  // 386px, and the summary's one row (GPA, Credits, GenEds at fixed widths)
  // ran past the window, cutting "11 of 11 planned" at 768.
  for (const width of [768, 900, 1023, 1280]) {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto("/plan");
    const summary = page.getByRole("region", { name: "Plan summary" });
    const start = page.getByRole("button", {
      name: "Start from a sample",
      exact: true,
    });
    // A first visit starts the sample; the next ones open it.
    await expect(start.or(summary)).toBeVisible({ timeout: 20_000 });
    if (await start.isVisible()) {
      await pageHydrated(page);
      await start.click();
      // A full major's, so every figure has its widest words.
      await page
        .getByRole("button", { name: "Computer Science", exact: true })
        .click();
      await page.getByRole("button", { name: "Use this sample" }).click();
    }
    await expect(summary.getByTestId("plan-credits")).toHaveText(/\d/, {
      timeout: 20_000,
    });
    const past = await summary.evaluate((section) => {
      const board = section.parentElement?.getBoundingClientRect();
      const right = Math.min(board?.right ?? innerWidth, innerWidth);
      return [...section.querySelectorAll("dt, dd, li")]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > right + 0.5;
        })
        .map(
          (el) =>
            `${el.textContent?.trim().slice(0, 20)} to ${Math.round(el.getBoundingClientRect().right)} of ${Math.round(right)}`,
        );
    });
    expect(past, `${width}px`).toEqual([]);
  }
});

test("a course already in the plan moves, and Share names the plan", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the desktop bar and sidebar");
  // Review round 19: CMSC132, planned in Spring 2027, offered "+ Add to
  // Fall 2026" as if it were new, and a link "Add to Spring 2027", where it
  // already was; and Share's tooltip here said "this schedule".
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start from a sample", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Empty semesters", exact: true })
    .click();
  await page.getByRole("button", { name: "Use this sample" }).click();
  await expect(page.getByRole("button", { name: /^My plan/ })).toBeVisible();

  const share = page.getByRole("button", { name: "Share", exact: true });
  await share.hover();
  await expect(page.getByRole("tooltip")).toHaveText(
    "Share a link to this four-year plan",
  );

  // What it needs, in Fall 2026: only Spring 2027 comes after them.
  const search = page.getByRole("searchbox", { name: "Search courses" });
  const fall = await semester(page, isMobile, "Fall 2026");
  await fall.getByRole("button", { name: "Add a course to Fall 2026" }).click();
  for (const code of ["CMSC131", "MATH140"]) {
    await search.fill(code);
    await page
      .getByRole("button", { name: `Add ${code} to Fall 2026`, exact: true })
      .click();
    await expect(fall.getByText(code)).toBeVisible();
  }
  const spring = await semester(page, isMobile, "Spring 2027");
  await spring
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  await search.fill("CMSC132");
  await page
    .getByRole("button", { name: "Add CMSC132 to Spring 2027", exact: true })
    .click();
  await expect(spring.getByText("CMSC132")).toBeVisible();

  // Its details, planning Fall 2026, the semester in progress: Fall 2026
  // is before what it needs, so the panel doesn't lead with a move there
  // (review round 20: "Move to Fall 2026" over the line warning that Fall
  // 2026 is before CMSC131 or CMSC133, and MATH140). It says why it stays.
  await page.goto("/plan/course/CMSC132");
  await expect(
    page.getByText(
      "Fall 2026 is before CMSC131 or CMSC133, and MATH140 in your plan, so CMSC132 stays in Spring 2027.",
    ),
  ).toBeVisible();
  await expect(
    page.getByRole("button", {
      name: /^(Add to|Move to|Take again in) /,
    }),
  ).toHaveCount(0);

  // A course whose move is fine: it leads with it, and it moves.
  await page.goto("/plan");
  const spring2 = await semester(page, isMobile, "Spring 2027");
  await spring2
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  await search.fill("ENGL101");
  await page
    .getByRole("button", { name: "Add ENGL101 to Spring 2027", exact: true })
    .click();
  await expect(spring2.getByText("ENGL101")).toBeVisible();
  await page.goto("/plan/course/ENGL101");
  const move = page.getByRole("button", { name: "Move to Fall 2026" });
  await expect(move).toBeVisible();
  await expect(page.getByRole("button", { name: /^Add to / })).toHaveCount(0);
  await expect(page.getByText("Fall 2026 is before")).toHaveCount(0);
  await move.click();
  await expect(page.getByText("Moved ENGL101 to Fall 2026")).toBeVisible();
  await expect(fall.getByText("ENGL101")).toBeVisible();
  await expect(spring2.getByText("ENGL101")).toHaveCount(0);
  // In the semester you're planning now: nothing more to do there.
  await expect(move).toHaveCount(0);
});
