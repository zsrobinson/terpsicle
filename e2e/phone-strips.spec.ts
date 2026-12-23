import { expect, type Page, test } from "@playwright/test";
import { showDay } from "./schedule-calendar";
import { openScheduleTool, raiseDrawer, scheduleTools } from "./sidebar";

// A phone's rows never scroll sideways, and its sheets are one surface
// (design review r7: the tool strip scrolled 32px at 320 with More cut off,
// Problems' count sat on its name's last letter, and in dark the drawer's
// panes were a step darker than the drawer, its scrim a light wash).

test.skip(({ isMobile }) => !isMobile, "a phone's rows and sheets");

const TOOLS = ["Courses", "Search", "Generate", "Problems", "Register"];

/**
 * Every visible row that could scroll sideways and does: a strip, a chip
 * row, the day picker, the tab bar, the page itself.
 */
function sideways(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out: string[] = [];
    const root = document.documentElement;
    if (root.scrollWidth > window.innerWidth)
      out.push(`page ${root.scrollWidth} in ${window.innerWidth}`);
    for (const el of document.querySelectorAll<HTMLElement>("body *")) {
      const style = getComputedStyle(el);
      if (style.overflowX !== "auto" && style.overflowX !== "scroll") continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (el.closest("[inert], [aria-hidden=true]")) continue;
      if (el.scrollWidth > el.clientWidth + 1)
        out.push(
          `${el.getAttribute("aria-label") ?? el.tagName.toLowerCase()}${el.hasAttribute("data-tool-strip") ? " (tool strip)" : ""} ${el.scrollWidth} in ${el.clientWidth}`,
        );
    }
    return out;
  });
}

for (const scheme of ["light", "dark"] as const)
  for (const width of [320, 375, 390, 414])
    test(`nothing scrolls sideways at ${width}px in ${scheme}, whatever tool is open`, {
      tag: "@phone",
    }, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/schedule?demo=1");
      await showDay(page);
      await raiseDrawer(page);
      const found: string[] = [];
      for (const tool of TOOLS) {
        await openScheduleTool(page, true, tool);
        // Its route settled, so the next tap isn't met by this one's render.
        await expect(page).toHaveURL(
          new RegExp(`/schedule/${tool.toLowerCase()}\\b`),
        );
        // Where the names come to rest: one opening while another closes
        // runs past the row's width for a moment mid-glide.
        await page.waitForFunction(() =>
          document
            .getAnimations()
            .every((a) => a.playState !== "running" || a.effect === null),
        );
        for (const problem of await sideways(page))
          found.push(`${tool}: ${problem}`);
        // The current tool's count, beside its name, never on it.
        const overlap = await scheduleTools(page)
          .locator("[aria-pressed=true]")
          .evaluate((button) => {
            const name = button.querySelector("[data-tab-label]");
            const count = button.querySelector(".tnum");
            if (!name || !count) return 0;
            const a = name.getBoundingClientRect();
            const b = count.getBoundingClientRect();
            if (a.width === 0) return 0;
            const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            return x > 0 && y > 0 ? x : 0;
          });
        if (overlap > 0)
          found.push(`${tool}: its count covers ${overlap}px of its name`);
        // Every tool inside the strip, clear of Day and Week after them.
        const last = await scheduleTools(page)
          .getByRole("button")
          .last()
          .boundingBox();
        // The smallest phones have the day alone, and no switch.
        const view = page.getByRole("radiogroup", { name: "Calendar view" });
        const end =
          width === 320 ? width : ((await view.boundingBox())?.x ?? 0);
        if (last && last.x + last.width > end + 0.5)
          found.push(`${tool}: the tools end at ${last.x + last.width}`);
        // The tool on screen says its name wherever there's room.
        const named = await scheduleTools(page)
          .locator("[aria-pressed=true] [data-tab-label]")
          .evaluate((el) => el.getBoundingClientRect().width > 0);
        if (width >= 360 && !named) found.push(`${tool}: no name`);
      }
      expect(found).toEqual([]);
    });

test("a phone's drawer is one surface, and its scrim darkens", {
  tag: "@phone",
}, async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/schedule?demo=1");
  await raiseDrawer(page);
  const panes = await page.evaluate(() => {
    const drawer = document.querySelector<HTMLElement>(
      "[data-workbench-drawer]",
    );
    if (!drawer) return ["no drawer"];
    const surface = getComputedStyle(drawer).backgroundColor;
    const out: string[] = [];
    const box = drawer.getBoundingClientRect();
    for (const el of drawer.querySelectorAll<HTMLElement>("*")) {
      const r = el.getBoundingClientRect();
      // A pane: most of the drawer's width, and on screen.
      if (r.width < box.width * 0.6 || r.height < 8) continue;
      if (r.bottom < 0 || r.top > window.innerHeight) continue;
      if (el.closest("[inert], [aria-hidden=true]")) continue;
      const fill = getComputedStyle(el).backgroundColor;
      if (fill !== surface && fill !== "rgba(0, 0, 0, 0)")
        out.push(`${el.tagName.toLowerCase()} ${fill} on ${surface}`);
    }
    return out;
  });
  expect(panes).toEqual([]);

  // A menu is a sheet over the page: its scrim is black, never white.
  await page
    .getByRole("button", { name: "Actions for Schedule A", exact: true })
    .filter({ visible: true })
    .tap();
  await expect(page.getByRole("dialog")).toBeVisible();
  const scrim = await page
    .locator(".bg-scrim")
    .evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(scrim).toMatch(/^rgba\(0, 0, 0, 0?\.\d+\)$/);
});

// Review r8: at 320 the More sheet's System/Light/Dark ran to x=323, past
// the sheet's 16px and its edge, and the sheet scrolled sideways 3px.
for (const scheme of ["light", "dark"] as const)
  for (const width of [320, 360])
    test(`the More sheet's Theme row keeps its 16px at ${width}px in ${scheme}`, {
      tag: "@phone",
    }, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/schedule?demo=1");
      await page
        .locator('[data-slot="app-bar"]')
        .getByRole("button", { name: "More" })
        .tap();
      const sheet = page.getByRole("dialog");
      const theme = sheet.getByRole("group", { name: "Theme" });
      await expect(theme).toBeVisible();
      await page.waitForFunction(() =>
        document
          .getAnimations()
          .every((a) => a.playState !== "running" || a.effect === null),
      );
      expect(await sideways(page)).toEqual([]);
      const found = await theme.evaluate((group) => {
        const row = group.closest<HTMLElement>("[data-menu-segments]");
        const out: string[] = [];
        if (!row) return ["no row"];
        const pad = Number.parseFloat(getComputedStyle(row).paddingRight);
        const r = row.getBoundingClientRect();
        const g = group.getBoundingClientRect();
        if (pad < 16) out.push(`row's padding ${pad}`);
        if (g.right > r.right - pad + 0.5)
          out.push(
            `segments end at ${g.right}, the row's inside at ${r.right - pad}`,
          );
        if (r.right > window.innerWidth)
          out.push(`row ends at ${r.right} in ${window.innerWidth}`);
        // The sheet's scroller, if it scrolls, never sideways.
        for (let el = row.parentElement; el; el = el.parentElement)
          if (el.scrollWidth > el.clientWidth + 1)
            out.push(
              `${el.tagName.toLowerCase()} ${el.scrollWidth} in ${el.clientWidth}`,
            );
        return out;
      });
      expect(found).toEqual([]);
    });
