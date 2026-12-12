import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Day } from "~/core/schema";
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
import { agendaRows, defaultAgendaDay } from "./agenda";
import type { ClassEntry, Pill } from "./layout";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// A phone's calendar (docs/design/hybrid.md §2): the day's classes in order,
// with the walk between, by default; the week a tap away; and the week
// whenever a course's sections are showing, since ghosts are the grid's.

let media: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  localStorage.clear();
  useUi.setState({ calendarView: "day" });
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
    useUi.setState({ agendaDay: day });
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

  it("moves to another day, and to the week, and back", async () => {
    const { user } = await renderDemoPhone();
    await screen.findByRole("region", { name: "Monday's classes" });
    await user.click(screen.getByRole("radio", { name: /^Tuesday/ }));
    expect(
      await screen.findByRole("region", { name: "Tuesday's classes" }),
    ).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Week" }));
    expect(
      await screen.findByRole("region", { name: "Week calendar" }),
    ).toBeVisible();
    await user.click(screen.getByRole("radio", { name: "Day" }));
    expect(
      await screen.findByRole("region", { name: "Tuesday's classes" }),
    ).toBeVisible();
  });

  it("shows the week while a course's sections are on it", async () => {
    await renderDemoPhone();
    await screen.findByRole("region", { name: "Monday's classes" });
    act(() => openDrill({ kind: "course", courseCode: "CMSC351" }));
    const week = await screen.findByRole("region", { name: "Week calendar" });
    expect(
      within(week).getAllByRole("button", { name: /^Switch to 0201/ }).length,
    ).toBeGreaterThan(0);
    // No Day | Week while ghosts are showing: they're the grid's alone.
    expect(
      screen.queryByRole("radiogroup", { name: "Calendar view" }),
    ).toBeNull();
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

  it("calls today today on a weekday", async () => {
    // Wednesday, December 9, 2026.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 9, 12));
    await renderDemoPhone(null);
    const wednesday = await screen.findByRole("radio", {
      name: /^Wednesday, today,/,
    });
    expect(wednesday).toBeChecked();
    expect(wednesday).toHaveTextContent("Today");
  });
});

describe("defaultAgendaDay", () => {
  const week = ["M", "Tu", "W", "Th", "F"] as const;
  it("opens on today, or Monday on a weekend", () => {
    // 2026-12-08 is a Tuesday; 2026-12-06 a Sunday.
    expect(defaultAgendaDay(week, new Date(2026, 11, 8))).toBe("Tu");
    expect(defaultAgendaDay(week, new Date(2026, 11, 6))).toBe("M");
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
      // CMSC330's fine walk to CMSC351 isn't beside it: Travel lists it.
      [],
      // CMSC351's tight walk, from the card above; STAT400's fine one,
      // from further up, is left to Travel.
      [">tight"],
    ]);
  });
});
