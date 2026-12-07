// Seat watches for agents (DATA.md §7.1 Agents): the tools a signed-in
// MCP server offers once the person has granted an agent the `alerts`
// scope. Not on the public /mcp: it can't know who anyone is. The signed-in
// server (docs/MCP.md, the owner's design of 2026-12-05) registers these
// unchanged; until then they run only in tests.
//
// Seat alerts happen rarely, a few times a semester, so each answer carries
// what the person should hear: what they'll be told, where, and how it
// stops. The agent is asked to pass that on rather than say only "done".
import { z } from "zod";
import { termLabel } from "~/core/catalog/terms";
import { channelOn } from "~/core/notifications";
import { McpTermSchema } from "~/core/schema/mcp";
import type { McpData } from "../mcp/data";
import { catalogTerm, readSectionKey, ToolInputError } from "../mcp/lookup";
import { readSettings } from "../notifications/store";
import { currentSeats, findSection } from "../published";
import {
  type AlertsEnv,
  listFor,
  unwatchFor,
  type WatchOwner,
  watchFor,
} from "./service";

/** The OAuth scope these tools need (signed-in MCP design, "alerts"). */
export const SEAT_WATCH_SCOPE = "alerts";

const SectionInput = z
  .string()
  .min(1)
  .max(20)
  .describe("The section, like CMSC351-0101 (umd_get_sections lists them).");

export const WatchSectionInputSchema = z.object({
  section: SectionInput,
  term: McpTermSchema,
});
export const UnwatchSectionInputSchema = WatchSectionInputSchema;
export const ListWatchesInputSchema = z.object({
  term: z
    .string()
    .max(20)
    .optional()
    .describe("Only this term's watches. Omit for every term."),
});

interface ToolContext {
  env: AlertsEnv;
  owner: WatchOwner;
  data: McpData;
}

/** Where a seat opening reaches this person, from their own settings. */
async function howTheyHear(env: AlertsEnv, userId: string) {
  const settings = await readSettings(env.DB, userId);
  return {
    inbox: true,
    email: channelOn(settings, "seat-open", "email"),
    push: channelOn(settings, "seat-open", "push"),
  };
}

function channelWords(h: { email: boolean; push: boolean }): string {
  const ways = ["in Terpsicle's notifications"];
  if (h.push) ways.push("as a push on their devices that allow it");
  if (h.email) ways.push("by email to the address on their Terpsicle account");
  return ways.length === 1
    ? (ways[0] ?? "")
    : `${ways.slice(0, -1).join(", ")} and ${ways.at(-1)}`;
}

const HOW_IT_STOPS =
  "It stops when they stop it (Settings > Watching in Terpsicle, the link in an alert email, or umd_unwatch_section), or when Testudo stops listing the term.";

async function sectionFor(
  ctx: ToolContext,
  input: { section: string; term?: string },
) {
  const sectionKey = readSectionKey(input.section);
  const { term } = await catalogTerm(ctx.data, input.term);
  const found = await findSection(ctx.env.DATA, term.id, sectionKey);
  if (!found)
    throw new ToolInputError(
      `${input.section} isn't a section in ${term.name} (${term.id}). umd_get_sections lists a course's sections.`,
    );
  return { sectionKey, term, found };
}

