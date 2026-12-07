// `/mcp/account`: the signed-in MCP server (docs/MCP.md, "Signed-in
// server"). An OAuth protected resource (RFC 9728): a call without a valid
// token gets 401 with a challenge naming its metadata, and a tool that needs
// a scope the token lacks gets 403 `insufficient_scope` naming every scope
// to ask for, so the app can step up in one round trip.
//
// A token is good only while its D1 agent_grants row is there and the
// account is active (../../auth/agent-grants.ts): Disconnect, deleting the
// account and the purge stop an app at once. Everything a tool does is for
// that row's account: the tool context is built from it and nothing else.
//
// Bearer tokens, no cookies: any origin may call it (CORS `*`, like /mcp).
// Limits per address (Cloudflare's binding) and per grant (D1 counters).
// Logs say which tool, how it ended and how long it took; never arguments,
// answers or who.
import {
  insufficientScope,
  type OAuthResourceContext,
  OAuthResourceServer,
} from "@cloudflare/workers-oauth-provider";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  type AgentScope,
  BASE_SCOPES,
  covers,
  SCOPE_WORDS,
  stepUpScopes,
} from "~/core/agents/scopes";
import type { UserRow } from "~/core/schema";
import type { AgentGrantRow } from "~/core/schema/agents";
import { SEAT_WATCH_TOOLS } from "../../alerts/agent-tools";
import { clientIp } from "../../api/http";
import { liveGrant, touchGrant } from "../../auth/agent-grants";
import { isTestMode } from "../../auth/config";
import {
  ACCOUNT_MCP_PATH,
  accountResource,
  authorizationServer,
  type GrantProps,
  oauthOrigin,
} from "../../auth/oauth";
import { toAuthUser } from "../../auth/session";
import { hit } from "../../counters";
import { userDataForRequest } from "../../security/user-keys";
import { mcpData } from "../data";
import { ToolInputError } from "../lookup";
import { MCP_SERVER_VERSION } from "../server";
import { PLAN_WRITE_TOOLS } from "./plan-writes";
import {
  type AccountTool,
  type AccountToolContext,
  ACCOUNT_TOOLS as READ_AND_TODO_TOOLS,
} from "./tools";

/** The account's own tools, in tools/list order. */
const ACCOUNT_TOOLS: readonly AccountTool[] = [
  ...READ_AND_TODO_TOOLS,
  ...PLAN_WRITE_TOOLS,
];

export const ACCOUNT_MCP_SERVER_NAME = "terpsicle-account";

/** Tool calls per connected app per hour. */
export const CALLS_PER_GRANT_PER_HOUR = 1_200;
const MAX_BODY_BYTES = 64 * 1024;

export const ACCOUNT_INSTRUCTIONS = `The signed-in person's own Terpsicle (University of Maryland planning): their schedule plans, four-year plan, settings, Todo and seat watches. Everything here is theirs alone; nothing reaches anyone else.

How the tools fit:
- terpsicle_list_plans, terpsicle_get_four_year_plan and terpsicle_get_settings read what they've planned. Use Terpsicle's public server (https://terpsicle.com/mcp, umd_ tools) for course data, sections, seats and checking a schedule.
- terpsicle_create_plan, terpsicle_add_course, terpsicle_remove_course and the other plan tools change their plans, as another of their devices would; the four-year tools add, move and remove courses in Plan. Confirm before deleting anything.
- terpsicle_list_todo lists what's due; the task tools add, check off and delete their own tasks.
- umd_watch_section asks Terpsicle to alert them when a seat opens; pass on what its answer's tellThem says.

Scopes: read is always granted. Changing plans needs plans:write, changing Todo needs todo:write, and seat watches need alerts; when a call answers that it needs a scope, ask the person, then authorize again. Grades are never shared, and some things stay in the app: Chat, reviews, ELMS's link, devices and deleting the account.`;

/** Every tool on the server: the account's own, then seat watches (unchanged). */
export const ACCOUNT_TOOL_SCOPES: Record<string, AgentScope> =
  Object.fromEntries([
    ...ACCOUNT_TOOLS.map((t) => [t.name, t.scope]),
    ...SEAT_WATCH_TOOLS.map((t) => [t.name, t.scope]),
  ]);

