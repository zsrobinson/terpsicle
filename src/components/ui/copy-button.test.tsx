import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CopyButton, CopyIconButton } from "./copy-button";
import { TooltipProvider } from "./tooltip";

describe("CopyButton", () => {
  it("says so in place once it has copied", async () => {
    const user = userEvent.setup();
    const copy = vi.fn(async () => true);
    render(<CopyButton copy={copy} label="Copy link" said="Copied link" />);
    await user.click(screen.getByRole("button", { name: "Copy link" }));
    expect(copy).toHaveBeenCalledOnce();
    expect(await screen.findByRole("button", { name: "Copied" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Copied link");
  });

  it("claims nothing when the browser blocked it", async () => {
    const user = userEvent.setup();
    render(<CopyButton copy={async () => false} said="Copied link" />);
    await user.click(screen.getByRole("button", { name: "Copy" }));
    expect(screen.getByRole("button", { name: "Copy" })).toBeVisible();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("CopyIconButton", () => {
  it("keeps its name, and turns to a check once it has copied", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <TooltipProvider>
        <CopyIconButton
          copy={async () => true}
          label="Copy this question"
          said="Copied. Paste it into Claude."
        />
      </TooltipProvider>,
    );
    const button = screen.getByRole("button", { name: "Copy this question" });
    expect(container.querySelector(".animate-draw-in")).toBeNull();
    await user.click(button);
    expect(container.querySelector(".animate-draw-in")).not.toBeNull();
    expect(button).toHaveAccessibleName("Copy this question");
  });
});
