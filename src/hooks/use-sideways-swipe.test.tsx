import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { useSidewaysSwipe } from "./use-sideways-swipe";

const onSwipe = vi.fn();
function Swiped() {
  return <div data-testid="swiped" {...useSidewaysSwipe(onSwipe)} />;
}

it("is a finger moving sideways, not up or down, nor from the screen's edge", () => {
  render(<Swiped />);
  const at = screen.getByTestId("swiped");
  const swipe = (
    from: [number, number],
    to: [number, number],
    { cancel = false, ...init }: PointerEventInit & { cancel?: boolean } = {},
  ) => {
    onSwipe.mockClear();
    const point = ([clientX, clientY]: [number, number]) => ({
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      clientX,
      clientY,
      ...init,
    });
    fireEvent.pointerDown(at, point(from));
    if (cancel) fireEvent.pointerCancel(at, point(from));
    fireEvent.pointerUp(at, point(to));
    return onSwipe.mock.calls.flat();
  };
  expect(swipe([300, 400], [180, 410])).toEqual(["left"]);
  expect(swipe([180, 400], [300, 410])).toEqual(["right"]);
  expect(swipe([200, 400], [230, 400])).toEqual([]);
  expect(swipe([200, 400], [260, 460])).toEqual([]);
  // The browser took it: a scroll, or the drawer's drag.
  expect(swipe([300, 400], [180, 410], { cancel: true })).toEqual([]);
  // The browser's own Back starts at the edge.
  expect(swipe([10, 400], [200, 400])).toEqual([]);
  expect(swipe([window.innerWidth - 10, 400], [200, 400])).toEqual([]);
  expect(swipe([300, 400], [180, 400], { pointerType: "mouse" })).toEqual([]);
  expect(swipe([300, 400], [180, 400], { isPrimary: false })).toEqual([]);
});
