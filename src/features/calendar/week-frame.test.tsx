import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  fitHourHeight,
  hourLabel,
  MIN_HOUR_HEIGHT,
  WeekFrame,
} from "./week-frame";

describe("fitHourHeight", () => {
  it("shares the available height between the hours", () => {
    expect(fitHourHeight(900, 9)).toBe(100);
  });

  it("never goes below the readable minimum (then the grid scrolls)", () => {
    expect(fitHourHeight(200, 9)).toBe(MIN_HOUR_HEIGHT);
    expect(fitHourHeight(0, 9)).toBe(MIN_HOUR_HEIGHT);
  });
});

describe("hourLabel", () => {
  it.each([
    [8 * 60, "8am"],
    [12 * 60, "12pm"],
    [13 * 60, "1pm"],
    [0, "12am"],
  ])("%i → %s", (minute, label) => {
    expect(hourLabel(minute)).toBe(label);
  });
});

describe("WeekFrame", () => {
  it("draws the days given, the hours between, and lays out children", () => {
    render(
      <WeekFrame
        days={["M", "Tu", "W", "Th", "F", "Sa"]}
        startMinute={8 * 60}
        endMinute={17 * 60 + 15}
      >
        {(layout) => (
          <div data-testid="probe">
            {layout.startMinute}-{layout.endMinute}:{layout.yOf(9 * 60)}
          </div>
        )}
      </WeekFrame>,
    );
    const calendar = screen.getByRole("region", { name: "Week calendar" });
    for (const day of ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
      expect(within(calendar).getByText(day)).toBeInTheDocument();
    // Rounded out to whole hours. Every row is labeled, the first one too;
    // the bottom edge only closes the grid.
    expect(screen.getByTestId("probe")).toHaveTextContent(
      `480-1080:${MIN_HOUR_HEIGHT}`,
    );
    expect(screen.getByText("8am")).toBeInTheDocument();
    expect(screen.getByText("5pm")).toBeInTheDocument();
    expect(screen.queryByText("6pm")).toBeNull();
  });

  it("starts the grid below a floating hint, so it never covers the first hour", () => {
    const height = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockReturnValue(30);
    const { rerender } = render(
      <WeekFrame
        days={["M"]}
        startMinute={8 * 60}
        endMinute={17 * 60}
        overlay={<div>Hover a result to see its sections here.</div>}
      />,
    );
    // The card's 30px and 8px above and below it, less the 14px the day
    // row grew by: the card rides up over the row's bottom.
    expect(document.querySelector("[data-overlay-room]")).toHaveStyle({
      height: "32px",
    });
    rerender(
      <WeekFrame days={["M"]} startMinute={8 * 60} endMinute={17 * 60} />,
    );
    expect(document.querySelector("[data-overlay-room]")).toBeNull();
    height.mockRestore();
  });

  it("holds a one-line hint's room, so a hint appearing never moves the grid", () => {
    const height = vi
      .spyOn(HTMLElement.prototype, "offsetHeight", "get")
      .mockReturnValue(34);
    const { rerender } = render(
      <WeekFrame
        days={["M"]}
        startMinute={8 * 60}
        endMinute={17 * 60}
        holdOverlayRoom
      />,
    );
    // No hint yet: the room is already there (a line's 50px, less the
    // day row's 14px).
    expect(document.querySelector("[data-overlay-room]")).toHaveStyle({
      height: "36px",
    });
    rerender(
      <WeekFrame
        days={["M"]}
        startMinute={8 * 60}
        endMinute={17 * 60}
        holdOverlayRoom
        overlay={<div>CMSC351 has no other sections.</div>}
      />,
    );
    // A one-line hint fits the room it held: nothing moved.
    expect(document.querySelector("[data-overlay-room]")).toHaveStyle({
      height: "36px",
    });
    height.mockRestore();
  });
});
