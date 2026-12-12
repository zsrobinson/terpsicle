import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "~/ui/tooltip";
import {
  GroupHeader,
  ListRow,
  PanelBody,
  PanelFooter,
  PanelLabel,
  PanelNote,
  SECTION_RULE,
  SectionHeader,
} from "./panel";

// The shared panel anatomy (docs/UX-REVIEW.md §2.3): what features rely on.

describe("SectionHeader", () => {
  it("shows a title, a count and its controls in a bar that can stick", () => {
    render(
      <SectionHeader
        title="Sections"
        count="3 of 14 fit"
        right={<button type="button">Only fits</button>}
        sticky
      />,
    );
    const title = screen.getByRole("heading", { name: "Sections" });
    const bar = title.parentElement;
    expect(bar).toHaveTextContent("Sections3 of 14 fitOnly fits");
    // Rhea's group label (docs/DESIGN.md §7.8): the kit's height, on the
    // panel's own surface so it covers rows when it sticks, no tint.
    expect(bar).toHaveClass("sticky", "top-0", "h-(--band-height)", "bg-bg");
    expect(bar).not.toHaveClass("bg-band", "border-y");
  });

  it("draws the one rule between sections above its label, never inside a section", () => {
    const { container } = render(
      <PanelBody>
        <SectionHeader title="Credits" />
        <ul>
          <ListRow as="li">Earned</ListRow>
        </ul>
        <SectionHeader title="GenEds" sticky />
        <GroupHeader nested title="Fundamental Studies" />
        <ul>
          <ListRow as="li">Academic Writing</ListRow>
        </ul>
        <SectionHeader title="Notes" description="What this counts." />
      </PanelBody>,
    );
    const headers = [
      ...container.querySelectorAll<HTMLElement>("[data-section-header]"),
    ];
    // One per section, the described one's on its outer box.
    expect(headers).toHaveLength(3);
    expect(headers[2]).toHaveTextContent("NotesWhat this counts.");
    for (const header of headers) {
      // 1px in the hairline color, in the pixel above the label: the body
      // clips the first one's (and a stuck label's) at its top edge, so the
      // panel's header never shows two rules (docs/RULES.md, R-D).
      expect(header).toHaveClass(
        ...SECTION_RULE.split(" ").filter((c) => c.startsWith("before:")),
      );
      expect(header).toHaveClass("before:-top-px", "before:h-px");
      expect(header).toHaveClass("before:bg-hairline");
    }
    // Positioned, so the rule sits on it; a sticky label stays sticky.
    expect(headers[0]).toHaveClass("relative");
    expect(headers[1]).toHaveClass("sticky");
    expect(headers[1]).not.toHaveClass("relative");
    // Nothing else in a section draws a line: rows and groups are set
    // apart by space and labels.
    for (const el of container.querySelectorAll<HTMLElement>(
      "[data-panel-body] *",
    )) {
      if (el.closest("[data-section-header]")) continue;
      expect(el.className).not.toMatch(/\bborder-(t|b|y)\b/);
      expect(el.className).not.toMatch(/\bbefore:bg-hairline\b/);
    }
  });

  it("draws every section the same way: PanelLabel is the label too", () => {
    const { container } = render(<PanelLabel>Bookmarked</PanelLabel>);
    expect(container.firstChild).toHaveTextContent("Bookmarked");
    expect(container.firstChild).toHaveClass("h-(--band-height)", "bg-bg");
  });
});

describe("GroupHeader", () => {
  it("toggles from its left part, with controls of its own on the right", async () => {
    const onToggle = vi.fn();
    const onReviews = vi.fn();
    render(
      <TooltipProvider>
        <GroupHeader
          open
          onToggle={onToggle}
          toggleLabel="Hide Grace Kowalczyk's sections"
          title="Grace Kowalczyk"
          meta="★ 4.2 (61)"
          right={
            <button type="button" onClick={onReviews}>
              Reviews
            </button>
          }
          sticky
        />
      </TooltipProvider>,
    );
    const user = userEvent.setup();
    const toggle = screen.getByRole("button", { expanded: true });
    expect(toggle).toHaveTextContent("Grace Kowalczyk★ 4.2 (61)");
    await user.click(toggle);
    expect(onToggle).toHaveBeenCalledOnce();
    await user.click(screen.getByRole("button", { name: "Reviews" }));
    expect(onReviews).toHaveBeenCalledOnce();
    expect(onToggle).toHaveBeenCalledOnce();
    expect(toggle.parentElement).toHaveClass("sticky", "top-(--band-height)");
  });
});

describe("ListRow", () => {
  it("lays out lead, main, trail and action, and passes the rest to the row", async () => {
    const onPointerEnter = vi.fn();
    render(
      <ul>
        <ListRow
          as="li"
          lead="0101"
          trail="12 open"
          action={<button type="button">Switch</button>}
          state="current"
          data-section="0101"
          onPointerEnter={onPointerEnter}
        >
          F 9–9:50am CSI 1122
        </ListRow>
      </ul>,
    );
    const row = screen.getByRole("listitem");
    expect(row).toHaveAttribute("data-section", "0101");
    expect(row).toHaveAttribute("data-state", "current");
    expect(row).toHaveClass("bg-hover-weak");
    expect(row).toHaveTextContent("0101F 9–9:50am CSI 112212 openSwitch");
    await userEvent.setup().hover(row);
    expect(onPointerEnter).toHaveBeenCalled();
  });

  it("draws no rule between rows, whether or not each has its own list item", () => {
    render(
      <ul>
        <li>
          <ListRow data-testid="first">CMSC351</ListRow>
        </li>
        <li>
          <ListRow data-testid="last">CMSC330</ListRow>
        </li>
      </ul>,
    );
    // Rhea's items: spacing and the hover fill separate rows, not lines.
    for (const id of ["first", "last"]) {
      expect(screen.getByTestId(id).className).not.toMatch(/border-b/);
      expect(screen.getByTestId(id)).toHaveClass("rounded-lg", "mx-2");
    }
  });

  it("is one tight line when compact", () => {
    render(<ListRow density="compact">0002</ListRow>);
    expect(screen.getByText("0002").parentElement).toHaveClass("py-1");
  });
});

describe("PanelBody", () => {
  it("scrolls without a reserved gutter, so its content has the panel's full width", () => {
    // The gutter cost every row 11px with classic scrollbars, and rules
    // stopped short of the header's (docs/RULES.md, R-D; review round 5).
    const { container } = render(
      <PanelBody>
        <p>Filters</p>
      </PanelBody>,
    );
    expect(container.firstChild).toHaveClass("overflow-y-auto");
    expect(container.firstChild).not.toHaveClass("[scrollbar-gutter:stable]");
  });
});

describe("PanelNote and PanelFooter", () => {
  it("render their content", () => {
    render(
      <>
        <PanelNote action={<button type="button">Add a block</button>}>
          No blocks yet.
        </PanelNote>
        <PanelFooter>
          <button type="button">Generate schedules</button>
        </PanelFooter>
      </>,
    );
    expect(screen.getByText("No blocks yet.")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Generate schedules" }).parentElement,
    ).toHaveClass("border-t");
  });
});
