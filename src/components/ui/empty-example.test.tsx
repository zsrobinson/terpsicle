import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { EmptyExample } from "./empty-example";
import { RADIUS } from "./radius";

describe("EmptyExample", () => {
  it("says it's an example, and keeps its picture out of reach", () => {
    render(
      <EmptyExample>
        <button type="button">Add to My plan</button>
      </EmptyExample>,
    );
    const label = screen.getByText("Example");
    expect(label.tagName).toBe("FIGCAPTION");
    expect(label).toBeVisible();
    expect(label.closest("figure")).toHaveAttribute("aria-hidden", "true");
    expect(label.closest("figure")).toHaveAttribute("inert");
    expect(screen.queryByRole("figure")).toBeNull();
    // Nothing in a picture can be pressed or read out as the page's own.
    expect(screen.queryByRole("button")).toBeNull();
    // The frame is the kit's, so every product's example has the same one.
    expect(label.nextElementSibling).toHaveClass(
      "border",
      "border-hairline",
      RADIUS.container,
    );
  });
});
