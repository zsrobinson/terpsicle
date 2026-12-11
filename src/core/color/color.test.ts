import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { COURSE_COLORS } from "../schema";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  courseColorTokens,
  defaultCourseColor,
  type PaletteColor,
  paintedColor,
  RETIRED_COURSE_COLORS,
  resolveCourseColors,
} from "./color";

describe("course colors", () => {
  it("labels every stored id, a retired one by the color it paints as", () => {
    expect(Object.keys(COURSE_COLOR_LABELS)).toEqual([...COURSE_COLORS]);
    expect(COURSE_COLOR_LABELS.cyan).toBe(COURSE_COLOR_LABELS.blue);
    expect(
      new Set(COURSE_PALETTE.map((c) => COURSE_COLOR_LABELS[c])).size,
    ).toBe(COURSE_PALETTE.length);
  });

  it("keeps every stored id valid, painting a retired one as a palette color", () => {
    for (const id of COURSE_COLORS) {
      expect(COURSE_PALETTE).toContain(paintedColor(id));
    }
    for (const [retired, kept] of Object.entries(RETIRED_COURSE_COLORS)) {
      expect(COURSE_PALETTE).not.toContain(retired);
      expect(
        courseColorTokens(retired as keyof typeof RETIRED_COURSE_COLORS),
      ).toEqual(courseColorTokens(kept));
    }
  });

  it("names theme tokens, never raw colors", () => {
    expect(courseColorTokens("blue")).toEqual({
      bg: "course-blue-bg",
      ring: "course-blue-ring",
      border: "course-blue-border",
      fg: "course-blue-fg",
      dot: "course-blue-dot",
    });
  });

  it("is stable per course code", () => {
    expect(defaultCourseColor("CMSC351", [])).toBe(
      defaultCourseColor("CMSC351", []),
    );
    const firsts = new Set(
      ["CMSC131", "CMSC132", "CMSC216", "CMSC250", "CMSC330", "CMSC351"].map(
        (c) => defaultCourseColor(c, []),
      ),
    );
    expect(firsts.size).toBeGreaterThan(2);
  });

  it("picks a color the plan uses least", () => {
    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z]{4}\d{3}$/),
        fc.array(fc.constantFrom(...COURSE_COLORS), { maxLength: 25 }),
        (code, used) => {
          const pick = defaultCourseColor(code, used);
          const uses = (c: PaletteColor) =>
            used.filter((u) => paintedColor(u) === c).length;
          expect(COURSE_PALETTE).toContain(pick);
          expect(Math.min(...COURSE_PALETTE.map(uses))).toBe(uses(pick));
        },
      ),
    );
  });

  it("avoids colors already in the plan, counting a retired id as its stand-in", () => {
    const used = COURSE_PALETTE.filter((c) => c !== "pink");
    expect(defaultCourseColor("CMSC351", used)).toBe("pink");
    // cyan paints as blue, so blue counts as taken.
    const withCyan = [...used.filter((c) => c !== "blue"), "cyan" as const];
    expect(defaultCourseColor("CMSC351", withCyan)).toBe("pink");
  });
});