/** Previews' test mode is a var production never sets, so Env lacks it. */
export type AccountEnv = Env & { AUTH_TEST_MODE?: string };

/** What the validator hands the handler: the token's grant, as D1 has it. */
interface LiveGrantProps extends GrantProps {
  live: { grant: AgentGrantRow; user: UserRow };
}

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers":
    "WWW-Authenticate, MCP-Protocol-Version, Mcp-Session-Id",
  "Access-Control-Max-Age": "86400",
};

function withCors(response: Response): Response {
  const out = new Response(response.body, response);
  for (const [name, value] of Object.entries(CORS_HEADERS))
    out.headers.set(name, value);
  if (!out.headers.has("Cache-Control"))
    out.headers.set("Cache-Control", "no-store");
  return out;
}

function rpcError(status: number, message: string, headers = {}): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32000, message },
    }),
    {
      status,
      headers: { "Content-Type": "application/json", ...headers },
    },
  );
}

/** Rate-limit bindings are absent where wrangler doesn't set one up. */
type Limiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

const ToolCallSchema = z.object({
  method: z.literal("tools/call"),
  params: z.object({ name: z.string() }),
});

/** The tools a request body calls (one message, or a batch). */
async function calledTools(request: Request): Promise<string[]> {
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  const messages = Array.isArray(body) ? body : [body];
  return messages.flatMap((m) => {
    const call = ToolCallSchema.safeParse(m);
    return call.success ? [call.data.params.name] : [];
  });
}

type Answer = { content: { type: "text"; text: string }[]; isError?: boolean };

/** A tool's answer as compact JSON, and one log line with no content in it. */
async function answer(
  name: string,
  run: () => Promise<unknown>,
): Promise<Answer> {
  const started = Date.now();
  let status = "ok";
  try {
    const value = await run();
    return { content: [{ type: "text", text: JSON.stringify(value) }] };
  } catch (error) {
    status = error instanceof ToolInputError ? "input-error" : "error";
    if (status === "error")
      console.error({
        mcpAccount: name,
        error: error instanceof Error ? error.name : "unknown",
      });
    const text =
      error instanceof ToolInputError
        ? error.message
        : "Terpsicle couldn't do that just now. Try again in a minute.";
    return { content: [{ type: "text", text }], isError: true };
  } finally {
    console.log({ mcpAccount: name, status, ms: Date.now() - started });
  }
}

/**
 * A tool past the token's scopes, if the 403 before the SDK ever missed it
 * (a message shape `calledTools` doesn't read): refused again here.
 */
function beyondScope(name: string, scope: AgentScope): Answer {
  return {
    content: [
      {
        type: "text",
        text: `${name} needs the ${scope} scope, which this connection doesn't have. Ask the person, then authorize again.`,
      },
    ],
    isError: true,
  };
}

function buildAccountServer(
  ctx: AccountToolContext,
  granted: readonly string[],
): McpServer {
  const server = new McpServer(
    {
      name: ACCOUNT_MCP_SERVER_NAME,
      version: MCP_SERVER_VERSION,
      title: "Terpsicle (your account)",
    },
    { instructions: ACCOUNT_INSTRUCTIONS, maxToolInputElements: 400 },
  );
  for (const t of ACCOUNT_TOOLS)
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: `${t.description} Needs the ${t.scope} scope: ${SCOPE_WORDS[t.scope]}.`,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
      },
      (args: unknown) =>
        covers(granted, [t.scope])
          ? answer(t.name, () => t.run(ctx, t.inputSchema.parse(args) as never))
          : beyondScope(t.name, t.scope),
    );
  const watchCtx = {
    env: ctx.env,
    data: ctx.mcp,
    owner: {
      userId: ctx.user.id,
      data: ctx.data,
      now: ctx.now,
      via: "agent" as const,
      waitUntil: ctx.waitUntil,
    },
  };
  for (const t of SEAT_WATCH_TOOLS)
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: `${t.description} Needs the ${t.scope} scope.`,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
      },
      (args: unknown) =>
        covers(granted, [t.scope])
          ? answer(t.name, () =>
              t.run(watchCtx, t.inputSchema.parse(args) as never),
            )
          : beyondScope(t.name, t.scope),
    );
  return server;
}

