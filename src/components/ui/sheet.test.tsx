import { Drawer } from "@base-ui/react/drawer";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { readTokens } from "~/lib/brand/css-tokens";
import { PageHeader } from "./page-header";
import { RADIUS } from "./radius";
import { Sheet, SheetTitle } from "./sheet";
import { SheetIndent } from "./sheet-indent";
import { TooltipProvider } from "./tooltip";

function Harness({
  detents,
  startOpen = true,
}: {
  detents?: readonly ("medium" | "large")[];
  startOpen?: boolean;
}) {
  const [open, setOpen] = useState(startOpen);
  return (
    <TooltipProvider delayDuration={0}>
      <SheetIndent>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <Sheet
          open={open}
          onOpenChange={setOpen}
          detents={detents}
          data-testid="sheet"
        >
          <PageHeader
            size="panel"
            title={<SheetTitle render={<span />}>Notifications</SheetTitle>}
          />
          <p>Nothing new.</p>
          <label>
            Reply
            <input />
          </label>
        </Sheet>
      </SheetIndent>
    </TooltipProvider>
  );
}

const STYLES =
  Object.values(
    import.meta.glob<string>("/src/styles.css", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  )[0] ?? "";

describe("Sheet", () => {
  it("dims the page with black in both themes, never a light wash", async () => {
    render(<Harness />);
    await screen.findByRole("dialog");
    const backdrop = document.querySelector(".fixed.inset-0.z-40");
    expect(backdrop).toHaveClass("bg-scrim");
    const themes = readTokens(STYLES);
    for (const mode of ["light", "dark"] as const) {
      const m = /^rgb\((\d+) (\d+) (\d+) \/ ([\d.]+)\)$/.exec(
        themes[mode].scrim ?? "",
      );
      expect(m, `${mode} --scrim`).not.toBeNull();
      const [, r, g, b, alpha] = (m ?? []).map(Number);
      // Black, at enough to dim and not so much it hides the page.
      expect([r, g, b], mode).toEqual([0, 0, 0]);
      expect(alpha, mode).toBeGreaterThanOrEqual(0.15);
      expect(alpha, mode).toBeLessThanOrEqual(0.6);
    }
  });

  it("is one surface with the panes inside it, whose page color is the sheet's", async () => {
    render(<Harness />);
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveClass("bg-raised", "[--bg:var(--raised)]");
  });

  it("rounds its top concentric with the rows inside: 10px rows, 8px in", async () => {
    render(<Harness />);
    const sheet = await screen.findByRole("dialog");
    expect(RADIUS.sheetTop).toBe("rounded-t-2xl");
    expect(sheet).toHaveClass(RADIUS.sheetTop);
  });

  it("is a dialog named by its heading", async () => {
    render(<Harness />);
    const sheet = await screen.findByRole("dialog", { name: "Notifications" });
    expect(sheet).toHaveAttribute("data-slot", "sheet");
    expect(sheet).toHaveTextContent("Nothing new.");
    // The panel header's h2 is the name, not a second heading.
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("is named by a heading that has an id of its own", async () => {
    render(
      <Sheet open onOpenChange={() => undefined}>
        <SheetTitle render={<span id="plans-title" />}>Schedules</SheetTitle>
      </Sheet>,
    );
    expect(
      await screen.findByRole("dialog", { name: "Schedules" }),
    ).toHaveAttribute("aria-labelledby", "plans-title");
  });

  it("closes with Esc", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("fits what's in it, and a tap on its handle closes it", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const sheet = await screen.findByRole("dialog");
    expect(sheet).not.toHaveAttribute("data-detent");
    expect(
      screen.queryByRole("button", { name: /the sheet$/ }),
    ).not.toBeInTheDocument();
    const handle = sheet.querySelector('[data-slot="sheet-handle"]');
    if (!handle) throw new Error("no handle");
    await user.click(handle);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("with detents, opens at medium, and the grabber steps to large and back", async () => {
    const user = userEvent.setup();
    render(<Harness detents={["medium", "large"]} />);
    const sheet = await screen.findByRole("dialog");
    expect(sheet).toHaveAttribute("data-detent", "medium");
    await user.click(screen.getByRole("button", { name: "Raise the sheet" }));
    expect(sheet).toHaveAttribute("data-detent", "large");
    await user.click(screen.getByRole("button", { name: "Lower the sheet" }));
    expect(sheet).toHaveAttribute("data-detent", "medium");
  });

  it("opens at medium again, wherever it was left", async () => {
    const user = userEvent.setup();
    render(<Harness detents={["medium", "large"]} />);
    await user.click(
      await screen.findByRole("button", { name: "Raise the sheet" }),
    );
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(await screen.findByRole("dialog")).toHaveAttribute(
      "data-detent",
      "medium",
    );
  });

  it("ticks on an iPhone when the grabber's tap steps a detent, once", async () => {
    // Pretend to be an iPhone, as haptic.test.tsx does.
    const iPhone: Record<string, unknown> = {
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 26_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.5 Mobile/15E148 Safari/604.1",
      maxTouchPoints: 5,
      vibrate: undefined,
    };
    const shadowed = Object.keys(iPhone);
    for (const [key, value] of Object.entries(iPhone))
      Object.defineProperty(navigator, key, { value, configurable: true });
    try {
      const user = userEvent.setup();
      render(<Harness detents={["medium", "large"]} />);
      const sheet = await screen.findByRole("dialog");
      const grabber = screen.getByRole("button", { name: "Raise the sheet" });
      const ticks = grabber.querySelectorAll("input[data-haptic-tap]");
      expect(ticks).toHaveLength(1);
      const tick = ticks[0];
      if (!(tick instanceof HTMLElement)) throw new Error("no switch");
      await user.click(tick);
      expect(sheet).toHaveAttribute("data-detent", "large");
    } finally {
      for (const key of shadowed) Reflect.deleteProperty(navigator, key);
    }
  });

  it("goes to large when a field takes focus, before the keyboard covers it", async () => {
    const user = userEvent.setup();
    render(<Harness detents={["medium", "large"]} />);
    const sheet = await screen.findByRole("dialog");
    await user.click(screen.getByLabelText("Reply"));
    expect(sheet).toHaveAttribute("data-detent", "large");
  });

  it("marks the page behind it while it's open", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness startOpen={false} />);
    const page = container.querySelector("[data-sheet-indent]");
    expect(page).not.toHaveAttribute("data-active");
    await user.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog");
    expect(page).toHaveAttribute("data-active");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(page).not.toHaveAttribute("data-active"));
  });

  it("holds the page back from inside another drawer's provider too", async () => {
    // The workbench drawer has its own provider, which the page's indent
    // can't see; a sheet opened from it reports to the page all the same.
    const user = userEvent.setup();
    function Nested() {
      const [open, setOpen] = useState(false);
      return (
        <TooltipProvider delayDuration={0}>
          <SheetIndent>
            <Drawer.Provider>
              <button type="button" onClick={() => setOpen(true)}>
                Open
              </button>
              <Sheet open={open} onOpenChange={setOpen}>
                <SheetTitle>Reviews</SheetTitle>
              </Sheet>
            </Drawer.Provider>
          </SheetIndent>
        </TooltipProvider>
      );
    }
    const { container } = render(<Nested />);
    const page = container.querySelector("[data-sheet-indent]");
    await user.click(screen.getByRole("button", { name: "Open" }));
    await screen.findByRole("dialog", { name: "Reviews" });
    // Base UI's provider is the inner one: only the kit's hold marks it.
    expect(page).not.toHaveAttribute("data-active");
    expect(page).toHaveAttribute("data-held");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(page).not.toHaveAttribute("data-held"));
  });
});
