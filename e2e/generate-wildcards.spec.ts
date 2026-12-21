import { expect, type Page, test } from "@playwright/test";
import { clearGenerateCourses } from "./generate-form";
import { demoPlanOnScreen } from "./schedule-calendar";
import { OPEN_VIEW, openScheduleTool } from "./sidebar";

// Wildcards in Generate on `pnpm dev:mock?demo=1`, on desktop and in the
// phone drawer: type CMSC4XX and DSHS, generate, and see which course each
// plan took for each.

let errors: string[] = [];
test.beforeEach(async ({ page }) => {
  // A gen-ed reads every department of the term, and the first load
  // compiles the app: both take a while with several workers on one server.
  test.slow();
  errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/schedule?demo=1");
  await demoPlanOnScreen(page);
});
test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function openGenerate(page: Page, isMobile: boolean) {
  await openScheduleTool(page, isMobile, "Generate");
  if (isMobile)
    // A tool is a tab on a phone: raised from peek, the drawer at half.
    await expect(page.locator("[data-workbench-drawer]")).toHaveAttribute(
      "data-snap",
      "half",
    );
  await expect(
    page.getByRole("heading", { name: "Generate" }).first(),
  ).toBeVisible();
  await clearGenerateCourses(page);
}

/** Types into the course field and takes the first suggestion. */
async function add(page: Page, query: string, first: string | RegExp) {
  const field = page.getByRole("combobox", { name: "Add a course" });
  await field.fill(query);
  await expect(
    page
      .getByRole("listbox", { name: "Suggested courses" })
      .getByRole("option")
      .first(),
  ).toContainText(first);
  await field.press("Enter");
}

test("generate with CMSC4XX and any DSHS course", async ({
  page,
  isMobile,
}) => {
  await openGenerate(page, isMobile);
  await add(page, "CMSC351", "CMSC351");
  await add(page, "cmsc4xx", "Any CMSC 400-level");
  await expect(page.getByTestId("gen-wildcard-CMSC4XX")).toBeVisible();
  await add(page, "DSHS", /Any DSHS course.*History and Social Sciences/);
  await expect(page.getByTestId("gen-wildcard-gen-ed:DSHS")).toBeVisible();

  await page.getByRole("button", { name: "Generate schedules" }).click();
  const results = page.getByRole("list", { name: "Generated schedules" });
  const first = results.getByTestId("generated-plan").first();
  // Each plan names the course it took for each wildcard, once: with its
  // times where they tell the row apart, else among those it's with.
  for (const words of await results
    .getByTestId("generated-plan")
    .allInnerTexts()) {
    const codes = words.match(/[A-Z]{4}\d{3}[A-Z]?/g) ?? [];
    expect(new Set(codes).size, words).toBe(codes.length);
    expect(words).toMatch(/CMSC4\d\d/);
    expect(codes.filter((c) => c !== "CMSC351").length, words).toBe(2);
    const told = words.match(/[A-Z]{4}\d{3}[A-Z]? (?:M|Tu|W|Th|F|online)/g);
    const named = (told ?? []).filter((c) => !c.startsWith("CMSC351"));
    if (named.length < 2) expect(words).toMatch(/with [A-Z]{4}\d{3}/);
  }

  await first.getByRole("button").click();
  await expect(page.locator(OPEN_VIEW)).toContainText("Option 1");
  // Each course a wildcard took says which wildcard it's for.
  const picked = page.getByRole("list", { name: "Courses and sections" });
  await expect(picked).toContainText("for Any CMSC 400-level");
  await expect(picked).toContainText("for Any DSHS course");
});

test("a pattern with nothing to pick from says so", async ({
  page,
  isMobile,
}) => {
  await openGenerate(page, isMobile);
  const field = page.getByRole("combobox", { name: "Add a course" });
  await field.fill("ARTTXXX");
  const option = page
    .getByRole("listbox", { name: "Suggested courses" })
    .getByRole("option")
    .first();
  await expect(option).toContainText("Spring 2027 has no ARTT courses.");
  await expect(option).toHaveAttribute("aria-disabled", "true");
  await field.press("Enter");
  await expect(page.getByTestId("gen-wildcard-ARTTXXX")).toHaveCount(0);
});

test("a result with four choices wraps between whole codes, at the 320px sidebar", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "the sidebar's width");
  await openGenerate(page, isMobile);
  await add(page, "cmsc4xx", "Any CMSC 400-level");
  await add(page, "DSHS", /Any DSHS course/);
  await add(page, "DSHU", /Any DSHU course/);
  await add(page, "DSSP", /Any DSSP course/);
  await page.getByRole("separator", { name: "Sidebar width" }).focus();
  await page.keyboard.press("Home");
  await page.getByRole("button", { name: "Generate schedules" }).click();
  const rows = page
    .getByRole("list", { name: "Generated schedules" })
    .getByTestId("generated-plan");
  await expect(rows.first()).toBeVisible();
  const found = await rows.evaluateAll((all) =>
    all.map((row) => {
      const codes = [...row.querySelectorAll(".ident")];
      return {
        codes: codes.length,
        cut: codes.flatMap((code) => {
          const box = code
            .closest("[data-phrase-line]")
            ?.parentElement?.getBoundingClientRect();
          const rects = [...code.getClientRects()];
          const whole =
            box !== undefined &&
            new Set(rects.map((r) => r.top)).size === 1 &&
            rects.every(
              (r) => r.left >= box.left - 0.5 && r.right <= box.right + 0.5,
            );
          return whole ? [] : [code.textContent];
        }),
      };
    }),
  );
  expect(found.some((row) => row.codes >= 4)).toBe(true);
  expect(found.flatMap((row) => row.cut)).toEqual([]);
});
