import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Severity } from "~/core/schema/problems";
import { TooltipProvider } from "~/ui/tooltip";
import {
  ProblemAction,
  ProblemFixButton,
  ProblemList,
  ProblemRow,
  ProblemsClear,
} from "./problem-list";

// The problem list Schedule's Problems tab and Plan's Problems view share:
// the same bands, marks, rows and buttons in both.

interface Item {
  id: string;
  severity: Severity;
  title: string;
}

const items: Item[] = [
  { id: "a", severity: "info", title: "CMSC351 0101 has no set time" },
  { id: "b", severity: "warning", title: "CMSC330 and ENGL393 overlap" },
  { id: "c", severity: "error", title: "STAT400 0201 was cancelled" },
  { id: "d", severity: "warning", title: "Tight connection to CMSC351" },
];

function renderList(onOpen = vi.fn(), onApply = vi.fn()) {
  render(
    <TooltipProvider delayDuration={0}>
      <ProblemList
        problems={items}
        row={(item) => (
          <ProblemRow
            key={item.id}
            severity={item.severity}
            title={item.title}
            onOpen={() => onOpen(item.id)}
            detail="Some detail"
            testId={`problem-${item.id}`}
            actions={
              item.id === "b" ? (
                <>
                  <ProblemFixButton
                    label="Switch ENGL393 to FC01"
                    onApply={onApply}
                  />
                  <ProblemAction tooltip="Say more" onClick={vi.fn()}>
                    Add course info
                  </ProblemAction>
                </>
              ) : null
            }
          />
        )}
      />
    </TooltipProvider>,
  );
}

describe("ProblemList", () => {
  it("counts a band only where the problems are in two", () => {
    const list = (only: Severity[]) =>
      render(
        <ProblemList
          problems={items.filter((i) => only.includes(i.severity))}
          row={(item) => <li key={item.id}>{item.title}</li>}
        />,
      );
    // The header's "2 problems · 1 note" has said both of these.
    const { unmount } = list(["warning", "info"]);
    const band = screen.getByRole("region", { name: "Worth a look" });
    expect(within(band).getByRole("heading")).toBeVisible();
    expect(within(band).queryByText("2")).toBeNull();
    unmount();
    list(["error", "warning"]);
    expect(
      within(screen.getByRole("region", { name: "Worth a look" })).getByText(
        "2",
      ),
    ).toBeVisible();
  });

  it("groups by severity, most serious first, under the same bands with counts", () => {
    renderList();
    const regions = screen.getAllByRole("region");
    expect(regions.map((r) => r.getAttribute("aria-label"))).toEqual([
      "Won't work as planned",
      "Worth a look",
      "Good to know",
    ]);
    const warnings = screen.getByRole("region", { name: "Worth a look" });
    expect(
      within(warnings).getByRole("heading", { name: "Worth a look" }),
    ).toBeVisible();
    expect(within(warnings).getByText("2")).toBeVisible();
    expect(within(warnings).getAllByRole("listitem")).toHaveLength(2);
    // No banner, nothing that interrupts.
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("labels no groups when there's only one: the title already names it", () => {
    render(
      <ProblemList
        problems={items.filter((i) => i.severity === "info")}
        row={(item) => (
          <ProblemRow
            key={item.id}
            severity={item.severity}
            title={item.title}
            onOpen={vi.fn()}
          />
        )}
      />,
    );
    expect(screen.getAllByRole("region")).toHaveLength(1);
    expect(screen.getByRole("region", { name: "Good to know" })).toBeVisible();
    expect(screen.queryByRole("heading")).toBeNull();
  });
});

describe("ProblemRow", () => {
  it("opens from its title, and keeps the fix first in its row of buttons", async () => {
    const onOpen = vi.fn();
    const onApply = vi.fn();
    const user = userEvent.setup();
    renderList(onOpen, onApply);
    const row = screen.getByTestId("problem-b");
    await user.click(
      within(row).getByRole("button", { name: "CMSC330 and ENGL393 overlap" }),
    );
    expect(onOpen).toHaveBeenCalledWith("b");
    const buttons = within(row).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual([
      "CMSC330 and ENGL393 overlap",
      "Switch ENGL393 to FC01",
      "Add course info",
    ]);
    const fix = within(row).getByRole("button", {
      name: "Switch ENGL393 to FC01",
    });
    // Its words are the whole fix, so a tooltip would only repeat them.
    await user.hover(fix);
    expect(screen.queryByRole("tooltip")).toBeNull();
    await user.click(fix);
    expect(onApply).toHaveBeenCalledOnce();
    expect(onOpen).toHaveBeenCalledOnce();
  });

  it("marks each severity with its own icon, in the severity's ink", () => {
    renderList();
    const mark = (id: string) =>
      screen.getByTestId(`problem-${id}`).querySelector("svg");
    expect(mark("c")).toHaveClass("text-error");
    expect(mark("b")).toHaveClass("text-warn");
    expect(mark("a")).toHaveClass("text-muted");
  });
});

describe("ProblemsClear", () => {
  it("says so calmly, with a check and nothing to press", () => {
    const { container } = render(
      <ProblemsClear>Nothing to fix. This one's a keeper.</ProblemsClear>,
    );
    expect(screen.getByRole("heading", { name: "No problems" })).toBeVisible();
    expect(
      screen.getByText("Nothing to fix. This one's a keeper."),
    ).toBeVisible();
    expect(container.querySelector("svg")).toHaveClass("text-ok");
    expect(screen.queryByRole("button")).toBeNull();
  });
});
