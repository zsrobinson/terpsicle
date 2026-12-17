import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { HomeSkeleton } from "./section";

describe("HomeSkeleton", () => {
  // Review round 17: three This week rows came 12px taller than their
  // skeleton, and Unread chat under them dropped as they arrived.
  it("holds each row's 56px and the 4px under it", () => {
    const { container } = render(<HomeSkeleton rows={3} label="Loading" />);
    expect((container.firstElementChild as HTMLElement).style.minHeight).toBe(
      "11.25rem",
    );
  });
});
