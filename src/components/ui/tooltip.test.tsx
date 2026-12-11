import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { chooseTooltipPlace, TooltipProvider, WithTooltip } from "./tooltip";

function Field() {
  return (
    <TooltipProvider delayDuration={0}>
      <WithTooltip label="Search by course code" shortcut="/">
        <input aria-label="Search courses" />
      </WithTooltip>
    </TooltipProvider>
  );
}

function Chip({ onClick = () => {} }: { onClick?: () => void }) {
  return (
    <TooltipProvider delayDuration={0}>
      <WithTooltip
        label="Latest first class of the day"
        card={<p>Your top schedule: 10am avg start</p>}
      >
        <button type="button" onClick={onClick}>
          Later starts
        </button>
      </WithTooltip>
    </TooltipProvider>
  );
}

// A finger's touch keeps tooltips shut for a second (module state, real
// time), so everything that opens one by the keyboard runs before the
// touch tests, which come last.
describe("WithTooltip with a card", () => {
  it("shows the card under its words when the keyboard focuses the control", async () => {
    render(<Chip />);
    await userEvent.setup().tab();
    const tip = await screen.findByRole("tooltip");
    expect(tip).toHaveTextContent("Latest first class of the day");
    expect(tip).toHaveTextContent("Your top schedule: 10am avg start");
  });
});

describe("WithTooltip", () => {
  it("marks a control with a shortcut, for the key badges", () => {
    render(<Field />);
    render(<Chip />);
    expect(
      screen.getByRole("textbox", { name: "Search courses" }),
    ).toHaveAttribute("data-shortcut", "/");
    expect(
      screen.getByRole("button", { name: "Later starts" }),
    ).not.toHaveAttribute("data-shortcut");
  });

  it("opens when the keyboard focuses its control", async () => {
    render(<Field />);
    await userEvent.setup().tab();
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Search by course code",
    );
  });

  it("closes once you type, so it never sits over what you're doing", async () => {
    render(<Field />);
    const user = userEvent.setup();
    await user.tab();
    await screen.findByRole("tooltip");
    await user.keyboard("cmsc");
    expect(screen.queryByRole("tooltip")).toBeNull();
    expect(screen.getByRole("textbox")).toHaveValue("cmsc");
  });

  it("stays shut when the app moves focus into a text field", () => {
    // "Add a task", a shortcut or a form opening puts the caret in a field:
    // the person didn't go looking for it, and the tooltip would cover the
    // heading above it (QA3 Todo).
    render(<Field />);
    const field = screen.getByRole("textbox");
    act(() => field.focus());
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("still opens when the app focuses a button", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <WithTooltip label="Back to Search" shortcut="Esc">
          <button type="button">Back</button>
        </WithTooltip>
      </TooltipProvider>,
    );
    act(() => screen.getByRole("button").focus());
    expect(await screen.findByRole("tooltip")).toHaveTextContent(
      "Back to Search",
    );
  });

  it("stays shut when a finger's tap focuses its control", () => {
    render(<Field />);
    const field = screen.getByRole("textbox");
    // A tap: the finger comes down, then the field takes focus.
    fireEvent.pointerDown(field, { pointerType: "touch" });
    act(() => field.focus());
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("WithTooltip with a card, by touch", () => {
  it("opens when a finger holds the control, and the hold isn't a tap", () => {
    vi.useFakeTimers();
    try {
      let taps = 0;
      render(<Chip onClick={() => taps++} />);
      const chip = screen.getByRole("button");
      fireEvent.pointerDown(chip, { pointerType: "touch" });
      act(() => vi.advanceTimersByTime(600));
      fireEvent.pointerUp(chip, { pointerType: "touch" });
      fireEvent.click(chip);
      expect(screen.getByRole("tooltip")).toHaveTextContent(
        "Your top schedule",
      );
      expect(taps).toBe(0);
      // A quick tap afterwards still toggles it.
      fireEvent.pointerDown(chip, { pointerType: "touch" });
      fireEvent.pointerUp(chip, { pointerType: "touch" });
      fireEvent.click(chip);
      expect(taps).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("doesn't open when the finger moves on, as a scroll does", () => {
    vi.useFakeTimers();
    try {
      render(<Chip />);
      const chip = screen.getByRole("button");
      fireEvent.pointerDown(chip, {
        pointerType: "touch",
        clientX: 10,
        clientY: 10,
      });
      fireEvent.pointerMove(chip, {
        pointerType: "touch",
        clientX: 10,
        clientY: 40,
      });
      act(() => vi.advanceTimersByTime(600));
      expect(screen.queryByRole("tooltip")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("chooseTooltipPlace", () => {
  // The facts card in a 360px sidebar: the middle fact, the course's
  // actions just above the card, a link in the card's foot under the fact.
  const region = { left: 62, top: 48, right: 422, bottom: 800 };
  const cell = { left: 187, top: 248, right: 296, bottom: 350 };
  const card = { left: 78, top: 248, right: 405, bottom: 393 };
  const controls = [
    { left: 78, top: 208, right: 259, bottom: 236 },
    { left: 254, top: 355, right: 350, bottom: 371 },
  ];
  const size = { width: 300, height: 28 };

  it("sits just under its card when above and below its fact both cover a control", () => {
    const place = chooseTooltipPlace(cell, size, region, controls, {}, card);
    expect(place).toMatchObject({ side: "bottom", offset: 6 + 393 - 350 });
  });

  it("covers the fewest it can without a card to clear", () => {
    const place = chooseTooltipPlace(cell, size, region, controls, {});
    expect(place?.offset).toBeLessThanOrEqual(6);
  });

  // An instructor's "Reviews" at the right of their header in a 360px
  // sidebar: the header's toggle beside it, the last section's buttons
  // above, the first section's below. Above or below, the tooltip lay over
  // a section's Remove (review round 9); slid left, clear of that column of
  // buttons, it covers nothing.
  it("slides along its side, clear of a column of controls, before it covers one", () => {
    const reviews = { left: 298, top: 477, right: 405, bottom: 505 };
    const column = [
      { left: 74, top: 476, right: 236, bottom: 506 },
      { left: 329, top: 414, right: 353, bottom: 438 },
      { left: 377, top: 412, right: 405, bottom: 440 },
      { left: 329, top: 528, right: 353, bottom: 552 },
      { left: 377, top: 526, right: 405, bottom: 554 },
    ];
    const tip = { width: 320, height: 44 };
    const place = chooseTooltipPlace(reviews, tip, region, column, {});
    expect(place).toMatchObject({ align: "start" });
    expect(place?.shift).toBeLessThan(0);
    // Its right edge clear of the buttons.
    expect(
      reviews.left + (place?.shift ?? 0) + (place?.width ?? 0),
    ).toBeLessThanOrEqual(329.5);
  });

  it("counts a control it only touches as clear, and one it overlaps by more as covered", () => {
    // Generate's rows: exactly a tooltip's height between one row's chip
    // and the next row's, the Remove beside each.
    const remove = { left: 377, top: 228, right: 405, bottom: 256 };
    const rows = [
      { left: 276, top: 172, right: 373, bottom: 200 },
      { left: 377, top: 172, right: 405, bottom: 200 },
      { left: 276, top: 228, right: 373, bottom: 256 },
      { left: 276, top: 284, right: 373, bottom: 312 },
      { left: 377, top: 284, right: 405, bottom: 312 },
    ];
    const place = chooseTooltipPlace(
      remove,
      { width: 126, height: 28 },
      region,
      rows,
      {},
    );
    expect(place).toMatchObject({ side: "top", offset: 0 });
  });
});
