import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProblemLine } from "./problem-line";

describe("ProblemLine's words with none", () => {
  it("says what its only problem is when the seat line says it (review round 17: 'No other problems' — other than what?)", () => {
    render(
      <ProblemLine phrases={[]} worst={null} checking={false} seatsOnly />,
    );
    expect(screen.getByText("No problems besides seats")).toBeInTheDocument();
  });

  it("says No problems where there are none at all", () => {
    render(<ProblemLine phrases={[]} worst={null} checking={false} />);
    expect(screen.getByText("No problems")).toBeInTheDocument();
  });
});
