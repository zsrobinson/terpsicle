import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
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

  describe("an item that grows under it", () => {
    afterEach(() => vi.unstubAllGlobals());

    it("grows with the item, and ignores the observer's first report", () => {
      const observer = { report: () => {} };
      vi.stubGlobal(
        "ResizeObserver",
        class {
          constructor(callback: () => void) {
            observer.report = callback;
          }
          observe() {}
          unobserve() {}
          disconnect() {}
        },
      );
      const { container } = render(<Group />);
      const one = screen.getByRole("button", { name: "One" });
      let width = 40;
      one.getBoundingClientRect = () =>
        ({ left: 0, top: 0, width, height: 32 }) as DOMRect;
      fireEvent.pointerMove(one, { pointerType: "mouse" });
      expect(fill(container)?.style.width).toBe("40px");
      // Unchanged: the report on observing does nothing.
      observer.report();
      expect(fill(container)?.style.width).toBe("40px");
      width = 96;
      observer.report();
      expect(fill(container)?.style.width).toBe("96px");
    });
  });
});
