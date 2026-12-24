import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Day } from "~/core/schema";
import { userClock } from "~/core/time/clock";
import { openDrill } from "~/features/schedule/schedule-nav";
import { renderShell } from "~/features/schedule/test-utils";
import {
  aConnection,
  demoBlocks,
  demoCourseColors,
  demoPlan,
  demoPlans,
  fixtureTermId,
} from "~/fixtures";
import { MOBILE_QUERY } from "~/hooks/use-media-query";
import { useCatalog } from "~/state/catalog-store";
import { loadCampus } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { agendaOverlaps, agendaRows, defaultAgendaDay } from "./agenda";
import type { BlockEntry, ClassEntry, Pill } from "./layout";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// A phone's calendar (docs/design/hybrid.md §2): the day's classes in order,
// with the walk between, while its term's classes are on or once someone
// picks it (./phone-view); the week is a tap away.

let media: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  media = vi.spyOn(window, "matchMedia").mockImplementation(
    (query) =>
      ({
        matches: query === MOBILE_QUERY,
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }) as unknown as MediaQueryList,
  );
});
afterEach(() => media.mockRestore());

/** `day`: the day the agenda shows, or null for where it opens on its own. */
async function renderDemoPhone(day: Day | null = "M") {
  const view = await renderShell();
  await act(async () => {
    useWorkspace.setState({
      plans: [...demoPlans],
      blocks: [...demoBlocks],
      colors: Object.fromEntries(
        demoCourseColors.map((c) => [c.courseCode, c.color]),
      ),
      activePlanByTerm: { [fixtureTermId]: demoPlan.id },
    });
    await useCatalog.getState().ensureTerm(fixtureTermId);
    await loadCampus(view.queryClient);
    // After the render, which resets the stores: the tests read Monday,
    // whatever day they run on.
    useUi.setState({
      agendaDay: day && { day, on: userClock(Date.now()).date },
      calendarView: "day",
    });
  });
  return view;
}

describe("a phone's day", () => {
  it("lists the day's classes in time order, each a way to its sections", async () => {
    await renderDemoPhone();
    const day = await screen.findByRole("region", {
      name: "Monday's classes",
    });
    const classes = within(day)
      .getAllByRole("button", { name: /^[A-Z]{4}\d{3}[A-Z]? \d{4}/ })
      .map((b) => b.getAttribute("aria-label") ?? "");
    expect(classes.length).toBeGreaterThan(1);
    expect(classes.some((name) => name.startsWith("CMSC351 0301"))).toBe(true);
    // In time order: each starts no earlier than the one before.
    const starts = classes.map((name) => {
      const m = /day (\d{1,2})(?::(\d{2}))?(am|pm) to/.exec(name);
      if (!m) throw new Error(`no time in ${name}`);
      return (
        ((Number(m[1]) % 12) + (m[3] === "pm" ? 12 : 0)) * 60 +
        Number(m[2] ?? 0)
      );
    });
    expect(starts).toEqual([...starts].sort((x, y) => x - y));
    // Where the times come from, and that walks are estimates.
    expect(within(day).getByText(/as Testudo lists them/)).toBeVisible();
    expect(
      within(day).getByText(/Walk times are Terpsicle estimates/),
    ).toBeVisible();
  });

  it("says in words which classes overlap (review round 20: two 10am classes listed with nothing marking the clash)", async () => {
    // Plan A's ENGL393 0101 overlaps CMSC330's TuTh 9:30am lecture.
    await renderDemoPhone("Tu");
    const day = await screen.findByRole("region", {
      name: "Tuesday's classes",
    });
    const card = (code: string) =>
      within(day).getAllByRole("button", {
        name: new RegExp(`^${code} \\d{4}, `),
      })[0];
    const cmsc330 = card("CMSC330");
    const engl393 = card("ENGL393");
    expect(cmsc330).toHaveAccessibleName(/, overlaps ENGL393\b/);
    expect(cmsc330).toHaveTextContent("Overlaps ENGL393");
    expect(engl393).toHaveAccessibleName(/, overlaps CMSC330\b/);
    expect(engl393).toHaveTextContent("Overlaps CMSC330");
  });

  it("moves to another day, and to the week, and back", async () => {
    const { user } = await renderDemoPhone();
    await screen.findByRole("region", { name: "Monday's classes" });
    await user.click(screen.getByRole("radio", { name: /^Tuesday/ }));
    expect(
      await screen.findByRole("region", { name: "Tuesday's classes" }),
    ).toBeVisible();
    // The phone's switch comes with its strip's code.
    await user.click(await screen.findByRole("radio", { name: "Week" }));
    expect(
      await screen.findByRole("region", { name: "Week calendar" }),
    ).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Day" }));
    expect(
      await screen.findByRole("region", { name: "Tuesday's classes" }),
    ).toBeVisible();
  });

  it("stays the day while a course is open, with the week a tap away", async () => {
    await renderDemoPhone();
    await screen.findByRole("region", { name: "Monday's classes" });
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    await screen.findByRole("button", { name: /Back to Courses/ });
    expect(
      screen.getByRole("region", { name: "Monday's classes" }),
    ).toBeVisible();
    act(() => useUi.getState().setCalendarView("week"));
    const week = await screen.findByRole("region", { name: "Week calendar" });
    expect(
      within(week).getAllByRole("button", { name: /^Switch to 0201/ }).length,
    ).toBeGreaterThan(0);
  });
});

