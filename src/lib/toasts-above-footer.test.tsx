import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PanelFooter } from "~/components/panel";
import { toastsAboveStrip } from "./toasts-above-footer";

// Toasts over a phone's full drawer rest above the panel's pinned footer, and
// only the one you can see: the panels you've been to stay laid out under
// the open one (~/features/schedule/sidebar).

const FOOTER = 61;
const lift = () =>
  document.documentElement.style.getPropertyValue("--panel-footer-height");

function Drawer({ open }: { open: "generate" | "courses" }) {
  return (
    <div data-workbench-drawer="">
      <section inert={open !== "generate"}>
        <PanelFooter>Generate schedules</PanelFooter>
      </section>
      <section inert={open !== "courses"}>Courses</section>
    </div>
  );
}

beforeEach(() => {
  // jsdom lays nothing out: a footer is as tall hidden as shown, as it is in
  // a browser, and its size is reported once, as it's first observed.
  vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(
    FOOTER,
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly tell: () => void) {}
      observe() {
        this.tell();
      }
      unobserve() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("toastsAboveFooter", () => {
  it("lifts toasts by the footer of the panel that's open", () => {
    render(<Drawer open="generate" />);
    expect(screen.getByText("Generate schedules")).toBeInTheDocument();
    expect(lift()).toBe(`${FOOTER}px`);
  });

  it("adds nothing for a panel put away under another", async () => {
    const { rerender } = render(<Drawer open="generate" />);
    // Mutation observers report in a microtask.
    await act(async () => rerender(<Drawer open="courses" />));
    expect(lift()).toBe("");
    await act(async () => rerender(<Drawer open="generate" />));
    expect(lift()).toBe(`${FOOTER}px`);
  });

  it("adds nothing for one that was never open, or has gone", () => {
    const { unmount } = render(<Drawer open="courses" />);
    expect(lift()).toBe("");
    unmount();
    render(<Drawer open="generate" />).unmount();
    expect(lift()).toBe("");
  });

  it("leaves a footer outside a phone's drawer alone", () => {
    render(<PanelFooter>Generate schedules</PanelFooter>);
    expect(lift()).toBe("");
  });
});

describe("toastsAboveStrip", () => {
  const strip = () =>
    document.documentElement.style.getPropertyValue("--bottom-strip-height");

  it("lifts toasts by the strip's own height while it's there", () => {
    const { unmount } = render(<div ref={toastsAboveStrip}>No set time:</div>);
    expect(strip()).toBe(`${FOOTER}px`);
    unmount();
    expect(strip()).toBe("");
  });
});
