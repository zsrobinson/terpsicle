import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { TooltipProvider } from "~/ui/tooltip";
import { DrillBackBar } from "./back-bar";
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

afterEach(() => vi.unstubAllGlobals());

it("a drill-in's header names the course once its title has scrolled away", () => {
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