describe("a phone's day on a weekend", () => {
  afterEach(() => vi.useRealTimers());

  it("opens on Monday, named Monday, and calls nothing today", async () => {
    // Sunday, December 6, 2026: only the clock is fixed.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 6, 12));
    await renderDemoPhone(null);
    expect(
      await screen.findByRole("region", { name: "Monday's classes" }),
    ).toBeVisible();
    const monday = screen.getByRole("radio", { name: /^Monday/ });
    expect(monday).toBeChecked();
    expect(monday).toHaveAccessibleName(/^Monday, \d+ class(es)?$/);
    expect(monday).toHaveTextContent("Mon");
    for (const day of screen.getAllByRole("radio", { name: /day/ }))
      expect(day).not.toHaveAccessibleName(/today/i);
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("opens on the weekday but calls nothing today before the term starts", async () => {
    // Wednesday, December 9, 2026: Spring 2027 starts in January.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 12));
    await renderDemoPhone(null);
    const wednesday = await screen.findByRole("radio", {
      name: /^Wednesday, \d+ class(es)?$/,
    });
    expect(wednesday).toBeChecked();
    expect(wednesday).toHaveTextContent("Wed");
    expect(screen.queryByText("Today")).toBeNull();
  });

  it("calls today today on a weekday of the term", async () => {
    // Wednesday, February 10, 2027.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 1, 10, 12));
    await renderDemoPhone(null);
    const wednesday = await screen.findByRole("radio", {
      name: /^Wednesday, today,/,
    });
    expect(wednesday).toBeChecked();
    expect(wednesday).toHaveTextContent("Today");
  });
});

describe("a phone's day as the days go by", () => {
  afterEach(() => vi.useRealTimers());

  it("is back on today the day after another was picked", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 1, 9, 12));
    await renderDemoPhone("W");
    expect(
      await screen.findByRole("radio", { name: /^Wednesday,/ }),
    ).toBeChecked();
    // Picked on Tuesday, looked at again on Thursday.
    vi.setSystemTime(new Date(2027, 1, 11, 12));
    act(() => useUi.getState().setCalendarView("week"));
    act(() => useUi.getState().setCalendarView("day"));
    expect(
      await screen.findByRole("radio", { name: /^Thursday, today,/ }),
    ).toBeChecked();
    // Nor a week on, in a page left open.
    vi.setSystemTime(new Date(2027, 1, 16, 12));
    act(() => useUi.getState().setCalendarView("week"));
    act(() => useUi.getState().setCalendarView("day"));
    expect(
      await screen.findByRole("radio", { name: /^Tuesday, today,/ }),
    ).toBeChecked();
  });

  it("calls nothing today once the term's classes are over", async () => {
    // Thursday of Spring 2027's finals.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 4, 13, 12));
    await renderDemoPhone(null);
    expect(
      await screen.findByRole("radio", { name: /^Thursday, \d class/ }),
    ).toBeChecked();
    expect(screen.queryByRole("radio", { name: /today/ })).toBeNull();
  });

  it("names a break on its day, over the classes that don't meet", async () => {
    // Wednesday of Spring 2027's spring break.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2027, 2, 17, 12));
    await renderDemoPhone(null);
    expect(
      await screen.findByRole("radio", {
        name: "Wednesday, today, Spring Break",
      }),
    ).toBeChecked();
    expect(screen.getByText("No classes meet today.")).toBeVisible();
    act(() => useUi.getState().setAgendaDay("Th", "2027-03-17"));
    expect(screen.queryByText("No classes meet today.")).toBeNull();
  });
});

describe("defaultAgendaDay", () => {
  const week = ["M", "Tu", "W", "Th", "F"] as const;
  it("opens on today, or Monday on a weekend", () => {
    expect(defaultAgendaDay(week, "Tu")).toBe("Tu");
    expect(defaultAgendaDay(week, "Su")).toBe("M");
  });
});

