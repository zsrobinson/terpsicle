// `/mcp` as an OAuth protected resource (RFC 9728; docs/MCP.md, "Signing
// in"). Everything on it needs a token, course data included, and works for
// the account that token was granted by:
// - No token: 401 with a challenge naming the resource's metadata and every
//   scope, on the very first request, so an app signs in as it's added and
//   has every tool from then on (docs/decisions.md, "Sign in to use the MCP
//   server"). The library answers it.
// - A token: checked by the library (audience, expiry) and against its D1
//   agent_grants row with the account active (../../auth/agent-grants.ts),
//   so Disconnect, deleting the account and the purge stop an app at once.
//   A bad or ended token is a 401 `invalid_token`.
// - A tool whose scope the person didn't allow: 403 `insufficient_scope`
//   naming every scope to ask for, so the app can step up in one round trip.
//
// Everything a tool does is for the token's account: the tool context is
// built from the grant's row and nothing else. Limits: per grant (the
// rate-limiting binding per minute, D1 counters per hour), since hosted
// clients share a few addresses among all their users. Logs say which tool,
// how it ended and how long it took; never arguments, answers or who.
import {
  insufficientScope,
  type OAuthResourceContext,
  OAuthResourceServer,
} from "@cloudflare/workers-oauth-provider";
import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  type AgentScope,
  covers,
  OFFERED_SCOPES,
  SCOPE_WORDS,
  stepUpScopes,
} from "~/core/agents/scopes";
import type { UserRow } from "~/core/schema";
import type { AgentGrantRow } from "~/core/schema/agents";
import { SEAT_WATCH_TOOLS } from "../../alerts/agent-tools";
import { liveGrant, touchGrant } from "../../auth/agent-grants";
import { isTestMode } from "../../auth/config";
import {
  authorizationServer,
  type GrantProps,
  mcpResource,
} from "../../auth/oauth";
import { toAuthUser } from "../../auth/session";
import { hit } from "../../counters";
import { userDataForRequest } from "../../security/user-keys";
import { mcpData } from "../data";
import { ToolInputError } from "../lookup";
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

/** Tool calls per connected app per hour. */
export const CALLS_PER_GRANT_PER_HOUR = 1_200;

/** RFC 9728's metadata for /mcp, and the bare well-known path some clients try first. */
export const RESOURCE_METADATA_PREFIX = "/.well-known/oauth-protected-resource";
export const RESOURCE_METADATA_PATH = `${RESOURCE_METADATA_PREFIX}/mcp`;

/** The account tools' old address; it answers 410. */
export const OLD_ACCOUNT_PATH = "/mcp/account";

/** What the server's instructions add about the account tools. */
export const ACCOUNT_INSTRUCTIONS = `Their own Terpsicle: the terpsicle_ tools and the seat-watch tools act for the person who signed in, on their own account only.
- terpsicle_list_plans, terpsicle_get_four_year_plan and terpsicle_get_settings read what they've planned; terpsicle_list_todo lists what's due.
- terpsicle_create_plan, terpsicle_add_course, terpsicle_remove_course and the other plan tools change their plans, as another of their devices would; the four-year tools add, move and remove courses in Plan. The task tools add, check off and delete their own Todo tasks. Confirm before deleting anything.
- umd_watch_section asks Terpsicle to alert them when a seat opens; pass on what its answer's tellThem says.
- The person chose what this app may do when they signed in. Reading needs the read scope; changing plans needs plans:write, changing Todo needs todo:write, seat watches need alerts. When a call says it needs a scope, ask the person, then authorize again. Grades are never shared, and some things stay in the app: Chat, reviews, ELMS's link, devices and deleting the account.`;

/** Every account tool and the scope it needs: the account's own, then seat watches. */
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

