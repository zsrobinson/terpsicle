import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useRef, useState } from "react";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { DrawerSnap } from "~/core/schema";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { SheetIndent } from "~/ui/sheet-indent";
import { Toaster } from "~/ui/sonner";
import { noteToast, undoToast } from "~/ui/toast";
import { TooltipProvider } from "~/ui/tooltip";
import { type SnapBy, WorkbenchDrawer } from "./drawer";
import { focusInDrawer } from "./drawer-raise";

function Harness({
  start = "half",
  drawer = true,
  status = "4 courses, 14 credits",
  corner,
  action,
  onMove,
  control,
}: {
  /** Filled with a way to set the snap from outside, as a product's store does. */
  control?: { set?: (snap: DrawerSnap) => void };
  start?: DrawerSnap;
  drawer?: boolean;
  status?: string | null;
  corner?: ReactNode;
  action?: ReactNode;
  onMove?: (snap: DrawerSnap, by: SnapBy) => void;
}) {
  const [snap, setSnapState] = useState<DrawerSnap>(start);
  // Read as a store is, so a snap set in this task is the one read.
  const current = useRef(start);
  const setSnap = (next: DrawerSnap) => {
    current.current = next;
    setSnapState(next);
  };
  if (control) control.set = setSnap;
  const [sheet, setSheet] = useState(false);
  return (
    <TooltipProvider delayDuration={0}>
      <SheetIndent>
        <main>
          <p>Week calendar</p>
          <button type="button" onClick={() => setSheet(true)}>
            Account
          </button>
        </main>
        {drawer ? (
          <WorkbenchDrawer
            snap={snap}
            getSnap={() => current.current}
            onSnap={(next, by) => {
              onMove?.(next, by);
              setSnap(next);
            }}
            title="Sidebar"
            peek={{ name: "Courses", status, corner, action }}
            header={
              <nav aria-label="Tools">
                <button type="button">Search</button>
              </nav>
            }
          >
            <label>
              Search courses
              <input />
            </label>
          </WorkbenchDrawer>
        ) : null}
        <Toaster />
        <Sheet open={sheet} onOpenChange={setSheet}>
          <SheetTitle>Account</SheetTitle>
        </Sheet>
      </SheetIndent>
    </TooltipProvider>
  );
}

const drawer = () => screen.findByRole("dialog", { name: "Sidebar" });
/** The peek row: its name says the tool, then what a press does. */
const PEEK = /Raise the panel$/;
const indent = () => document.querySelector("[data-sheet-indent]");

