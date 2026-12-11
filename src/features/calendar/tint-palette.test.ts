import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  COURSE_COLOR_HUE,
  COURSE_PALETTE,
  courseColorTokens,
  defaultCourseColor,
  type PaletteColor,
  paintedColor,
} from "~/core/color";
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
 * Every two courses apart in OKLab (deltaEOK), part by part, by what reads
 * as two different colors at a glance, not merely a just-noticeable
 * difference (0.02). Measured for review r9 by drawing pairs of blocks side
 * by side at the calendar's size in both themes, from 0.02 to 0.10 apart:
 * fills at 0.04–0.05 still read as one color's two shades (cyan and blue
 * at 0.026 sat side by side on the preview and read as one), and from 0.06
 * they read as two colors in both themes. A ring is a 1px line, which
 * shows less of its color, so it needs more; the bars and the 8px list
 * dots are smaller still, and two only stop looking alike from 0.10.
 */
const MIN_DELTA_E = { bg: 0.06, ring: 0.07, border: 0.1 } as const;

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
      const low = COURSE_PALETTE.flatMap((id) => {
        const ratio = contrast(token(mode, courseColorTokens(id).bg), page);
        return ratio < MIN_FILL ? [`${id} ${ratio.toFixed(2)}`] : [];
      });
      expect(low).toEqual([]);
    });

    it(`draws every block's ring at least as loud as the grid's lines in ${mode}`, () => {
      const low = COURSE_PALETTE.flatMap((id) => {
        const ratio = contrast(token(mode, courseColorTokens(id).ring), page);
        return ratio < gridLine
          ? [`${id} ${ratio.toFixed(2)} < ${gridLine.toFixed(2)}`]
          : [];
      });
      expect(low).toEqual([]);
    });

    it(`keeps a block's words at 4.5:1 on its fill in ${mode}`, () => {
      const low = COURSE_PALETTE.flatMap((id) => {
        const t = courseColorTokens(id);
        const fill = token(mode, t.bg);
        return [t.fg, "muted", "faint"].flatMap((ink) => {
          const ratio = contrast(token(mode, ink), fill);
          return ratio < 4.5 ? [`${ink} on ${id} ${ratio.toFixed(2)}`] : [];
        });
      });
      expect(low).toEqual([]);
    });

    for (const part of ["bg", "ring", "border"] as const) {
      it(`keeps every two courses' ${part} visibly apart in ${mode}`, () => {
        const close = COURSE_PALETTE.flatMap((a, i) =>
          COURSE_PALETTE.slice(i + 1).flatMap((b) => {
            const d = deltaE(
              token(mode, courseColorTokens(a)[part]),
              token(mode, courseColorTokens(b)[part]),
            );
            return d < MIN_DELTA_E[part] ? [`${a}–${b} ${d.toFixed(3)}`] : [];
          }),
        );
        expect(close).toEqual([]);
      });
    }
  }

  it("gives a schedule's first courses every palette color before repeating one", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.stringMatching(/^[A-Z]{4}\d{3}$/), {
          minLength: COURSE_PALETTE.length,
          maxLength: COURSE_PALETTE.length,
        }),
        (codes) => {
          const added: PaletteColor[] = [];
          for (const code of codes) added.push(defaultCourseColor(code, added));
          expect(new Set(added).size).toBe(COURSE_PALETTE.length);
        },
      ),
    );
  });

  it("paints every stored id, retired ones too, with a palette color's tokens", () => {
    for (const id of COURSE_COLORS) {
      const painted = paintedColor(id);
      expect(COURSE_PALETTE).toContain(painted);
      expect(courseColorTokens(id)).toEqual(courseColorTokens(painted));
      for (const mode of MODES)
        expect(token(mode, courseColorTokens(id).bg), `${mode} ${id}`).toMatch(
          /^#[0-9a-f]{6}$/i,
        );
    }
  });

  it("knows each color's hue as its bar is painted", () => {
    const off = COURSE_PALETTE.flatMap((id) => {
      const [, a, b] = oklab(token("light", courseColorTokens(id).border));
      const h = ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
      return Math.abs(h - COURSE_COLOR_HUE[id]) > 2
        ? [`${id} ${h.toFixed(0)} ≠ ${COURSE_COLOR_HUE[id]}`]
        : [];
    });
    expect(off).toEqual([]);
  });
});
