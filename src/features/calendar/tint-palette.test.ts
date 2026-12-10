import { describe, expect, it } from "vitest";
import { courseColorTokens } from "~/core/color";
import { COURSE_COLORS } from "~/core/schema";
import { readTokens, type Theme } from "~/lib/brand/css-tokens";

// A placed class must read clearly louder than the grid it sits on, in both
// themes (design review r7 #5: dark fills at 1.05:1 on the page, rings dimmer
// than the hour lines, violet and blue alike). Values come straight from
// src/styles.css, as tintStyle() paints them.

const STYLES =
  Object.values(
    import.meta.glob<string>("/src/styles.css", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  )[0] ?? "";
const THEMES = readTokens(STYLES);
const MODES: Theme[] = ["light", "dark"];

/** A block's fill against the page: clearly a shape, not a smudge. */
const MIN_FILL = 1.25;
/**
 * Two course fills apart by at least CSS Color 4's just-noticeable
 * difference in OKLab (deltaEOK 0.02), so neighbouring hues never read as one.
 */
const MIN_DELTA_E = 0.02;

function rgb(value: string | undefined): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(value ?? "");
  if (!m?.[1]) throw new Error(`Not a #rrggbb color: ${value}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const linear = (c: number) => {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
function luminance(value: string): number {
  const [r, g, b] = rgb(value).map(linear) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [x = 0, y = 0] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
function oklab(value: string): [number, number, number] {
  const [r, g, b] = rgb(value).map(linear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function deltaE(a: string, b: string): number {
  const [p, q] = [oklab(a), oklab(b)];
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

const token = (mode: Theme, name: string) => THEMES[mode][name] ?? "";

describe("the course palette on the calendar", () => {
  for (const mode of MODES) {
    const page = token(mode, "bg");
    // The week's hour and day lines (week-frame.tsx) are hairlines.
    const gridLine = contrast(token(mode, "hairline"), page);

    it(`stands every block's fill off the page in ${mode}`, () => {
      const low = COURSE_COLORS.flatMap((id) => {
        const ratio = contrast(token(mode, courseColorTokens(id).bg), page);
        return ratio < MIN_FILL ? [`${id} ${ratio.toFixed(2)}`] : [];
      });
      expect(low).toEqual([]);
    });

    it(`draws every block's ring at least as loud as the grid's lines in ${mode}`, () => {
      const low = COURSE_COLORS.flatMap((id) => {
        const ratio = contrast(token(mode, courseColorTokens(id).ring), page);
        return ratio < gridLine
          ? [`${id} ${ratio.toFixed(2)} < ${gridLine.toFixed(2)}`]
          : [];
      });
      expect(low).toEqual([]);
    });

    it(`keeps a block's words at 4.5:1 on its fill in ${mode}`, () => {
      const low = COURSE_COLORS.flatMap((id) => {
        const t = courseColorTokens(id);
        const fill = token(mode, t.bg);
        return [t.fg, "muted", "faint"].flatMap((ink) => {
          const ratio = contrast(token(mode, ink), fill);
          return ratio < 4.5 ? [`${ink} on ${id} ${ratio.toFixed(2)}`] : [];
        });
      });
      expect(low).toEqual([]);
    });

    it(`keeps every two course fills visibly apart in ${mode}`, () => {
      const close = COURSE_COLORS.flatMap((a, i) =>
        COURSE_COLORS.slice(i + 1).flatMap((b) => {
          const d = deltaE(
            token(mode, courseColorTokens(a).bg),
            token(mode, courseColorTokens(b).bg),
          );
          return d < MIN_DELTA_E ? [`${a}–${b} ${d.toFixed(3)}`] : [];
        }),
      );
      expect(close).toEqual([]);
    });
  }
});
