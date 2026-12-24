import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { useKeptFocus } from "./use-kept-focus";

function List({ rows, place }: { rows: string[]; place?: string }) {
  useKeptFocus({ row: "data-row", target: "button", place });
  return (
    <ul>
      {rows.map((name) => (
        // The place is in the key: a row that moves is a new element.
        <li key={`${name}${rows.indexOf(name)}`} data-row={name}>
          <button type="button">{name}</button>
        </li>
      ))}
    </ul>
  );
}

const focus = (name: string) =>
  act(() => screen.getByRole("button", { name }).focus());

it("gives it to the row itself when no control is named", () => {
  const Rows = ({ rows }: { rows: string[] }) => {
    useKeptFocus({ row: "data-row" });
    return rows.map((name) => (
      <article key={name} data-row={name} tabIndex={-1}>
        <button type="button">{name}</button>
      </article>
    ));
  };
  const { rerender } = render(<Rows rows={["a", "b"]} />);
  focus("a");
  rerender(<Rows rows={["b"]} />);
  expect(document.activeElement).toHaveAttribute("data-row", "b");
});

it("goes with a row that moves, and to the one in a gone row's place", () => {
  const { rerender } = render(<List rows={["a", "b", "c"]} />);
  focus("b");
  rerender(<List rows={["b", "a", "c"]} />);
  expect(document.activeElement).toHaveTextContent("b");
  rerender(<List rows={["a", "c"]} />);
  expect(document.activeElement).toHaveTextContent("a");
  focus("c");
  rerender(<List rows={["a"]} />);
  expect(document.activeElement).toHaveTextContent("a");
});

it("leaves another page of rows, and focus that's elsewhere, alone", () => {
  const { rerender } = render(<List rows={["a", "b"]} place="one" />);
  focus("a");
  rerender(<List rows={["c", "d"]} place="two" />);
  expect(document.activeElement).toBe(document.body);
  focus("d");
  act(() => {
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  });
  rerender(<List rows={["c"]} place="two" />);
  expect(document.activeElement).toBe(document.body);
});
