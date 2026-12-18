import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProblemLine } from "./problem-line";

describe("ProblemLine's words with none", () => {
  it("says No problems where there are none at all", () => {
    render(<ProblemLine phrases={[]} worst={null} checking={false} />);
    expect(screen.getByText("No problems")).toBeInTheDocument();
  });
});
