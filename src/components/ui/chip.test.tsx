import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CHIP_ROWS, CHIP_SELECTED, CHIP_TOUCH, Chip, chipClass } from "./chip";

// One chip, one selected look: Rhea's toggle (sm), the hover surface and a
// check when on, never a darker fill (docs/RULES.md, C1).

describe("chipClass", () => {
  it("is the hover's own fill and medium when selected, never a darker fill", () => {
    const on = chipClass(true).split(" ");
    expect(on).toContain("bg-hover-weak");
    expect(on).toContain("font-medium");
    expect(on).not.toContain("bg-hover");
    expect(chipClass(false).split(" ")).toContain("font-normal");
    expect(on).toContain("text-fg");
    expect(on).not.toContain("bg-accent-soft");
    expect(on).not.toContain("bg-fg");
    for (const c of CHIP_SELECTED.split(" ")) expect(on).toContain(c);
  });

  it("is Rhea's toggle at sm either way: 28px, its padding, its radius", () => {
    for (const selected of [true, false]) {
      const classes = chipClass(selected).split(" ");
      for (const c of ["h-7", "rounded-2xl", "text-sm"])
        expect(classes).toContain(c);
      expect(classes).not.toContain("rounded-full");
    }
    // Rhea's `has-data-[icon=inline-start]:pl-1.5`: the check's side.
    expect(chipClass(true).split(" ")).toContain("pl-1.5");
    expect(chipClass(false).split(" ")).toContain("px-2.5");
    expect(chipClass(false).split(" ")).toContain("border-hairline");
  });

  it("is 44px to hit under a finger: 32px to see, 6px of margin each side", () => {
    // The owner, 2026-10-05, on 44px chips on phones: "do whatever makes
    // sense".
    const classes = chipClass(false).split(" ");
    for (const c of CHIP_TOUCH.split(" ")) expect(classes).toContain(c);
    expect(classes).toContain("pointer-coarse:h-8");
    expect(classes).toContain("pointer-coarse:after:-inset-y-1.5");
    expect(classes).toContain("relative");
    // Lines of chips leave room for both margins: 12px apart.
    expect(CHIP_ROWS.split(" ")).toContain("pointer-coarse:gap-y-3");
  });
});

describe("Chip", () => {
  it("opens its check when on and closes it when off", () => {
    const { rerender, container } = render(
      <Chip on={false} aria-pressed={false}>
        Open seats
      </Chip>,
    );
    // The visible face, not the unseen copy that holds the width.
    const check = () =>
      container.querySelector(":not(.invisible) > [data-chip-check]");
    expect(check()).toHaveAttribute("data-chip-check", "off");
    expect(check()).toHaveAttribute("aria-hidden", "true");
    rerender(
      <Chip on aria-pressed>
        Open seats
      </Chip>,
    );
    expect(check()).toHaveAttribute("data-chip-check", "on");
    expect(
      screen.getByRole("button", { name: "Open seats", pressed: true }),
    ).toBeInTheDocument();
  });
});

describe("Chip's width", () => {
  it("keeps its on face's width, so toggling it moves nothing after it", () => {
    const { container, rerender } = render(<Chip on={false}>Mon</Chip>);
    // An unseen copy of the "on" face (check and medium words) sets it.
    const copy = () =>
      container.querySelector('[aria-hidden="true"].invisible');
    expect(copy()).not.toBeNull();
    expect(copy()?.querySelector("[data-chip-check='on']")).not.toBeNull();
    rerender(<Chip on>Mon</Chip>);
    expect(copy()).not.toBeNull();
  });

  it("reserves it at every size, the filter row's xs included (RULES R-C)", () => {
    for (const size of ["sm", "xs"] as const) {
      const { container, unmount } = render(
        <Chip on={false} size={size}>
          Fits my plan
        </Chip>,
      );
      const copy = container.querySelector('[aria-hidden="true"].invisible');
      expect(copy, size).not.toBeNull();
      expect(copy?.className, size).toContain("font-medium");
      expect(
        copy?.querySelector("[data-chip-check='on']"),
        size,
      ).not.toBeNull();
      unmount();
    }
  });
});
