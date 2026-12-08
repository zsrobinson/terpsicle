import { act, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Day } from "~/core/schema";
import { openDrill } from "~/features/schedule/schedule-nav";
import { renderShell } from "~/features/schedule/test-utils";
import {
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
import { defaultAgendaDay } from "./agenda";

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
