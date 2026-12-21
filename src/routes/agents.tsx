import { createFileRoute } from "@tanstack/react-router";
import { tabTitle } from "~/core/seo/tab-title";
import { AgentsPage } from "~/features/site/agents-page";

// Terpsicle's MCP server, for people who use AI agents (docs/MCP.md).
export const Route = createFileRoute("/agents")({
  staticData: { column: "text" },
  head: () => ({
    meta: [
      { title: tabTitle("AI agents") },
      {
        name: "description",
        content:
          "How to connect Claude, ChatGPT, Codex, VS Code, Grok Build or Antigravity to Terpsicle's free MCP server, to search UMD courses, read live seats and build schedules, or to your own schedules, plans and Todo.",
      },
    ],
  }),
  component: AgentsPage,
});
