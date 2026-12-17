import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderInRouter } from "~/ui/test-utils";
import { AGENT_APPS, AgentsPage, MCP_URL } from "./agents-page";

// The page that makes the MCP server findable: how to connect, with each
// line one Copy away, and what it can and can't do.

describe("AgentsPage", () => {
  it("gives each app the address, one Copy away, and its own help page", async () => {
    // user-event puts its own clipboard in place, to read back.
    const user = userEvent.setup();
    renderInRouter(<AgentsPage />);
    expect(
      await screen.findByRole("heading", {
        name: "Use Terpsicle with AI agents",
      }),
    ).toBeInTheDocument();
    expect(AGENT_APPS.map((a) => a.name)).toEqual([
      "Claude",
      "ChatGPT",
      "Gemini",
    ]);
    for (const app of AGENT_APPS) {
      expect(screen.getByRole("heading", { name: app.name })).toBeVisible();
      const help = screen.getByRole("link", {
        name: new RegExp(`^${app.helpOf}'s help page`),
      });
      expect(help).toHaveAttribute("href", app.help);
      expect(help).toHaveAttribute("target", "_blank");
    }
    await user.click(
      screen.getByRole("button", { name: "Copy the address for Gemini" }),
    );
    expect(await navigator.clipboard.readText()).toBe(MCP_URL);
    expect(screen.getByText(/personal Google account/)).toBeVisible();
    expect(screen.queryByText(/Codex|Claude Code|VS Code|Grok/)).toBeNull();
    expect(
      screen.getByText(/can't\s+see or change your schedules and plans/),
    ).toBeVisible();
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
