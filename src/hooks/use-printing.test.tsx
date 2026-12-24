import { act, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { usePrinting } from "./use-printing";

function Shows({ as }: { as: string }) {
  return usePrinting() ? <p>{as}</p> : null;
}

it("is true while the page prints, for what mounts then too", () => {
  const { rerender } = render(<Shows key="desktop" as="desktop" />);
  expect(screen.queryByText("desktop")).toBeNull();
  act(() => void window.dispatchEvent(new Event("beforeprint")));
  expect(screen.getByText("desktop")).toBeVisible();
  // The paper is narrow enough for the phone's layout.
  rerender(<Shows key="phone" as="phone" />);
  expect(screen.getByText("phone")).toBeVisible();
  act(() => void window.dispatchEvent(new Event("afterprint")));
  expect(screen.queryByText("phone")).toBeNull();
});