describe("WorkbenchDrawer", () => {
  it("holds the status's place while it's counted, never a wrong number", async () => {
    render(<Harness start="peek" status={null} />);
    const row = await screen.findByRole("button", { name: PEEK });
    expect(row).toHaveAccessibleName("Courses. Raise the panel");
    expect(row.querySelector("[data-slot=skeleton]")).not.toBeNull();
    expect(row).not.toHaveTextContent(/credit/);
  });

  it("is the sidebar, open beside the page and never modal", async () => {
    render(<Harness />);
    const el = await drawer();
    expect(el).toHaveAttribute("data-workbench-drawer");
    expect(el).toHaveAttribute("data-snap", "half");
    // The page stays reachable: nothing outside is hidden or inert.
    const page = screen.getByText("Week calendar");
    expect(page.closest("[aria-hidden='true'], [inert]")).toBeNull();
    expect(screen.getByRole("button", { name: "Account" })).toBeVisible();
    // Being open doesn't scale the page back: only a sheet over it does.
    expect(indent()).not.toHaveAttribute("data-active");
    // It's part of the page, so it scales back with it under a sheet.
    expect(indent()?.contains(el)).toBe(true);
  });

  it("knows when it's as tall as it goes, which on a short screen half is too", async () => {
    render(<Harness />);
    const el = await drawer();
    expect(el).toHaveAttribute("data-snap", "half");
    expect(el).not.toHaveAttribute("data-full-height");
    // A laptop at 400% zoom.
    const tall = window.innerHeight;
    act(() => {
      window.innerHeight = 256;
      window.dispatchEvent(new Event("resize"));
    });
    try {
      await waitFor(() => expect(el).toHaveAttribute("data-full-height"));
      expect(el).toHaveAttribute("data-snap", "half");
    } finally {
      act(() => {
        window.innerHeight = tall;
        window.dispatchEvent(new Event("resize"));
      });
    }
  });

  it("scales back with the page when a sheet opens over it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await drawer();
    await user.click(screen.getByRole("button", { name: "Account" }));
    await screen.findByRole("dialog", { name: "Account" });
    await waitFor(() => expect(indent()).toHaveAttribute("data-active"));
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Account" })).toBeNull(),
    );
    // The drawer stays, where it was.
    expect(await drawer()).toHaveAttribute("data-snap", "half");
    await waitFor(() => expect(indent()).not.toHaveAttribute("data-active"));
  });

  it("doesn't close on Esc", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const el = await drawer();
    screen.getByRole("button", { name: "Raise the panel" }).focus();
    await user.keyboard("{Escape}");
    expect(el).toBeInTheDocument();
    expect(el).toHaveAttribute("data-snap", "half");
  });

  it("stays in the Tab order after focus moves to the page", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await drawer();
    const field = screen.getByRole("textbox", { name: "Search courses" });
    await user.click(field);
    screen.getByRole("button", { name: "Account" }).focus();
    expect(field).not.toHaveAttribute("tabindex");
    expect(field).not.toHaveAttribute("data-tabindex");
    expect(screen.getByRole("button", { name: "Search" })).not.toHaveAttribute(
      "tabindex",
    );
  });

  it("takes no focus when it appears", async () => {
    render(<Harness />);
    await drawer();
    expect(document.activeElement).toBe(document.body);
  });

  it("puts its snap on <html> for the shell, and takes it away", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<Harness start="peek" />);
    await drawer();
    expect(document.documentElement).toHaveAttribute(
      "data-drawer-snap",
      "peek",
    );
    await user.click(screen.getByRole("button", { name: PEEK }));
    expect(document.documentElement).toHaveAttribute(
      "data-drawer-snap",
      "half",
    );
    rerender(<Harness start="peek" drawer={false} />);
    expect(document.documentElement).not.toHaveAttribute("data-drawer-snap");
  });

  it("rests as one row that says the tool and its status", async () => {
    render(<Harness start="peek" />);
    await drawer();
    const row = screen.getByRole("button", { name: PEEK });
    expect(row).toHaveAccessibleName(
      "Courses, 4 courses, 14 credits. Raise the panel",
    );
    expect(row).toHaveAttribute("data-drawer-peek");
    // The header (the tool strip) waits for the drawer to rise.
    expect(screen.queryByRole("navigation", { name: "Tools" })).toBeNull();
  });

  it("shows its header under the grabber once raised", async () => {
    render(<Harness />);
    await drawer();
    expect(screen.getByRole("navigation", { name: "Tools" })).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Raise the panel" }),
    ).not.toHaveAttribute("data-drawer-peek");
  });

  it("steps peek → half → full → peek with the grabber", async () => {
    const user = userEvent.setup();
    render(<Harness start="peek" />);
    const el = await drawer();
    await user.click(screen.getByRole("button", { name: PEEK }));
    expect(el).toHaveAttribute("data-snap", "half");
    await user.click(screen.getByRole("button", { name: "Raise the panel" }));
    expect(el).toHaveAttribute("data-snap", "full");
    await user.click(screen.getByRole("button", { name: "Lower the panel" }));
    expect(el).toHaveAttribute("data-snap", "peek");
  });

  it("keeps a keyboard on its handle as it steps peek → half → full", async () => {
    const user = userEvent.setup();
    render(<Harness start="peek" />);
    const el = await drawer();
    screen.getByRole("button", { name: PEEK }).focus();
    await user.keyboard("{Enter}");
    expect(el).toHaveAttribute("data-snap", "half");
    const grabber = screen.getByRole("button", { name: "Raise the panel" });
    expect(grabber).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(el).toHaveAttribute("data-snap", "full");
    // The same button, not a new one: it stayed where it was in the tree.
    expect(screen.getByRole("button", { name: "Lower the panel" })).toBe(
      grabber,
    );
    expect(grabber).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(el).toHaveAttribute("data-snap", "peek");
    expect(screen.getByRole("button", { name: PEEK })).toHaveFocus();
  });

  it("rises from peek when something inside takes focus", async () => {
    const user = userEvent.setup();
    render(<Harness start="peek" />);
    const el = await drawer();
    await user.click(screen.getByRole("textbox", { name: "Search courses" }));
    expect(el).toHaveAttribute("data-snap", "half");
  });

  it("tells a person's move from focus's", async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    render(<Harness start="peek" onMove={onMove} />);
    await drawer();
    await user.click(screen.getByRole("textbox", { name: "Search courses" }));
    expect(onMove).toHaveBeenLastCalledWith("half", "focus");
    await user.click(screen.getByRole("button", { name: "Raise the panel" }));
    expect(onMove).toHaveBeenLastCalledWith("full", "person");
  });

  it("is all the way up when code focuses a field in it on a phone", async () => {
    // Safari measures the field as it's focused, for its keyboard's pan.
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(pointer: coarse)",
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    try {
      render(<Harness start="half" />);
      const el = await drawer();
      const field = screen.getByRole<HTMLInputElement>("textbox", {
        name: "Search courses",
      });
      let atFocus = "";
      field.addEventListener("focus", () => {
        atFocus = el.style.transform;
      });
      act(() => focusInDrawer(field));
      expect(atFocus).toBe("translateY(0px)");
      expect(field).toHaveFocus();
      await waitFor(() => expect(el).toHaveAttribute("data-snap", "full"));
    } finally {
      media.mockRestore();
    }
  });

  it("never rests at full's place under another snap set after its raise", async () => {
    // A field's focus raises the drawer to full at once, with its place set
    // inline. Something else may set the snap right after: a product's move
    // as the same commit lands (Schedule's empty card), or a raise that
    // lands back where it was. That snap wins, and the place goes with it.
    const media = vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(pointer: coarse)",
          media: query,
          addEventListener: () => {},
          removeEventListener: () => {},
        }) as unknown as MediaQueryList,
    );
    const frame = () =>
      act(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    try {
      for (const [after, when] of [
        ["half", "in the same task"],
        ["peek", "in the same task"],
        ["half", "after full has rendered"],
      ] as const) {
        const control: { set?: (snap: DrawerSnap) => void } = {};
        const { unmount } = render(<Harness start="half" control={control} />);
        const el = await drawer();
        const field = screen.getByRole("textbox", { name: "Search courses" });
        if (when === "in the same task")
          act(() => {
            field.focus();
            control.set?.(after);
          });
        else {
          act(() => field.focus());
          expect(el).toHaveAttribute("data-snap", "full");
          act(() => control.set?.(after));
        }
        await frame();
        expect(el, `${after} ${when}`).toHaveAttribute("data-snap", after);
        expect(el.style.transform, `${after} ${when}`).toBe("");
        expect(el.style.transition, `${after} ${when}`).toBe("");
        unmount();
      }
    } finally {
      media.mockRestore();
    }
  });
});

