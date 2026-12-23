import { describe, expect, it } from "vitest";
import {
  aCourse,
  aMeeting,
  aPlan,
  aPlanCourse,
  aSeatTuple,
  aSection,
  snapshotOf,
} from "~/fixtures";
import { buildCatalogIndex, sectionRef } from "../catalog/catalog-index";
import { buildFitContext } from "../fit/fit";
import {
  type Course,
  DEFAULT_TRAVEL_SETTINGS,
  type PlanCourse,
  type SeatTuple,
  type SectionKey,
  seatCountsFromTuple,
} from "../schema";
import { EMPTY_CAMPUS } from "../travel/campus";
import {
  backupSection,
  registrationOrder,
  sectionsToCopy,
} from "./registration";
import {
  canWatchSeats,
  courseSeatTotals,
  seatCounts,
  seatLevel,
  seatStatus,
} from "./seats";

/** A plan course placed in one of `course`'s sections, snapshotted as it is now. */
function placed(course: Course, sectionCode: string): PlanCourse {
  const section = course.sections.find((s) => s.code === sectionCode);
  if (!section) throw new Error(`${course.code} has no section ${sectionCode}`);
  return aPlanCourse({
    courseCode: course.code,
    sectionCode,
    snapshot: snapshotOf(section),
  });
}

const TERM = "202701";
const counts = (
  open: number,
  total: number,
  waitlist: number | null = 0,
  holdfile: number | null = null,
) => seatCountsFromTuple(aSeatTuple({ open, total, waitlist, holdfile }));

describe("seat words", () => {
  it.each([
    [counts(12, 36), "open", "Seats 36 · Open 12 · Waitlist 0"],
    [counts(6, 36), "open", "Seats 36 · Open 6 · Waitlist 0"],
    [counts(5, 36), "low", "Seats 36 · Open 5 · Waitlist 0"],
    [counts(2, 36), "low", "Seats 36 · Open 2 · Waitlist 0"],
    [counts(25, 300), "low", "Seats 300 · Open 25 · Waitlist 0"],
    [counts(31, 300), "open", "Seats 300 · Open 31 · Waitlist 0"],
    [counts(0, 36, 9), "full", "Seats 36 · Open 0 · Waitlist 9"],
    [counts(0, 36), "full", "Seats 36 · Open 0 · Waitlist 0"],
    [counts(0, 36, null), "full", "Seats 36 · Open 0 · Waitlist unknown"],
    // A holdfile where Testudo shows no waitlist (ARCH271).
    [
      counts(0, 36, null, 3),
      "full",
      "Seats 36 · Open 0 · Waitlist unknown · Holdfile 3",
    ],
    [
      counts(0, 36, 0, 3),
      "full",
      "Seats 36 · Open 0 · Waitlist 0 · Holdfile 3",
    ],
    [
      counts(0, 36, 9, 3),
      "full",
      "Seats 36 · Open 0 · Waitlist 9 · Holdfile 3",
    ],
    [
      counts(0, 36, null, 0),
      "full",
      "Seats 36 · Open 0 · Waitlist unknown · Holdfile 0",
    ],
    [null, "unknown", "Seats unknown"],
  ] as const)("%o is %s: %s", (c, level, words) => {
    expect(seatLevel(c)).toBe(level);
    expect(seatStatus(c).words).toBe(words);
  });

  it("fills the meter by seats taken", () => {
    expect(seatStatus(counts(12, 36)).filled).toBeCloseTo(24 / 36);
    expect(seatStatus(counts(0, 0)).filled).toBe(1);
    expect(seatStatus(null).filled).toBeNull();
  });

  it("offers the bell on low and full sections only", () => {
    expect(canWatchSeats(counts(2, 36))).toBe(true);
    expect(canWatchSeats(counts(0, 36))).toBe(true);
    expect(canWatchSeats(counts(30, 36))).toBe(false);
    expect(canWatchSeats(null)).toBe(false);
  });

  it("reads the seats map", () => {
    const seats: Record<string, SeatTuple> = {
      "CMSC351-0101": aSeatTuple({
        open: 1,
        total: 2,
        waitlist: 3,
        holdfile: 4,
      }),
    };
    expect(seatCounts(seats, "CMSC351-0101")).toEqual({
      open: 1,
      total: 2,
      waitlist: 3,
      holdfile: 4,
    });
    expect(seatCounts(seats, "CMSC351-0201")).toBeNull();
    expect(seatCounts(null, "CMSC351-0101")).toBeNull();
  });
});

