import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card } from "./card";

describe("Card", () => {
  it("is paper with a container's corner and a hairline, and no shadow (docs/RULES.md §5)", () => {
    render(<Card>Read 112 reviews</Card>);
    const card = screen.getByText("Read 112 reviews");
    expect(card).toHaveClass("rounded-xl", "bg-bg", "ring-hairline");
    expect(card.className).not.toMatch(/\bshadow-/);
  });
});
