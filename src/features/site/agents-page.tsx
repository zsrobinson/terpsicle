import { cn } from "cn";
import { Check, ChevronDown, Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import { copyText } from "~/features/share/clipboard";
import { Button } from "~/ui/button";
import { PageHeader } from "~/ui/page-header";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { LegalSection, NamedList, ProseLink, ProseOutsideLink } from "./legal";
import { SitePage } from "./site-page";

// `/agents`: Terpsicle's public MCP server (docs/MCP.md), for people who
// use AI agents. The owner wanted it findable in the app ("if people do
// use agents, terpsicle will be a helpful set of tools and skills"), so
// it's linked from every menu's About items and the page footer. Written
// from docs/MCP.md; change both together. Each app's steps follow its own
// docs page, linked under them, as of December 7, 2026: when an app moves
// its menus, fetch its guide and follow it.

/** The server's address. Previews have their own, but this is the one to keep. */
export const MCP_URL = "https://terpsicle.com/mcp";

/** The signed-in server: your own plans, Todo and seat watches (docs/MCP.md). */
export const MCP_ACCOUNT_URL = "https://terpsicle.com/mcp/account";

/** One app's way in: how to add the server there, and its own guide. */
type AgentApp = {
  name: string;
  /** Muted words after the name: what kind of setup it is. */
  how: string;
  /** Its official docs page (checked December 7, 2026). */
  guide: string;
  /** Whose docs, for the link's words: "Claude's guide". */
  guideOf: string;
  steps: ReactNode;
};

const JSON_URL = (key: "url" | "serverUrl") =>
  `{
  "mcpServers": {
    "terpsicle": { "${key}": "${MCP_URL}" }
  }
}`;

/** The apps people ask about most, in rough order of use at UMD. */
export const AGENT_APPS: readonly AgentApp[] = [
  {
    name: "Claude",
    how: "Web and desktop",
    guide: "https://claude.com/docs/connectors/custom/remote-mcp",
    guideOf: "Claude",
    steps: (
      <>
        <p>
          Open Customize, then Connectors, then Add custom connector, and paste
          this address:
        </p>
        <CopyLine text={MCP_URL} what="the server's address" />
      </>
    ),
  },
  {
    name: "Claude Code",
    how: "One command",
    guide: "https://code.claude.com/docs/en/mcp-quickstart",
    guideOf: "Claude Code",
    steps: (
      <>
        <p>Run this once in a terminal:</p>
        <CopyLine
          text={`claude mcp add --transport http terpsicle ${MCP_URL}`}
          what="the command"
        />
      </>
    ),
  },
  {
    name: "ChatGPT",
    how: "Custom MCP server",
    guide: "https://developers.openai.com/api/docs/guides/developer-mode",
    guideOf: "OpenAI",
    steps: (
      <>
        <p>
          Open Plugins, press +, then Add custom MCP server. Enter this address,
          create it as a plugin, then install it:
        </p>
        <CopyLine text={MCP_URL} what="the server's address" />
      </>
    ),
  },
  {
    name: "Codex",
    how: "CLI and app",
    guide: "https://learn.chatgpt.com/docs/extend/mcp?surface=cli",
    guideOf: "Codex",
    steps: (
      <>
        <p>Run this once in a terminal:</p>
        <CopyLine
          text={`codex mcp add terpsicle --url ${MCP_URL}`}
          what="the command"
        />
      </>
    ),
  },
  {
    name: "Grok Build",
    how: "Formerly Cursor",
    guide: "https://docs.grok.com/build/agents-window/mcp",
    guideOf: "Grok Build",
    steps: (
      <>
        <p>
          Add this to <code className="ident">.cursor/mcp.json</code> in a
          project, or to <code className="ident">~/.cursor/mcp.json</code> for
          every project:
        </p>
        <CopyLine text={JSON_URL("url")} what="the settings" />
      </>
    ),
  },
  {
    name: "VS Code",
    how: "GitHub Copilot",
    guide: "https://code.visualstudio.com/docs/copilot/chat/mcp-servers",
    guideOf: "VS Code",
    steps: (
      <>
        <p>
          Run Chat: Open Customizations from the Command Palette, then choose
          MCP Servers, Add Server and HTTP, and enter this address:
        </p>
        <CopyLine text={MCP_URL} what="the server's address" />
      </>
    ),
  },
  {
    name: "Google Antigravity",
    how: "One command",
    guide: "https://antigravity.google/docs/mcp",
    guideOf: "Antigravity",
    steps: (
      <>
        <p>Run this once in a terminal:</p>
        <CopyLine
          text={`agy mcp add --type http terpsicle ${MCP_URL}`}
          what="the command"
        />
        <p>
          Or add it to <code className="ident">mcp_config.json</code>:
        </p>
        <CopyLine text={JSON_URL("serverUrl")} what="the settings" />
      </>
    ),
  },
  {
    name: "Gemini CLI",
    how: "Now Antigravity CLI",
    guide: "https://www.geminicli.com/docs/tools/mcp-server",
    guideOf: "Gemini CLI",
    steps: (
      <>
        <p>If you still use it, run this once:</p>
        <CopyLine
          text={`gemini mcp add --transport http terpsicle ${MCP_URL}`}
          what="the command"
        />
      </>
    ),
  },
];

export function AgentsPage() {
  return (
    <SitePage layout="note">
      <PageHeader title="Use Terpsicle with AI agents" />
      <article className="flex flex-col gap-6 leading-relaxed">
        <p className="text-sm text-fg">
          Terpsicle's course data is open to AI agents like Claude, ChatGPT,
          Codex and Copilot through a free MCP server. Ask yours to find a
          gen-ed that fits around your classes, compare professors, or build a
          schedule, and it answers from the same data as Schedule.
        </p>

        <LegalSection title="Connect it">
          <p>
            Pick your app. There's nothing to sign in to. Anything else that
            speaks MCP can add a Streamable HTTP server at this address:
          </p>
          <CopyLine text={MCP_URL} what="the server's address" />
          {/* One open at a time (the shared `name`), so the list stays short. */}
          <ul className="mt-1 border-hairline border-y">
            {AGENT_APPS.map((app) => (
              <li
                key={app.name}
                className="border-hairline border-b last:border-b-0"
              >
                <AppSteps app={app} />
              </li>
            ))}
          </ul>
        </LegalSection>

        <LegalSection title="What it can do">
          <NamedList
            items={[
              {
                name: "Find courses",
                children:
                  "by words, department, gen-ed, level or credits, and only the ones with a section that fits around classes you already have",
              },
              {
                name: "Read sections",
                children:
                  "meeting times, rooms, instructors with their ratings, and Testudo's live seat counts with the time they're from",
              },
              {
                name: "Plan ahead",
                children:
                  "whether a course is likely to run in a later term, and who taught it before",
              },
              {
                name: "Build schedules",
                children:
                  "conflict-free weeks from a list of courses, or a check of sections you picked, each with a link that opens it in Schedule",
              },
            ]}
          />
        </LegalSection>

        <LegalSection title="What it can't do">
          <p>
            This address only reads Terpsicle's public data: it can't see or
            change your plans, watch a section for you or register you, and it
            knows nothing about who's asking. For your own plans, the address
            below can, once you allow it. Seat counts are Testudo's, so check
            Testudo before you register, as the{" "}
            <ProseLink
              to="/terms"
              tooltip="How Terpsicle works, in plain words"
            >
              Terms
            </ProseLink>{" "}
            say.
          </p>
        </LegalSection>
        <LegalSection title="Connect your own Terpsicle">
          <p>
            A second address lets your app read and change your own plans,
            four-year plan, Todo and seat watches, after you sign in and say
            what it may do. Add it the same way as above, with this address:
          </p>
          <CopyLine text={MCP_ACCOUNT_URL} what="your account's address" />
          <p>
            Most apps open Terpsicle's sign-in by themselves. Sign in with your
            UMD Google account, check the app's name and what it asks for, and
            choose Allow. You choose each of these:
          </p>
          <NamedList
            items={[
              {
                name: "Read",
                children:
                  "your schedule plans, four-year plan, Todo list and settings (always on)",
              },
              {
                name: "Plans",
                children: "change your schedule plans and four-year plan",
              },
              {
                name: "Todo",
                children:
                  "add, check off and delete your own tasks, and hide courses",
              },
              {
                name: "Seat alerts",
                children: "watch sections for an open seat, and stop watching",
              },
            ]}
          />
          <p>
            It never sees your grades, Chat, reviews, your ELMS link or your
            devices, and it can't delete your account. Disconnect an app any
            time in{" "}
            <ProseLink
              to="/settings/connected-apps"
              tooltip="The apps that can act for you"
            >
              Settings
            </ProseLink>
            , under Connected apps.
          </p>
        </LegalSection>
      </article>
    </SitePage>
  );
}

/** One app's row: its name, and under it the steps and its own guide. */
function AppSteps({ app }: { app: AgentApp }) {
  return (
    <details name="agent-app" className="group">
      <WithTooltip label={`How to connect ${app.name}`}>
        <summary
          className={cn(
            "-mx-2 flex cursor-pointer list-none items-center gap-3 px-2 py-3 transition-colors hover:bg-hover [&::-webkit-details-marker]:hidden",
            RADIUS.row,
          )}
        >
          <span className="font-medium text-fg">{app.name}</span>
          <span className="emph-secondary min-w-0 flex-1 truncate text-xs">
            {app.how}
          </span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
          />
        </summary>
      </WithTooltip>
      <div className="flex flex-col gap-2 pb-4">
        {app.steps}
        <p className="text-xs">
          <ProseOutsideLink
            href={app.guide}
            tooltip={`Opens ${app.guideOf}'s docs in a new tab`}
          >
            {app.guideOf}'s guide
          </ProseOutsideLink>
        </p>
      </div>
    </details>
  );
}

/** Something to paste somewhere else, with its Copy button. */
function CopyLine({ text, what }: { text: string; what: string }) {
  const [copied, setCopied] = useState(false);
  const block = text.includes("\n");
  return (
    <span
      className={cn(
        "flex gap-2 border border-hairline bg-panel py-1 pr-1 pl-3",
        RADIUS.denseContainer,
        block ? "items-start" : "items-center",
      )}
    >
      {block ? (
        <pre className="min-w-0 flex-1 overflow-x-auto py-1 ident text-xs leading-snug">
          <code>{text}</code>
        </pre>
      ) : (
        <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap ident text-xs">
          {text}
        </code>
      )}
      <WithTooltip label={copied ? "Copied" : `Copy ${what}`}>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Copy ${what}`}
          onClick={async () => {
            if (await copyText(text)) setCopied(true);
          }}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </WithTooltip>
    </span>
  );
}
