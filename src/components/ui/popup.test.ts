import { describe, expect, it } from "vitest";
import { readTokens } from "~/lib/brand/css-tokens";
import { MENU_POPUP, MENU_SEPARATOR, POPUP_SCROLL } from "./popup";

// A popup's own lines and height (docs/RULES.md, K5): its separators are the
// app's one hairline, as strong on a menu as everywhere else, and its height
// is the room it has, with a cue where it scrolls.

const STYLES =
  Object.values(
    import.meta.glob<string>("/src/styles.css", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  )[0] ?? "";
const THEMES = readTokens(STYLES);

function rgb(value: string | undefined): [number, number, number] {
  const m = /^#([0-9a-f]{6})$/i.exec(value ?? "");
  if (!m?.[1]) throw new Error(`Not a #rrggbb color: ${value}`);
  const n = Number.parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance([r, g, b]: [number, number, number]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
function contrast(a: [number, number, number], b: [number, number, number]) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return ((x ?? 0) + 0.05) / ((y ?? 0) + 0.05);
}

/** The separator's color on a menu: its token at its opacity, blended. */
function separatorOn(theme: "light" | "dark") {
  const m = /\bbg-([\w-]+?)(?:\/(\d+))?(?=\s|$)/.exec(MENU_SEPARATOR);
  const token = m?.[1] ?? "";
  const share = m?.[2] ? Number(m[2]) / 100 : 1;
  const line = rgb(THEMES[theme][token]);
  const card = rgb(THEMES[theme].popover);
  return {
    token,
    ratio: contrast(
      line.map((c, i) =>
        Math.round(c * share + (card[i] ?? 0) * (1 - share)),
      ) as [number, number, number],
      card,
    ),
  };
}

describe("a menu's separator", () => {
  it("is the one hairline at full strength, in both themes", () => {
    for (const theme of ["light", "dark"] as const) {
      const { token, ratio } = separatorOn(theme);
      expect(token, theme).toBe("hairline");
      // As strong as a hairline anywhere on the menu's card: 1.36:1 in dark
      // (review round 7: at half it was 1.15:1).
      const hairline = contrast(
        rgb(THEMES[theme].hairline),
        rgb(THEMES[theme].popover),
      );
      expect(ratio, theme).toBeCloseTo(hairline, 2);
      expect(ratio, theme).toBeGreaterThan(1.3);
    }
  });
});

describe("a list popup's height", () => {
  it("is the room it has, with a cue where it scrolls, never a fixed cap", () => {
    const classes = MENU_POPUP.split(" ");
    for (const c of POPUP_SCROLL.split(" ")) expect(classes).toContain(c);
    expect(classes).toContain("max-h-(--available-height)!");
    expect(classes).toContain("scroll-cue");
    expect(MENU_POPUP).not.toMatch(/\bmax-h-\d/);
    expect(STYLES).toMatch(/@utility scroll-cue\s*\{/);
  });
});
