import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import type { ReactNode } from "react";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { aTodoItem } from "~/fixtures";
import { Toaster } from "~/ui/sonner";
import { TooltipProvider } from "~/ui/tooltip";
import { TaskRow } from "./todo-item";
import {
  offerCheckUndo,
  offerDeleteUndo,
  offerUndo,
  openUndoPage,
  undoLatest,
  useJustChecked,
} from "./todo-undo";

const item = aTodoItem({ uid: "quiz-1", title: "Quiz 1" });
const elsewhere = aTodoItem({ uid: "quiz-2", title: "Quiz 2" });

const row = (
  <ul>
    <TaskRow
      item={item}
      done
      haptic={false}
      onToggle={() => {}}
      onOpen={() => {}}
      menu={null}
    />
  </ul>
);

function renderPage(children: ReactNode = row) {
  return render(
    <TooltipProvider>
      {children}
      <Toaster />
    </TooltipProvider>,
  );
}

const inRow = () => screen.queryByRole("button", { name: "Undo: Quiz 1" });

let leave = () => {};
beforeEach(() => {
  leave = openUndoPage();
});
afterEach(() => {
  while (undoLatest());
  leave();
  toast.dismiss();
});

describe("Undo at the end of a checked row (10C)", () => {
  it("shows Undo in the row that was checked, and Undo puts the check back", () => {
    renderPage();
    const undo = vi.fn();
    act(() => void offerCheckUndo("done", item, true, undo));
    const button = screen.getByRole("button", { name: "Undo: Quiz 1" });
    fireEvent.click(button);
    expect(undo).toHaveBeenCalledOnce();
    expect(inRow()).toBeNull();
    // ⌘Z has nothing left to take back.
    expect(undoLatest()).toBe(false);
  });

  it("with no row of it on screen, says so in a toast, and the last row's Undo goes", async () => {
    renderPage();
    act(() => void offerCheckUndo("done", item, true, () => {}));
    expect(inRow()).toBeVisible();
    act(() => void offerCheckUndo("done", elsewhere, true, () => {}));
    // The toast fades in.
    await waitFor(() =>
      expect(screen.getByText("Marked Quiz 2 done")).toBeVisible(),
    );
    expect(inRow()).toBeNull();
  });

  it("a row that's gone no longer counts as on screen", () => {
    renderPage().unmount();
    act(() => void offerCheckUndo("done", item, true, () => {}));
    expect(useJustChecked.getState().current).toBeNull();
  });

  it("goes when the check didn't go through", () => {
    renderPage();
    const undo = vi.fn();
    let withdraw = () => {};
    act(() => {
      withdraw = offerCheckUndo("done", item, true, undo);
    });
    act(() => withdraw());
    expect(inRow()).toBeNull();
    expect(undoLatest()).toBe(false);
    expect(undo).not.toHaveBeenCalled();
  });
});

describe("deletes", () => {
  const undone: string[] = [];
  const remove = (title: string) => {
    let withdraw = () => {};
    act(() => {
      withdraw = offerDeleteUndo("task", title, () => undone.push(title));
    });
    return () => act(withdraw);
  };
  beforeEach(() => {
    undone.length = 0;
    renderPage();
  });

  it("one after another, are one toast whose Undo puts them all back", async () => {
    remove("Essay");
    expect(await screen.findByText("Deleted Essay")).toBeVisible();
    remove("Quiz");
    expect(await screen.findByText("Deleted 2 tasks")).toBeVisible();
    expect(screen.queryByText("Deleted Essay")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(undone).toEqual(["Essay", "Quiz"]);
    // Taken back: the next one is on its own.
    remove("Lab");
    expect(await screen.findByText("Deleted Lab")).toBeVisible();
    act(() => void undoLatest());
    expect(undone).toEqual(["Essay", "Quiz", "Lab"]);
    expect(undoLatest()).toBe(false);
  });

  it("keeps ⌘Z's order when one of them doesn't go through", () => {
    const essayFailed = remove("Essay");
    remove("Quiz");
    act(
      () => void offerCheckUndo("done", item, true, () => undone.push("check")),
    );
    essayFailed();
    act(() => void undoLatest());
    expect(undone).toEqual(["check"]);
    act(() => void undoLatest());
    expect(undone).toEqual(["check", "Quiz"]);
  });

  it("takes its toast back after you've left the page, when none go through", async () => {
    const essayFailed = remove("Essay");
    const quizFailed = remove("Quiz");
    leave();
    essayFailed();
    expect(await screen.findByText("Deleted Quiz")).toBeVisible();
    quizFailed();
    await waitFor(() => expect(screen.queryByText(/^Deleted/)).toBeNull());
    leave = openUndoPage();
  });

  it("leaves the others' Undo when one doesn't go through", async () => {
    const essayFailed = remove("Essay");
    const quizFailed = remove("Quiz");
    essayFailed();
    expect(await screen.findByText("Deleted Quiz")).toBeVisible();
    quizFailed();
    await waitFor(() => expect(screen.queryByText(/^Deleted/)).toBeNull());
    expect(undoLatest()).toBe(false);
    expect(undone).toEqual([]);
  });
});

describe("⌘Z", () => {
  const offer = (id: string, undo: () => void) =>
    act(
      () =>
        void offerUndo({
          id,
          message: id,
          tooltip: "Put it back",
          onUndo: undo,
        }),
    );
  const press = () => {
    let took = false;
    act(() => {
      took = undoLatest();
    });
    return took;
  };

  it("takes back the latest change each time, in a row or in a toast, and its toast goes", async () => {
    renderPage();
    const undone: string[] = [];
    offer("delete", () => undone.push("delete"));
    act(
      () => void offerCheckUndo("done", item, true, () => undone.push("check")),
    );
    offer("hide", () => undone.push("hide"));
    expect(await screen.findByText("hide")).toBeVisible();
    expect(press()).toBe(true);
    await waitFor(() => expect(screen.queryByText("hide")).toBeNull());
    press();
    expect(inRow()).toBeNull();
    press();
    expect(undone).toEqual(["hide", "check", "delete"]);
    expect(press()).toBe(false);
  });

  it("does nothing again that the toast's button did", async () => {
    renderPage(null);
    const undo = vi.fn();
    offer("delete", undo);
    fireEvent.click(await screen.findByRole("button", { name: "Undo" }));
    expect(undo).toHaveBeenCalledOnce();
    expect(press()).toBe(false);
  });

  it("forgets a page's changes when you leave it, but for one whose toast is still up", async () => {
    renderPage();
    const deleted = vi.fn();
    const checked = vi.fn();
    offer("delete", deleted);
    act(() => void offerCheckUndo("done", item, true, checked));
    act(() => leave());
    leave = openUndoPage();
    expect(inRow()).toBeNull();
    expect(press()).toBe(true);
    expect(deleted).toHaveBeenCalledOnce();
    expect(press()).toBe(false);
    expect(checked).not.toHaveBeenCalled();
  });
});
