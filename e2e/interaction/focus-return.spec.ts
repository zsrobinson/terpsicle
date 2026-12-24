import { expect, type Locator, type Page, test } from "@playwright/test";

// Review r10: a bar's popup closed by a click outside
// handed focus back to its trigger, and the browser carried the focus ring
// over from what had it inside (a text field always shows one): Feedback
// stayed ringed and filled (:focus-visible true) after a mouse-only close.
// A pointer's close hands focus back without the ring; the keyboard's
// close keeps it.

async function state(trigger: Locator) {
  return trigger.evaluate((el) => {
    const fill = el
      .closest("[data-glide]")
      ?.querySelector<HTMLElement>(":scope > [data-glide-fill]");
    return {
      focused: document.activeElement === el,
      ring: el.matches(":focus-visible"),
      glide: fill?.dataset.shown === "true",
    };
  });
}

/** Its popup is open with focus in it, however slowly either came. */
async function opened(trigger: Locator) {
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect.poll(async () => (await state(trigger)).focused).toBe(false);
}

/** Its popup is closed and focus is back. */
async function closed(trigger: Locator) {
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await expect.poll(async () => (await state(trigger)).focused).toBe(true);
}

/** Each trigger, and a point outside its popup on the calendar's grid. */
const TRIGGERS: [string, (page: Page) => Locator, [number, number]?][] = [
  ["Feedback", (page) => page.getByTestId("feedback-button"), [600, 760]],
  [
    "Share",
    (page) => page.getByRole("banner").getByRole("button", { name: "Share" }),
  ],
  [
    "More",
    (page) =>
      page.getByRole("banner").getByRole("button", { name: /^More/ }).last(),
  ],
  [
    "the term",
    (page) =>
      page.getByRole("banner").getByRole("button", { name: /^Spring 2027/ }),
  ],
  [
    "the plan's options",
    (page) =>
      page
        .getByRole("banner")
        .getByRole("button", { name: "Schedule A options" }),
  ],
];

for (const [name, find, point] of TRIGGERS)
  test(`${name}: a mouse close leaves no ring or fill, a keyboard close keeps the ring`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "the desktop bar's popups, by mouse");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule?demo=1");
    const trigger = find(page);
    await expect(trigger).toBeVisible({ timeout: 20_000 });
    // Loaded, so it opens at once (Feedback's sheet loads on first hover).
    await trigger.hover();
    await page.waitForTimeout(1000);
    // The trigger has focus already (an earlier close handed it back), and
    // a key was pressed earlier in the visit, as anyone's might be: the
    // browser still counts the keyboard as the last way focus moved.
    await trigger.focus();
    await page.keyboard.press("Shift");
    await trigger.click();
    await opened(trigger);
    // Outside: the calendar's grid, clear of the popup.
    const [x, y] = point ?? [1000, 520];
    await page.mouse.click(x, y);
    await closed(trigger);
    await page.mouse.move(700, 880);
    await page.waitForTimeout(300);
    expect(await state(trigger), "after a mouse close").toEqual({
      focused: true,
      ring: false,
      glide: false,
    });

    // By the keyboard: open with Enter, close with Esc: the ring is back.
    await page.keyboard.press("Enter");
    await opened(trigger);
    await page.keyboard.press("Escape");
    await closed(trigger);
    expect(await state(trigger), "after a keyboard close").toMatchObject({
      focused: true,
      ring: true,
    });
  });
