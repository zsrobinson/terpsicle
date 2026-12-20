import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ROW_GAP } from "./list-row";
import { PageSkeleton, RowSkeleton } from "./skeleton";

describe("RowSkeleton and PageSkeleton", () => {
  it("are one quiet status each, in the shape of what's coming", () => {
    render(
      <>
        <RowSkeleton rows={4} label="Loading your deadlines" />
        <PageSkeleton rows={2} label="Loading Todo" />
      </>,
    );
    const rows = screen.getByRole("status", { name: "Loading your deadlines" });
    expect(rows.children).toHaveLength(4);
    expect(rows.firstElementChild).toHaveClass("mx-2", "px-2");
    expect(rows.firstElementChild).not.toHaveClass("border-b");
    // A row's gap under each, so the list doesn't move as rows replace it.
    expect(rows.firstElementChild).toHaveClass(ROW_GAP);
    const page = screen.getByRole("status", { name: "Loading Todo" });
    // The page's rows sit flush with its column and aren't a second status.
    expect(screen.getAllByRole("status")).toHaveLength(2);
    expect(
      page.querySelector("[data-slot=row-skeleton] > div"),
    ).not.toHaveClass("px-2");
  });

  it("loads a compact list as one line a row", () => {
    render(<RowSkeleton rows={2} density="compact" label="Loading courses" />);
    const rows = screen.getByRole("status", { name: "Loading courses" });
    expect(rows.children).toHaveLength(2);
    expect(rows.querySelectorAll("[data-slot=skeleton]")).toHaveLength(2);
  });
});
