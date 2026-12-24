import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";
import { scan } from "./axe";
import { lowerPlanDrawer, showPlanBoard } from "./plan-drawer";
import { liveToasts } from "./toasts";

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
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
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
  const added = page.getByTestId("plan-search-added");
  await expect(added).toBeVisible();
  // Its words end where the panel's content does (the field over it), clear
  // of the course's title.
  const edges = await added.evaluate((el) => {
    const row = el.closest("[data-glide-item]");
    const field = document.querySelector(
      "[data-panel-header=search] [data-slot=search-field]",
    );
    const title = row?.querySelector("[data-result-title]");
    return {
      past:
        el.getBoundingClientRect().right -
        (field?.getBoundingClientRect().right ?? 0),
      gap:
        el.getBoundingClientRect().left -
        (title?.getBoundingClientRect().right ?? Number.POSITIVE_INFINITY),
    };
  });
  expect(Math.abs(edges.past)).toBeLessThanOrEqual(1);
  expect(edges.gap).toBeGreaterThanOrEqual(8);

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
  // The running total is beside the semester Search adds to, not in the bar.
  await expect(
    page.getByText("6 of 120 credits").filter({ visible: true }),
  ).toBeVisible();
  await expect(page.getByRole("banner").getByText(/of 120/)).toHaveCount(0);

  if (isMobile) {
    // A phone's row has no ⋯: a tap opens the course, which moves it.
    await spring.getByText("CMSC351").click();
    await page
      .getByRole("button", { name: "Spring 2027. Move CMSC351" })
      .click();
    await page.getByRole("menuitemradio", { name: "Fall 2027" }).click();
  } else {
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
  }
  await expect(
    liveToasts(page).getByText("Moved CMSC351 to Fall 2027"),
  ).toBeVisible();

  if (isMobile) await lowerPlanDrawer(page);
  const fall = await semester(page, isMobile, "Fall 2027");
  await expect(fall.getByText("CMSC351")).toBeVisible();

  // Undo with the keyboard: it goes back where it was.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(liveToasts(page).getByText("Undone")).toBeVisible();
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

test("in Search, Enter takes the row the pointer or the arrow keys are on, the one with the fill", {
  tag: "@critical",
}, async ({ page, isMobile }) => {
  test.skip(isMobile, "a pointer and a keyboard");
  await page.goto("/plan");
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Add a course to Spring 2027" })
    .click();
  const search = page.getByRole("searchbox", { name: "Search courses" });
  const rows = page
    .getByRole("list", { name: "Courses" })
    .getByRole("listitem");
  /** The row the hover fill lies on, by its place in the list. */
  const filled = () =>
    rows.evaluateAll((all) => {
      const list = all[0]?.closest("ul");
      const at = list?.parentElement?.querySelector("[data-glide-fill]");
      if (!at || Number(getComputedStyle(at).opacity) === 0) return -1;
      const { top, height } = at.getBoundingClientRect();
      const middle = top + height / 2;
      return all.findIndex((row) => {
        const box = row.getBoundingClientRect();
        return middle > box.top && middle < box.bottom;
      });
    });
  const codeOf = async (index: number) =>
    (await rows.nth(index).locator(".ident").first().innerText()).trim();
  const inSpring = (code: string) =>
    page
      .getByRole("region", { name: "Spring 2027", exact: true })
      .getByText(code, { exact: true });

  await search.fill("cmsc3");
  await expect(rows.nth(3)).toBeVisible();
  // When each runs, in words: its strip of cells needed a key.
  await expect(rows.first()).toContainText(/3 cr.*Fall and spring/);
  await expect(rows.getByRole("img")).toHaveCount(0);
  const third = await codeOf(2);
  await rows.nth(2).hover({ position: { x: 60, y: 12 } });
  await expect.poll(filled).toBe(2);
  await search.press("Enter");
  await expect(inSpring(third)).toBeVisible();

  // The arrow keys move on from there, and a nudge of the pointer takes the
  // row back: one fill, always on the row Enter takes.
  await search.press("ArrowDown");
  await expect.poll(filled).toBe(3);
  const box = await rows.nth(1).boundingBox();
  if (!box) throw new Error("no second row");
  await page.mouse.move(box.x + 60, box.y + 12);
  await page.mouse.move(box.x + 64, box.y + 14);
  await expect.poll(filled).toBe(1);
  const second = await codeOf(1);
  await search.press("Enter");
  await expect(inSpring(second)).toBeVisible();
});

