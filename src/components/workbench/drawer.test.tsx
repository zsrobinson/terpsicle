import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { describe, expect, it } from "vitest";
import type { DrawerSnap } from "~/core/schema";
import { Sheet, SheetTitle } from "~/ui/sheet";
import { SheetIndent } from "~/ui/sheet-indent";
import { TooltipProvider } from "~/ui/tooltip";
import { WorkbenchDrawer } from "./drawer";

function Harness({
  start = "half",
  drawer = true,
  status = "4 courses, 14 credits",
  corner,
  note,
}: {
  start?: DrawerSnap;
  drawer?: boolean;
  status?: string | null;
  corner?: ReactNode;
  note?: string;
}) {
  const [snap, setSnap] = useState<DrawerSnap>(start);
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
            getSnap={() => snap}
            onSnap={setSnap}
            title="Sidebar"
            peek={{ name: "Courses", status }}
            corner={corner ?? null}
            note={note}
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

  it("says its note beside the grabber at half, and not over the canvas at full", async () => {
    const { unmount } = render(
      <Harness note="Tap a section above to add it" />,
    );
    await drawer();
    expect(screen.getByText("Tap a section above to add it")).toBeVisible();
    unmount();
    render(<Harness start="full" note="Tap a section above to add it" />);
    await drawer();
    expect(screen.queryByText("Tap a section above to add it")).toBeNull();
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
    render(
      <Harness start="peek" corner={<button type="button">Week</button>} />,
    );
    const el = await drawer();
    screen.getByRole("button", { name: PEEK }).focus();
    await user.keyboard("{Enter}");
    expect(el).toHaveAttribute("data-snap", "half");
    const grabber = screen.getByRole("button", { name: "Raise the panel" });
    expect(grabber).toHaveFocus();
    // The corner shows beside it at half, and not at full.
    expect(screen.getByRole("button", { name: "Week" })).toBeVisible();
    await user.keyboard("{Enter}");
    expect(el).toHaveAttribute("data-snap", "full");
    // The same button, not a new one: it stayed where it was in the tree.
    expect(screen.getByRole("button", { name: "Lower the panel" })).toBe(
      grabber,
    );
    expect(grabber).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Week" })).toBeNull();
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
});
