import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Card } from "./card";

describe("Card", () => {
  it("is the app's 14px card, Rhea's soft ring and shadow, for what you press or what floats", () => {
    render(<Card>Read 112 reviews</Card>);
    expect(screen.getByText("Read 112 reviews")).toHaveClass(
      "rounded-xl",
      "ring-fg/5",
      "shadow-sm",
      "bg-raised",
    );
  });
});
