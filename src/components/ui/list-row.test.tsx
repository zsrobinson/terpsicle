import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dialog, DialogContent } from "./dialog";
import {
  GroupHeader,
  ListRow,
  ROW_COVER,
  ROW_ENTER,
  ROW_GAP,
  ROW_REVEAL,
  ROW_YIELD,
  ROW_YIELD_FADE,
  RowSize,
} from "./list-row";
import { ProductPage } from "./product-page";
import { renderInRouter } from "./test-utils";
import { TooltipProvider } from "./tooltip";

// The kit's row and group bar. src/components/panel.test.tsx covers what the
// scheduler's panels rely on (it imports them through ~/components/panel).

describe("ListRow", () => {
  // One row size per place (docs/RULES.md §4): a page of words reads at
  // 16 over 14, a workbench's panel scans at 14 over 12, and a popup on a
  // page is a panel again.
  it("takes the reading size on a page of words, and the panel's in a popup on it", async () => {
    renderInRouter(
      <ProductPage width="text">
        <ListRow secondary="Signed in with Google">Account</ListRow>
        <Dialog open>
          <DialogContent>
            <ListRow secondary="12 of 40 open">CMSC351-0101</ListRow>
          </DialogContent>
        </Dialog>
      </ProductPage>,
    );
    const page = (await screen.findByText("Signed in with Google")).closest(
      "[data-row-size]",
    );
    expect(page).toHaveAttribute("data-row-size", "reading");
    expect(screen.getByText("Signed in with Google")).toHaveClass("text-sm");
    expect(
      screen.getByText("12 of 40 open").closest("[data-row-size]"),
    ).toHaveAttribute("data-row-size", "panel");
    expect(screen.getByText("12 of 40 open")).toHaveClass("text-xs");
  });

  it("keeps the panel's size outside a page, and a size it's given anywhere", () => {
    render(
      <>
        <ListRow>Schedule A</ListRow>
        <RowSize size="reading">
          <ListRow size="panel">Walk</ListRow>
        </RowSize>
      </>,
    );
    expect(
      screen.getByText("Schedule A").closest("[data-row-size]"),
    ).toHaveAttribute("data-row-size", "panel");
    expect(screen.getByText("Walk").closest("[data-row-size]")).toHaveAttribute(
      "data-row-size",
      "panel",
    );
  });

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
    // A row's corner, its fill inset 8px from the panel's edges.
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
    // Never darker than a hover (docs/RULES.md).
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
    expect(ROW_GAP).toBe("mb-1");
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

  it("shows to the keyboard what it shows to the pointer, and only while it's there", () => {
    render(
      <ListRow menu={<button type="button">Actions</button>}>
        <button type="button" className={ROW_COVER}>
          CMSC351
        </button>
      </ListRow>,
    );
    const row = screen.getByText("CMSC351").closest("[data-glide-item]");
    expect(row).toHaveClass("group/row");
    expect(screen.getByText("Actions").parentElement).toHaveClass(
      ...ROW_REVEAL.split(" "),
    );
    // Whatever brings the one in moves the other out of its way.
    const when = (classes: string, opacity: string) =>
      classes
        .split(" ")
        .filter((c) => c.endsWith(opacity) && /\/row:|:row-/.test(c))
        .map((c) => c.slice(0, -opacity.length));
    const shown = when(ROW_REVEAL, "opacity-100");
    expect(when(ROW_ENTER, "opacity-100")).toEqual(shown);
    expect(when(ROW_ENTER, "translate-x-0")).toEqual(shown);
    expect(when(ROW_YIELD, "-translate-x-6")).toEqual(shown);
    expect(when(ROW_YIELD_FADE, "opacity-0")).toEqual(shown);
    // A slide leaves the fact readable: it never fades.
    expect(ROW_YIELD).not.toContain("opacity");
    expect(when(ROW_REVEAL, "opacity-100")).toEqual(
      expect.arrayContaining([
        "pointer-fine:group-hover/row:",
        // The keyboard's focus, not a click's, which would leave it shown.
        "pointer-fine:row-focus-visible:",
      ]),
    );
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
    // Space and the label separate sections and groups (docs/RULES.md §8).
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
