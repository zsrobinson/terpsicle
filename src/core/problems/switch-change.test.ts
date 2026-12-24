import { describe, expect, it } from "vitest";
import {
  aMeeting,
  anUntimedMeeting,
  aProblem,
  aSeatTuple,
  aSection,
} from "~/fixtures";
import type { Message, ProblemFix, Section } from "../schema";
import { formatDays, formatTime } from "../time/format";
import { fixesOfferedAbove, saysSeats, switchChange } from "./switch-change";

/** The words as the UI prints them. */
const words = (message: Message) =>
  message
    .map((p) =>
      p.kind === "text"
        ? p.text
        : p.kind === "days"
          ? formatDays(p.days)
          : p.kind === "time"
            ? formatTime(p.minutes)
            : p.kind === "section"
              ? p.sectionKey
              : "?",
    )
    .join("");

const lecture = aMeeting({ days: ["Tu", "Th"], start: 840, end: 915 });
const discussion = aMeeting({
  days: ["F"],
  start: 600,
  end: 650,
  kind: "discussion",
});
const now = aSection({ code: "0202", meetings: [lecture, discussion] });
const to = (
  meetings: Section["meetings"],
  rest: Partial<Section> = {},
  open: number | null = 12,
) =>
  words(
    switchChange(
      now,
      aSection({ code: "0302", meetings, ...rest }),
      open === null
        ? null
        : { "CMSC330-0302": aSeatTuple({ total: 30, open }) },
      "CMSC330-0302",
    ),
  );

describe("switchChange", () => {
  it("says the meetings that move, by day and start, and the open seats", () => {
    expect(
      to([
        { ...lecture, start: 930, end: 1005 },
        { ...discussion, start: 660, end: 710 },
      ]),
    ).toBe("TuTh 3:30pm, F 11am · Open 12");
  });

  it("leaves out what stays where it is", () => {
    expect(to([lecture, { ...discussion, start: 660, end: 710 }])).toBe(
      "F 11am · Open 12",
    );
    // One day of a meeting moves: only that day.
    expect(to([{ ...lecture, days: ["Tu", "F"] }, discussion])).toBe(
      "F 2pm · Open 12",
    );
  });

  it("gives the end where only the end changes", () => {
    expect(to([{ ...lecture, end: 930 }, discussion])).toBe(
      "TuTh 2pm–3:30pm · Open 12",
    );
  });

  it("says when nothing moves, with the new place where there's one", () => {
    expect(to([lecture, discussion])).toBe("Same times · Open 12");
    expect(
      to([lecture, { ...discussion, building: "ESJ", room: "0202" }]),
    ).toBe("Same times, in ESJ 0202 · Open 12");
    expect(
      to([
        { ...lecture, online: true, building: null, room: null },
        discussion,
      ]),
    ).toBe("Same times, online · Open 12");
  });

  it("says the dates when it's another part of the term", () => {
    const dates = { start: "2027-03-22", end: "2027-05-07" };
    expect(to([lecture, discussion], { dates })).toBe(
      "Same times, Mar 22–May 7 · Open 12",
    );
    expect(
      to([lecture, { ...discussion, start: 660, end: 710 }], { dates }),
    ).toBe("F 11am, Mar 22–May 7 · Open 12");
    expect(to([lecture], { dates })).toBe(
      "Drops F 10am, meets Mar 22–May 7 · Open 12",
    );
  });

  it("says when a class goes away", () => {
    expect(to([lecture])).toBe("Drops F 10am · Open 12");
  });

  it("says when there are no times to move to", () => {
    expect(to([])).toBe("No set times · Open 12");
    expect(to([anUntimedMeeting()], { delivery: "online-async" })).toBe(
      "Online with no set times · Open 12",
    );
  });

  it("is Testudo's zero when full, and leaves unknown seats out", () => {
    expect(to([lecture, discussion], {}, 0)).toBe("Same times · Open 0");
    expect(to([lecture, discussion], {}, null)).toBe("Same times");
  });
});

describe("saysSeats", () => {
  const fix = (seats: string): ProblemFix => ({
    kind: "switch",
    sectionKey: "CMSC330-0302",
    label: "Switch",
    change: [
      { kind: "text", text: "Same times" },
      ...(seats ? [{ kind: "text" as const, text: seats }] : []),
    ],
  });
  const open = aProblem({ id: "a", kind: "overlap", fix: fix(" · Open 12") });

  it("counts a fix's open seats, where the fix is offered", () => {
    expect(saysSeats([open])).toBe(true);
    expect(saysSeats([open], { fixes: false })).toBe(false);
    // Testudo's count isn't in: the line gives none.
    expect(saysSeats([aProblem({ kind: "overlap", fix: fix("") })])).toBe(
      false,
    );
  });

  it("counts a problem about seats, with or without a fix", () => {
    const few = aProblem({ kind: "few-seats", fix: null });
    expect(saysSeats([few], { fixes: false })).toBe(true);
  });
});

describe("fixesOfferedAbove", () => {
  const change: Message = [{ kind: "text", text: "Same times" }];
  const fix = (sectionKey: string) =>
    ({ kind: "switch", sectionKey, label: "Switch", change }) as const;

  it("keeps a shared fix's button on the first problem that offers it", () => {
    const problems = [
      aProblem({ id: "a", fix: fix("CMSC330-0302") }),
      aProblem({ id: "b", fix: null }),
      aProblem({ id: "c", fix: fix("CMSC330-0302") }),
      aProblem({ id: "d", fix: fix("CMSC351-0201") }),
    ];
    expect([...fixesOfferedAbove(problems)]).toEqual(["c"]);
  });

  it("leaves every other kind of fix where it is", () => {
    const watch = {
      kind: "watch",
      sectionKey: "CMSC351-0101",
      label: "Watch for a seat",
    } as const;
    expect(
      fixesOfferedAbove([
        aProblem({ id: "a", fix: watch }),
        aProblem({ id: "b", fix: watch }),
      ]).size,
    ).toBe(0);
  });
});