test("the plan's summary fits a tablet's sidebar, every figure whole", async ({
  page,
  isMobile,
}) => {
  // Pages loaded in a loop: three times the one journey's budget
  // (scripts/e2e-budgets.ts).
  test.slow();
  test.skip(isMobile, "a tablet's width, in the sidebar");
  for (const width of [768, 900, 1023, 1280]) {
    await page.setViewportSize({ width, height: 1024 });
    await page.goto("/plan");
    const summary = page.getByRole("region", { name: "Plan summary" });
    const start = page.getByRole("button", {
      name: "Start your plan",
      exact: true,
    });
    // A first visit opens the demo plan; the next ones open it.
    await expect(start.or(summary)).toBeVisible({ timeout: 20_000 });
    if (await start.isVisible()) {
      await pageHydrated(page);
      await page.goto("/plan?demo=1");
    }
    await expect(summary.getByTestId("plan-credits")).toHaveText(/\d/, {
      timeout: 20_000,
    });
    const past = await summary.evaluate((section) => {
      const panel = section.parentElement?.getBoundingClientRect();
      const right = Math.min(panel?.right ?? innerWidth, innerWidth);
      return [...section.querySelectorAll("[data-figure]")]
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
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  await expect(page.getByRole("button", { name: /^My plan/ })).toBeVisible();

  const share = page.getByRole("button", { name: "Share", exact: true });
  await share.hover();
  await expect(page.getByRole("tooltip")).toHaveText(
    "Share a link to this four-year plan",
  );

  const search = page.getByRole("searchbox", { name: "Search courses" });
  const fall = await semester(page, isMobile, "Fall 2026");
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
  // "In your plan" names its semester, and picking another moves it. Adding
  // it again isn't offered.
  await expect(page.getByRole("button", { name: /^Add to / })).toHaveCount(0);
  await page.getByRole("button", { name: "Spring 2027. Move ENGL101" }).click();
  await page.getByRole("menuitemradio", { name: /^Fall 2026/ }).click();
  await expect(page.getByText("Moved ENGL101 to Fall 2026")).toBeVisible();
  await expect(fall.getByText("ENGL101")).toBeVisible();
  await expect(spring2.getByText("ENGL101")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Fall 2026. Move ENGL101" }),
  ).toBeVisible();
});

test("Problems says nothing it would take back while the plan's courses load", async ({
  page,
  isMobile,
}) => {
  await page.goto("/plan?demo=1");
  await expect(page.getByText("14 credits").first()).toBeVisible({
    timeout: 20_000,
  });
  // The sample plan has no problems: a 400-level course this early is one.
  await page.goto("/plan/course/CMSC421");
  if (isMobile)
    await page.getByRole("button", { name: /Raise the panel$/ }).click();
  await page
    .getByRole("button", { name: /^Add to / })
    .first()
    .click();
  await expect(page.getByText(/^Added CMSC421 to /)).toBeVisible();
  // What the page says, frame by frame, on a full load.
  await page.addInitScript(() => {
    const said = new Set<string>();
    Object.assign(window, { said });
    const look = () => {
      // The whole page: the bar counts problems too.
      const words = document.body?.innerText ?? "";
      if (/No problems/.test(words)) said.add("No problems");
      const light = /\w+ \d{4} has \d+ credits?/.exec(words);
      if (light) said.add(light[0]);
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto("/plan");
  await expect(page.getByTestId("problem-prereq-order").first()).toBeAttached({
    timeout: 20_000,
  });
  expect(
    await page.evaluate(() => [
      ...(window as unknown as { said: Set<string> }).said,
    ]),
  ).toEqual([]);
});

test("on a short phone, a course's semester and grade show at half, before Remove", {
  tag: "@phone",
}, async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone's drawer");
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto("/plan?demo=1");
  await expect(page.getByText("14 credits").first()).toBeVisible({
    timeout: 20_000,
  });
  await page.goto("/plan/course/CMSC330");
  const drawer = page.locator("[data-workbench-drawer]");
  const grabber = drawer.getByRole("button", { name: /the panel$/ });
  await expect(async () => {
    if ((await drawer.getAttribute("data-snap")) !== "half")
      await grabber.click();
    await expect(drawer).toHaveAttribute("data-snap", "half", {
      timeout: 1000,
    });
  }).toPass();
  // The drill-in's own scroll area (the course's details have one inside).
  const body = drawer
    .locator('section[aria-label="About CMSC330"] [data-panel-body]')
    .first();
  const semester = drawer.getByRole("button", { name: /\. Move CMSC330$/ });
  const grade = drawer.getByText("No grade");
  const remove = drawer.getByRole("button", { name: "Remove from plan" });
  await expect(semester).toBeVisible();
  const box = async (l: typeof body) => {
    const b = await l.boundingBox();
    if (!b) throw new Error("not laid out");
    return b;
  };
  const shown = await box(body);
  for (const control of [semester, grade]) {
    const b = await box(control);
    // Whole, inside what the drawer shows.
    expect(b.y).toBeGreaterThanOrEqual(shown.y);
    expect(b.y + b.height).toBeLessThanOrEqual(shown.y + shown.height + 0.5);
  }
  // Remove comes after them, with the details.
  expect((await box(remove)).y).toBeGreaterThan(
    (await box(semester)).y + (await box(semester)).height,
  );
});
