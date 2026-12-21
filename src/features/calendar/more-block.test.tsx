import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MoreBlock } from "./entries";
import type { ClassEntry } from "./layout";

const aClass = (code: string): ClassEntry => ({
  kind: "class",
  key: `${code}:F`,
  day: "F",
  start: 600,
  end: 650,
  sectionKey: `${code}-0101` as ClassEntry["sectionKey"],
  courseCode: code as ClassEntry["courseCode"],
  sectionCode: "0101" as ClassEntry["sectionCode"],
  meetingKind: "lecture",
  building: null,
  room: null,
  online: false,
  dates: null,
  color: "violet",
});

describe("MoreBlock", () => {
  it("lists its classes under one hover, and opens the one picked", async () => {
    const user = userEvent.setup();
    const onOpenCourse = vi.fn();
    render(
      <MoreBlock
        entry={{
          kind: "more",
          key: "more:F",
          day: "F",
          start: 600,
          end: 650,
          lane: 0,
          lanes: 1,
          alone: true,
          items: [aClass("CMSC351"), aClass("STAT400")],
        }}
        style={{}}
        onOpenCourse={onOpenCourse}
      />,
    );
    // Both by name, to a screen reader, and a dot for each in no one's tint.
    const block = screen.getByRole("button", {
      name: "2 at this time: CMSC351, STAT400",
    });
    expect(block.querySelectorAll("[data-more-dot]")).toHaveLength(2);
    expect(block.style.backgroundColor).toBe("");
    await user.click(block);
    const list = await screen.findByRole("dialog", {
      name: "Classes at this time",
    });
    expect(list.querySelectorAll("[data-glide-fill]")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: /^STAT400/ }));
    expect(onOpenCourse).toHaveBeenCalledWith("STAT400");
  });
});