/** Who's calling, as the server's tools see it: a token's account and scopes. */
export interface Caller {
  ctx: AccountToolContext;
  granted: readonly string[];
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

/** The account tools a request calls, with what each needs. */
async function accountToolsCalled(
  request: Request,
): Promise<{ name: string; scope: AgentScope }[]> {
  return (await calledTools(request)).flatMap((name) =>
    Object.hasOwn(ACCOUNT_TOOL_SCOPES, name)
      ? [{ name, scope: ACCOUNT_TOOL_SCOPES[name] as AgentScope }]
      : [],
  );
}

export function rpcError(
  status: number,
  message: string,
  headers: Record<string, string> = {},
): Response {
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

type Answer = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
};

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
 * A tool the person didn't allow, if the HTTP answer before the SDK ever
 * missed it (a message shape `calledTools` doesn't read): refused again
 * here, in words.
 */
function notAllowed(name: string, scope: AgentScope): Answer {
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

/** ChatGPT's per-tool sign-in marker (Apps SDK `securitySchemes`). */
export function signInMeta(scope: AgentScope) {
  return {
    securitySchemes: [{ type: "oauth2", scopes: stepUpScopes([], [scope]) }],
  };
}

/** What every account tool's description ends with, whatever was allowed. */
function needs(scope: AgentScope): string {
  return ` Needs the ${scope} scope (${SCOPE_WORDS[scope].toLowerCase()}).`;
}

/**
 * The account tools on `server`. All of them are listed whatever the person
 * allowed, so a model can reach for one and the app then asks for its scope.
 */
export function registerAccountTools(server: McpServer, caller: Caller): void {
  const { ctx, granted } = caller;
  for (const t of ACCOUNT_TOOLS)
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: `${t.description}${needs(t.scope)}`,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
        _meta: signInMeta(t.scope),
      },
      (args: unknown) =>
        covers(granted, [t.scope])
          ? answer(t.name, () => t.run(ctx, t.inputSchema.parse(args) as never))
          : notAllowed(t.name, t.scope),
    );
  for (const t of SEAT_WATCH_TOOLS)
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: `${t.description}${needs(t.scope)}`,
        inputSchema: t.inputSchema,
        annotations: t.annotations,
        _meta: signInMeta(t.scope),
      },
      (args: unknown) => {
        if (!covers(granted, [t.scope])) return notAllowed(t.name, t.scope);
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
        return answer(t.name, () =>
          t.run(watchCtx, t.inputSchema.parse(args) as never),
        );
      },
    );
}

/** Serves a request with a valid token: limits, step-up, then the server. */
type ServeSignedIn = (request: Request, caller: Caller) => Promise<Response>;

async function serveSignedIn(
  request: Request,
  env: AccountEnv,
  ctx: OAuthResourceContext<LiveGrantProps>,
  now: Date,
  serve: ServeSignedIn,
): Promise<Response> {
  const url = new URL(request.url);
  const { grant, user } = ctx.props.live;

  if (request.method === "POST") {
    const limiter: Limiter | undefined = env.MCP_RATE_LIMIT;
    if (limiter) {
      const { success } = await limiter.limit({ key: `mcp-grant:${grant.id}` });
      if (!success)
        return rpcError(
          429,
          "Too many requests: an app can make 600 calls a minute. Wait a minute and try again.",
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
    for (const { name, scope } of await accountToolsCalled(request))
      if (!covers(ctx.auth.scope, [scope]))
        return insufficientScope(
          ctx.auth,
          stepUpScopes(ctx.auth.scope, [scope]),
          `${name} needs the ${scope} scope.`,
        );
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
  return serve(request, {
    ctx: toolCtx,
    granted: ctx.auth.scope,
  });
}

/**
 * /mcp's protected-resource side for one of our origins: its metadata, and
 * every request to it, with a token or not. Made per request: it's cheap, and
 * `now` is the request's.
 */
export function resourceServer(
  origin: string,
  now: () => Date,
  serve: ServeSignedIn,
): OAuthResourceServer<AccountEnv, LiveGrantProps> {
  return new OAuthResourceServer<AccountEnv, LiveGrantProps>({
    resourceMetadata: {
      resource: mcpResource(origin),
      authorization_servers: [origin],
      bearer_methods_supported: ["header"],
      resource_name: "Terpsicle",
    },
    // What the metadata and the 401 tell an app to ask for: everything, so
    // one sign-in covers every tool. The library only advertises these. The
    // person can still untick any but read, and a token is held to what
    // they allowed.
    requiredScopes: [...OFFERED_SCOPES],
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
      fetch: (request, env, ctx) =>
        serveSignedIn(request, env, ctx, now(), serve),
    },
  });
}

/** The metadata, at /.well-known/oauth-protected-resource/mcp or the bare path. */
export function resourceMetadata(
  request: Request,
  env: AccountEnv,
  ctx: ExecutionContext,
  origin: string,
  now: () => Date,
): Promise<Response> {
  const url = new URL(request.url);
  // The bare path names no resource; /mcp is the only one, so it answers too.
  if (url.pathname === RESOURCE_METADATA_PREFIX)
    url.pathname = RESOURCE_METADATA_PATH;
  return resourceServer(origin, now, () => {
    throw new Error("metadata needs no handler");
  }).fetch(new Request(url, request), env, ctx);
}
