import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { toast } from "sonner";
import { beforeEach, describe, expect, it } from "vitest";
import { archivedFixtureTermId } from "~/fixtures";
import { loadStores, resetStores, TEST_TERM_ID } from "~/state/testing";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { Toaster } from "~/ui/sonner";
import { noteToast } from "~/ui/toast";
import { TooltipProvider } from "~/ui/tooltip";
import { UndoToasts } from "./undo-toasts";

let leave: () => void = () => {};
let comeBack: () => void = () => {};

/** The page: the toaster stays; the scheduler (its toasts) can go. */
function Page() {
  const [scheduler, setScheduler] = useState(true);
  leave = () => setScheduler(false);
  comeBack = () => setScheduler(true);
  return (
    <TooltipProvider>
      {scheduler ? <UndoToasts /> : null}
      <Toaster />
    </TooltipProvider>
  );
}

const NOW = "2026-09-25T12:00:00.000Z";
const names = () => useWorkspace.getState().plans.map((p) => p.name);

function create(id: string, label = "Created an empty schedule") {
  act(() =>
    useWorkspace
      .getState()
      .dispatch({ type: "plan/create", id, termId: "202701", now: NOW }, label),
  );
}

describe("UndoToasts", () => {
  beforeEach(() => resetStores());

  it("goes when a quieter change follows: its Undo would undo that one instead", async () => {
    render(<Page />);
    create("planAAAA");
    expect(await screen.findByRole("button", { name: "Undo" })).toBeVisible();
    act(() =>
      useWorkspace
        .getState()
        .dispatch(
          { type: "plan/rename", planId: "planAAAA", name: "Mine", now: NOW },
          "Renamed Schedule A",
          { toast: false },
        ),
    );
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Undo" })).toBeNull(),
    );
  });

  it("a double click on Undo undoes once: Redo is drawn under the second", async () => {
    const user = userEvent.setup();
    render(<Page />);
    create("planAAAA");
    create("planBBBB");
    await user.dblClick(await screen.findByRole("button", { name: "Undo" }));
    expect(names()).toEqual(["Schedule A"]);
    // A click of its own still redoes.
    await new Promise((r) => setTimeout(r, 450));
    await user.click(await screen.findByRole("button", { name: "Redo" }));
    expect(names()).toEqual(["Schedule A", "Schedule B"]);
  });

  it("says which term, for a change undone or redone out of sight", async () => {
    await loadStores();
    useUi.setState({ lastTermId: TEST_TERM_ID });
    render(<Page />);
    act(() =>
      useWorkspace.getState().dispatch(
        {
          type: "plan/create",
          id: "planAAAA",
          termId: archivedFixtureTermId,
          now: NOW,
        },
        "Copied Schedule B",
      ),
    );
    act(() => void useWorkspace.getState().undo());
    expect(await screen.findByText("Undone in Summer 2026")).toBeVisible();
    expect(screen.getByText("Copied Schedule B")).toBeVisible();
    act(() => void useWorkspace.getState().redo());
    expect(await screen.findByText("Redone in Summer 2026")).toBeVisible();
    // In sight, the week shows it.
    act(() => useUi.setState({ lastTermId: archivedFixtureTermId }));
    act(() => void useWorkspace.getState().undo());
    expect(await screen.findByText("Undone")).toBeVisible();
  });

  it("comes to the front, over a note newer than the last change's toast", async () => {
    render(<Page />);
    create("planAAAA");
    await screen.findByText("Created an empty schedule");
    act(() => noteToast("Copied 0301"));
    await screen.findByText("Copied 0301");
    create("planBBBB", "Copied Schedule A");
    const front = () =>
      document.querySelector("[data-sonner-toast][data-front=true]");
    await waitFor(() => expect(front()).toHaveTextContent("Copied Schedule A"));
    expect(screen.getByText("Copied 0301")).toBeInTheDocument();
    // Focus on Undo holds the one behind where it is, and doesn't move it.
    act(() => noteToast("Copied 0201"));
    await waitFor(() => expect(front()).toHaveTextContent("Copied 0201"));
    const undoButton = await screen.findByRole("button", { name: "Undo" });
    act(() => undoButton.focus());
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(front()).toHaveTextContent("Copied 0201");
    expect(screen.getByRole("button", { name: "Undo" })).toHaveFocus();
  });

  it("answers a press where it was made, focus and all, though a newer note is in front", async () => {
    const user = userEvent.setup();
    render(<Page />);
    create("planAAAA");
    await screen.findByText("Created an empty schedule");
    act(() => noteToast("Copied 0301"));
    await screen.findByText("Copied 0301");
    act(() => screen.getByRole("button", { name: "Undo" }).focus());
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("button", { name: "Redo" })).toHaveFocus();
    // A change from elsewhere still comes to the front.
    create("planBBBB", "Copied Schedule A");
    await waitFor(() =>
      expect(
        document.querySelector("[data-sonner-toast][data-front=true]"),
      ).toHaveTextContent("Copied Schedule A"),
    );
  });

  it("offers Undo for a change made as the last toast leaves", async () => {
    render(<Page />);
    create("planAAAA");
    await screen.findByText("Created an empty schedule");
    act(() => void toast.dismiss());
    create("planBBBB", "Duplicated Schedule A");
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(screen.getByText("Duplicated Schedule A")).toBeVisible();
  });

  it("takes its toast along when the scheduler goes (Undo elsewhere would change unsaved plans)", async () => {
    render(<Page />);
    act(() =>
      useWorkspace.getState().dispatch(
        {
          type: "plan/create",
          id: "planAAAA",
          termId: "202701",
          now: "2026-09-25T12:00:00.000Z",
        },
        "Created an empty schedule",
      ),
    );
    expect(
      await screen.findByText("Created an empty schedule"),
    ).toBeInTheDocument();
    act(() => leave());
    await waitFor(() =>
      expect(screen.queryByText("Created an empty schedule")).toBeNull(),
    );
    // Coming back is no news of it.
    await act(() => new Promise((r) => setTimeout(r, 300)));
    act(() => comeBack());
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.queryByText("Created an empty schedule")).toBeNull();
  });
});
