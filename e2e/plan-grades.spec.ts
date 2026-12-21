import { expect, test } from "@playwright/test";
import { scan } from "./axe";
import { expectGradeGrid } from "./grade-grid";
import { showPlanBoard } from "./plan-drawer";

// A grade set from a course's row (docs/V3.md §2.5): the picker, the
// semester's GPA and the plan's as it's picked, and undo. On a phone the
// same grid is a sheet. The grades are invented.

test("sets a grade from its row, and undoes it", async ({ page, isMobile }) => {
  await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
  await page.goto("/plan?demo=1");
  if (isMobile) await showPlanBoard(page);
  const fall = page.getByRole("region", { name: "Fall 2026", exact: true });
  // Its courses' credits, once their departments are in.
  await expect(fall).toContainText("14 credits", { timeout: 20_000 });
  const termGpa = fall.getByTestId("term-gpa");
  const planGpa = page.getByTestId("plan-gpa");
  await expect(termGpa).toHaveCount(0);

  await fall.getByRole("button", { name: "Set a grade for MATH140" }).click();
  const picker = page.getByRole("dialog", { name: "Grade for MATH140" });
  await expect(picker).toBeVisible();
  await expectGradeGrid(picker);
  await scan(page, "grade picker");
  // A hint for what the pointer or the keys are on, which a finger isn't.
  const hint = picker.getByText("A+: 4.0 grade points");
  await expect(hint).toHaveCount(isMobile ? 0 : 1);
  await picker.getByRole("radio", { name: "B+", exact: true }).click();
  await expect(picker).toHaveCount(0);
  const cell = fall.getByRole("button", { name: "Grade for MATH140: B+" });
  await expect(cell).toBeFocused();
  await expect(termGpa).toHaveText("3.30");
  await expect(planGpa).toHaveText("3.30");

  // Another, by the keyboard alone: 3.30 and 4.00 over 4 credits each.
  await fall.getByRole("button", { name: "Set a grade for CMSC131" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("radio", { name: "A+" })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(
    fall.getByRole("button", { name: "Grade for CMSC131: A" }),
  ).toBeFocused();
  await expect(termGpa).toHaveText("3.65");
  await expect(planGpa).toHaveText("3.65");

  // Undo takes them back one at a time.
  await page.keyboard.press("ControlOrMeta+z");
  await expect(termGpa).toHaveText("3.30");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(termGpa).toHaveCount(0);
  await expect(planGpa).toHaveCount(0);
  await expect(
    fall.getByRole("button", { name: "Set a grade for MATH140" }),
  ).toBeVisible();
});
