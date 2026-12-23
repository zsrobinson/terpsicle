import { act, render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { aFourYear } from "~/fixtures";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { addCourse } from "./actions";
import { activeDoc, INITIAL_FOUR_YEAR_STORE, useFourYear } from "./store";
import { PlanToasts } from "./toasts";

// Plan's toasts mount with its page, and the store outlives it.

const visit = (on: boolean) => (
  <TooltipProvider>
    <Toaster />
    {on ? <PlanToasts /> : null}
  </TooltipProvider>
);

const add = (code: string) => {
  const doc = activeDoc(useFourYear.getState());
  if (!doc) throw new Error("no doc");
  act(() => void addCourse(doc, code, "202608", "search"));
};

beforeEach(() => {
  const doc = aFourYear();
  useFourYear.setState({
    ...INITIAL_FOUR_YEAR_STORE,
    phase: "ready",
    history: { past: [], present: { docs: [doc] }, future: [] },
    activeId: doc.id,
  });
});

describe("PlanToasts", () => {
  it("doesn't say a change again on coming back to Plan", async () => {
    const { rerender } = render(visit(true));
    add("CMSC131");
    expect(await screen.findByText("Added CMSC131 to Fall 2026")).toBeVisible();
    rerender(visit(false));
    await waitFor(() =>
      expect(screen.queryByText("Added CMSC131 to Fall 2026")).toBeNull(),
    );
    rerender(visit(true));
    // Something new still shows, and it's the only one that does.
    add("CMSC132");
    expect(await screen.findByText("Added CMSC132 to Fall 2026")).toBeVisible();
    rerender(visit(false));
    await waitFor(() => expect(screen.queryByText(/^Added/)).toBeNull());
    rerender(visit(true));
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText(/^Added/)).toBeNull();
  });

  it("shows a change made before it mounted, as Save a copy's is", async () => {
    const { rerender } = render(visit(false));
    add("CMSC131");
    rerender(visit(true));
    expect(await screen.findByText("Added CMSC131 to Fall 2026")).toBeVisible();
  });

  it("keeps that one through StrictMode's second mount", async () => {
    const { rerender } = render(<StrictMode>{visit(false)}</StrictMode>);
    add("CMSC131");
    rerender(<StrictMode>{visit(true)}</StrictMode>);
    expect(await screen.findByText("Added CMSC131 to Fall 2026")).toBeVisible();
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getByText("Added CMSC131 to Fall 2026")).toBeVisible();
  });
});
