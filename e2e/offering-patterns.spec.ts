import { expect, type Locator, type Page, test } from "@playwright/test";
import { lowerPlanDrawer, showPlanBoard } from "./plan-drawer";
import { raiseDrawer } from "./sidebar";

// Offering patterns (docs/decisions.md, "Offering patterns from the
// history") on `pnpm dev:mock`, whose history has real records for a few
// CMSC courses (src/fixtures/mock/history.ts): course details' "Usually
// offered" fact, Search's greyed row for a course the term doesn't have,
// and Plan's note on a spring-only course planned for a fall, with its Move
// fix. On desktop and a phone.

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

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

async function add(page: Page, isMobile: boolean, term: string, code: string) {
  if (isMobile) await showPlanBoard(page);
  const column = await semester(page, isMobile, term);
  await column.getByRole("button", { name: `Add a course to ${term}` }).click();
  await page.getByRole("searchbox", { name: "Search courses" }).fill(code);
  await page
    .getByRole("button", { name: `Add ${code} to ${term}`, exact: true })
    .click();
  await expect(column.getByText(code)).toBeVisible();
}

test("course details always say when a course is usually offered", async ({
  page,
}) => {
  await page.goto("/schedule/course/CMSC452");
  // A cold page loads the scheduler and its term first: waited for as an
  // action would, as search.spec's demo rows are.
  await page
    .getByRole("heading", { name: "Elementary Theory of Computation" })
    .waitFor();
  await expect(page.getByTestId("usually-offered")).toContainText(
    /Spring only\s*Next likely Spring 2028/,
  );
  await expect(
    page.getByRole("img", {
      name: "Offered in 7 of the 8 springs on record since 2019, and in no fall.",
    }),
  ).toBeVisible();

  // The CS core runs every fall and spring, and says so.
  await page.goto("/schedule/course/CMSC351");
  await page.getByRole("heading", { name: "Algorithms" }).waitFor();
  await expect(page.getByTestId("usually-offered")).toContainText(
    "Fall and spring",
  );
});

/**
 * Each kind of cell the strip draws, as its mark's contrast with what's
 * behind it: the fill where it has one, else its outline.
 */
const cellContrast = (strip: Locator) =>
  strip.evaluate((el) => {
    const ctx = document.createElement("canvas").getContext("2d");
    if (!ctx) throw new Error("no canvas to read colors with");
    /** Relative luminance of these colors painted in turn. */
    const luminance = (...colors: string[]) => {
      ctx.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
      }
      const [r = 0, g = 0, b = 0] = Array.from(
        ctx.getImageData(0, 0, 1, 1).data,
        (v) => {
          const c = v / 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        },
      );
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const clear = (color: string) => /^rgba\(.*, 0\)$/.test(color);
    let under: Element | null = el;
    while (under && clear(getComputedStyle(under).backgroundColor))
      under = under.parentElement;
    const surface = under ? getComputedStyle(under).backgroundColor : "white";
    const found: Record<string, number> = {};
    for (const cell of el.querySelectorAll("[data-ran]")) {
      const { backgroundColor, borderTopColor } = getComputedStyle(cell);
      const mark = clear(backgroundColor) ? borderTopColor : backgroundColor;
      const [hi = 0, lo = 0] = [
        luminance(surface, mark),
        luminance(surface),
      ].sort((a, b) => b - a);
      found[cell.getAttribute("data-ran") ?? ""] = (hi + 0.05) / (lo + 0.05);
    }
    return found;
  });

