import { createFileRoute } from "@tanstack/react-router";
import { AgentsPage } from "~/features/site/agents-page";

// Terpsicle's MCP server, for people who use AI agents (docs/MCP.md).
export const Route = createFileRoute("/agents")({
  head: () => ({
    meta: [
      { title: "AI agents · Terpsicle" },
      {
        name: "description",
        content:
          "Connect Claude, ChatGPT or Cursor to Terpsicle's free MCP server to search UMD courses, read live seats and build schedules.",
      },
    ],
  }),
  component: AgentsPage,
});
