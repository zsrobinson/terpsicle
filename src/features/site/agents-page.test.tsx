import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderInRouter } from "~/ui/test-utils";
import { AgentsPage, MCP_URL } from "./agents-page";

// The page that makes the MCP server findable: how to connect, with each
// line one Copy away, and what it can and can't do.

describe("AgentsPage", () => {
  it("gives the server's address and Claude Code's command, each one Copy away", async () => {
    // user-event puts its own clipboard in place, to read back.
    const user = userEvent.setup();
    renderInRouter(<AgentsPage />);
    expect(
      await screen.findByRole("heading", {
        name: "Use Terpsicle with AI agents",
      }),
    ).toBeInTheDocument();
    expect(screen.getByText(MCP_URL)).toBeInTheDocument();
    expect(
      screen.getByText(`claude mcp add --transport http terpsicle ${MCP_URL}`),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Copy the server's address" }),
    );
    expect(await navigator.clipboard.readText()).toBe(MCP_URL);
    expect(screen.getByText(/can't see or change your plans/)).toBeVisible();
  });
});
