import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./page-header";
import { PageSection } from "./page-section";

describe("PageSection", () => {
  it("is a region under a hairline with a heading, never a box", () => {
    render(
      <PageSection title="Account" aside="Signed in with Google">
        <p>Test Student</p>
      </PageSection>,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Account" });
    // A step over its 14px content (QA5: both were 13px on Notifications).
    expect(heading).toHaveClass("emph-heading", "text-base");
    const section = heading.closest("section");
    expect(section).toHaveClass("border-t", "border-hairline", "pt-3");
    expect(section).not.toHaveClass("border", "shadow-offset");
    expect(section).toHaveTextContent(
      "AccountSigned in with GoogleTest Student",
    );
  });

  it("puts a product's mark in the heading, before the title, out of its name", () => {
    render(
      <PageSection
        size="reading"
        title="Today"
        mark={<svg aria-hidden="true" data-mark="schedule" />}
      >
        <p>CMSC351</p>
      </PageSection>,
    );
    const heading = screen.getByRole("heading", { level: 2, name: "Today" });
    const mark = heading.querySelector("[data-mark]");
    expect(mark).not.toBeNull();
    expect(heading.firstElementChild?.contains(mark)).toBe(true);
  });

  it("leaves the rule to a page header right above it (QA2's double rule)", () => {
    render(
      <>
        <PageHeader title="CMSC351" />
        <PageSection title="Grades">
          <p>A 41%</p>
        </PageSection>
      </>,
    );
    const header = screen.getByRole("heading", { level: 1 }).closest("header");
    expect(header).toHaveAttribute("data-slot", "page-header");
    const section = screen
      .getByRole("heading", { level: 2, name: "Grades" })
      .closest("section");
    expect(section).toHaveClass(
      "[[data-slot=page-header]+&]:border-t-0",
      "[[data-slot=page-header]+&]:pt-0",
    );
  });

  it("nests one level down, a step under its parent's title", () => {
    render(
      <PageSection title="Grades" headingLevel={3}>
        <p>A 41%</p>
      </PageSection>,
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "Grades" }),
    ).toHaveClass("emph-heading", "text-sm");
  });
});

describe("PageSection on a page of words", () => {
  it("stands apart by space alone, its title a step over its 16px rows or words", () => {
    render(
      <>
        <PageSection size="reading" title="Recent reviews" aside="View all">
          <p>A review</p>
        </PageSection>
        <PageSection size="prose" title="What we keep">
          <p>Your plans</p>
        </PageSection>
      </>,
    );
    const reading = screen.getByRole("heading", { name: "Recent reviews" });
    // 18px, between a page's 20px title and its rows' 16px main lines.
    expect(reading).toHaveClass("emph-heading", "text-lg");
    expect(reading.closest("section")).not.toHaveClass("border-t");
    expect(screen.getByText("View all")).toHaveClass("text-sm");
    const prose = screen.getByRole("heading", { name: "What we keep" });
    expect(prose).toHaveClass("emph-heading", "text-lg");
    expect(prose.closest("section")).not.toHaveClass("border-t");
  });
});
