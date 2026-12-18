import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanetTerpTotals } from "~/core/schema";
import { someGrades } from "~/fixtures";
import { StatsRow } from "./stats-row";

// /reviews' numbers count up from 0 the first time they come into view,
// once, and with Reduce Motion they're simply there (docs/decisions.md,
// "/reviews is Terpsicle Reviews").

const TOTALS: PlanetTerpTotals = {
  courses: 4512,
  professors: 3121,
  reviews: 21044,
  grades: 100,
  counts: someGrades(),
};

/** What the page shows for a label: the drawn number, not the screen reader's. */
function shown(label: string): string {
  const stat = screen.getByText(label, { selector: "dt" }).closest("div");
  return stat?.querySelector("[aria-hidden]")?.textContent ?? "";
}

let observed: ((entries: { isIntersecting: boolean }[]) => void) | null;
let frames: FrameRequestCallback[];
let reduce: boolean;

beforeEach(() => {
  observed = null;
  frames = [];
  reduce = false;
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        observed = cb;
      }
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("reduce"),
  }));
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    frames.push(cb);
    return frames.length;
  });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(performance, "now").mockReturnValue(0);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Runs the frames waiting, as at `ms` into the count. */
function frameAt(ms: number) {
  const due = frames;
  frames = [];
  act(() => {
    for (const cb of due) cb(ms);
  });
}

describe("StatsRow", () => {
  it("shows the real numbers until it comes into view, then counts up from 0 to them", () => {
    render(<StatsRow totals={TOTALS} />);
    expect(shown("Reviews")).toBe("21,044");

    act(() => observed?.([{ isIntersecting: true }]));
    frameAt(0);
    expect(shown("Reviews")).toBe("0");
    frameAt(600);
    const midway = Number(shown("Reviews").replaceAll(",", ""));
    expect(midway).toBeGreaterThan(0);
    expect(midway).toBeLessThan(21044);
    frameAt(1200);
    expect(shown("Reviews")).toBe("21,044");
    expect(frames).toEqual([]);
  });

  it("doesn't count with Reduce Motion: the numbers are simply there", () => {
    reduce = true;
    render(<StatsRow totals={TOTALS} />);
    expect(observed).toBeNull();
    expect(shown("Courses")).toBe("4,512");
    expect(shown("Professors")).toBe("3,121");
  });

  it("gives a screen reader the number, never a step of the count", () => {
    render(<StatsRow totals={TOTALS} />);
    act(() => observed?.([{ isIntersecting: true }]));
    frameAt(0);
    const stat = screen.getByText("Reviews", { selector: "dt" }).closest("div");
    expect(stat?.querySelector(".sr-only")).toHaveTextContent("21,044");
  });
});
