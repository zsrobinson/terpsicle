import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { Input, SearchField, Textarea } from "./input";
import { TooltipProvider } from "./tooltip";

describe("Input", () => {
  it("is one height (44px on phones, 32px on a desktop) and one border", () => {
    render(<Input aria-label="Schedule name" defaultValue="Schedule A" />);
    const field = screen.getByRole("textbox", { name: "Schedule name" });
    // A field: a hairline on paper, never a gray fill, which reads as off.
    expect(field).toHaveClass(
      "h-11",
      "md:h-8",
      "bg-bg",
      "border-hairline",
      "focus-visible:ring-3",
    );
    expect(field).toHaveValue("Schedule A");
  });
});

describe("Textarea", () => {
  it("has the field's border and fill, at the height of its rows", () => {
    render(<Textarea aria-label="Your review" rows={6} defaultValue="Clear" />);
    const field = screen.getByRole("textbox", { name: "Your review" });
    expect(field).toHaveClass("border-hairline", "bg-bg");
    expect(field).not.toHaveClass("h-11");
    expect(field).toHaveAttribute("rows", "6");
    expect(field).toHaveValue("Clear");
  });
});

function Search() {
  const [query, setQuery] = useState("");
  return (
    <TooltipProvider>
      <SearchField
        aria-label="Search courses"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onClear={() => setQuery("")}
      />
    </TooltipProvider>
  );
}

describe("SearchField", () => {
  it("is a search box whose frame draws the focus ring, with Clear once there's text", async () => {
    render(<Search />);
    const box = screen.getByRole("searchbox", { name: "Search courses" });
    expect(box.parentElement).toHaveClass(
      "h-11",
      "md:h-8",
      "has-[input:focus-visible]:border-ring",
      "has-[input:focus-visible]:ring-3",
    );
    expect(
      screen.queryByRole("button", { name: "Clear the search" }),
    ).toBeNull();
    const user = userEvent.setup();
    await user.type(box, "CMSC2");
    await user.click(screen.getByRole("button", { name: "Clear the search" }));
    expect(box).toHaveValue("");
    expect(
      screen.queryByRole("button", { name: "Clear the search" }),
    ).toBeNull();
  });
});

describe("SearchField's shortcut hint", () => {
  it("shows only where there's a keyboard: never on a touch screen or a phone's layout (review round 10)", () => {
    render(
      <TooltipProvider>
        <SearchField
          aria-label="Search courses"
          value=""
          readOnly
          hint={<kbd>/</kbd>}
        />
      </TooltipProvider>,
    );
    const hint = screen.getByText("/").parentElement;
    expect(hint).toHaveClass("pointer-coarse:hidden", "max-md:hidden");
  });
});
