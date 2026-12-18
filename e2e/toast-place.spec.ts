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

// A desktop, a small one, and a tablet's width, where the sidebar is at its
// narrowest.
for (const width of [1440, 1024, 900])
  test(`Schedule's toast shares the hint's center, at ${width}px`, {
    tag: width === 1440 ? "@critical" : [],
  }, async ({ page, isMobile }) => {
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

test("a toast never slides sideways: it's at the new center at once, and holds still under a drag", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a phone has no sidebar beside its canvas");
  await page.goto("/plan/search?demo=1&q=cmsc216");
  await page
    .getByRole("button", { name: /^Add CMSC216 to/ })
    .click({ timeout: 20_000 });
  const before = await toastCenter(page);

  // Dragged, the edge moves the canvas, and the toast waits where it is.
  const edge = page.getByRole("separator", { name: /sidebar/i });
  const at = await edge.boundingBox();
  if (!at) throw new Error("No edge to drag");
  const y = at.y + at.height / 2;
  await page.mouse.move(middle(at), y);
  await page.mouse.down();
  await page.mouse.move(middle(at) + 40, y, { steps: 4 });
  await expect
    .poll(async () => middle(await edge.boundingBox()) - middle(at))
    .toBeGreaterThan(30);
  expect(Math.abs((await toastCenter(page)) - before)).toBeLessThan(1);
  await page.mouse.up();
  const main = page.getByRole("main");
  await expect
    .poll(async () => {
      const off = (await toastCenter(page)) - middle(await main.boundingBox());
      return Math.abs(off);
    })
    .toBeLessThan(2);
  const dragged = await toastCenter(page);
  expect(dragged - before).toBeGreaterThan(10);

  // Shut, the sidebar leaves the canvas wider: every place the toast is
  // drawn on the way is the old center or the new one.
  await page.evaluate(() => {
    const seen: number[] = [];
    Object.assign(window, { toastAt: seen });
    const look = () => {
      const box = document
        .querySelector('[data-sonner-toast][data-visible="true"]')
        ?.getBoundingClientRect();
      if (box) seen.push(box.x + box.width / 2);
      requestAnimationFrame(look);
    };
    look();
  });
  await page
    .getByRole("navigation", { name: "Plan views" })
    .getByRole("button", { name: /^Search/ })
    .click();
  await expect
    .poll(async () => dragged - (await toastCenter(page)))
    .toBeGreaterThan(50);
  const shut = await toastCenter(page);
  const seen = await page.evaluate(
    () => (window as unknown as { toastAt: number[] }).toastAt,
  );
  expect(seen.length).toBeGreaterThan(2);
  expect(
    seen.filter((x) => Math.abs(x - dragged) > 1 && Math.abs(x - shut) > 1),
  ).toEqual([]);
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
