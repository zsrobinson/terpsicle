import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderInRouter } from "~/ui/test-utils";
import { AGENT_APPS, AgentsPage, MCP_URL } from "./agents-page";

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
    expect(screen.getAllByText(MCP_URL)[0]).toBeVisible();
    expect(
      screen.getByText(`claude mcp add --transport http terpsicle ${MCP_URL}`),
    ).toBeInTheDocument();
    // The first address is the one above the apps, for anything else.
    const [address] = screen.getAllByRole("button", {
      name: "Copy the server's address",
    });
    if (!address) throw new Error("no Copy button for the address");
    await user.click(address);
    expect(await navigator.clipboard.readText()).toBe(MCP_URL);
    expect(screen.getByText(/can't see or change your plans/)).toBeVisible();
  });

  it("gives each app its steps behind its name, and a link to its own guide", async () => {
    const user = userEvent.setup();
    renderInRouter(<AgentsPage />);
    const codex = await screen.findByText(
      `codex mcp add terpsicle --url ${MCP_URL}`,
    );
    expect(codex).not.toBeVisible();
    await user.click(screen.getByText("Codex"));
    expect(codex).toBeVisible();
    for (const app of AGENT_APPS) {
      const guide = screen.getByRole("link", {
        name: new RegExp(`^${app.guideOf}'s guide`),
        hidden: true,
      });
      expect(guide).toHaveAttribute("href", app.guide);
      expect(guide).toHaveAttribute("target", "_blank");
    }
  });

  it("signs in at the same address, and says what it never sees", async () => {
    renderInRouter(<AgentsPage />);
    expect(
      await screen.findByText(/The same address can read and change/),
    ).toBeVisible();
    expect(screen.queryByText(/mcp\/account/)).toBeNull();
    expect(screen.getByText(/never sees your grades/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Settings" })).toHaveAttribute(
      "href",
      "/settings/connected-apps",
    );
  });
});
