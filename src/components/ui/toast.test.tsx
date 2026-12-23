import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RADIUS } from "~/ui/radius";
import { Toaster } from "~/ui/sonner";
import {
  dismissToast,
  NOTE_MS,
  noteToast,
  UNDO_MS,
  undoToast,
} from "~/ui/toast";
import { TooltipProvider } from "~/ui/tooltip";
import { sendWaitingWrites } from "~/ui/waiting-writes";

function renderToaster() {
  render(
    <TooltipProvider delayDuration={0}>
      <Toaster />
    </TooltipProvider>,
  );
}

// Sonner removes a dismissed toast on a timer; waiting keeps that timer from
// firing after the DOM is torn down.
afterEach(async () => {
  vi.useRealTimers();
  toast.dismiss();
  await waitFor(() =>
    expect(document.querySelector("[data-sonner-toast]")).toBeNull(),
  );
});

describe("undoToast", () => {
  it("ends as you sign out, which waits for what it sends", async () => {
    renderToaster();
    let answer = () => {};
    const onDone = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          answer = resolve;
        }),
    );
    const onUndo = vi.fn();
    act(() => undoToast({ id: "t", message: "Deleted", onUndo, onDone }));
    const sent = vi.fn();
    const sending = act(() => sendWaitingWrites().then(sent));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(sent).not.toHaveBeenCalled();
    answer();
    await sending;
    // Its Undo has nothing left to undo, so it's gone.
    await waitFor(() => expect(screen.queryByText("Deleted")).toBeNull());
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(onUndo).not.toHaveBeenCalled();
  });

  it("sends nothing on signing out once it's undone", async () => {
    renderToaster();
    const onDone = vi.fn();
    act(() =>
      undoToast({ id: "t", message: "Deleted", onUndo: () => {}, onDone }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    await sendWaitingWrites();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("lets Tab past Undo, and gives focus back once it's pressed", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <button type="button">Before</button>
        <Toaster />
        <button type="button">After</button>
      </TooltipProvider>,
    );
    act(() => undoToast({ id: "t", message: "Deleted", onUndo: () => {} }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    const before = screen.getByRole("button", { name: "Before" });
    act(() => before.focus());
    await userEvent.tab();
    expect(undo).toHaveFocus();
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "After" })).toHaveFocus();
    act(() => before.focus());
    await userEvent.tab();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(before).toHaveFocus());
  });

  it("says what happened, and Undo runs once and closes it", async () => {
    renderToaster();
    const onUndo = vi.fn();
    const onDone = vi.fn();
    act(() =>
      undoToast({
        id: "t",
        message: "Review deleted",
        description: "From CMSC216",
        tooltip: "Put it back",
        onUndo,
        onDone,
      }),
    );
    expect(await screen.findByText("Review deleted")).toBeInTheDocument();
    expect(screen.getByText("From CMSC216")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.queryByText("Review deleted")).not.toBeInTheDocument(),
    );
    // Undone, so it never counts as done.
    expect(onDone).not.toHaveBeenCalled();
  });

  it("is done once its time runs out without Undo", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderToaster();
    const onDone = vi.fn();
    act(() =>
      undoToast({
        id: "t",
        message: "ELMS disconnected",
        onUndo: vi.fn(),
        onDone,
      }),
    );
    await screen.findByText("ELMS disconnected");
    act(() => vi.advanceTimersByTime(UNDO_MS - 500));
    expect(onDone).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(1_000));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it("takes Tab to Undo, never to the toast round it", async () => {
    renderToaster();
    act(() =>
      undoToast({ id: "stop", message: "Task deleted", onUndo: vi.fn() }),
    );
    const undo = await screen.findByRole("button", { name: "Undo" });
    await waitFor(() =>
      expect(undo.closest("[data-sonner-toast]")).toHaveAttribute(
        "tabindex",
        "-1",
      ),
    );
    await userEvent.tab();
    expect(undo).toHaveFocus();
  });

  it("waits while Undo has focus, so a keyboard user never loses it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderToaster();
    const onDone = vi.fn();
    act(() =>
      undoToast({
        id: "t",
        message: "Removed STAT400",
        onUndo: vi.fn(),
        onDone,
      }),
    );
    const undo = await screen.findByRole("button", { name: "Undo" });
    act(() => undo.focus());
    act(() => vi.advanceTimersByTime(UNDO_MS * 2));
    expect(screen.getByText("Removed STAT400")).toBeInTheDocument();
    expect(onDone).not.toHaveBeenCalled();
  });

  it("replaces the last toast with the same id", async () => {
    renderToaster();
    act(() => undoToast({ id: "t", message: "First", onUndo: vi.fn() }));
    await screen.findByText("First");
    act(() => undoToast({ id: "t", message: "Second", onUndo: vi.fn() }));
    expect(await screen.findByText("Second")).toBeInTheDocument();
    expect(screen.queryByText("First")).not.toBeInTheDocument();
  });
});