async function serve(
  request: Request,
  env: AccountEnv,
  ctx: OAuthResourceContext<LiveGrantProps>,
  now: Date,
): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname !== ACCOUNT_MCP_PATH)
    return rpcError(
      404,
      `Not found. The signed-in MCP endpoint is ${ACCOUNT_MCP_PATH}.`,
    );
  const { grant, user } = ctx.props.live;

  if (request.method === "POST") {
    const limiter: Limiter | undefined = env.MCP_RATE_LIMIT;
    if (limiter) {
      const { success } = await limiter.limit({
        key: `mcp-account:${clientIp(request)}`,
      });
      if (!success)
        return rpcError(
          429,
          "Too many requests from this address. Wait a minute and try again.",
          { "Retry-After": "60" },
        );
    }
    const calls = await hit(
      env.DB,
      `agent:${grant.id}`,
      { seconds: 3_600 },
      now,
    );
    if (calls > CALLS_PER_GRANT_PER_HOUR)
      return rpcError(
        429,
        `Too many calls: an app can make ${CALLS_PER_GRANT_PER_HOUR} an hour. Try again later.`,
        { "Retry-After": "3600" },
      );

    // Step-up: a tool whose scope wasn't granted answers 403 before the
    // SDK runs anything, naming everything to ask for.
    for (const name of await calledTools(request)) {
      const needed = Object.hasOwn(ACCOUNT_TOOL_SCOPES, name)
        ? ACCOUNT_TOOL_SCOPES[name]
        : undefined;
      if (needed && !covers(ctx.auth.scope, [needed]))
        return insufficientScope(
          ctx.auth,
          stepUpScopes(ctx.auth.scope, [needed]),
          `${name} needs the ${needed} scope.`,
        );
    }
    ctx.waitUntil(touchGrant(env.DB, grant, now));
  }

  const toolCtx: AccountToolContext = {
    env,
    user: toAuthUser(user, { authTestMode: isTestMode(env, url) }),
    data: userDataForRequest(env, request),
    mcp: mcpData(env.DATA),
    now,
    origin: url.origin,
    request,
    waitUntil: (p) => ctx.waitUntil(p),
  };
  const handler = createMcpHandler(
    () => buildAccountServer(toolCtx, ctx.auth.scope),
    {
      maxRequestBodySize: MAX_BODY_BYTES,
    },
  );
  return handler.fetch(request);
}

/** Made per request: it's cheap, and `now` is the request's. */
function resourceServer(
  origin: string,
  now: () => Date,
): OAuthResourceServer<AccountEnv, LiveGrantProps> {
  const resource = accountResource(origin);
  return new OAuthResourceServer<AccountEnv, LiveGrantProps>({
    resourceMetadata: {
      resource,
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      resource_name: "Terpsicle (your account)",
    },
    requiredScopes: [...BASE_SCOPES],
    validateToken: (env) => async (forResource, token) => {
      const valid = await authorizationServer(origin).validateToken<GrantProps>(
        forResource,
        token,
        env,
      );
      if (!valid) return null;
      const props = z.object({ grant: z.string() }).safeParse(valid.props);
      if (!props.success) return null;
      // Disconnected, deleted or deleting: the token is as good as gone.
      const live = await liveGrant(env.DB, props.data.grant, valid.userId);
      if (!live) return null;
      return { ...valid, props: { grant: props.data.grant, live } };
    },
    handler: {
      fetch: (request, env, ctx) => serve(request, env, ctx, now()),
    },
  });
}

/** RFC 9728's metadata for /mcp/account (the resource server answers it). */
export const ACCOUNT_RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${ACCOUNT_MCP_PATH}`;

export function isAccountMcpPath(pathname: string): boolean {
  return (
    pathname === ACCOUNT_MCP_PATH ||
    pathname.startsWith(`${ACCOUNT_MCP_PATH}/`) ||
    pathname === ACCOUNT_RESOURCE_METADATA_PATH
  );
}

export async function handleAccountMcp(
  request: Request,
  env: AccountEnv,
  ctx: ExecutionContext,
  now: () => Date = () => new Date(),
): Promise<Response> {
  const origin = oauthOrigin(new URL(request.url));
  if (!origin) return new Response("Not found", { status: 404 });
  if (request.method === "OPTIONS")
    return withCors(new Response(null, { status: 204 }));
  return withCors(await resourceServer(origin, now).fetch(request, env, ctx));
}
