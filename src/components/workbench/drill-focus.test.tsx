import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { expect, it, vi } from "vitest";
import { useDrillFocus } from "./drill-focus";

const history = vi.hoisted(() => ({ moved: () => {} }));
vi.mock("@tanstack/react-router", () => {
  const router = {
    history: {
      subscribe: (onMove: () => void) => {
        history.moved = onMove;
        return () => {};
      },
    },
  };
  return { useRouter: () => router };
});

function Workbench({ stack }: { stack: readonly string[] }) {
  const ref = useRef<HTMLDivElement>(null);
  useDrillFocus(ref, stack);
  return (
    <div ref={ref} tabIndex={-1} data-testid="panel">
      <button type="button">Row</button>
      {stack.length > 0 ? (
        <div data-layer="" data-active="" data-testid="drill" tabIndex={-1} />
      ) : null}
    </div>
  );
}

function openAndBack(beforeBack: (row: HTMLElement) => void) {
  const { rerender } = render(<Workbench stack={[]} />);
  const row = screen.getByRole("button", { name: "Row" });
  const go = (stack: string[]) => {
    act(() => history.moved());
    rerender(<Workbench stack={stack} />);
  };
  row.focus();
  go(["CMSC351"]);
  expect(screen.getByTestId("drill")).toHaveFocus();
  beforeBack(row);
  go([]);
  return row;
}

it("gives focus back to the row that opened the drill-in", () => {
  expect(openAndBack(() => {})).toHaveFocus();
});

it("gives it to the panel when that row is there but takes no focus", () => {
  openAndBack((row) => {
    // As one that isn't drawn: focus() does nothing.
    row.focus = () => {};
  });
  expect(screen.getByTestId("panel")).toHaveFocus();
});

// `/` after a reload of a course's details: nothing here opened them, and
// Search's field has the keyboard by the time they close.
it("leaves focus where a search key put it, when nothing opened the drill-in", () => {
  const { rerender } = render(<Workbench stack={["CMSC351"]} />);
  act(() => history.moved());
  const field = screen.getByRole("button", { name: "Row" });
  field.focus();
  rerender(<Workbench stack={[]} />);
  expect(field).toHaveFocus();
});
