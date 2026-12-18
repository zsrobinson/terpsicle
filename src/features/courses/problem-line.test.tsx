import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ProblemLine } from "./problem-line";

describe("ProblemLine", () => {
  it("says each problem whole, its kind's icon before it", () => {
    const { container } = render(
      <ProblemLine
        worst="warning"
        phrases={[
          {
            words: [{ kind: "text", text: "Overlaps MATH240" }],
            severity: "warning",
            kind: "overlap",
          },
          {
            words: [{ kind: "text", text: "Restricted" }],
            severity: "warning",
            kind: "restricted",
          },
        ]}
      />,
    );
    const phrases = [...container.querySelectorAll("[data-phrase]")];
    expect(phrases.map((p) => p.textContent)).toEqual([
      "Overlaps MATH240",
      "· Restricted",
    ]);
    expect(phrases.every((p) => p.querySelector("svg"))).toBe(true);
  });
});
