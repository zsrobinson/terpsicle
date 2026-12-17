import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "./empty-state";
import { renderInRouter } from "./test-utils";

describe("EmptyState", () => {
  it("has a mark, a headline, one sentence, one filled action and one outline beside it", async () => {
    renderInRouter(
      <EmptyState
        mark={<svg data-testid="mark" />}
        title="No classes here yet"
        line="Find any course to open its chat."
        primary={{ label: "Find a course", to: "/chat" }}
        secondary={{ label: "View schedule", to: "/schedule" }}
      />,
    );
    const heading = await screen.findByRole("heading", {
      level: 2,
      name: "No classes here yet",
    });
    expect(heading).toHaveClass("text-lg");
    expect(screen.getByTestId("mark").parentElement).toHaveClass("size-10");
    expect(screen.getByText("Find any course to open its chat.")).toHaveClass(
      "emph-secondary",
    );
    const primary = screen.getByRole("link", { name: "Find a course" });
    expect(primary).toHaveAttribute("href", "/chat");
    expect(primary).toHaveAttribute("data-slot", "button");
    expect(primary).toHaveAttribute("data-variant", "default");
    const other = screen.getByRole("link", { name: "View schedule" });
    expect(other).toHaveAttribute("href", "/schedule");
    expect(other).toHaveAttribute("data-slot", "button");
    expect(other).toHaveAttribute("data-variant", "outline");
    // Side by side, one size, wrapping when the space is narrow.
    expect(primary.className.match(/\bmin-h-\S+/g)).toEqual(
      other.className.match(/\bmin-h-\S+/g),
    );
    expect(primary.parentElement).toBe(other.parentElement);
    // Side by side from sm; a phone stacks them at one width (round 22).
    expect(primary.parentElement).toHaveClass(
      "sm:flex-wrap",
      "max-sm:flex-col",
      "max-sm:items-stretch",
      "w-fit",
    );
  });

  it("puts a question the paths share between the sentence and the actions", async () => {
    renderInRouter(
      <EmptyState
        title="Start your four-year plan"
        line="Lay out every semester."
        primary={{ label: "Import your transcript", to: "/plan" }}
        secondary={{ label: "Start from a sample", to: "/plan" }}
      >
        <label>
          I started at UMD in <input />
        </label>
      </EmptyState>,
    );
    const question = await screen.findByLabelText("I started at UMD in");
    const line = screen.getByText("Lay out every semester.");
    const action = screen.getByRole("link", { name: "Import your transcript" });
    expect(
      line.compareDocumentPosition(question) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      question.compareDocumentPosition(action) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("runs an action that does something here, and has no third way", async () => {
    const onImport = vi.fn();
    renderInRouter(
      <EmptyState
        headingLevel={1}
        title="Start your four-year plan"
        line="Lay out every semester."
        primary={{ label: "Start from a sample", to: "/plan" }}
        secondary={{ label: "Import your transcript", onClick: onImport }}
      />,
    );
    await screen.findByRole("heading", { level: 1 });
    expect(screen.getAllByRole("link")).toHaveLength(1);
    const importButton = screen.getByRole("button", {
      name: "Import your transcript",
    });
    expect(importButton).toHaveAttribute("data-variant", "outline");
    await userEvent.setup().click(importButton);
    expect(onImport).toHaveBeenCalledOnce();
  });

  it("centers in a pane, and sits at the top-left on a page", async () => {
    renderInRouter(
      <>
        <EmptyState
          align="center"
          title="Centered"
          line="In a pane."
          primary={{ label: "One", onClick: () => undefined }}
        />
        <EmptyState
          title="Start"
          line="On a page."
          primary={{ label: "Two", onClick: () => undefined }}
        />
      </>,
    );
    const centered = (await screen.findByRole("heading", { name: "Centered" }))
      .parentElement?.parentElement;
    const start = screen.getByRole("heading", { name: "Start" }).parentElement
      ?.parentElement;
    expect(centered).toHaveClass("m-auto", "items-center", "text-center");
    expect(start).toHaveClass("items-start");
    expect(start).not.toHaveClass("text-center");
  });

  it("links outside the router with a plain link, filled or outline", async () => {
    const onStart = vi.fn();
    renderInRouter(
      <EmptyState
        title="Connect ELMS"
        line="Copy the link from ELMS and paste it here."
        primary={{
          label: "Start",
          href: "/api/start",
          onClick: onStart,
        }}
        secondary={{ label: "Privacy", href: "/privacy" }}
      />,
    );
    const start = await screen.findByRole("link", { name: "Start" });
    expect(start).toHaveAttribute("href", "/api/start");
    expect(start).toHaveAttribute("data-variant", "default");
    const other = screen.getByRole("link", { name: "Privacy" });
    expect(other).toHaveAttribute("href", "/privacy");
    expect(other).toHaveAttribute("data-variant", "outline");
    // Kept on this page, so the click is all that's tested.
    start.addEventListener("click", (e) => e.preventDefault());
    await userEvent.setup().click(start);
    expect(onStart).toHaveBeenCalledOnce();
  });

  it("gives sign-in as Google's own button, never a filled one", async () => {
    renderInRouter(
      <EmptyState
        title="Your ELMS deadlines"
        line="Sign in to see them here."
        primary={{
          google: {
            href: "/api/auth/google?return=%2Ftodo",
            tooltip: "Use your UMD account",
          },
        }}
      />,
    );
    const button = await screen.findByRole("link", {
      name: /Sign in with Google/,
    });
    expect(button).toHaveAttribute("data-slot", "google-button");
    expect(button).not.toHaveAttribute("data-variant");
  });

  it("opens a step done elsewhere in a new tab, with no handle back", async () => {
    renderInRouter(
      <EmptyState
        title="Connect ELMS to see your deadlines"
        line="Copy the link from ELMS and paste it here."
        primary={{
          label: "Open your ELMS calendar",
          href: "https://umd.instructure.com/calendar",
          newTab: true,
        }}
        secondary={{ label: "Privacy", href: "/privacy" }}
      />,
    );
    const step = await screen.findByRole("link", {
      name: "Open your ELMS calendar",
    });
    expect(step).toHaveAttribute("target", "_blank");
    expect(step).toHaveAttribute("rel", "noopener noreferrer");
    // Without newTab, a link stays in this tab.
    expect(screen.getByRole("link", { name: "Privacy" })).not.toHaveAttribute(
      "target",
    );
  });

  it("shows an action's hint as its tooltip", async () => {
    renderInRouter(
      <EmptyState
        title="Nothing due"
        line="When ELMS lists one, it shows up here."
        primary={{
          label: "Connect ELMS",
          hint: "Add your ELMS calendar link",
          to: "/todo/connect",
        }}
      />,
    );
    const user = userEvent.setup();
    await user.hover(await screen.findByRole("link", { name: "Connect ELMS" }));
    expect(
      await screen.findByRole("tooltip", {
        name: "Add your ELMS calendar link",
      }),
    ).toBeInTheDocument();
  });
});
