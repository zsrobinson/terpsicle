import { QueryClientProvider } from "@tanstack/react-query";
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { TodoItem } from "~/core/schema";
import { aTodoItem } from "~/fixtures";
import { createTestQueryClient } from "~/state/query/testing";
import { renderInRouter } from "~/ui/test-utils";
import type { HomeClock, HomeTodo } from "./use-home";
import { WeekSection } from "./week-section";

vi.mock("~/lib/analytics", () => ({ track: vi.fn() }));

// Wednesday, September 30, 2026, at noon in New York.
const NOW = Date.parse("2026-09-30T16:00:00.000Z");
const lecture = aTodoItem({
  uid: "event-calendar-event-1",
  kind: "event",
  title: "Guest lecture",
  dueDate: "2026-09-29",
  dueAt: "2026-09-29T18:00:00.000Z",
});
const homework = aTodoItem({
  uid: "event-assignment-2",
  title: "Homework 3",
  dueDate: "2026-09-28",
  dueAt: "2026-09-29T03:59:00.000Z",
});

async function show(items: TodoItem[], done: string[]) {
  renderInRouter(
    <QueryClientProvider client={createTestQueryClient()}>
      <WeekSection
        clock={
          { now: NOW, today: "2026-09-30", dueToday: "2026-09-30" } as HomeClock
        }
        todo={
          {
            phase: "ready",
            connected: true,
            items,
            done: new Set(done),
            course: () => ({ key: "CMSC216", code: "CMSC216", label: null }),
          } as unknown as HomeTodo
        }
        weekStart="monday"
        colors={{}}
        termId="202608"
        snapshot={{}}
      />
    </QueryClientProvider>,
  );
  return within(
    await screen.findByRole("list", { name: "This week, by class" }),
  );
}

describe("a class with nothing left to do this week", () => {
  it("says so without calling a past event done, and keeps its count", async () => {
    const week = await show([lecture, homework], [homework.uid]);
    expect(week.getByText("Nothing left this week")).toBeInTheDocument();
    expect(week.getByText("1 of 2 done")).toBeInTheDocument();
    expect(week.queryByText("Guest lecture")).toBeNull();
  });

  it("is all done once everything is checked off", async () => {
    const week = await show([lecture, homework], [lecture.uid, homework.uid]);
    expect(week.getByText("All done this week")).toBeInTheDocument();
  });
});
