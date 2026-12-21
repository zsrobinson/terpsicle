import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { sectionKey } from "~/core/schema";
import type { SeatsMap } from "~/core/seats";
import { SeatMeter } from "./seat-meter";

const key = sectionKey("CMSC351", "0101");

/** The first thing drawn in the meter, before the words. */
function lead(seats: SeatsMap | null): Element | null {
  const { container } = render(<SeatMeter seats={seats} sectionKey={key} />);
  return container.firstElementChild?.firstElementChild ?? null;
}

// Review round 16: on /schedule/courses every row's seat words jumped 56px
// right (x 102 → 158) when the seats arrived and the bar came in before
// them. The bar's place is held from the first paint, at the bar's size.
describe("SeatMeter", () => {
  it("holds the bar's place while the seats load, at the bar's size", () => {
    const room = lead(null);
    expect(room).toHaveAttribute("data-seat-bar-room");
    expect(room).toHaveClass("w-12", "h-1", "invisible");
  });

  it("draws the bar in that place once the seats are in", () => {
    const bar = lead({ [key]: [12, 40, 0, 0] } as SeatsMap);
    expect(bar).not.toHaveAttribute("data-seat-bar-room");
    expect(bar).toHaveClass("w-12", "h-1");
  });

  it("is gray at any level but full, a warning as Problems has it", () => {
    const fill = (open: number) =>
      lead({ [key]: [open, 40, 0, 0] } as SeatsMap)?.firstElementChild;
    for (const open of [40, 12, 2]) expect(fill(open)).toHaveClass("bg-fg/35");
    expect(fill(0)).toHaveClass("bg-warn");
    expect(fill(0)).not.toHaveClass("bg-error");
  });
});