// A test per product, each with its one load (scripts/e2e-budgets.ts).
for (const [product, path] of [
  ["Schedule", "/schedule/course/CMSC452"],
  ["Plan", "/plan/course/CMSC452?demo=1"],
] as const)
  test(`the offering strip's marks read in both themes, in ${product}`, async ({
    page,
  }) => {
    await page.goto(path);
    const strip = page.getByRole("img", { name: /^Offered in 7 of the 8/ });
    await strip.waitFor();
    for (const colorScheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme });
      const at = `${path} in ${colorScheme}`;
      // Each cell's outline or fill at 3:1 (WCAG 1.4.11), and a term it ran
      // well past one it didn't, over being filled.
      await expect
        .poll(
          async () => Math.min(...Object.values(await cellContrast(strip))),
          at,
        )
        .toBeGreaterThanOrEqual(3);
      const marks = await cellContrast(strip);
      expect(Object.keys(marks), at).toEqual(
        expect.arrayContaining(["offered", "not-offered"]),
      );
      expect(marks.offered, at).toBeGreaterThan(
        (marks["not-offered"] ?? Infinity) * 1.3,
      );
    }
  });

test("searching a fall-only course while building a spring finds it, greyed, with when it runs", {
  // The owner asked for this flow by name: it's in the merge gate.
  tag: ["@critical", "@phone"],
}, async ({ page, isMobile }) => {
  // The owner's flow (2026-10-05): CMSC473 runs only in falls; the
  // scheduler is on Spring 2027.
  await page.goto("/schedule/search");
  // A phone's drawer rests at peek on arrival: raised, Search shows.
  if (isMobile) await raiseDrawer(page);
  await page.getByRole("combobox", { name: "Search courses" }).fill("CMSC473");
  const row = page.getByRole("option", { name: /^CMSC473/ });
  await expect(row).toBeVisible();
  await expect(row).toHaveAttribute("data-not-offered", "CMSC473");
  await expect(row).toContainText("Capstone in Machine Learning");
  await expect(row).toContainText("Not offered in Spring 2027");
  await expect(row).toContainText("Usually fall only · Next likely Fall 2027");
  await row.click();
  await expect(
    page.getByText("CMSC473 isn't offered in Spring 2027."),
  ).toBeVisible();
  await expect(page.getByTestId("usually-offered")).toContainText(
    "Usually offered Fall only · Next likely Fall 2027",
  );
});

test("Plan notes a spring-only course in a fall, and moves it", async ({
  page,
  isMobile,
}) => {
  await page.goto("/plan");
  await page.getByLabel("I started at UMD in").click();
  await page.getByRole("option", { name: "Fall 2025" }).click();
  await page
    .getByRole("button", { name: "Start your plan", exact: true })
    .click();
  // It opens Search; a phone lowers the drawer onto the semesters.
  if (isMobile) await lowerPlanDrawer(page);
  // Both semesters are light already, so moving makes no new problem and
  // the Move is offered.
  await add(page, isMobile, "Fall 2027", "CMSC452");
  await add(page, isMobile, "Spring 2028", "CMSC434");

  await page.goto("/plan/problems");
  // A phone's drawer rests at peek on arrival (docs/decisions.md).
  if (isMobile) await raiseDrawer(page);
  // The shared problem list's row (~/components/problem-list).
  const note = page.getByTestId("problem-unlikely-term").filter({
    hasText: "CMSC452 is usually spring only",
  });
  // The note waits for the history's manifest and department file, which a
  // reloaded page reads after the plan's own data: on a cold dev server that
  // can take more than 5 s, so it's waited for as an action would.
  await note.waitFor();
  await expect(note).toContainText(
    // Spring 2027 is on Testudo but hasn't run; and a pattern is an estimate.
    "Offered in 7 of the 8 springs on record since 2019, and in no fall. Testudo lists it for Spring 2027. An estimate from past semesters, not a promise.",
  );
  // Its offering strip, in the row's extra slot.
  await expect(
    note.getByRole("img", {
      name: "Offered in 7 of the 8 springs on record since 2019, and in no fall.",
    }),
  ).toBeVisible();
  await note
    .getByRole("button", { name: "Move CMSC452 to Spring 2028" })
    .click();
  await expect(page.getByText("CMSC452 is usually spring only")).toHaveCount(0);
  const spring = await semester(page, isMobile, "Spring 2028");
  await expect(spring.getByText("CMSC452")).toBeVisible();
});
