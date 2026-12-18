import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { aTodoItem } from "~/fixtures";
import { TooltipProvider } from "~/ui/tooltip";
import {
  clearJustChecked,
  showUndoInRow,
  undoJustChecked,
  useJustChecked,
} from "./just-checked";
import { TaskRow } from "./todo-item";

const item = aTodoItem({ uid: "quiz-1", title: "Quiz 1" });

function renderRow() {
  return render(
    <TooltipProvider>
      <ul>
        <TaskRow
          item={item}
          done
          haptic={false}
          onToggle={() => {}}
          menu={null}
        />
      </ul>
    </TooltipProvider>,
  );
}

describe("Undo at the end of a checked row (10C)", () => {
  beforeEach(() => {
    useJustChecked.setState({ current: null });
  });

  it("shows Undo in the row that was checked, and Undo puts the check back", () => {
    renderRow();
    const undo = vi.fn();
    let shown = false;
    act(() => {
      shown = showUndoInRow({ uid: item.uid, done: true, undo });
    });
    expect(shown).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Undo: Quiz 1" }));
    expect(undo).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Undo: Quiz 1" })).toBeNull();
  });

  it("with no row of it on screen, says so, so a toast can take its place", () => {
    expect(
      showUndoInRow({ uid: "elsewhere", done: true, undo: () => {} }),
    ).toBe(false);
    expect(useJustChecked.getState().current).toBeNull();
  });

  it("the next check, or moving on, takes the last Undo away", () => {
    renderRow();
    act(() => {
      showUndoInRow({ uid: item.uid, done: true, undo: () => {} });
    });
    expect(screen.getByRole("button", { name: "Undo: Quiz 1" })).toBeVisible();
    act(() => clearJustChecked());
    expect(screen.queryByRole("button", { name: "Undo: Quiz 1" })).toBeNull();
    expect(undoJustChecked()).toBe(false);
  });

  it("a row that's gone no longer counts as on screen", () => {
    const { unmount } = renderRow();
    unmount();
    expect(showUndoInRow({ uid: item.uid, done: true, undo: () => {} })).toBe(
      false,
    );
  });
});
