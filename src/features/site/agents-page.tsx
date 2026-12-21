import { Check, Copy } from "lucide-react";
import { type ReactNode, useState } from "react";
import { copyText } from "~/features/share/clipboard";
import { Button } from "~/ui/button";
import { Input } from "~/ui/input";
import { ListRow, RowList } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { PAGE_PROSE } from "~/ui/page-section";
import { LegalSection, NamedList, ProseLink, ProseOutsideLink } from "./legal";
import { SitePage } from "./site-page";

// `/agents`: Terpsicle's MCP server (docs/MCP.md), for people who
// use AI apps. The owner wanted it findable in the app ("if people do
// use agents, terpsicle will be a helpful set of tools and skills"), so
// it's linked from every menu's About items and the page footer. Written
// from docs/MCP.md; change both together.
//
// Only the three personal AI apps the owner names ("this will really just
// be used in personal ai things not cli's. so like claude, chatgpt and
// gemini basically"), each linking to its own help page for adding a
// custom connector rather than steps of ours, "since they likely update a
// lot" (2026-12-10). Each app gets at most one line on where it lives.

/**
 * The server's one address, for course data and, once you sign in, your
 * own Terpsicle. Previews have their own, but this is the one to keep.
 */
export const MCP_URL = "https://terpsicle.com/mcp";

/** One app: where the server goes in it, and its own help page. */
type AgentApp = {
  name: string;
  /** One short line: where custom connectors live, or what to know first. */
  where: ReactNode;
  /** Its help page on adding a custom connector (checked 2026-12-10). */
  help: string;
  /** Whose help, for the link's words: "Claude's help page". */
  helpOf: string;
};

/** The three apps the owner supports, in rough order of use at UMD. */
export const AGENT_APPS: readonly AgentApp[] = [
  {
    name: "Claude",
    where:
      "Add it as a custom connector. Free plans can add one; paid plans can add more.",
    help: "https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp",
    helpOf: "Claude",
  },
  {
    name: "ChatGPT",
    where: "Add it under Plugins, as a custom MCP server.",
    help: "https://help.openai.com/en/articles/12584461",
    helpOf: "OpenAI",
  },
  {
    name: "Gemini",
    where:
      "Add it as a custom app while you're signed in to Gemini with a personal Google account, since Gemini doesn't take school accounts like Terpmail. You'll still sign in to Terpsicle with your UMD account.",
    help: "https://support.google.com/gemini/answer/17209137",
    helpOf: "Google",
  },
];

export function AgentsPage() {
  return (
    <SitePage layout="text">
      <PageHeader
        size="reading"
        title="Use Terpsicle with AI agents"
        status="Ask Claude, ChatGPT or Gemini about UMD courses, from the same data as Schedule."
      />
      <article className="flex flex-col gap-8">
        <p className={PAGE_PROSE}>
          Terpsicle's course data is open to AI apps through a free MCP server.
          Ask yours to find a gen-ed that fits around your classes, compare
          professors, or build a schedule.
        </p>

        <LegalSection title="Connect it">
          <p>
            Add this address to your app as a custom connector. Course data
            needs no sign-in.
          </p>
          <CopyField text={MCP_URL} label="Server address" />
          <RowList
            as="ul"
            divided
            glide={false}
            aria-label="Where it goes in each app"
            edge="column"
          >
            {AGENT_APPS.map((app) => (
              <AppRow key={app.name} app={app} />
            ))}
          </RowList>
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
            Until you sign in, it only reads Terpsicle's public data: it can't
            see or change your schedules and plans or watch a section for you,
            and it knows nothing about who's asking. It never registers you.
            Seat counts are Testudo's, so check Testudo before you register, as
            the{" "}
            <ProseLink
              to="/terms"
              tooltip="How Terpsicle works, in plain words"
            >
              terms of use
            </ProseLink>{" "}
            say.
          </p>
        </LegalSection>
        <LegalSection title="Connect your own Terpsicle">
          <p>
            The same address can read and change your own schedules, four-year
            plan, Todo and seat watches, once you sign in and say what it may
            do. There's nothing else to add: the first time your app uses your
            schedules or plan, it opens Terpsicle's sign-in.
          </p>
          <p>
            Sign in with your UMD Google account, check the app's name and what
            it asks for, and choose Allow. You choose each of these:
          </p>
          <NamedList
            items={[
              {
                name: "Read",
                children:
                  "your schedules, four-year plan, Todo list and settings (always on)",
              },
              {
                name: "Plans",
                children: "change your schedules and four-year plan",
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

/**
 * One app: its name, where the address goes in it, and its own help page,
 * a row of the kit's divided list (two lines, so a hairline between them,
 * RULES §8). Not one thing to press, so no hover.
 */
function AppRow({ app }: { app: AgentApp }) {
  return (
    <ListRow
      as="li"
      align="start"
      secondary={app.where}
      trail={
        <ProseOutsideLink
          href={app.help}
          tooltip={`Opens ${app.helpOf}'s help in a new tab`}
        >
          <span className="whitespace-nowrap">{app.helpOf}'s help page</span>
        </ProseOutsideLink>
      }
    >
      <h3 className="emph-label">{app.name}</h3>
    </ListRow>
  );
}

/**
 * Something to paste somewhere else: the kit's field, read-only and in
 * mono, and Copy beside it. Its words say what it does, so no tooltip.
 */
function CopyField({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Input
        readOnly
        value={text}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        className="ident flex-1"
      />
      {/* Named by its words, beside the field they copy. */}
      <Button
        variant="outline"
        onClick={async () => {
          if (await copyText(text)) setCopied(true);
        }}
      >
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        {copied ? "Copied" : "Copy"}
      </Button>
      <span role="status" className="sr-only">
        {copied ? `${label} copied` : ""}
      </span>
    </div>
  );
}