export async function watchSection(
  ctx: ToolContext,
  input: z.infer<typeof WatchSectionInputSchema>,
) {
  const { sectionKey, term, found } = await sectionFor(ctx, input);
  const result = await watchFor(ctx.env, ctx.owner, {
    termId: term.id,
    sectionKey,
  });
  const label = `${found.course.code} ${found.section.code}`;
  const where = `${label} (${found.course.title}, ${term.name})`;
  switch (result.status) {
    case "unavailable":
      return {
        status: "unavailable",
        tellThem:
          "Seat alerts are off in Terpsicle right now, so nothing was set up. They can try again later.",
      };
    case "unknown-section":
      throw new ToolInputError(
        `${label} isn't in a term Testudo lists now, so it can't be watched.`,
      );
    case "too-many":
      return {
        status: "too-many",
        max: result.max,
        tellThem: `They already watch ${result.max} sections, the most Terpsicle allows. Stopping one (umd_list_watches, then umd_unwatch_section) makes room.`,
      };
    case "watching": {
      const [hear, seats] = await Promise.all([
        howTheyHear(ctx.env, ctx.owner.userId),
        currentSeats(ctx.env.DATA, term.id, sectionKey),
      ]);
      const now =
        seats && seats.open > 0
          ? `It has ${seats.open} of ${seats.total} seats open now, so they'll hear once it fills and a seat opens again.`
          : "It's full now.";
      return {
        status: "watching",
        section: sectionKey,
        term: { id: term.id, name: term.name },
        seatsNow: seats,
        since: result.watch.createdAt,
        alerts: hear,
        tellThem: `Terpsicle will tell them when a seat opens in ${where}: ${channelWords(hear)}. ${now} Alerts come at most every 30 minutes per section and 20 a day. ${HOW_IT_STOPS} Registering is still up to them, on Testudo.`,
      };
    }
  }
}

export async function unwatchSection(
  ctx: ToolContext,
  input: z.infer<typeof UnwatchSectionInputSchema>,
) {
  const sectionKey = readSectionKey(input.section);
  const { term } = await catalogTerm(ctx.data, input.term);
  await unwatchFor(ctx.env, ctx.owner, { termId: term.id, sectionKey });
  return {
    status: "stopped",
    section: sectionKey,
    term: { id: term.id, name: term.name },
    tellThem: `Terpsicle won't alert them about ${sectionKey} in ${term.name} any more.`,
  };
}

export async function listWatchesTool(
  ctx: ToolContext,
  input: z.infer<typeof ListWatchesInputSchema>,
) {
  const termId = input.term
    ? (await catalogTerm(ctx.data, input.term)).term.id
    : undefined;
  const result = await listFor(ctx.env, ctx.owner, termId ? { termId } : {});
  if (result.status !== "ok")
    return {
      status: "unavailable",
      tellThem: "Seat alerts are off in Terpsicle right now.",
    };
  const watches = await Promise.all(
    result.watches.map(async (w) => ({
      section: w.sectionKey,
      term: { id: w.termId, name: termLabel(w.termId) },
      since: w.createdAt,
      lastAlertAt: w.lastNotifiedAt,
      seatsNow: await currentSeats(ctx.env.DATA, w.termId, w.sectionKey),
    })),
  );
  return {
    status: "ok",
    watches,
    alerts: await howTheyHear(ctx.env, ctx.owner.userId),
  };
}

const WRITE = {
  readOnlyHint: false,
  idempotentHint: true,
  openWorldHint: false,
} as const;

/** What the signed-in MCP server registers, in this order. */
export const SEAT_WATCH_TOOLS = [
  {
    name: "umd_watch_section",
    title: "Watch a section for a seat",
    scope: SEAT_WATCH_SCOPE,
    description:
      "Ask Terpsicle to alert the signed-in person when a seat opens in a full section (it watches Testudo's counts every few minutes). Watching twice is the same watch. The answer's tellThem says how and where they'll hear and how it stops: tell them that, since they may not expect alerts. It doesn't register them for anything.",
    inputSchema: WatchSectionInputSchema,
    annotations: { ...WRITE, destructiveHint: false },
    run: watchSection,
  },
  {
    name: "umd_unwatch_section",
    title: "Stop watching a section",
    scope: SEAT_WATCH_SCOPE,
    description:
      "Stop the signed-in person's seat alerts for one section. Stopping one they don't watch changes nothing.",
    inputSchema: UnwatchSectionInputSchema,
    annotations: { ...WRITE, destructiveHint: true },
    run: unwatchSection,
  },
  {
    name: "umd_list_watches",
    title: "List watched sections",
    scope: SEAT_WATCH_SCOPE,
    description:
      "The sections the signed-in person watches for a seat, each with its seats now and when they were last alerted, and how alerts reach them.",
    inputSchema: ListWatchesInputSchema,
    annotations: {
      readOnlyHint: true,
      idempotentHint: true,
      openWorldHint: false,
    },
    run: listWatchesTool,
  },
] as const;
