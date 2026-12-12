import { fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CourseCode } from "~/core/schema";
import { COURSE_ACTIONS } from "~/features/courses/action-names";
import { BlockTools } from "./block-tools";

const actions = vi.hoisted(() => ({
  removeCourse: vi.fn(() => true),
  bookmarkInstead: vi.fn(() => true),
  setCourseColor: vi.fn(),
}));
vi.mock("~/features/courses/actions", () => ({
  removeCourse: actions.removeCourse,
  bookmarkInstead: actions.bookmarkInstead,
}));
vi.mock("~/features/schedule/actions", () => ({
  setCourseColor: actions.setCourseColor,
}));

const CODE = "CMSC351" as CourseCode;

function setup(placed = true) {
  const anchor = createRef<HTMLButtonElement>();
  const onSections = vi.fn();
  const onClose = vi.fn();
  render(
    <>
      <button type="button" ref={anchor}>
        CMSC351 0301
      </button>
      <BlockTools
        anchor={anchor}
        courseCode={CODE}
        color="violet"
        placed={placed}
        onSections={onSections}
        onClose={onClose}
      />
    </>,
  );
  const strip = screen.getByRole("toolbar", { name: "CMSC351 tools" });
  return { anchor, onSections, onClose, strip };
}

const tool = (name: string) => screen.getByRole("button", { name });

describe("BlockTools", () => {
  beforeEach(() => vi.clearAllMocks());

  it("offers Sections, Color, Bookmark instead and Remove, names closed", () => {
    setup();
    for (const name of ["Sections", "Color", "Bookmark instead", "Remove"])
      expect(tool(name)).not.toHaveAttribute("data-open");
  });

  it("names its tools as the block's right-click menu does, in its order", () => {
    const { strip } = setup();
    const names = [...strip.querySelectorAll("button")].map((b) =>
      b.textContent?.trim(),
    );
    // The menu's own order, less Copy section number, which is its extra.
    const { sections, color, bookmark, remove } = COURSE_ACTIONS;
    expect(names).toEqual(
      [sections, color, bookmark, remove].map((a) => a.label),
    );
  });

  it("leaves Bookmark out for a course with no section picked", () => {
    setup(false);
    expect(
      screen.queryByRole("button", { name: "Bookmark instead" }),
    ).toBeNull();
  });

  it("opens a name under the pointer, closing only the ones after it", () => {
    setup();
    fireEvent.pointerMove(tool("Bookmark instead"), { pointerType: "mouse" });
    expect(tool("Bookmark instead")).toHaveAttribute("data-open");
    fireEvent.pointerMove(tool("Sections"), { pointerType: "mouse" });
    expect(tool("Sections")).toHaveAttribute("data-open");
    expect(tool("Bookmark instead")).not.toHaveAttribute("data-open");
    fireEvent.pointerMove(tool("Color"), { pointerType: "mouse" });
    expect(tool("Sections")).toHaveAttribute("data-open");
    expect(tool("Color")).toHaveAttribute("data-open");
  });

  it("never opens a name for a finger", () => {
    setup();
    fireEvent.pointerMove(tool("Remove"), { pointerType: "touch" });
    expect(tool("Remove")).not.toHaveAttribute("data-open");
  });

  it("Sections opens the course from the block, and the strip closes", () => {
    const { anchor, onSections, onClose } = setup();
    fireEvent.click(tool("Sections"));
    expect(onSections).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
    expect(anchor.current).toHaveFocus();
  });

  it("Remove and Bookmark act on the course and close the strip", () => {
    const { onClose } = setup();
    fireEvent.click(tool("Remove"));
    expect(actions.removeCourse).toHaveBeenCalledWith(CODE, "menu", {
      inPlace: true,
    });
    fireEvent.click(tool("Bookmark instead"));
    expect(actions.bookmarkInstead).toHaveBeenCalledWith(CODE, "menu");
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it("Color swaps the tools for the palette, and a pick goes back to the block", () => {
    const { anchor, onClose } = setup();
    fireEvent.click(tool("Color"));
    expect(screen.queryByRole("toolbar")).toBeNull();
    expect(screen.getByRole("button", { name: "Violet" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Orange" }));
    expect(actions.setCourseColor).toHaveBeenCalledWith(CODE, "orange");
    expect(onClose).toHaveBeenCalledOnce();
    expect(anchor.current).toHaveFocus();
  });

  it("the palette's back button returns to the tools", () => {
    setup();
    fireEvent.click(tool("Color"));
    fireEvent.click(screen.getByRole("button", { name: "Back to the tools" }));
    expect(screen.getByRole("toolbar")).toBeInTheDocument();
  });

  it("arrow keys move along the strip", () => {
    setup();
    const press = (key: string) => {
      if (!document.activeElement) throw new Error("nothing focused");
      fireEvent.keyDown(document.activeElement, { key });
    };
    tool("Sections").focus();
    press("ArrowRight");
    expect(tool("Color")).toHaveFocus();
    press("ArrowLeft");
    press("ArrowLeft");
    expect(tool("Remove")).toHaveFocus();
  });
});
