import { describe, expect, it } from "vitest";
import { lineNeed, wrapsTogether } from "./wrap-together";

describe("wrapsTogether", () => {
  // "Lec  MWF 10–10:50am  IRB 0324" and "Dis  F 9–9:50am  IRB 0324".
  const lec = { widths: [28, 92, 52], gap: 6 };
  const dis = { widths: [28, 70, 52], gap: 6 };

  it("counts each part and the gaps between them", () => {
    expect(lineNeed(lec)).toBe(184);
    expect(lineNeed({ widths: [40], gap: 6 })).toBe(40);
  });

  it("keeps every line whole when they all fit", () => {
    expect(wrapsTogether([lec, dis], 200)).toBe(false);
    expect(wrapsTogether([lec, dis], 184)).toBe(false);
  });

  it("wraps every line when only the longest wouldn't fit", () => {
    // Dis (162) fits in 170; Lec (184) doesn't: both take the narrow layout.
    expect(wrapsTogether([lec, dis], 170)).toBe(true);
    expect(wrapsTogether([dis, lec], 170)).toBe(true);
  });

  it("allows half a pixel for sub-pixel text", () => {
    expect(wrapsTogether([lec], 183.6)).toBe(false);
    expect(wrapsTogether([lec], 183)).toBe(true);
  });

  it("has nothing to wrap with no lines", () => {
    expect(wrapsTogether([], 0)).toBe(false);
  });
});
