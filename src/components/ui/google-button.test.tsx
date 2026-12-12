import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GoogleButton } from "./google-button";

// Test mode's sign-in leads to no Google, so it's the kit's outline button:
// a visible hairline edge, and as wide as its words wherever it stands.

describe("GoogleButton in test mode", () => {
  it("is the kit's outline button: a hairline edge, at its words' width", () => {
    render(<GoogleButton href="/auth/test" tooltip="Test" testMode />);
    const link = screen.getByRole("link", { name: "Sign in (test mode)" });
    const classes = link.className.split(" ");
    // The outline's edge wins over the base's transparent border.
    expect(classes).toContain("border-hairline");
    expect(classes).not.toContain("border-transparent");
    // Never stretched by a column that lays its children out full width.
    expect(classes).toContain("w-fit");
    expect(link.querySelector("[data-google-g]")).toBeNull();
  });
});
