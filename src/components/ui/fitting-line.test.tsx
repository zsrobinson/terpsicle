import { render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { FittingLine } from "./fitting-line";

// jsdom lays nothing out: a letter is 10px wide here, and the line `room`.
let room = 0;
const resized = new Set<() => void>();
function layOut(): void {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(
    () => room,
  );
  vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockImplementation(
    function (this: HTMLElement) {
      return Math.max(room, (this.textContent ?? "").length * 10);
    },
  );
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(report: () => void) {
        resized.add(report);
      }
      observe() {}
      disconnect() {}
    },
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  resized.clear();
});

const line = () => document.querySelector("[data-fitting-form]");
const say = (...words: string[]) => (
  <FittingLine forms={words.map((w) => ({ words: w }))} />
);

it("says the longest form that fits, and the last cut where none does", () => {
  layOut();
  room = 120;
  const { rerender } = render(say("twelve chars", "seven c", "one"));
  expect(line()).toHaveTextContent("twelve chars");
  room = 70;
  rerender(say("twelve chars.", "seven c", "one"));
  expect(line()).toHaveTextContent("seven c");
  room = 10;
  rerender(say("twelve chars!", "seven c", "one"));
  expect(line()).toHaveTextContent("one");
  expect(line()).toHaveClass("truncate");
});

it("weighs them again from the longest when the words change", () => {
  layOut();
  room = 70;
  const { rerender } = render(say("twelve chars", "seven c"));
  expect(line()).toHaveTextContent("seven c");
  rerender(say("short", "s"));
  expect(line()).toHaveTextContent("short");
});

it("gets the longer form back when its own line widens", async () => {
  layOut();
  room = 70;
  render(say("twelve chars", "seven c"));
  expect(screen.getByText("seven c")).toBeInTheDocument();
  room = 120;
  for (const report of resized) report();
  expect(await screen.findByText("twelve chars")).toBeInTheDocument();
});
