import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeSkeleton } from "./section";

describe("HomeSkeleton", () => {
  // Review round 17: three This week rows came 12px taller than their
  // skeleton, and Unread chat under them dropped as they arrived.
  it("holds each row's 60px and the 4px under it", () => {
    const { container } = render(<HomeSkeleton rows={3} label="Loading" />);
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe(
      "12rem",
    );
  });

  it("holds one-line rows' 40px and the 4px under them", () => {
    const { container } = render(
      <HomeSkeleton rows={2} label="Loading" line />,
    );
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe(
      "5.5rem",
    );
  });
});