// A message never locks the drawer (docs/decisions.md, "One thing floats over
// the week"): at rest it's the row, which still raises.
describe("WorkbenchDrawer's message", () => {
  afterEach(() => {
    toast.dismiss();
  });
  const added = (onUndo = () => {}) =>
    act(() =>
      undoToast({ id: "t", message: "Added MATH240 0101 to Fall", onUndo }),
    );
  const row = () => screen.findByRole("button", { name: PEEK });

  it("is the resting row's words, and a tap on them raises the drawer", async () => {
    const user = userEvent.setup();
    render(<Harness start="peek" />);
    const el = await drawer();
    added();
    expect(await row()).toHaveAccessibleName(
      "Added MATH240 0101 to Fall. Raise the panel",
    );
    expect(await row()).not.toHaveTextContent("4 courses");
    await user.click(await row());
    expect(el).toHaveAttribute("data-snap", "half");
  });

  it("has its Undo beside it, which undoes and leaves the drawer at rest", async () => {
    const user = userEvent.setup();
    const onUndo = vi.fn();
    render(
      <Harness start="peek" corner={<button type="button">Week</button>} />,
    );
    const el = await drawer();
    expect(within(el).getByRole("button", { name: "Week" })).toBeVisible();
    added(onUndo);
    await user.click(await within(el).findByRole("button", { name: "Undo" }));
    expect(onUndo).toHaveBeenCalledOnce();
    expect(el).toHaveAttribute("data-snap", "peek");
    // The row's own again, its corner too.
    await waitFor(async () =>
      expect(await row()).toHaveAccessibleName(/^Courses, /),
    );
    expect(within(el).getByRole("button", { name: "Week" })).toBeVisible();
  });

  it("takes the corner's place, never the row's own action's", async () => {
    render(
      <Harness
        start="peek"
        corner={<button type="button">Week</button>}
        action={<button type="button">Add a task</button>}
      />,
    );
    const el = await drawer();
    added();
    await within(el).findByRole("button", { name: "Undo" });
    expect(within(el).queryByRole("button", { name: "Week" })).toBeNull();
    expect(
      within(el).getByRole("button", { name: "Add a task" }),
    ).toBeVisible();
  });

  it("says a quiet note too, with nothing to press but the row", async () => {
    render(<Harness start="peek" />);
    const el = await drawer();
    act(() => noteToast("Link copied"));
    expect(await row()).toHaveAccessibleName("Link copied. Raise the panel");
    expect(within(el).queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("leaves a raised drawer's header alone: the toast is over its foot", async () => {
    render(<Harness />);
    const el = await drawer();
    added();
    await screen.findByText("Added MATH240 0101 to Fall");
    expect(within(el).queryByText("Added MATH240 0101 to Fall")).toBeNull();
    expect(within(el).getByRole("navigation", { name: "Tools" })).toBeVisible();
  });
});
