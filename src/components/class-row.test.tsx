import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClassFacts } from "./class-row";

describe("ClassFacts", () => {
  // jsdom lays nothing out: e2e/reviews-link-out.spec.ts sees it at 390px.
  it("shows the title only where its line has room for a useful amount of it", () => {
    render(
      <ClassFacts
        termId="202605"
        instructor="Grace Kowalczyk"
        title="Organization of Programming Languages"
      />,
    );
    const title = screen.getByText(/Organization of Programming Languages/);
    // Its separator goes with it, so a narrow line is the term alone.
    expect(title).toHaveTextContent(
      /^· Organization of Programming Languages$/,
    );
    expect(title).toHaveClass("hidden", "@min-[13.5rem]:inline");
    expect(title.parentElement).toHaveClass("@container", "truncate");
    expect(title.parentElement).toHaveTextContent(/^Summer 2026 ·/);
  });

  it("always asks who taught you", () => {
    render(
      <ClassFacts termId="202605" instructor={null} title="Algebra" ask />,
    );
    expect(
      screen.getByText("Summer 2026 · Who taught you?"),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Algebra/)).toBeNull();
  });
});
