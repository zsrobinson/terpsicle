import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { TooltipProvider } from "~/ui/tooltip";
import { EmojiPicker } from "./emoji-picker";

describe("the emoji picker's search", () => {
  it("keeps a result in the tab order when a shorter list replaces a longer one", async () => {
    const user = userEvent.setup();
    render(
      <TooltipProvider>
        <EmojiPicker reactions={{}} you="me" onPick={() => {}} />
      </TooltipProvider>,
    );
    const search = screen.getByLabelText("Search emoji");
    await user.type(search, "heart");
    await user.keyboard(
      "{ArrowDown}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}",
    );
    await user.clear(search);
    await user.type(search, "pizza");
    const [first] = screen.getAllByRole("option");
    expect(screen.getAllByRole("option").length).toBeLessThan(6);
    expect(first).toHaveAttribute("tabindex", "0");
  });
});
