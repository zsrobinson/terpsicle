import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { aMeeting } from "~/fixtures";
import { COURSE_COLORS, type CourseColor, type Meeting } from "../schema";
import {
  COURSE_COLOR_LABELS,
  COURSE_PALETTE,
  type ColoredCourse,
  colorForNewCourse,
  courseColors,
  courseColorTokens,
  meetingsNextTo,
  meetNextTo,
  nextCourseColor,
  type PaletteColor,
  paintedColor,
  RETIRED_COURSE_COLORS,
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

  it("picks a color the schedule uses least", () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...COURSE_COLORS), { maxLength: 25 }),
        (used) => {
          const pick = nextCourseColor(
            used.map((color) => ({ color, meetings: [] })),
          );
          const uses = (c: PaletteColor) =>
            used.filter((u) => paintedColor(u) === c).length;
          expect(COURSE_PALETTE).toContain(pick);
          expect(Math.min(...COURSE_PALETTE.map(uses))).toBe(uses(pick));
        },
      ),
    );
  });

  it("avoids colors already in the schedule, counting a retired id as its stand-in", () => {
    const on = (colors: readonly CourseColor[]) =>
      nextCourseColor(colors.map((color) => ({ color, meetings: [] })));
    const used = COURSE_PALETTE.filter((c) => c !== "pink");
    expect(on(used)).toBe("pink");
    // cyan paints as blue, so blue counts as taken.
    expect(on([...used.filter((c) => c !== "blue"), "cyan"])).toBe("pink");
  });
});

const mwf = (start: number, end: number): Meeting =>
  aMeeting({ days: ["M", "W", "F"], start, end });
const tuth = (start: number, end: number): Meeting =>
  aMeeting({ days: ["Tu", "Th"], start, end });

describe("meetNextTo", () => {
  it("counts overlapping and back-to-back classes on a shared day", () => {
    expect(meetNextTo([mwf(600, 650)], [mwf(630, 680)])).toBe(true);
    // 10 minutes between: MWF passing time.
    expect(meetNextTo([mwf(600, 650)], [mwf(660, 710)])).toBe(true);
    // 15 minutes between: TuTh passing time.
    expect(meetNextTo([tuth(570, 645)], [tuth(660, 735)])).toBe(true);
    expect(meetNextTo([mwf(600, 650)], [mwf(720, 770)])).toBe(false);
    expect(meetNextTo([mwf(600, 650)], [tuth(600, 650)])).toBe(false);
    expect(meetNextTo([], [mwf(600, 650)])).toBe(false);
  });

  it("counts each side-by-side meeting once per shared day", () => {
    expect(meetingsNextTo([mwf(600, 650)], [mwf(660, 710)])).toBe(3);
    expect(
      meetingsNextTo(
        [mwf(600, 650), tuth(570, 645)],
        [aMeeting({ days: ["F", "Th"], start: 540, end: 590 })],
      ),
    ).toBe(2);
    expect(meetingsNextTo([mwf(600, 650)], [tuth(600, 650)])).toBe(0);
  });
});

describe("a course's color, once it's added", () => {
  // Six courses, one of each color, in the order a schedule gave them out.
  const six: ColoredCourse[] = [
    { color: "blue", meetings: [mwf(600, 650)] },
    { color: "orange", meetings: [mwf(660, 710)] },
    { color: "green", meetings: [tuth(600, 675)] },
    { color: "violet", meetings: [mwf(840, 890)] },
    { color: "amber", meetings: [tuth(690, 765)] },
    {
      color: "pink",
      meetings: [aMeeting({ days: ["Tu"], start: 900, end: 950 })],
    },
  ];

  it("gives a schedule's first six courses six far-apart colors", () => {
    const added: ColoredCourse[] = [];
    for (const _ of COURSE_PALETTE)
      added.push({ color: nextCourseColor(added), meetings: [] });
    expect(added.map((c) => c.color)).toEqual([
      "blue",
      "orange",
      "green",
      "violet",
      "amber",
      "pink",
    ]);
  });

  it("gives a seventh a color whose course isn't beside it on the calendar", () => {
    // MWF 10am: blue's course is at the same time, orange's right after.
    // Without the meetings, blue (the palette's first a quarter turn from
    // pink) would be the pick.
    expect(nextCourseColor(six)).toBe("blue");
    expect(nextCourseColor(six, [mwf(600, 650)])).toBe("green");
  });

  it("gives an eighth one of the colors used least, again away from its neighbours", () => {
    const seven = [
      ...six,
      { color: "green" as const, meetings: [mwf(600, 650)] },
    ];
    // TuTh 10am–11:15: green's first course overlaps (and green is used
    // twice), amber's starts 15 minutes after it ends.
    expect(nextCourseColor(seven, [tuth(600, 675)])).toBe("violet");
  });

  it("paints a schedule's courses from their stored colors, and the rest as adding them would", () => {
    const courses = ["CMSC351", "MATH240", "ENGL101"].map((courseCode) => ({
      courseCode,
      meetings: [],
    }));
    expect(courseColors(courses, { CMSC351: "cyan" })).toEqual({
      CMSC351: "blue",
      MATH240: "orange",
      ENGL101: "green",
    });
  });

  it("moves no course's color when one joins the end", () => {
    const codes = [
      "AAAA100",
      "BBBB100",
      "CCCC100",
      "DDDD100",
      "EEEE100",
      "FFFF100",
      "GGGG100",
    ];
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.constantFrom(...codes), { minLength: 1 }),
        fc.dictionary(
          fc.constantFrom(...codes),
          fc.constantFrom(...COURSE_COLORS),
        ),
        fc.stringMatching(/^[H-Z]{4}\d{3}$/),
        (list, stored, added) => {
          const at = (xs: readonly string[]) =>
            courseColors(
              xs.map((courseCode) => ({
                courseCode,
                meetings: [mwf(600, 650)],
              })),
              stored,
            );
          const before = at(list);
          const after = at([...list, added]);
          for (const code of list) expect(after[code]).toBe(before[code]);
        },
      ),
    );
  });

  it("previews a course with the color adding it gives it", () => {
    const schedule = ["CMSC351", "CMSC330"].map((courseCode) => ({
      courseCode,
      meetings: [mwf(600, 650)],
    }));
    const stored = { CMSC351: "blue", CMSC330: "orange" } as const;
    expect(colorForNewCourse("STAT400", [], schedule, stored)).toBe(
      nextCourseColor(
        [
          { color: "blue", meetings: [mwf(600, 650)] },
          { color: "orange", meetings: [mwf(600, 650)] },
        ],
        [],
      ),
    );
    // A course with a color keeps it where the schedule doesn't use it...
    expect(
      colorForNewCourse("STAT400", [], schedule, {
        ...stored,
        STAT400: "pink",
      }),
    ).toBe("pink");
    // ...and takes an unused one where it does (review round 12): teal
    // paints blue, CMSC351's.
    const taken = colorForNewCourse("STAT400", [], schedule, {
      ...stored,
      STAT400: "teal",
    });
    expect(["blue", "orange"]).not.toContain(taken);
    // One already on the schedule shows its own.
    expect(colorForNewCourse("CMSC330", [], schedule, stored)).toBe("orange");
  });
});
