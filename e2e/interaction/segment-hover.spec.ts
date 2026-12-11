import { expect, test } from "@playwright/test";

// Review r9 (docs/RULES.md, C4): every segmented control has the kit's own
// segment hover. Travel's Slower, Faster and "+2 min" matched :hover but
// stayed transparent: the kit's segment had no hover fill at all, only
// darker words. A hovered segment is a step off the track within a frame,
// in both themes; the current one stays raised. Since review r11 that step
// is the track's gliding fill (M1), shown under the segment: what's
// measured is the fill there.

/**
 * The fill under `el` in its track: its colour once shown there, or what
 * the segment paints itself when the track has no fill.
 */
const FILL_UNDER = `(el) => {
  const fill = el.closest("[data-glide]")?.querySelector(":scope > [data-glide-fill]");
  if (!fill) return getComputedStyle(el).backgroundColor;
  const f = fill.getBoundingClientRect();
  const r = el.getBoundingClientRect();
  const under = fill.dataset.shown === "true" && Math.abs(f.left - r.left) <= 1 && Math.abs(f.top - r.top) <= 1;
  return under ? getComputedStyle(fill).backgroundColor : "rgba(0, 0, 0, 0)";
}`;

for (const scheme of ["light", "dark"] as const) {
  test(`Travel's segments light under the pointer (${scheme})`, async ({
    page,
    isMobile,
  }) => {
    test.skip(isMobile, "a pointer's hover, on a desktop");
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/schedule/travel?demo=1");
    await page
      .getByRole("button", { name: /Typical pace · no extra time/ })
      .click();
    for (const name of [/^Slower/, /^Faster/, /^\+2 min/]) {
      const segment = page.getByRole("radio", { name }).first();
      await expect(segment).toBeVisible();
      await expect(segment).not.toHaveAttribute("aria-checked", "true");
      await page.evaluate(`window.__fillUnder = ${FILL_UNDER}`);
      const rest = await segment.evaluate((el) =>
        (
          window as unknown as { __fillUnder: (el: Element) => string }
        ).__fillUnder(el),
      );
      const box = await segment.boundingBox();
      if (!box) throw new Error("not drawn");
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      // One frame after the pointer arrives: already off the rest colour.
      const hovered = await segment.evaluate(
        (el) =>
          new Promise<string>((done) =>
            requestAnimationFrame(() =>
              requestAnimationFrame(() =>
                done(
                  (
                    window as unknown as {
                      __fillUnder: (el: Element) => string;
                    }
                  ).__fillUnder(el),
                ),
              ),
            ),
          ),
      );
      expect(hovered, `${name} under the pointer`).not.toBe(rest);
      await page.mouse.move(0, 0);
    }
  });
}

// Review r10 (docs/RULES.md, C4): in dark, a hovered segment (L 0.316 on
// the 0.27 track) sat so near the current one (0.345) that hover read as
// selected. Hover is the weaker step: its lightness is at most half as far
// from the track's as the current segment's is (OKLab L, measured on the
// painted colour).
const OKLAB_L = `(colour) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const g = canvas.getContext("2d");
  g.fillStyle = colour;
  g.fillRect(0, 0, 1, 1);
  const [r, gr, b] = g.getImageData(0, 0, 1, 1).data;
  const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const [R, G, B] = [lin(r), lin(gr), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787995 * B);
  return 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
}`;

test("Travel's segments in dark: hover is clearly weaker than the current one", async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, "a pointer's hover, on a desktop");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/travel?demo=1");
  await page
    .getByRole("button", { name: /Typical pace · no extra time/ })
    .click();
  const segment = page.getByRole("radio", { name: /^Slower/ }).first();
  await expect(segment).toBeVisible();
  const box = await segment.boundingBox();
  if (!box) throw new Error("not drawn");
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(300);
  const { track, hover, current } = (await page.evaluate(`(() => {
    const L = ${OKLAB_L};
    const under = ${FILL_UNDER};
    const hovered = [...document.querySelectorAll("[role=radio]")].find((e) => e.matches(":hover"));
    const group = hovered.closest("[role=radiogroup]");
    const chosen = group.querySelector("[role=radio][aria-checked=true]");
    const bg = (e) => L(getComputedStyle(e).backgroundColor);
    return { track: bg(group), hover: L(under(hovered)), current: bg(chosen) };
  })()`)) as { track: number; hover: number; current: number };
  const hoverStep = Math.abs(hover - track);
  const currentStep = Math.abs(current - track);
  expect(hoverStep, "the hover shows").toBeGreaterThan(0.015);
  expect(
    hoverStep,
    `hover ${hover.toFixed(3)}, current ${current.toFixed(3)}, track ${track.toFixed(3)}`,
  ).toBeLessThanOrEqual(currentStep / 2);
});

// Review r10 (docs/RULES.md, L6): segments sat on half pixels (y = 161.5),
// 1px short of the track's inner height and centred in it.
test("segments sit on whole pixels", async ({ page, isMobile }) => {
  test.skip(isMobile, "Travel's pace on a desktop");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule/travel?demo=1");
  await page
    .getByRole("button", { name: /Typical pace · no extra time/ })
    .click();
  const segments = page.getByRole("radio");
  await expect(segments.first()).toBeVisible();
  const tops = await segments.evaluateAll((els) =>
    els
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => {
        const r = e.getBoundingClientRect();
        return [r.top, r.height];
      }),
  );
  expect(tops.length).toBeGreaterThan(0);
  for (const [top, height] of tops) {
    expect(Number.isInteger(top), `top ${top}`).toBe(true);
    expect(Number.isInteger(height), `height ${height}`).toBe(true);
  }
});
