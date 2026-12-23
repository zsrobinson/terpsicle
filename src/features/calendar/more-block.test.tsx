import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { expectPrivateClicks } from "~/lib/analytics-test-utils";
import { MoreBlock } from "./entries";
import type { BlockEntry, ClassEntry } from "./layout";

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

function showFold(
  onOpenCourse: (code: string) => void,
  second: BlockEntry | ClassEntry = aClass("STAT400"),
) {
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
        items: [aClass("CMSC351"), second],
      }}
      style={{}}
      onOpenCourse={onOpenCourse}
    />,
  );
}

describe("MoreBlock", () => {
  it("keeps a folded block label off click events", () => {
    showFold(vi.fn(), {
      kind: "block",
      key: "block:F",
      blockId: "block" as BlockEntry["blockId"],
      label: "Gym",
      day: "F",
      start: 600,
      end: 650,
    });
    expectPrivateClicks(screen.getByRole("button", { name: /Gym/ }), "Gym");
  });

  it("lists its classes under one hover, and opens the one picked", async () => {
    const user = userEvent.setup();
    const onOpenCourse = vi.fn();
    showFold(onOpenCourse);
    // Both by name, to a screen reader, and a dot for each in no one's tint.
    const block = screen.getByRole("button", {
      name: "CMSC351 +1, Friday 10am to 10:50am: STAT400",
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
    // Its job done, the list doesn't stay over the week.
    await waitFor(() =>
      expect(
        screen.queryByRole("dialog", { name: "Classes at this time" }),
      ).toBeNull(),
    );
  });

  it("works from the keyboard: Enter lists them, Escape hands focus back", async () => {
    const user = userEvent.setup();
    const onOpenCourse = vi.fn();
    showFold(onOpenCourse);
    const block = screen.getByRole("button", { name: /^CMSC351 \+1, / });
    const dialog = { name: "Classes at this time" };
    await user.tab();
    expect(block).toHaveFocus();
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog", dialog);
    await user.keyboard("{Escape}");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", dialog)).toBeNull(),
    );
    await waitFor(() => expect(block).toHaveFocus());

    await user.keyboard("{Enter}");
    await screen.findByRole("dialog", dialog);
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /^CMSC351(?! \+)/ }),
      ).toHaveFocus(),
    );
    await user.tab();
    expect(screen.getByRole("button", { name: /^STAT400/ })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(onOpenCourse).toHaveBeenCalledWith("STAT400");
  });
});
