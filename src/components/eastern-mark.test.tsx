import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { Message } from "~/core/schema";
import { WeekFrame } from "~/features/calendar/week-frame";
import { MessageText } from "./message-text";

// A reader whose clock isn't New York's (the rest of the UI tests read as
// one whose is, src/lib/test-setup.ts).
vi.mock("~/hooks/use-eastern-label", () => ({ useEasternLabel: () => true }));

const overlap: Message = [
  { kind: "days", days: ["Tu", "Th"] },
  { kind: "text", text: " " },
  { kind: "time", minutes: 570 },
  { kind: "text", text: "–" },
  { kind: "time", minutes: 645 },
  { kind: "text", text: " · Open 12" },
];

describe("times on another clock", () => {
  it("say ET once on a line, after its last time", () => {
    const { container } = render(<MessageText message={overlap} />);
    expect(container).toHaveTextContent("9:30am–10:45am ET · Open 12");
    expect(container.textContent?.match(/ET/g)).toHaveLength(1);
  });

  it("aren't marked where there's no time", () => {
    const { container } = render(
      <MessageText message={[{ kind: "duration", minutes: 12 }]} />,
    );
    expect(container).toHaveTextContent(/^12 min$/);
  });

  it("are the week's hours, said over them", () => {
    render(<WeekFrame days={["M"]} startMinute={480} endMinute={1020} />);
    // Once to a screen reader: the mark over the hours is for the eye.
    expect(
      screen.getByText("ET").closest("[aria-hidden='true']"),
    ).not.toBeNull();
    expect(screen.getByText("Times are Eastern.")).toBeInTheDocument();
  });
});
