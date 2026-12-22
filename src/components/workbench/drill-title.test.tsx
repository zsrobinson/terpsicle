import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "~/ui/tooltip";
import { DrillBackBar } from "./back-bar";
import { DrawerNoteLine, DrawerNoteProvider } from "./drawer-note";
import { DrillTitleScope, useDrillTitle } from "./drill-title";

function Title() {
  return (
    <div ref={useDrillTitle("CMSC351", "Algorithms")}>CMSC351 Algorithms</div>
  );
}

/** Says where the title is, as the browser's observer would. */
let see: (entry: {
  isIntersecting: boolean;
  bottom: number;
  height: number;
}) => void = () => {};

function watchTheTitle() {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(report: IntersectionObserverCallback) {
        see = ({ isIntersecting, bottom, height }) =>
          act(() =>
            report(
              [
                {
                  isIntersecting,
                  boundingClientRect: { bottom, height },
                } as IntersectionObserverEntry,
              ],
              this as unknown as IntersectionObserver,
            ),
          );
      }
      observe() {}
      disconnect() {}
    },
  );
}

afterEach(() => vi.unstubAllGlobals());

it("a drill-in's header names the course once its title has scrolled away", () => {
  watchTheTitle();
  const { container } = render(
    <TooltipProvider>
      <DrillTitleScope>
        <DrillBackBar
          back={{ label: "Courses", mono: false }}
          name="CMSC351"
          mono
          onBack={() => {}}
        />
        <Title />
      </DrillTitleScope>
    </TooltipProvider>,
  );
  const named = () =>
    container.querySelector("[data-scrolled-title]")?.textContent ?? null;

  see({ isIntersecting: true, bottom: 90, height: 40 });
  expect(named()).toBeNull();
  see({ isIntersecting: false, bottom: -10, height: 40 });
  expect(named()).toBe("CMSC351 Algorithms");
  // Back still says where it goes.
  expect(
    screen.getByRole("button", { name: "Back to Courses" }),
  ).toBeInTheDocument();
  see({ isIntersecting: true, bottom: 30, height: 40 });
  expect(named()).toBeNull();
  // Below the fold, or not laid out, isn't scrolled past.
  see({ isIntersecting: false, bottom: 900, height: 40 });
  expect(named()).toBeNull();
  see({ isIntersecting: false, bottom: 0, height: 0 });
  expect(named()).toBeNull();
});

it("ends in the drawer's note, until its title takes its place, then the strip's control", () => {
  watchTheTitle();
  const view = (text: string | null, of: "drill" | "tool") => (
    <TooltipProvider>
      <DrawerNoteProvider
        text={text}
        of={of}
        end={<button type="button">Week</button>}
      >
        <DrawerNoteLine at="tool" />
        <DrillTitleScope>
          <DrillBackBar
            back={{ label: "Courses", mono: false }}
            name="CMSC351"
            mono
            onBack={() => {}}
          />
          <Title />
        </DrillTitleScope>
      </DrawerNoteProvider>
    </TooltipProvider>
  );
  const { container, rerender } = render(view("Tap a section", "drill"));
  // Once: the row's, not the line a tool draws.
  expect(screen.getByText("Tap a section")).toBeVisible();
  expect(screen.getByRole("button", { name: "Week" })).toBeVisible();
  see({ isIntersecting: false, bottom: -10, height: 40 });
  expect(screen.queryByText("Tap a section")).toBeNull();
  expect(container.querySelector("[data-scrolled-title]")).toHaveTextContent(
    "CMSC351 Algorithms",
  );

  rerender(view(null, "drill"));
  expect(screen.getByRole("button", { name: "Week" })).toBeVisible();
  expect(container.querySelector("[data-scrolled-title]")).toHaveTextContent(
    "CMSC351 Algorithms",
  );

  // Closed, and still sliding away: what the drawer says is the tool's.
  rerender(view("Tap a schedule", "tool"));
  expect(
    screen.getByText("Tap a schedule").closest("[data-panel-header]"),
  ).toBe(null);
  expect(screen.queryByRole("button", { name: "Week" })).toBeNull();
});
