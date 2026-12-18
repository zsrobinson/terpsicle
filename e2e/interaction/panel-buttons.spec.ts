import { expect, test } from "@playwright/test";

// Review r9 (docs/RULES.md §3): Problems' "Switch…" pills were 24px where
// the rest of the kit's buttons are 28px. Every kit button in the
// scheduler's sidebar panels is at least the kit's 28px on a desktop: no
// row-sized 24px pill or icon button beside them.

test.use({ viewport: { width: 1280, height: 900 } });

for (const tab of ["courses", "problems", "register", "generate"])
  test(`${tab}: every kit button in the panel is at least 28px`, {
    tag: "@critical",
  }, async ({ page, isMobile }) => {
    test.skip(isMobile, "the sidebar at 1280");
    await page.goto(`/schedule/${tab}?demo=1`);
    const rail = page.getByRole("navigation", { name: "Sidebar tabs" });
    const open = rail.locator("button[aria-pressed='true']");
    await expect(open).toHaveAttribute("aria-controls", /.+/, {
      timeout: 20_000,
    });
    const id = await open.getAttribute("aria-controls");
    const panel = page.locator(`[id="${id}"]`);
    if (tab === "problems")
      // The demo's overlap has a one-click fix.
      await expect(
        panel.getByRole("button", { name: /^Switch / }).first(),
      ).toBeVisible();
    await page.waitForTimeout(500);
    // The kit's Button marks its look (`data-variant`); a tooltip takes
    // over its `data-slot`.
    const small = await panel.evaluate((el) =>
      [...el.querySelectorAll<HTMLElement>("button[data-variant]")]
        .filter((b) => b.checkVisibility())
        .map((b) => ({
          name: b.getAttribute("aria-label") ?? b.textContent?.trim() ?? "",
          height: Math.round(b.getBoundingClientRect().height),
        }))
        .filter((b) => b.height < 28),
    );
    expect(small).toEqual([]);
  });
