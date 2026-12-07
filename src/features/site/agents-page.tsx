import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { copyText } from "~/features/share/clipboard";
import { Button } from "~/ui/button";
import { PageHeader } from "~/ui/page-header";
import { WithTooltip } from "~/ui/tooltip";
import { LegalSection, NamedList, ProseLink } from "./legal";
import { SitePage } from "./site-page";

// `/agents`: Terpsicle's public MCP server (docs/MCP.md), for people who
// use AI agents. The owner wanted it findable in the app ("if people do
// use agents, terpsicle will be a helpful set of tools and skills"), so
// it's linked from every menu's About items and the page footer. Written
// from docs/MCP.md; change both together.

/** The server's address. Previews have their own, but this is the one to keep. */
export const MCP_URL = "https://terpsicle.com/mcp";

const CLAUDE_CODE = `claude mcp add --transport http terpsicle ${MCP_URL}`;

export function AgentsPage() {
  return (
    <SitePage layout="note">
      <PageHeader title="Use Terpsicle with AI agents" />
      <article className="flex flex-col gap-6 leading-relaxed">
        <p className="text-base text-fg">
          Terpsicle's course data is open to AI agents like Claude, ChatGPT and
          Cursor through a free MCP server. Ask yours to find a gen-ed that fits
          around your classes, compare professors, or build a schedule, and it
          answers from the same data as Schedule.
        </p>

        <LegalSection title="Connect it">
          <NamedList
            items={[
              {
                name: "Claude (web and desktop)",
                children: (
                  <>
                    Settings, then Connectors, then Add custom connector, with
                    this address:
                    <CopyLine text={MCP_URL} what="the server's address" />
                  </>
                ),
              },
              {
                name: "Claude Code",
                children: (
                  <>
                    Run this once:
                    <CopyLine text={CLAUDE_CODE} what="the command" />
                  </>
                ),
              },
              {
                name: "Anything else",
                children: (
                  <>
                    Add a Streamable HTTP server at the address above. There's
                    nothing to sign in to.
                  </>
                ),
              },
            ]}
          />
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
            It only reads Terpsicle's public data. It can't see or change your
            plans, sign you in, watch a section for you or register you, and it
            knows nothing about who's asking. Seat counts are Testudo's, so
            check Testudo before you register, as the{" "}
            <ProseLink
              to="/terms"
              tooltip="How Terpsicle works, in plain words"
            >
              Terms
            </ProseLink>{" "}
            say.
          </p>
        </LegalSection>
      </article>
    </SitePage>
  );
}

/** One line to paste somewhere else, with its Copy button. */
function CopyLine({ text, what }: { text: string; what: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="mt-1.5 flex items-center gap-2 rounded-lg border border-hairline bg-panel py-1 pr-1 pl-3">
      <code className="min-w-0 flex-1 overflow-x-auto whitespace-nowrap ident text-sm">
        {text}
      </code>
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