describe("registration order", () => {
  it("puts the section most likely to fill first", () => {
    const refs = ["CMSC351", "CMSC330", "MATH240", "ENGL393", "STAT400"].map(
      (code) => {
        const course = aCourse({ code });
        // biome-ignore lint/style/noNonNullAssertion: builder has one section
        return sectionRef(course, course.sections[0]!);
      },
    );
    const seats: Record<string, SeatTuple> = {
      "CMSC351-0101": aSeatTuple({ open: 30, total: 100 }),
      "CMSC330-0101": aSeatTuple({ open: 3, total: 40 }),
      "MATH240-0101": aSeatTuple({ open: 0, total: 40, waitlist: 12 }),
      "STAT400-0101": aSeatTuple({ open: 3, total: 200 }),
    };
    expect(registrationOrder(refs, seats).map((r) => r.course.code)).toEqual([
      "MATH240",
      "STAT400",
      "CMSC330",
      "CMSC351",
      "ENGL393",
    ]);
  });
});

describe("what Copy all copies", () => {
  const refs = ["CMSC351", "CMSC330", "MATH240"].map((code) => {
    const course = aCourse({ code });
    // biome-ignore lint/style/noNonNullAssertion: builder has one section
    return sectionRef(course, course.sections[0]!);
  });
  const copied = (...registered: SectionKey[]) =>
    sectionsToCopy(refs, new Set(registered)).map((r) => r.course.code);

  it("is the list, in its order, without what's registered", () => {
    expect(copied()).toEqual(["CMSC351", "CMSC330", "MATH240"]);
    expect(copied("CMSC330-0101")).toEqual(["CMSC351", "MATH240"]);
  });

  it("is everything again once it's all registered", () => {
    expect(copied("CMSC351-0101", "CMSC330-0101", "MATH240-0101")).toEqual([
      "CMSC351",
      "CMSC330",
      "MATH240",
    ]);
  });
});

describe("backup section", () => {
  const other = aCourse({
    code: "CMSC330",
    sections: [aSection({ meetings: [aMeeting({ start: 600, end: 650 })] })],
  });
  const course = aCourse({
    code: "CMSC351",
    sections: [
      aSection({ code: "0101", meetings: [aMeeting({ days: ["Tu"] })] }),
      aSection({
        code: "0201",
        meetings: [aMeeting({ start: 620, end: 670 })],
      }), // overlaps CMSC330
      aSection({ code: "0301", meetings: [aMeeting({ days: ["Th"] })] }),
      aSection({
        code: "0401",
        meetings: [aMeeting({ days: ["Th"], start: 900, end: 950 })],
      }),
      aSection({
        code: "0501",
        meetings: [aMeeting({ days: ["F"], start: 900, end: 950 })],
      }),
    ],
  });
  const ctx = buildFitContext({
    plan: aPlan({
      termId: TERM,
      courses: [placed(other, "0101"), placed(course, "0101")],
    }),
    index: buildCatalogIndex(TERM, [other, course]),
    blocks: [],
    travel: DEFAULT_TRAVEL_SETTINGS,
    campus: EMPTY_CAMPUS,
  });
  // biome-ignore lint/style/noNonNullAssertion: built above
  const current = course.sections[0]!;

  it("picks a fitting section with the most open seats", () => {
    const seats: Record<string, SeatTuple> = {
      "CMSC351-0201": aSeatTuple({ open: 50, total: 50 }),
      "CMSC351-0301": aSeatTuple({ open: 4, total: 30 }),
      "CMSC351-0401": aSeatTuple({ open: 9, total: 30 }),
      "CMSC351-0501": aSeatTuple({ open: 0, total: 30 }),
    };
    expect(backupSection(ctx, course, current, seats)?.code).toBe("0401");
  });

  it("prefers unknown counts over full sections, then section order", () => {
    expect(
      backupSection(ctx, course, current, {
        "CMSC351-0301": aSeatTuple({ open: 0, total: 30 }),
      })?.code,
    ).toBe("0401");
    expect(backupSection(ctx, course, current, null)?.code).toBe("0301");
  });

  it("is null when nothing else fits", () => {
    const single = aCourse({ code: "CMSC351", sections: [current] });
    expect(backupSection(ctx, single, current, null)).toBeNull();
  });
});

describe("courseSeatTotals", () => {
  it("adds up Testudo's counts over the sections that have them", () => {
    const seats = {
      "CMSC420-0101": aSeatTuple({ open: 71, total: 140 }),
      "CMSC420-0201": aSeatTuple({ open: 0, total: 140, waitlist: 4 }),
    } as const;
    expect(
      courseSeatTotals(seats, [
        "CMSC420-0101",
        "CMSC420-0201",
        "CMSC420-0301",
      ] as SectionKey[]),
    ).toEqual({ open: 71, total: 280, sections: 2 });
  });

  it("is null when no section has counts", () => {
    expect(courseSeatTotals(null, ["CMSC420-0101"] as SectionKey[])).toBe(null);
    expect(courseSeatTotals({}, [])).toBe(null);
  });
});
