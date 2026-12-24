import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ComponentProps, useEffect, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  chooseTooltipPlace,
  quietTooltips,
  TooltipProvider,
  WithTooltip,
  wholeWords,
} from "./tooltip";

function Field() {
  return (
    <TooltipProvider delayDuration={0}>
      <WithTooltip label="Search by course code" shortcut="/">
        <input aria-label="Search courses" />
      </WithTooltip>
    </TooltipProvider>
  );
}

/** Counts its own presses, and says when it's first drawn. */
function Counter({
  whenDrawn,
  ...props
}: ComponentProps<"span"> & { whenDrawn: () => void }) {
  const [n, setN] = useState(0);
  useEffect(whenDrawn, [whenDrawn]);
  return (
    <span {...props}>
      <button type="button" onClick={() => setN(n + 1)}>
        Pressed {n}
      </button>
    </span>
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

describe("wholeWords", () => {
  // Review round 13: "This term among all your semesters, in your four-"
  // over "year plan". A tooltip wraps only at spaces.
  it("keeps a hyphenated word on one line, the words as typed", () => {
    const { container } = render(<p>{wholeWords("in your four-year plan")}</p>);
    expect(container.textContent).toBe("in your four-year plan");
    const kept = container.querySelectorAll("[data-whole-word]");
    expect([...kept].map((el) => el.textContent)).toEqual(["four-year"]);
    expect(kept[0]).toHaveClass("whitespace-nowrap");
  });

  it("leaves words without a hyphen, and a dash between spaces, as they are", () => {
    expect(wholeWords("Open Problems")).toBe("Open Problems");
    expect(wholeWords("Spring – Fall")).toBe("Spring – Fall");
    expect(wholeWords("a - b")).toBe("a - b");
  });

  it("draws a tooltip's hyphenated words whole", async () => {
    render(
      <TooltipProvider delayDuration={0}>
        <WithTooltip label="This term in your four-year plan">
          <button type="button">View</button>
        </WithTooltip>
      </TooltipProvider>,
    );
    await userEvent.setup().tab();
    const tip = await screen.findByRole("tooltip");
    expect(tip.querySelector("[data-whole-word]")?.textContent).toBe(
      "four-year",
    );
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

  it("takes Esc while its control has focus, and never once focus has left it", async () => {
    render(
      <>
        <Chip />
        <section tabIndex={-1} aria-label="Details" />
      </>,
    );
    const user = userEvent.setup();
    const chip = screen.getByRole("button");
    await user.tab();
    await screen.findByRole("tooltip");
    // `fireEvent` answers false when the key was taken.
    expect(fireEvent.keyDown(chip, { key: "Escape" })).toBe(false);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    // Focus moves to what the control opened, and Esc comes before the
    // tooltip has heard.
    await user.tab();
    await user.tab();
    await screen.findByRole("tooltip");
    const details = screen.getByRole("region", { name: "Details" });
    act(() => details.focus());
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    expect(fireEvent.keyDown(details, { key: "Escape" })).toBe(true);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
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

  it("wakes beside its control, which is never made anew", async () => {
    const user = userEvent.setup();
    const drawn = vi.fn();
    render(
      <TooltipProvider delayDuration={0}>
        <WithTooltip label="How often">
          <button type="button">Plain</button>
        </WithTooltip>
        <WithTooltip label="Its own state">
          <Counter whenDrawn={drawn} />
        </WithTooltip>
      </TooltipProvider>,
    );
    const plain = screen.getByRole("button", { name: "Plain" });
    await user.hover(plain);
    expect(await screen.findByRole("tooltip")).toHaveTextContent("How often");
    expect(screen.getByRole("button", { name: "Plain" })).toBe(plain);
    expect(plain).toHaveAccessibleDescription("How often");
    await user.unhover(plain);
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());

    // Pressed as it wakes: the click counts, on the same button.
    const counter = screen.getByRole("button", { name: "Pressed 0" });
    await user.click(counter);
    expect(counter).toHaveTextContent("Pressed 1");
    await user.unhover(counter);
    expect(drawn).toHaveBeenCalledTimes(1);
  });

  it("stays open for a control whose own ref is new each time it's drawn", async () => {
    const user = userEvent.setup();
    const view = (says: string) => (
      <TooltipProvider delayDuration={0}>
        <WithTooltip label="Go">
          <button type="button" ref={() => {}}>
            {says}
          </button>
        </WithTooltip>
      </TooltipProvider>
    );
    const { rerender } = render(view("Here"));
    await user.hover(screen.getByRole("button"));
    const tooltip = await screen.findByRole("tooltip");
    rerender(view("There"));
    expect(screen.getByRole("button")).toHaveTextContent("There");
    expect(screen.getByRole("tooltip")).toBe(tooltip);
  });

  it("opens again for a control whose element was replaced", async () => {
    const user = userEvent.setup();
    const view = (as: "button" | "a") => (
      <TooltipProvider delayDuration={0}>
        <WithTooltip label="Go">
          {as === "a" ? (
            <a href="/x">There</a>
          ) : (
            <button type="button">There</button>
          )}
        </WithTooltip>
      </TooltipProvider>
    );
    const { rerender } = render(view("button"));
    await user.hover(screen.getByRole("button"));
    await screen.findByRole("tooltip");
    rerender(view("a"));
    await waitFor(() => expect(screen.queryByRole("tooltip")).toBeNull());
    await user.unhover(screen.getByRole("link"));
    await user.hover(screen.getByRole("link"));
    expect(await screen.findByRole("tooltip")).toHaveTextContent("Go");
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

  // A menu that closes keeps tooltips shut for a moment (`quietTooltips`).
  // Base UI asks to open once, as the pointer comes in, so a pointer that
  // reached a control inside that moment and stayed never saw its tooltip:
  // the tab bar's "N more" after a rename from the menu beside it.
  describe("after a popup closes", () => {
    const QUIET = 60;
    const back = () => {
      render(
        <TooltipProvider delayDuration={0}>
          <WithTooltip label="Back to Search">
            <button type="button">Back</button>
          </WithTooltip>
        </TooltipProvider>,
      );
      return screen.getByRole("button");
    };
    /** The pointer at rest at `x`, as a popup closes. */
    const closePopupAt = (x: number) => {
      fireEvent.pointerMove(document.body, { clientX: x, clientY: 10 });
      act(() => quietTooltips(QUIET));
    };
    /** As a browser reports a mouse coming in: its pointer first. */
    const comeIn = (el: Element, x: number) => {
      const at = { clientX: x, clientY: 10, pointerType: "mouse" };
      fireEvent.pointerEnter(el, at);
      fireEvent.mouseEnter(el, at);
    };
    const wait = (ms: number) =>
      act(() => new Promise<void>((done) => setTimeout(done, ms)));

    it("opens once the moment ends, for a pointer that came to the control during it", async () => {
      const button = back();
      closePopupAt(10);
      comeIn(button, 40);
      expect(screen.queryByRole("tooltip")).toBeNull();
      expect(await screen.findByRole("tooltip")).toHaveTextContent(
        "Back to Search",
      );
    });

    it("stays shut for a pointer that left before the moment ended", async () => {
      const button = back();
      closePopupAt(10);
      comeIn(button, 40);
      fireEvent.pointerLeave(button);
      fireEvent.mouseLeave(button);
      await wait(QUIET * 3);
      expect(screen.queryByRole("tooltip")).toBeNull();
    });

    it("stays shut for a pointer at rest, which the closing popup only uncovered", async () => {
      const button = back();
      closePopupAt(10);
      comeIn(button, 10);
      await wait(QUIET * 3);
      expect(screen.queryByRole("tooltip")).toBeNull();
    });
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
  const controls = [
    { left: 78, top: 208, right: 259, bottom: 236 },
    { left: 254, top: 355, right: 350, bottom: 371 },
  ];
  const size = { width: 300, height: 28 };

  // Review round 16, the owner: "Tooltips anchor 6px from their trigger."
  // It used to sit under the whole card, 71px below "Avg GPA".
  it("stays 6px from its fact, never moved to its card's edge, where both sides cover a control", () => {
    const place = chooseTooltipPlace(cell, size, region, controls, {});
    expect(place?.offset === 6 || place?.offset === 2).toBe(true);
  });

  // Review round 15: the facts as rows, "Avg GPA" between "Offered" and
  // "Open seats". Where no side at 6px clears the other rows, it lies over
  // one, 6px from its own (round 16), rather than leaving its trigger.
  it("lies over a neighbouring row at 6px rather than leave its trigger", () => {
    const gpa = { left: 78, top: 290, right: 405, bottom: 322 };
    const rows = [
      { left: 78, top: 248, right: 405, bottom: 290 },
      { left: 78, top: 322, right: 405, bottom: 354 },
    ];
    const place = chooseTooltipPlace(
      gpa,
      { width: 296, height: 28 },
      region,
      [],
      {},
      rows,
    );
    expect(place).toMatchObject({ offset: 6 });
    expect(["top", "bottom"]).toContain(place?.side);
  });

  it("still lies over another row rather than a control", () => {
    const gpa = { left: 78, top: 290, right: 405, bottom: 322 };
    const rows = [{ left: 78, top: 248, right: 405, bottom: 290 }];
    const below = [{ left: 78, top: 328, right: 405, bottom: 356 }];
    const place = chooseTooltipPlace(
      gpa,
      { width: 296, height: 28 },
      region,
      below,
      {},
      rows,
    );
    expect(place).toMatchObject({ side: "top", offset: 6 });
  });

  it("covers the fewest it can without a card to clear", () => {
    const place = chooseTooltipPlace(cell, size, region, controls, {});
    expect(place?.offset).toBeLessThanOrEqual(6);
  });

  // Travel's "+5 min", the last of three segments at the sidebar's right,
  // with its two-line tooltip: the Accessible routes row above, the field's
  // label, "How?" in the line under it. Slid left along its side to a gap
  // beside "How?", it sat 159px off its segment (review round 10). Every
  // place it's tried is centred on its trigger: where none is clear, it
  // takes the one covering least, still centred (and its words go
  // elsewhere: Travel says them under the field now).
  it("is never slid along its side off its trigger's centre", () => {
    const plus5 = { left: 295, top: 323, right: 402, bottom: 349 };
    const keep = [
      { left: 70, top: 224, right: 413, bottom: 286 },
      { left: 78, top: 298, right: 183, bottom: 314 },
      { left: 81, top: 323, right: 188, bottom: 349 },
      { left: 188, top: 323, right: 295, bottom: 349 },
      { left: 311, top: 364, right: 343, bottom: 380 },
    ];
    const place = chooseTooltipPlace(
      plus5,
      { width: 246, height: 44 },
      region,
      keep,
      {},
    );
    expect(place?.align).toBe("center");
    expect(place).not.toHaveProperty("shift");
  });

  it("takes a centred side that covers nothing when there is one", () => {
    const plus5 = { left: 295, top: 323, right: 402, bottom: 349 };
    const keep = [
      { left: 78, top: 298, right: 183, bottom: 314 },
      { left: 311, top: 364, right: 343, bottom: 380 },
    ];
    const place = chooseTooltipPlace(
      plus5,
      { width: 230, height: 28 },
      region,
      keep,
      {},
    );
    expect(place).toMatchObject({ side: "top", align: "center", offset: 6 });
  });

  // Generate's "Only open seats", anchored on its switch: "Days off" above
  // and "More filters" below are a row away on every side but its left.
  it("sits beside its trigger when above and below both cover a control or label", () => {
    const toggle = { left: 373, top: 717, right: 405, bottom: 737 };
    const keep = [
      { left: 78, top: 677, right: 135, bottom: 697 },
      { left: 293, top: 673, right: 405, bottom: 701 },
      { left: 78, top: 717, right: 183, bottom: 737 },
      { left: 70, top: 747, right: 413, bottom: 787 },
    ];
    const place = chooseTooltipPlace(
      toggle,
      { width: 180, height: 28 },
      region,
      keep,
      {},
    );
    expect(place).toMatchObject({ side: "left", align: "center" });
  });

  // A section row's bell: the row's copy button across from it, its check
  // above and the next row's button below.
  it("wraps its words to clear the control across its row when nowhere else is clear", () => {
    const bell = { left: 382, top: 300, right: 406, bottom: 324 };
    const copy = { left: 72, top: 300, right: 96, bottom: 324 };
    const keep = [
      copy,
      { left: 382, top: 270, right: 406, bottom: 294 },
      { left: 382, top: 336, right: 406, bottom: 360 },
    ];
    // The page's boxes are DOMRects, whose sides are getters a spread drops.
    const rect: typeof region = Object.create(region);
    const place = chooseTooltipPlace(
      bell,
      { width: 306, height: 28 },
      rect,
      keep,
      {},
    );
    expect(place).toMatchObject({ side: "left", align: "center", offset: 6 });
    expect(bell.left - 6 - (place?.width ?? 999)).toBeGreaterThan(copy.right);
  });

  // Review round 15 (the owner): in a dense row, another side at 6px wins
  // over a closer gap; 2px only where no side keeps 6px; never less.
  const dense = { left: 300, top: 228, right: 328, bottom: 256 };
  const tip = { width: 120, height: 28 };
  // Above: clear at 2px (198–226), not at 6px (194–222). Below: never.
  const above = { left: 250, top: 170, right: 380, bottom: 196 };
  const below = { left: 250, top: 260, right: 380, bottom: 288 };

  it("takes another side at 6px before a closer gap on its own", () => {
    const place = chooseTooltipPlace(dense, tip, region, [above, below], {});
    expect(place).toMatchObject({ side: "left", offset: 6 });
  });

  it("comes to 2px only where no side keeps 6px", () => {
    const left = { left: 150, top: 228, right: 296, bottom: 256 };
    const place = chooseTooltipPlace(
      dense,
      tip,
      region,
      [above, below, left],
      {},
    );
    expect(place).toMatchObject({ side: "top", offset: 2 });
  });

  it("never comes closer than 2px, even where touching would clear a neighbour", () => {
    // Only a tooltip touching its trigger (200–228) would clear this one.
    const tight = { ...above, bottom: 200 };
    const left = { left: 150, top: 228, right: 296, bottom: 256 };
    const place = chooseTooltipPlace(
      dense,
      tip,
      region,
      [tight, below, left],
      {},
    );
    expect(place?.offset).toBeGreaterThanOrEqual(2);
  });
});
