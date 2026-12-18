import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderInRouter } from "~/ui/test-utils";
import { AGENT_APPS, AgentsPage, MCP_URL } from "./agents-page";

// The page that makes the MCP server findable: the address one Copy away,
// where it goes in each app, and what it can and can't do.

describe("AgentsPage", () => {
  it("has the address one Copy away, and each app's own help page", async () => {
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
    // The kit's field, read-only, so the whole address selects at once.
    const field = screen.getByRole("textbox", { name: "Server address" });
    expect(field).toHaveValue(MCP_URL);
    expect(field).toHaveAttribute("readonly");
    // Named by the words it shows, so its name and its words never disagree.
    const copy = screen.getByRole("button", { name: "Copy" });
    await user.click(copy);
    expect(await navigator.clipboard.readText()).toBe(MCP_URL);
    expect(copy).toHaveAccessibleName("Copied");
    // And said once it has, where a screen reader hears it.
    expect(screen.getByRole("status")).toHaveTextContent(
      "Server address copied",
    );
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
