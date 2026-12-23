import { describe, expect, it } from "vitest";
import { aConnection } from "~/fixtures";
import {
  badgeLabel,
  blockLabel,
  classLabel,
  ghostName,
  moreLabel,
  pillLabel,
} from "./labels";
import type { BlockEntry, ClassEntry, GhostEntry } from "./layout";

const lecture: ClassEntry = {
  kind: "class",
  key: "CMSC351-0301:0:M",
  day: "M",
  start: 660,
  end: 710,
  sectionKey: "CMSC351-0301",
  courseCode: "CMSC351",
  sectionCode: "0301",
  meetingKind: "lecture",
  building: "CSI",
  room: "1115",
  online: false,
  color: "violet",
  dates: null,
};

const ghost: GhostEntry = {
  kind: "ghost",
  key: "g",
  day: "W",
  start: 840,
  end: 890,
  sectionKey: "CMSC351-0201",
  sectionCodes: ["0201"],
  sameTimes: true,
  instructors: "Jada Abernathy",
  meetingKind: "lecture",
  full: false,
  overlaps: true,
  overlapsWith: "MATH140",
  switches: true,
  previewed: false,
  previewCode: null,
  when: {},
  dates: null,
  datesOf: {},
  conflicts: { "0201": ["MATH140"] },
  color: "violet",
};

describe("calendar labels", () => {
  it("names a class with its day, time in words and room", () => {
    expect(classLabel(lecture)).toBe(
      "CMSC351 0301, Monday 11am to 11:50am, CSI 1115",
    );
    expect(
      classLabel({ ...lecture, meetingKind: "discussion", online: true }),
    ).toBe("CMSC351 0301 discussion, Monday 11am to 11:50am, online");
    // Summer sessions say which part of the term they meet in.
    expect(
      classLabel({
        ...lecture,
        dates: { start: "2026-06-01", end: "2026-07-10" },
      }),
    ).toBe(
      "CMSC351 0301, Monday 11am to 11:50am, CSI 1115, meets Jun 1 to Jul 10",
    );
  });

  it("names a block with its day and time", () => {
    const block: BlockEntry = {
      kind: "block",
      key: "b:Tu",
      day: "Tu",
      start: 780,
      end: 960,
      blockId: "b",
      label: "Work",
    };
    expect(blockLabel(block)).toBe("Work, Tuesday 1pm to 4pm");
  });

  it("names a ghost as another section to switch to", () => {
    expect(ghostName(ghost, "CMSC351")).toBe(
      "Switch to 0201, another section of CMSC351: Wednesday 2pm to 2:50pm, Jada Abernathy, overlaps MATH140",
    );
    expect(
      ghostName({ ...ghost, sectionCodes: ["0201", "0202"] }, "CMSC351"),
    ).toBe(
      "0201–0202, 2 sections of CMSC351 to choose from: Wednesday 2pm to 2:50pm, overlaps MATH140. Pick one.",
    );
    expect(
      ghostName(
        {
          ...ghost,
          sectionCodes: ["0201", "0202", "0203", "0204"],
          full: true,
          overlaps: false,
        },
        "CMSC351",
      ),
    ).toBe(
      "0201–0204, 4 sections of CMSC351 to choose from: Wednesday 2pm to 2:50pm, all full. Pick one.",
    );
  });

  it("says which part of the term a ghost meets in", () => {
    expect(
      ghostName(
        {
          ...ghost,
          overlaps: false,
          dates: { start: "2026-06-01", end: "2026-07-10" },
        },
        "CMSC351",
      ),
    ).toBe(
      "Switch to 0201, another section of CMSC351: Wednesday 2pm to 2:50pm, meets Jun 1 to Jul 10, Jada Abernathy",
    );
  });

  it("names a ghost as a section to add when the course isn't on the schedule", () => {
    expect(ghostName({ ...ghost, switches: false }, "CMSC351")).toBe(
      "Add 0201, a section of CMSC351: Wednesday 2pm to 2:50pm, Jada Abernathy, overlaps MATH140",
    );
  });

  it("says a shared plan's ghosts can't be switched to", () => {
    expect(ghostName(ghost, "CMSC351", { readOnly: true })).toBe(
      "0201, another section of CMSC351: Wednesday 2pm to 2:50pm, Jada Abernathy, overlaps MATH140. Save a copy to change sections.",
    );
  });

  it("names a travel pill by its walk and verdict", () => {
    expect(pillLabel(aConnection())).toBe(
      "8 min walk, tight. ESJ to CSI, 10 minutes between classes.",
    );
    expect(
      pillLabel(aConnection({ walkMinutes: null, verdict: "unknown" })),
    ).toBe("No route data yet. ESJ to CSI.");
  });

  it("names a walk badge by each walk into its class, worst first", () => {
    expect(badgeLabel([aConnection({ walkMinutes: 9 })])).toBe(
      "Tight walk: 9 of 10 min from STAT400, ESJ to CSI",
    );
    expect(
      badgeLabel([
        aConnection({ walkMinutes: 16, verdict: "insufficient" }),
        aConnection(),
      ]),
    ).toBe(
      "Not enough time to walk: 16 of 10 min from STAT400, ESJ to CSI; Tight walk: 8 of 10 min from STAT400, ESJ to CSI",
    );
  });
});

describe("moreLabel", () => {
  const block: BlockEntry = {
    kind: "block",
    key: "work:M",
    day: "M",
    start: 660,
    end: 720,
    blockId: "work",
    label: "Work",
  };
  const more = (items: (ClassEntry | BlockEntry)[]) =>
    moreLabel({
      kind: "more",
      key: "more:M",
      day: "M",
      start: 660,
      end: 720,
      alone: true,
      items,
    });

  it("starts with the words it shows, then when, then the rest", () => {
    expect(
      more([
        lecture,
        { ...lecture, key: "s", courseCode: "STAT400" },
        { ...lecture, key: "p", courseCode: "PSYC100" },
      ]),
    ).toBe("CMSC351 +2, Monday 11am to 12pm: STAT400, PSYC100");
  });

  it("names its first class whatever comes before it, and counts blocks alone", () => {
    expect(more([block, lecture])).toBe(
      "CMSC351 +1, Monday 11am to 12pm: Work",
    );
    expect(more([block, { ...block, key: "gym", label: "Gym" }])).toBe(
      "2 at this time, Monday 11am to 12pm: Work, Gym",
    );
  });
});