// Review round 14, Friday at 390: "~1 min walk" from CMSC330 to CMSC351
// sat under PSYC100, and CMSC351's "Tight" walk to MATH240 under STAT400:
// walks were matched to the cards around them by time alone.
describe("agendaRows", () => {
  const at = (key: string, start: number, end: number): ClassEntry => ({
    kind: "class",
    key: `${key}:F`,
    day: "F",
    start,
    end,
    sectionKey: key as ClassEntry["sectionKey"],
    courseCode: key.slice(0, 7) as ClassEntry["courseCode"],
    sectionCode: key.slice(8) as ClassEntry["sectionCode"],
    meetingKind: "lecture",
    building: null,
    room: null,
    online: false,
    dates: null,
    color: "violet",
  });
  const walk = (
    from: ClassEntry,
    to: ClassEntry,
    verdict: "ok" | "tight" | "insufficient",
  ): Pill => {
    const base = aConnection();
    const connection = aConnection({
      id: `${from.key}>${to.key}`,
      day: "F",
      from: { ...base.from, sectionKey: from.sectionKey, time: from.end },
      to: { ...base.to, sectionKey: to.sectionKey, time: to.start },
      gapMinutes: to.start - from.end,
      verdict,
    });
    return {
      key: connection.id,
      day: "F",
      at: (from.end + to.start) / 2,
      connection,
    };
  };
  const engl = at("ENGL393-0001", 480, 530);
  const cmsc330 = at("CMSC330-0101", 540, 590);
  const psyc = at("PSYC100-0101", 540, 590);
  const cmsc351 = at("CMSC351-0101", 600, 650);
  const stat = at("STAT400-0111", 600, 650);
  const math = at("MATH240-0111", 660, 710);
  const pills = [
    walk(engl, cmsc330, "insufficient"),
    walk(engl, psyc, "tight"),
    walk(cmsc330, cmsc351, "ok"),
    walk(psyc, stat, "ok"),
    walk(cmsc351, math, "tight"),
    walk(stat, math, "ok"),
  ];

  it("puts each walk between its own two classes, never by time alone", () => {
    const rows = agendaRows([engl, cmsc330, psyc, stat, cmsc351, math], pills);
    const keyOf = (e: { key: string }) => e.key.slice(0, 7);
    // In time order; of two at once, the one the card above walks to.
    expect(rows.map((r) => keyOf(r.item))).toEqual([
      "ENGL393",
      "CMSC330",
      "PSYC100",
      "STAT400",
      "CMSC351",
      "MATH240",
    ]);
    for (const [i, row] of rows.entries())
      for (const w of row.walks) {
        // Every walk is above its own class.
        expect(w.connection.to.sectionKey).toBe(row.item.key.slice(0, 12));
        const prev = rows[i - 1]?.item;
        // Unnamed, it leaves from the card just above.
        if (w.from === null)
          expect(w.connection.from.sectionKey).toBe(prev?.key.slice(0, 12));
        else expect(w.connection.from.sectionKey.startsWith(w.from)).toBe(true);
      }
    const words = rows.map((r) =>
      r.walks.map((w) => `${w.from ?? ""}>${w.connection.verdict}`),
    );
    expect(words).toEqual([
      [],
      [">insufficient"],
      // ENGL393's tight walk to PSYC100, named: the card above is CMSC330.
      ["ENGL393>tight"],
      [">ok"],
      // CMSC330's fine walk to CMSC351 isn't beside it: Walks lists it.
      [],
      // CMSC351's tight walk, from the card above; STAT400's fine one,
      // from further up, is left to Walks.
      [">tight"],
    ]);
  });
});

// Review round 20, Wednesday at 390: STAT400 and CMSC351, both 10–10:50am,
// were listed one after the other with nothing marking the clash.
describe("agendaOverlaps", () => {
  const at = (
    key: string,
    start: number,
    end: number,
    dates: ClassEntry["dates"] = null,
  ): ClassEntry => ({
    kind: "class",
    key: `${key}:${start}:W`,
    day: "W",
    start,
    end,
    sectionKey: key as ClassEntry["sectionKey"],
    courseCode: key.slice(0, 7) as ClassEntry["courseCode"],
    sectionCode: key.slice(8) as ClassEntry["sectionCode"],
    meetingKind: "lecture",
    building: null,
    room: null,
    online: false,
    dates,
    color: "violet",
  });

  it("names what each class overlaps, and nothing for back-to-back ones", () => {
    const stat = at("STAT400-0111", 600, 650);
    const cmsc = at("CMSC351-0101", 600, 650);
    const engl = at("ENGL101-0702", 650, 700);
    const lunch: BlockEntry = {
      kind: "block",
      key: "lunch:W",
      day: "W",
      start: 640,
      end: 700,
      blockId: "blk_lunch" as BlockEntry["blockId"],
      label: "Lunch",
    };
    const overlaps = agendaOverlaps([engl, cmsc, stat, lunch]);
    expect(overlaps.get(stat.key)).toEqual(["CMSC351", "Lunch"]);
    expect(overlaps.get(cmsc.key)).toEqual(["STAT400", "Lunch"]);
    // 10:50 to 11:40 starts as the others end: no overlap with them.
    expect(overlaps.get(engl.key)).toEqual(["Lunch"]);
    expect(overlaps.has(lunch.key)).toBe(false);
  });

  it("leaves out a class just removed, and summer sections whose dates never meet", () => {
    const a = at("CMSC351-0101", 600, 650, {
      start: "2027-06-01",
      end: "2027-07-09",
    });
    const b = at("STAT400-0111", 600, 650, {
      start: "2027-07-12",
      end: "2027-08-20",
    });
    const gone: ClassEntry = { ...at("MATH240-0101", 600, 650), removed: true };
    const overlaps = agendaOverlaps([a, b, gone]);
    expect(overlaps.size).toBe(0);
  });
});
