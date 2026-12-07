import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GLIDE_GROUP, GlideFill } from "./glide";

function Group() {
  return (
    <nav aria-label="Views" className={GLIDE_GROUP}>
      <GlideFill />
      <button type="button">One</button>
      <button type="button">Two</button>
      <span>Not an item</span>
    </nav>
  );
}

const fill = (container: HTMLElement) =>
  container.querySelector<HTMLElement>("[data-glide-fill]");

describe("GlideFill", () => {
  it("marks its parent as the group and starts hidden", () => {
    const { container } = render(<Group />);
    expect(screen.getByRole("navigation")).toHaveAttribute("data-glide");
    expect(fill(container)).toHaveAttribute("data-shown", "false");
    expect(fill(container)).toHaveAttribute("aria-hidden", "true");
  });

  it("follows the pointer from item to item and hides where it leaves", () => {
    const { container } = render(<Group />);
    fireEvent.pointerMove(screen.getByRole("button", { name: "One" }), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "true");
    fireEvent.pointerMove(screen.getByText("Not an item"), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
    fireEvent.pointerMove(screen.getByRole("button", { name: "Two" }), {
      pointerType: "mouse",
    });
    fireEvent.pointerLeave(screen.getByRole("navigation"), {
      pointerType: "mouse",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  it("never draws for a finger", () => {
    const { container } = render(<Group />);
    fireEvent.pointerMove(screen.getByRole("button", { name: "One" }), {
      pointerType: "touch",
    });
    expect(fill(container)).toHaveAttribute("data-shown", "false");
  });

  it("lets go of the group when it unmounts", () => {
    const { rerender } = render(<Group />);
    const nav = screen.getByRole("navigation");
    rerender(<nav aria-label="Views" />);
    expect(nav).not.toHaveAttribute("data-glide");
  });
});
