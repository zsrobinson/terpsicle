import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { GroupHeader, ListRow, ROW_GAP } from "./list-row";
import { TooltipProvider } from "./tooltip";

// The kit's row and group bar. src/components/panel.test.tsx covers what the
// scheduler's panels rely on (it imports them through ~/components/panel).

describe("ListRow", () => {
  it("puts the secondary line under the primary one and lines the columns up at the top", () => {
    render(
      <ListRow
        align="start"
        lead={<span>CMSC351</span>}
        secondary="Algorithms · J. Whitfield"
        trail="11 of 120 open"
      >
        0201
      </ListRow>,
    );
    const secondary = screen.getByText("Algorithms · J. Whitfield");
    expect(secondary).toHaveClass("emph-secondary", "text-xs");
    expect(secondary.previousSibling).toHaveTextContent("0201");
    const row = secondary.parentElement?.parentElement;
    // Two lines: Rhea's 10px, never a pill behind them (docs/RULES.md, R2).
    expect(row).toHaveClass(
      "items-start",
      "rounded-lg",
      "mx-2",
      "px-2",
      "py-2",
    );
    expect(row).not.toHaveClass("border-b");
    expect(row).toHaveTextContent(
      "CMSC3510201Algorithms · J. Whitfield11 of 120 open",
    );
  });

  it("centers one-line rows; the current one is the hover's own fill and medium weight", () => {
    render(<ListRow state="current">Section 0103</ListRow>);
    const primary = screen.getByText("Section 0103");
    const row = primary.parentElement;
    expect(row).toHaveClass("items-center", "bg-hover-weak", "rounded-lg");
    // Never darker than a hover (docs/RULES.md, C3).
    expect(row).not.toHaveClass("bg-hover");
    expect(row).not.toHaveClass("bg-accent-soft");
    expect(primary).toHaveClass("font-medium");
    expect(row).toHaveAttribute("data-state", "current");
    // A place you go: no check.
    expect(row?.querySelector("svg")).toBeNull();
  });

  it("keeps a gap under every row, so two filled rows read as two", () => {
    // The selected row's fill and a hovered neighbour's gliding fill met
    // edge to edge and read as one block (review round 4, item 7).
    expect(ROW_GAP).toBe("mb-0.5");
    render(
      <ul>
        <ListRow as="li" state="current">
          0101
        </ListRow>
        <ListRow as="li">0102</ListRow>
        <ListRow as="li" density="compact">
          0103
        </ListRow>
      </ul>,
    );
    for (const row of screen.getAllByRole("listitem")) {
      expect(row).toHaveClass(ROW_GAP);
      // Margin, not padding: the gap is outside the row's fill.
      expect(row.className).not.toMatch(/\b(my|mt)-/);
    }
  });

  it("checks a picked choice at its end", () => {
    const { rerender } = render(
      <ListRow choice state="current">
        0101
      </ListRow>,
    );
    const row = () => screen.getByText("0101").parentElement;
    expect(row()?.lastElementChild?.tagName.toLowerCase()).toBe("svg");
    rerender(<ListRow choice>0101</ListRow>);
    expect(row()?.querySelector("svg")).toBeNull();
  });
});

describe("GroupHeader", () => {
  it("is the section label with a heading when it doesn't collapse", () => {
    render(<GroupHeader headingLevel={3} title="CMSC216" meta="142 people" />);
    const heading = screen.getByRole("heading", { level: 3 });
    expect(heading).toHaveTextContent("CMSC216142 people");
    // Rhea's group label: the panel's own surface, no tint, no rules.
    expect(heading.parentElement).toHaveClass("h-(--band-height)", "bg-bg");
    expect(heading.parentElement).not.toHaveClass("bg-band", "border-y");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("nested in a section, sets itself off with its words, not a rule or a tint", () => {
    render(<GroupHeader nested headingLevel={4} title="Grace Kowalczyk" />);
    const band = screen.getByRole("heading", { level: 4 }).parentElement;
    // The one rule is between sections, never inside one (docs/RULES.md, R-D).
    expect(band?.className).not.toMatch(/border-t/);
    expect(band).not.toHaveClass("bg-band", "bg-band-soft");
  });

  it("collapses from its left part when it has a toggle", async () => {
    const onToggle = vi.fn();
    render(
      <TooltipProvider>
        <GroupHeader
          open={false}
          onToggle={onToggle}
          toggleLabel="Show Grace Kowalczyk's sections"
          title="Grace Kowalczyk"
        />
      </TooltipProvider>,
    );
    const toggle = screen.getByRole("button", { expanded: false });
    expect(toggle).toHaveTextContent("Grace Kowalczyk");
    await userEvent.setup().click(toggle);
    expect(onToggle).toHaveBeenCalledOnce();
  });
});
