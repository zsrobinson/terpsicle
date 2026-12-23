import { expect, test } from "@playwright/test";
import { raiseDrawer } from "./sidebar";

test.skip(({ isMobile }) => !isMobile, "phone drawer");

for (const [width, height] of [
  [390, 664],
  [430, 932],
] as const) {
  test(`Generate at ${width}×${height}: a tap stays with Add a course as the drawer rises`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.goto("/schedule/generate?demo=1");
    await raiseDrawer(page);
    const courses = page.locator('[data-testid^="gen-course-"]');
    await expect(courses).toHaveCount(7);
    for (let n = 7; n > 2; n--) {
      await courses
        .first()
        .getByRole("button", { name: /^Remove / })
        .click();
      await expect(courses).toHaveCount(n - 1);
    }

    // The same spot over the field is over a time picker or More filters
    // at full. Let Chromium deliver the compatibility click after touchend.
    const field = page.getByRole("combobox", { name: "Add a course" });
    await field.tap({ trial: true });
    const box = await field.boundingBox();
    if (!box) throw new Error("Missing course field");
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [
        { x: box.x + (box.width * 2) / 3, y: box.y + box.height / 2 },
      ],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await touch.detach();
    await expect(page.locator("[data-workbench-drawer]")).toHaveAttribute(
      "data-snap",
      "full",
    );
    await expect(field).toBeFocused();
    await expect(
      page.getByRole("combobox", { name: /^No classes before/ }),
    ).toHaveAttribute("aria-expanded", "false");
    await expect(
      page.getByRole("button", { name: /^More filters/ }),
    ).toHaveAttribute("aria-expanded", "false");
  });
}

for (const reducedMotion of ["reduce", "no-preference"] as const) {
  for (const height of [664, 373]) {
    test(`Plan at 390×${height}, motion ${reducedMotion}: semester search fills the raised drawer`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height });
      await page.emulateMedia({ reducedMotion });
      await page.clock.setFixedTime(new Date("2026-09-26T16:00:00Z"));
      await page.goto("/plan");
      await page
        .getByRole("button", { name: "Start your plan", exact: true })
        .click();
      await expect(
        page.getByRole("button", { name: /^My plan/ }),
      ).toBeVisible();
      // Return to Overview at peek so Search mounts as the drawer rises.
      await page.goto("/plan");
      await page.locator("[data-drawer-peek]").waitFor();
      const spring = page.getByRole("region", {
        name: "Spring 2027",
        exact: true,
      });
      await spring.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await spring
        .getByRole("button", { name: "Add a course to Spring 2027" })
        .tap();
      const search = page.getByRole("searchbox", { name: "Search courses" });
      await expect(search).toBeFocused();
      await page.keyboard.type("CMSC");
      const add = page.getByRole("button", { name: /^Add CMSC/ }).first();
      await expect(add).toBeInViewport({ ratio: 1 });
      const body = page.locator("[data-workbench-drawer] [data-panel-body]");
      expect(
        await body.evaluate((el) => el.getBoundingClientRect().bottom),
      ).toBeCloseTo(height, 0);
    });
  }
}

test("Register gives each action its own 44px target", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 664 });
  await page.goto("/schedule/register?demo=1");
  await raiseDrawer(page);
  await page
    .getByRole("button", { name: "Raise the panel", exact: true })
    .tap();
  const row = page
    .locator('[data-testid^="checklist-"]')
    .filter({ has: page.locator("[data-alert]") })
    .first();
  const targets = row.locator("label, button");
  await expect(targets).toHaveCount(5);
  await row.tap({ trial: true });
  // hit extends the painted box. A finger at any corner must reach
  // the right action, including beside the button that copies both codes.
  for (const target of await targets.all()) {
    expect(
      await target.evaluate((el) => {
        const box = el.getBoundingClientRect();
        for (const dx of [-21.5, 21.5]) {
          for (const dy of [-21.5, 21.5]) {
            const at = document.elementFromPoint(
              box.x + box.width / 2 + dx,
              box.y + box.height / 2 + dy,
            );
            if (!el.contains(at)) return false;
          }
        }
        return true;
      }),
      (await target.getAttribute("aria-label")) ?? "Registered",
    ).toBe(true);
  }
  await expect(
    page.getByRole("button", { name: /^Copy all course/ }),
  ).toBeInViewport({ ratio: 1 });
});