describe("resolveCourseColors", () => {
  it("keeps stored colors and gives every other course a distinct one", () => {
    const colors = resolveCourseColors(
      ["ENEE322", "ECON306", "BIOE221", "BMGT220"],
      { ECON306: "green" },
    );
    expect(colors.ECON306).toBe("green");
    expect(new Set(Object.values(colors)).size).toBe(4);
  });

  it("stays distinct for up to a palette's worth of uncolored courses", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.stringMatching(/^[A-Z]{4}\d{3}$/), {
          maxLength: COURSE_PALETTE.length,
        }),
        (codes) => {
          const colors = resolveCourseColors(codes, {});
          expect(new Set(Object.values(colors)).size).toBe(codes.length);
        },
      ),
    );
  });

  it("gives the same answer for the same plan", () => {
    const codes = ["CMSC351", "CMSC330", "STAT400"];
    expect(resolveCourseColors(codes, {})).toEqual(
      resolveCourseColors(codes, {}),
    );
  });

  it("moves a saved retired color off a color the schedule already paints", () => {
    // Saved before review r9: cyan and teal both paint as blue now.
    const colors = resolveCourseColors(["CMSC330", "ECON200", "HIST200"], {
      CMSC330: "cyan",
      ECON200: "blue",
      HIST200: "teal",
    });
    expect(colors.ECON200).toBe("blue");
    expect(new Set(Object.values(colors)).size).toBe(3);
    for (const c of Object.values(colors)) expect(COURSE_PALETTE).toContain(c);
  });

  it("paints a saved plum beside a violet as another color", () => {
    const colors = resolveCourseColors(["CMSC351", "MATH240"], {
      CMSC351: "violet",
      MATH240: "indigo",
    });
    expect(colors).toEqual({ CMSC351: "violet", MATH240: expect.any(String) });
    expect(colors.MATH240).not.toBe("violet");
  });

  it("keeps a retired color's stand-in when the schedule doesn't use it", () => {
    expect(resolveCourseColors(["CMSC330"], { CMSC330: "cyan" })).toEqual({
      CMSC330: "blue",
    });
  });

  it("moves no course's color when an uncolored course joins the end", () => {
    const stored = fc.dictionary(
      fc.constantFrom("AAAA100", "BBBB100", "CCCC100", "DDDD100", "EEEE100"),
      fc.constantFrom(...COURSE_COLORS),
    );
    fc.assert(
      fc.property(
        fc.uniqueArray(
          fc.constantFrom(
            "AAAA100",
            "BBBB100",
            "CCCC100",
            "DDDD100",
            "EEEE100",
            "FFFF100",
            "GGGG100",
          ),
          { minLength: 1 },
        ),
        stored,
        fc.stringMatching(/^[H-Z]{4}\d{3}$/),
        (codes, saved, added) => {
          const before = resolveCourseColors(codes, saved);
          const after = resolveCourseColors([...codes, added], saved);
          for (const code of codes) expect(after[code]).toBe(before[code]);
        },
      ),
    );
  });

  it("gives six courses six colors, and a seventh or eighth no neighbour's", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.stringMatching(/^[A-Z]{4}\d{3}$/), {
          minLength: 7,
          maxLength: 8,
        }),
        fc.array(fc.subarray(["M", "Tu", "W", "Th", "F"]), {
          minLength: 8,
          maxLength: 8,
        }),
        (codes, meetDays) => {
          const days = Object.fromEntries(
            codes.map((c, i) => [c, meetDays[i] ?? []]),
          );
          const colors = codes.map(
            (c) => resolveCourseColors(codes, {}, days)[c],
          );
          expect(new Set(colors.slice(0, 6)).size).toBe(6);
          for (let i = 1; i < colors.length; i++)
            expect(colors[i], `${codes[i - 1]} then ${codes[i]}`).not.toBe(
              colors[i - 1],
            );
        },
      ),
    );
  });

  it("repeats a color on a course that meets on other days", () => {
    const mwf = ["M", "W", "F"];
    const tuth = ["Tu", "Th"];
    const codes = [
      "CMSC131",
      "MATH140",
      "ENGL101",
      "PHYS161",
      "HIST200",
      "ECON200",
      "STAT400",
      "BMGT220",
    ];
    const days = {
      CMSC131: mwf,
      MATH140: tuth,
      ENGL101: mwf,
      PHYS161: tuth,
      HIST200: mwf,
      ECON200: tuth,
      STAT400: tuth,
      BMGT220: mwf,
    };
    // Six saved, as the plan stored them when each was added.
    const stored = resolveCourseColors(codes.slice(0, 6), {});
    const colors = resolveCourseColors(codes, stored, days);
    const holder = (code: string) =>
      codes.find((c) => c !== code && colors[c] === colors[code]) ?? "";
    // The TuTh seventh shares with a MWF course; the MWF eighth with a TuTh one.
    expect(days[holder("STAT400") as keyof typeof days]).toEqual(mwf);
    expect(days[holder("BMGT220") as keyof typeof days]).toEqual(tuth);
    expect(colors.STAT400).not.toBe(colors.ECON200);
    expect(colors.BMGT220).not.toBe(colors.STAT400);
  });
});
