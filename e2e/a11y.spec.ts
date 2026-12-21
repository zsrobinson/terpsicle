import { expect, type Page, test } from "@playwright/test";
import { scan } from "./axe";
import { clearGenerateCourses } from "./generate-form";
import {
  demoPlanOnScreen,
  ghostsDrawn,
  openClassBlock,
} from "./schedule-calendar";
import { OPEN_VIEW, openScheduleTool } from "./sidebar";

// WCAG 2.2 AA with axe on `pnpm dev:mock?demo=1`: every tab and drill-in, in
// both themes, on desktop and (the `mobile` project) a phone with the
// sidebar in its drawer. Nothing is disabled; the one exclusion (the route
// map's canvas) is in ./axe.ts.

// Axe takes a second or two per scan, and each test scans several states.
test.describe.configure({ timeout: 120_000 });

let errors: string[] = [];

async function open(page: Page, path = "/schedule?demo=1") {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(path);
  // The first load compiles the app on the dev server.
  await expect(page.locator('[data-slot="app-bar"]')).toBeVisible({
    timeout: 20_000,
  });
  if (path.includes("demo")) {
    await demoPlanOnScreen(page);
  }
}

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const calendar = (page: Page) =>
  page.getByRole("region", { name: "Week calendar" });

const TABS = ["Courses", "Search", "Generate", "Problems", "Register"] as const;

