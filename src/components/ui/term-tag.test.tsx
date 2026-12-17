import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MainPlanMark, TermTag } from "./term-tag";

describe("TermTag", () => {
  it("says Now or Next, and nothing for other terms", () => {
    const { rerender, container } = render(<TermTag tag="now" />);
    expect(screen.getByText("Now")).toHaveAttribute("data-term-tag", "now");
    rerender(<TermTag tag="next" />);
    expect(screen.getByText("Next")).toHaveClass("text-muted");
    rerender(<TermTag tag={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("TermTag's look", () => {
  it("draws Now and Next with one outline, Now's words in ink (review round 17: an ink outline beside a hairline)", () => {
    const { rerender } = render(<TermTag tag="now" />);
    const now = screen.getByText("Now").className;
    rerender(<TermTag tag="next" />);
    const next = screen.getByText("Next").className;
    const border = (c: string) =>
      c.split(/\s+/).filter((k) => k.startsWith("border-"));
    expect(border(now)).toEqual(border(next));
    expect(now).toMatch(/\btext-fg\b/);
    expect(next).toMatch(/\btext-muted\b/);
  });
});

describe("MainPlanMark", () => {
  it("is decorative", () => {
    const { container } = render(<MainPlanMark />);
    expect(container.firstChild).toHaveAttribute("aria-hidden", "true");
  });
});