describe("undoToast, settling", () => {
  it("sends a replaced toast's change: a new one with its id settles it", async () => {
    renderToaster();
    const firstDone = vi.fn();
    const secondDone = vi.fn();
    act(() =>
      undoToast({
        id: "t",
        message: "First",
        onUndo: vi.fn(),
        onDone: firstDone,
      }),
    );
    await screen.findByText("First");
    act(() =>
      undoToast({
        id: "t",
        message: "Second",
        onUndo: vi.fn(),
        onDone: secondDone,
      }),
    );
    expect(firstDone).toHaveBeenCalledTimes(1);
    expect(secondDone).not.toHaveBeenCalled();
  });

  it("settles a toast a note takes the place of", async () => {
    renderToaster();
    const onDone = vi.fn();
    act(() =>
      undoToast({ id: "t", message: "Watching", onUndo: vi.fn(), onDone }),
    );
    await screen.findByText("Watching");
    act(() => noteToast("Seat alerts are off right now.", { id: "t" }));
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText("Seat alerts are off right now."),
    ).toBeInTheDocument();
  });

  it("never comes back once settled, even when Undo loses focus after", async () => {
    renderToaster();
    const onUndo = vi.fn();
    const onDone = vi.fn();
    act(() => undoToast({ id: "t", message: "Removed", onUndo, onDone }));
    const undo = await screen.findByRole("button", { name: "Undo" });
    await userEvent.click(undo);
    act(() => undo.blur());
    await waitFor(() =>
      expect(screen.queryByText("Removed")).not.toBeInTheDocument(),
    );
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe("undoToast, shown again", () => {
  it("shows a new toast with the id of one that just left (Delete, Undo, Delete)", async () => {
    renderToaster();
    act(() =>
      undoToast({ id: "t", message: "Review deleted", onUndo: vi.fn() }),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Undo" }));
    // Straight away, while the first is still on its way out.
    act(() =>
      undoToast({ id: "t", message: "Review deleted", onUndo: vi.fn() }),
    );
    expect(await screen.findByText("Review deleted")).toBeInTheDocument();
    // It stays: the leaving toast doesn't take it with it.
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(screen.getByText("Review deleted")).toBeInTheDocument();
  });

  it("dismissToast takes down a toast by our id", async () => {
    renderToaster();
    act(() => undoToast({ id: "t", message: "Removed", onUndo: vi.fn() }));
    await screen.findByText("Removed");
    act(() => dismissToast("t"));
    await waitFor(() =>
      expect(screen.queryByText("Removed")).not.toBeInTheDocument(),
    );
  });
});

describe("noteToast", () => {
  it("is a quiet line with nothing to press", async () => {
    renderToaster();
    act(() => noteToast("We couldn't join. Try again."));
    expect(
      await screen.findByText("We couldn't join. Try again."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("offers Try again when retrying can help", async () => {
    renderToaster();
    const retry = vi.fn();
    act(() => noteToast("Couldn't load reviews", { id: "n", retry }));
    await userEvent.click(
      await screen.findByRole("button", { name: "Try again" }),
    );
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it("offers Reload, with its tooltip, when only a newer version can help", async () => {
    const reload = vi
      .spyOn(window.location, "reload")
      .mockImplementation(() => {});
    renderToaster();
    act(() =>
      noteToast("Terpsicle was updated. Reload to keep chatting.", {
        reload: true,
      }),
    );
    const button = await screen.findByRole("button", { name: "Reload" });
    await userEvent.hover(button);
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Reload Terpsicle to get the new version",
    );
    await userEvent.click(button);
    expect(reload).toHaveBeenCalledOnce();
    reload.mockRestore();
  });
});

describe("Toaster's shape", () => {
  // Review r8: toasts were 24px pills, and a two-line one wrapped inside a
  // pill. A toast is a small card: the container's corner (RULES §3).
  it("gives every toast the container's corner, and no other", async () => {
    renderToaster();
    act(() => {
      noteToast("Deleted Schedule B");
    });
    await screen.findByText("Deleted Schedule B");
    const el = document.querySelector("[data-sonner-toast]");
    const corners = [...(el?.classList ?? [])].filter((c) =>
      /^rounded/.test(c),
    );
    expect(corners).toEqual([RADIUS.containerForced]);
    expect(RADIUS.containerForced).toBe(`${RADIUS.container}!`);
  });
});

describe("a toast under the pointer", () => {
  const at = { clientX: 200, clientY: 700 };
  const toastEl = () => {
    const el = document.querySelector("[data-sonner-toast]");
    if (!el) throw new Error("no toast");
    return el;
  };
  /** The pointer, at rest at `at`, and a note arriving under it. */
  async function noteUnderPointer() {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderToaster();
    fireEvent.mouseMove(document.body, at);
    act(() => noteToast("Back in the queue"));
    await screen.findByText("Back in the queue");
    // What a browser says when something appears under a pointer at rest.
    fireEvent.mouseOut(document.body, { ...at, relatedTarget: toastEl() });
    fireEvent.mouseOver(toastEl(), { ...at, relatedTarget: document.body });
    fireEvent.mouseMove(toastEl(), at);
  }

  it("leaves on time when it came to a pointer at rest", async () => {
    await noteUnderPointer();
    await act(() => vi.advanceTimersByTimeAsync(NOTE_MS + 1000));
    expect(screen.queryByText("Back in the queue")).toBeNull();
  });

  it("stays while the pointer has moved over it, until it leaves", async () => {
    await noteUnderPointer();
    fireEvent.mouseMove(toastEl(), { ...at, clientX: at.clientX + 1 });
    await act(() => vi.advanceTimersByTimeAsync(NOTE_MS * 2));
    expect(screen.getByText("Back in the queue")).toBeInTheDocument();
    fireEvent.mouseOut(toastEl(), { ...at, relatedTarget: document.body });
    await act(() => vi.advanceTimersByTimeAsync(NOTE_MS + 1000));
    expect(screen.queryByText("Back in the queue")).toBeNull();
  });
});