async function openTab(page: Page, isMobile: boolean, label: string) {
  await openScheduleTool(page, isMobile, label);
  // Every panel has a heading; Courses is headed by the plan's name.
  await expect(
    page
      .getByRole("heading", {
        name: label === "Courses" ? "Schedule A" : label,
      })
      .first(),
  ).toBeVisible();
  // On a phone, raise a resting drawer so the whole panel is on screen.
  const drawer = page.locator("[data-workbench-drawer]");
  if (isMobile && (await drawer.getAttribute("data-snap")) === "peek") {
    await page.getByRole("button", { name: "Raise the panel" }).tap();
    await expect(drawer).toHaveAttribute("data-snap", "half");
  }
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("first visit", async ({ page }) => {
      await open(page, "/schedule");
      await expect(page.getByTestId("first-visit")).toBeVisible();
      await scan(page, `first visit (${scheme})`);
    });

    test("pages outside the scheduler", async ({ page }) => {
      // Pages loaded in a loop: three times the one journey's budget
      // (scripts/e2e-budgets.ts).
      test.slow();
      for (const path of [
        "/",
        "/privacy",
        "/terms",
        "/reviews",
        "/home",
        "/schedule/nowhere",
        "/settings",
        "/settings/travel-times",
      ]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        if (path === "/settings/travel-times")
          // Its form, once this browser's settings are loaded.
          await expect(page.getByText("Your pace")).toBeVisible();
        if (path === "/")
          // Hydrated: the scan sees the page as a visitor does, with the
          // account's state settled in the hero.
          await expect(page.locator('[data-marketing="ready"]')).toBeAttached({
            timeout: 20_000,
          });
        await scan(page, `${path} (${scheme})`);
      }
    });

    test("every tab", async ({ page, isMobile }) => {
      await open(page);
      for (const label of TABS) {
        await openTab(page, isMobile, label);
        await scan(page, `${label} tab (${scheme})`);
        if (label === "Courses") {
          await page.getByRole("button", { name: "Add a block" }).click();
          await expect(
            page.getByRole("form", { name: "Add block" }),
          ).toBeVisible();
          await scan(page, `block form (${scheme})`);
          // Back to the tools: on a phone an open view has the strip's place.
          await page.getByRole("button", { name: "Back to Courses" }).click();
          await expect(
            page.getByRole("form", { name: "Add block" }),
          ).toHaveCount(0);
        }
      }
    });

    // In the phone gate (light only, to keep it quick): a course opened
    // from Search once left a section row half under the sticky band, when
    // the drawer moved under a still pointer and previewed a ghost.
    test("search results and course details", {
      tag: scheme === "light" ? ["@phone"] : [],
    }, async ({ page, isMobile }) => {
      await open(page);
      await openTab(page, isMobile, "Search");
      const box = page.getByRole("combobox", { name: "Search courses" });
      await box.fill("cmsc");
      await expect(page.locator("[data-course-result]").first()).toBeVisible();
      await scan(page, `search results (${scheme})`);

      await box.fill("cmsc 351");
      // A phone's results are tapped, as its drawer and tabs are here: a
      // mouse's click left a pointer hovering where no finger stays, and on
      // WebKit the drawer settling to half under it opened the grabber's
      // "Raise the panel" mid-fade for axe (CI, round 18). Base UI opens no
      // tooltip for a finger's hover.
      const choose = (code: string) => {
        const result = page.locator(`[data-course-result="${code}"]`);
        return isMobile ? result.tap() : result.click();
      };
      await choose("CMSC351");
      await expect(
        page.getByRole("heading", { name: "Algorithms" }),
      ).toBeVisible();
      await scan(page, `course details: sections and ghosts (${scheme})`);
      // At the panel's foot, so nothing over it is half under a sticky bar,
      // which axe counts as a small target.
      const row = page.locator('[data-section="0101"]');
      await row.evaluate((el) => el.scrollIntoView({ block: "end" }));
      // A finger's bell is with the row's other actions, where a tap opens.
      const actions = page.getByRole("dialog", { name: "CMSC351 0101" });
      if (isMobile) {
        await row.getByRole("button", { name: "Actions for 0101" }).tap();
        await expect(actions).toBeVisible();
        await scan(page, `a section's actions (${scheme})`);
      }
      // Signed out, the bell offers sign-in (V2.md §6.5): in a popover, or
      // in a phone's sheet where its list was.
      if (isMobile)
        await actions
          .getByRole("menuitem", { name: /^Watch for a seat/ })
          .tap();
      else await row.getByRole("button", { name: /^Watch for a seat/ }).click();
      await expect(
        page.getByRole(isMobile ? "menuitem" : "link", {
          name: "Sign in (test mode)",
        }),
      ).toBeVisible();
      await scan(page, `seat watch popover (${scheme})`);
      await page.keyboard.press("Escape");
      await expect(actions).toHaveCount(0);
      // One page: the description, reviews and grades open in place.
      await page.getByRole("button", { name: "Show more" }).click();
      await page
        .getByRole("button", { name: /^\d+ reviews? of / })
        .first()
        .click();
      // A sheet over the page on a phone: closed again before going on.
      const reviews = page.getByRole("dialog", { name: /^Jada Abernathy/ });
      await expect(reviews).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(reviews).toHaveCount(0);
      await page.getByRole("button", { name: "Grades ↓" }).click();
      await expect(page.getByTestId("grade-bars")).toBeVisible();
      // Back to the top: mid-scroll, rows slide under the sticky Sections
      // bar, and axe counts a row's button half under it as a small target.
      await page
        .locator("[data-layer][data-active] [data-panel-body]")
        .evaluate((el) => el.scrollTo(0, 0));
      await scan(page, `course details: opened up (${scheme})`);

      // A course with one section, and one with many.
      for (const [query, code] of [
        ["cmsc 401", "CMSC401"],
        ["engl 101", "ENGL101"],
      ] as const) {
        // `/` goes back to Search from the drill-in.
        await page.keyboard.press("/");
        await box.fill(query);
        await choose(code);
        await expect(page.getByTestId("sections")).toBeVisible();
        await scan(page, `course details: ${code} (${scheme})`);
      }
    });

    test("the calendar from the keyboard: a focused ghost and its preview", async ({
      page,
      isMobile,
    }) => {
      test.skip(isMobile, "keyboard on desktop");
      await open(page);
      await openClassBlock(
        page,
        calendar(page)
          .getByRole("button", { name: /^CMSC351 0301, Monday/ })
          .first(),
      );
      await ghostsDrawn(page);
      await calendar(page).locator("[data-nav-key][tabindex='0']").focus();
      await page.keyboard.press("ArrowDown");
      await expect(page.locator(":focus")).toHaveAttribute("data-ghost", /.+/);
      await scan(page, `focused ghost (${scheme})`);
      // A merged ghost's popover, opened from the keyboard.
      await page.keyboard.press("Escape");
      await page.keyboard.press("/");
      await page
        .getByRole("combobox", { name: "Search courses" })
        .fill("engl 101");
      await page.locator('[data-course-result="ENGL101"]').click();
      await calendar(page)
        .getByRole("button", { name: /sections of ENGL101 to choose from/ })
        .first()
        .focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("dialog", { name: "Sections of ENGL101" }),
      ).toBeVisible();
      await scan(page, `merged ghost popover (${scheme})`);
    });

    test("menus and popovers", async ({ page, isMobile }) => {
      await open(page);
      if (isMobile) {
        // A phone's term and plan are one control, opening the plans sheet.
        await page
          .getByRole("banner")
          .getByRole("button", { name: /Schedule A/ })
          .click();
        await expect(
          page.getByRole("dialog", { name: "Schedules" }),
        ).toBeVisible();
        await scan(page, `plans sheet (${scheme})`);
        await page.keyboard.press("Escape");
        await expect(
          page.getByRole("dialog", { name: "Schedules" }),
        ).toBeHidden();
      } else {
        await page
          .getByRole("button", { name: /options$/ })
          .first()
          .click();
        await expect(page.getByRole("menu")).toBeVisible();
        await scan(page, `plan menu (${scheme})`);
        await page.keyboard.press("Escape");

        await page.getByRole("button", { name: "New schedule" }).click();
        await expect(page.getByRole("menu")).toBeVisible();
        await scan(page, `new plan menu (${scheme})`);
        await page.keyboard.press("Escape");
      }

      await openTab(page, isMobile, "Courses");
      await page.getByRole("button", { name: /color/i }).first().click();
      await scan(page, `color picker (${scheme})`);
      await page.keyboard.press("Escape");
    });

    test("walks, connection details and walk settings", async ({
      page,
      isMobile,
    }) => {
      await open(page);
      await openTab(page, isMobile, "Problems");
      const sidebar = isMobile
        ? page.locator("[data-workbench-drawer]")
        : page.getByRole("complementary", { name: "Sidebar" });
      await sidebar
        .getByRole("button", { name: /^CMSC330 to ECON200/ })
        .first()
        .click();
      await expect(page.getByTestId("route-drawing")).toBeVisible();
      await scan(page, `connection details (${scheme})`);

      await sidebar
        .getByRole("button", {
          name: "Change your pace or use accessible routes",
        })
        .click();
      await expect(
        sidebar.getByRole("switch", { name: /Accessible routes/ }),
      ).toBeVisible();
      await scan(page, `walk settings (${scheme})`);
    });

    test("generate results and details", async ({ page, isMobile }) => {
      test.slow();
      await open(page);
      await openTab(page, isMobile, "Generate");
      await clearGenerateCourses(page);
      const field = page.getByRole("combobox", { name: "Add a course" });
      for (const code of ["CMSC351", "CMSC330"]) {
        await field.fill(code);
        await expect(
          page
            .getByRole("listbox", { name: "Suggested courses" })
            .getByRole("option")
            .first(),
        ).toContainText(code);
        await field.press("Enter");
        await expect(page.getByTestId(`gen-course-${code}`)).toBeVisible();
      }
      // A wildcard too: its suggestion, chip, and what each plan took.
      await field.fill("CMSC4XX");
      await expect(
        page
          .getByRole("listbox", { name: "Suggested courses" })
          .getByRole("option")
          .first(),
      ).toContainText("Any CMSC 400-level");
      await scan(page, `generate wildcard suggestion (${scheme})`);
      await field.press("Enter");
      await expect(page.getByTestId("gen-wildcard-CMSC4XX")).toBeVisible();
      await page.getByRole("button", { name: "Generate schedules" }).click();
      const results = page.getByRole("list", { name: "Generated schedules" });
      await expect(results.getByRole("listitem").first()).toBeVisible();
      await scan(page, `generate results (${scheme})`);
      await results.getByRole("button").first().click();
      await expect(page.locator(OPEN_VIEW)).toContainText("Option 1");
      await scan(page, `generated plan details (${scheme})`);
    });
  });
}

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("menus and the drawer don't animate", async ({ page, isMobile }) => {
    await open(page);
    // A phone's plans are a sheet (the kit's ActionMenu); its list is a menu.
    if (isMobile)
      await page
        .getByRole("banner")
        .getByRole("button", { name: /Schedule A/ })
        .click();
    else await page.getByRole("button", { name: "New schedule" }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    expect(
      await menu.evaluate((el) => getComputedStyle(el).animationName),
    ).toBe("none");
    await page.keyboard.press("Escape");
    if (isMobile) {
      const drawer = page.locator("[data-workbench-drawer]");
      await page.getByRole("button", { name: "Raise the panel" }).tap();
      expect(
        await drawer.evaluate((el) => getComputedStyle(el).transitionDuration),
      ).toMatch(/^0s(, 0s)*$/);
    }
  });
});
