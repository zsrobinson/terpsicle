import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

// Button on Base UI's useRender: the same classes and element as before,
// with `render` for another element.

describe("Button", () => {
  it("is a button with its variant's classes, and forwards its ref", async () => {
    const onClick = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} variant="outline" size="sm" onClick={onClick}>
        Add 0101
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Add 0101" });
    expect(ref.current).toBe(button);
    expect(button).toHaveAttribute("data-slot", "button");
    expect(button).toHaveClass(
      "rounded-lg",
      "border-hairline",
      "focus-ring",
      "min-h-7",
      // Compact on a phone too, with a 44px hit area around it.
      "max-md:min-h-9",
      "finger:hit",
    );
    // No type is added: in a form it submits, as a plain <button> does.
    // Only what floats casts a shadow.
    expect(button.className).not.toMatch(/\bshadow-/);
    expect(button).not.toHaveAttribute("type");
    await userEvent.setup().click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it("draws its render element as the button, keeping both classes", () => {
    render(
      <Button
        size="lg"
        className="w-fit"
        render={<a href="/reviews" className="ident" />}
      >
        Search reviews
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Search reviews" });
    expect(link).toHaveAttribute("href", "/reviews");
    // Filled in the product's hue (`primary`; ink outside a product).
    expect(link).toHaveClass("ident", "w-fit", "min-h-9", "bg-primary");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps focus while it's busy, and takes no second press or submit", async () => {
    const onClick = vi.fn();
    const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
    const form = (busy: boolean) => (
      <form onSubmit={onSubmit}>
        <input aria-label="Link" />
        <Button type="submit" busy={busy} onClick={onClick}>
          Connect
        </Button>
      </form>
    );
    const { rerender } = render(form(false));
    const user = userEvent.setup();
    const button = screen.getByRole("button", { name: "Connect" });
    button.focus();
    await user.keyboard("{Enter}");
    expect(onSubmit).toHaveBeenCalledOnce();
    rerender(form(true));
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-disabled", "true");
    await user.keyboard("{Enter}");
    await user.click(button);
    await user.type(screen.getByLabelText("Link"), "x{Enter}");
    expect(onClick).toHaveBeenCalledOnce();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("draws another element with render, around its own children", () => {
    render(
      <Button variant="ghost" render={<a href="/plan" />}>
        Open Plan
      </Button>,
    );
    const link = screen.getByRole("link", { name: "Open Plan" });
    expect(link).toHaveAttribute("href", "/plan");
    // A ghost is ink, with a soft fill on hover.
    expect(link).toHaveClass("hover:bg-hover");
    expect(link).not.toHaveClass("text-muted");
  });

  it("runs both the button's and the render element's click handlers", async () => {
    const outer = vi.fn();
    const inner = vi.fn((event: React.MouseEvent) => event.preventDefault());
    render(
      <Button onClick={outer} render={<a href="/plan" onClick={inner} />}>
        Open Plan
      </Button>,
    );
    await userEvent
      .setup()
      .click(screen.getByRole("link", { name: "Open Plan" }));
    expect(outer).toHaveBeenCalledOnce();
    expect(inner).toHaveBeenCalledOnce();
  });
});
