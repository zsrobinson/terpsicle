import { expect, type Page, test } from "@playwright/test";
import { pageHydrated } from "./account";
import { signInNewUser } from "./test-user";
import { liveToasts } from "./toasts";

// A toast's place across the page (docs/RULES.md): in a workbench it's
// centered on the canvas, over the hint's center where there is one, always;
// so it never sits off to one side of what it's over, and never moves
// sideways as the hint comes and goes. A phone has no sidebar: the window's.

test.use({ viewport: { width: 1440, height: 900 } });

const middle = (box: { x: number; width: number } | null) =>
  box ? box.x + box.width / 2 : Number.NaN;

/** The toast's center, once it has slid into place. */
async function toastCenter(page: Page): Promise<number> {
  const toast = liveToasts(page).first();
  await expect(toast).toBeVisible();
  let last = Number.NaN;
  await expect
    .poll(async () => {
      const now = middle(await toast.boundingBox());
      const still = now === last;
      last = now;
      return still;
    })
    .toBe(true);
  return last;
}

for (const width of [1440, 1024])
  test(`Schedule's toast shares the hint's center, at ${width}px`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a phone has no sidebar beside its canvas");
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/schedule/course/MATH240?demo=1");
    const add = page
      .getByRole("button", { name: /^(Add|Switch to) \d{4}/ })
      .filter({ visible: true })
      .first();
    await add.scrollIntoViewIfNeeded({ timeout: 20_000 });
    const hint = page.locator("[data-canvas-hint]");
    await expect(hint).toBeVisible();
    await add.click();
    const center = await toastCenter(page);
    expect(Math.abs(center - middle(await hint.boundingBox()))).toBeLessThan(1);

    // The hint goes with the course's details; the toast keeps its place.
    await page.getByRole("button", { name: "Back to Courses" }).click();
    await expect(page.getByText(/every section of MATH240/i)).toHaveCount(0);
    expect(Math.abs((await toastCenter(page)) - center)).toBeLessThan(1);

    // With the sidebar shut, the week's center is further left.
    await page
      .getByRole("navigation", { name: "Sidebar tabs" })
      .getByRole("button", { name: /^Courses/ })
      .click();
    await expect
      .poll(async () => {
        const box = await page
          .getByRole("region", { name: "Week calendar" })
          .boundingBox();
        // The days, past the hours' 48px.
        return box
          ? Math.abs(
              (await toastCenter(page)) - (box.x + 48 + (box.width - 48) / 2),
            )
          : null;
      })
      .toBeLessThan(2);
  });

test("a toast is centered on the canvas in Plan, Todo and Chat", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has no sidebar beside its canvas");
  // Pages loaded in a loop: three times one journey's budget.
  test.slow();
  const off: Record<string, number> = {};
  const look = async (product: string, canvas = page.getByRole("main")) => {
    off[product] =
      (await toastCenter(page)) - middle(await canvas.boundingBox());
  };
  await page.goto("/plan/search?demo=1&q=cmsc216");
  await page
    .getByRole("button", { name: /^Add CMSC216 to/ })
    .click({ timeout: 20_000 });
  await look("Plan");

  await signInNewUser(page, "/todo");
  await page
    .getByRole("main")
    .getByRole("button", { name: "Add a task", exact: true })
    .click();
  const composer = page.getByRole("textbox", { name: "New task" });
  await composer.fill("Email my advisor");
  await composer.press("Enter");
  const noDate = page.getByRole("region", { name: "No date" });
  await noDate.getByText("Email my advisor").hover();
  await noDate
    .getByRole("button", { name: "Email my advisor options" })
    .click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await look("Todo");

  await page.goto("/chat/CMSC351/everyone");
  await pageHydrated(page);
  await page.getByRole("button", { name: /^Join/ }).click();
  // Joining says so in place; leaving has an Undo.
  const room = page.getByRole("region", { name: /^CMSC351/ });
  await room.getByRole("button", { name: "Options" }).click();
  await page.getByRole("menuitem", { name: /^Leave/ }).click();
  // Its rooms are in the main landmark too.
  await look("Chat", room);

  expect(
    Object.values(off).filter((by) => Math.abs(by) > 1),
    JSON.stringify(off),
  ).toEqual([]);
});

test("on a phone, a toast keeps the window's center", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "a phone's page");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule/course/MATH240?demo=1");
  const add = page
    .getByRole("button", { name: /^(Add|Switch to) \d{4}/ })
    .filter({ visible: true })
    .first();
  await add.scrollIntoViewIfNeeded({ timeout: 20_000 });
  await add.tap();
  expect(Math.abs((await toastCenter(page)) - 195)).toBeLessThan(1);
});
