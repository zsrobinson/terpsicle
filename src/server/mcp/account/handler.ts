// The signed-in half of `/mcp` (docs/MCP.md, "Signing in"). One address
// serves everyone: a call with no token gets the public umd_ tools, and a
// call with a token gets the same server plus the account's own tools,
// for the account that token was granted by.
//
// `/mcp` is an OAuth protected resource (RFC 9728) with optional auth:
// - No token: public tools answer as always. An account tool answers 401
//   with a challenge naming the resource's metadata and the scopes the tool
//   needs, before anything runs, so a client that signs in when needed
//   (Claude, VS Code, …) opens Terpsicle's sign-in.
// - A token: checked by the library (audience, expiry) and against its D1
//   agent_grants row with the account active (../../auth/agent-grants.ts),
//   so Disconnect, deleting the account and the purge stop an app at once.
//   A bad or ended token is a 401 `invalid_token`, even for a public tool:
//   the client should know its sign-in ended.
// - A tool whose scope the token lacks: 403 `insufficient_scope` naming
//   every scope to ask for, so the app can step up in one round trip.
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
  BASE_SCOPES,
  covers,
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

/** The address the account tools had until 2026-12-09; it answers 410 now. */
export const OLD_ACCOUNT_PATH = "/mcp/account";

/** What the server's instructions add about the account tools. */
export const ACCOUNT_INSTRUCTIONS = `Their own Terpsicle (sign-in needed): the terpsicle_ tools and the seat-watch tools act for one signed-in person, on their own account only.
- terpsicle_list_plans, terpsicle_get_four_year_plan and terpsicle_get_settings read what they've planned; terpsicle_list_todo lists what's due.
- terpsicle_create_plan, terpsicle_add_course, terpsicle_remove_course and the other plan tools change their plans, as another of their devices would; the four-year tools add, move and remove courses in Plan. The task tools add, check off and delete their own Todo tasks. Confirm before deleting anything.
- umd_watch_section asks Terpsicle to alert them when a seat opens; pass on what its answer's tellThem says.
- Calling one of these without signing in asks the person to sign in to Terpsicle with their UMD Google account. Reading needs the read scope; changing plans needs plans:write, changing Todo needs todo:write, seat watches need alerts. When a call says it needs a scope, ask the person, then authorize again. Grades are never shared, and some things stay in the app: Chat, reviews, ELMS's link, devices and deleting the account.`;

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

/** Who's calling, as the server's tools see it. */
export type Caller =
  | { kind: "anonymous"; origin: string | null }
  | {
      kind: "signed-in";
      ctx: AccountToolContext;
      granted: readonly string[];
    };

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
export async function accountToolsCalled(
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

/** The challenge a call with no token gets (RFC 6750 §3: no error code). */
function signInChallenge(origin: string, scopes: readonly string[]): string {
  return `Bearer realm="OAuth", resource_metadata="${origin}${RESOURCE_METADATA_PATH}", scope="${scopes.join(" ")}"`;
}

/**
 * ChatGPT opens its sign-in from a tool's error answer, not from a 401, and
 * wants `error` and `error_description` in the challenge it reads there
 * (Apps SDK, "Authentication").
 */
function chatGptChallenge(
  origin: string,
  name: string,
  scope: AgentScope,
): string {
  return `${signInChallenge(origin, stepUpScopes([], [scope]))}, error="invalid_token", error_description="${name} needs you to sign in to Terpsicle"`;
}

const ClientInfoSchema = z.object({
  params: z.object({
    _meta: z.object({
      "io.modelcontextprotocol/clientInfo": z.object({ name: z.string() }),
    }),
  }),
});

/**
 * Whether a call is from ChatGPT, which needs the sign-in prompt as a tool
 * answer rather than a 401 (docs/MCP.md, "Signing in"). Its MCP client
 * names itself openai-mcp, in its User-Agent and, on 2026-07-28 calls, in
 * each request's clientInfo.
 */
export async function isChatGpt(request: Request): Promise<boolean> {
  if (/^openai-mcp\b/i.test(request.headers.get("User-Agent") ?? ""))
    return true;
  const body: unknown = await request
    .clone()
    .json()
    .catch(() => null);
  const info = ClientInfoSchema.safeParse(body);
  return (
    info.success &&
    /^openai-mcp\b/i.test(
      info.data.params._meta["io.modelcontextprotocol/clientInfo"].name,
    )
  );
}

/**
 * An account tool called with no token: 401 and the challenge, asking for
 * the base scope plus whatever the tools need, so one sign-in covers it.
 */
export function signInNeeded(
  origin: string,
  calls: readonly { name: string; scope: AgentScope }[],
): Response {
  const scopes = stepUpScopes(
    [],
    calls.map((c) => c.scope),
  );
  const names = calls.map((c) => c.name).join(", ");
  return rpcError(
    401,
    `${names} acts on the person's own Terpsicle, so it needs them to sign in. Their app will open Terpsicle's sign-in; once they allow it, call again.`,
    { "WWW-Authenticate": signInChallenge(origin, scopes) },
  );
}

type Answer = {
  content: { type: "text"; text: string }[];
  isError?: boolean;
  _meta?: Record<string, unknown>;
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
 * A tool the caller can't use yet, if the HTTP answer before the SDK ever
 * missed it (a message shape `calledTools` doesn't read): refused again
 * here, in words, with the challenge in `_meta` as ChatGPT's apps read it.
 */
function notAllowed(caller: Caller, name: string, scope: AgentScope): Answer {
  if (caller.kind === "signed-in")
    return {
      content: [
        {
          type: "text",
          text: `${name} needs the ${scope} scope, which this connection doesn't have. Ask the person, then authorize again.`,
        },
      ],
      isError: true,
    };
  return {
    content: [
      {
        type: "text",
        text: caller.origin
          ? `${name} needs the person to sign in to Terpsicle. Ask them to connect their account, then call again.`
          : `${name} needs sign-in, which this address doesn't offer. Use https://terpsicle.com/mcp.`,
      },
    ],
    isError: true,
    ...(caller.origin
      ? {
          _meta: {
            "mcp/www_authenticate": [
              chatGptChallenge(caller.origin, name, scope),
            ],
          },
        }
      : {}),
  };
}

/** ChatGPT's per-tool sign-in marker (Apps SDK `securitySchemes`). */
function signInMeta(scope: AgentScope) {
  return {
    securitySchemes: [{ type: "oauth2", scopes: stepUpScopes([], [scope]) }],
  };
}

/** What every account tool's description ends with, the same for everyone. */
function needs(scope: AgentScope): string {
  return ` Needs sign-in to Terpsicle with the ${scope} scope (${SCOPE_WORDS[scope].toLowerCase()}).`;
}

/**
 * The account tools on `server`. Everyone sees them in tools/list, signed
 * in or not, so a model can reach for one and the client then offers
 * sign-in (docs/decisions.md, "One MCP address, sign in when needed").
 */
export function registerAccountTools(server: McpServer, caller: Caller): void {
  const granted = caller.kind === "signed-in" ? caller.granted : [];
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
        caller.kind === "signed-in" && covers(granted, [t.scope])
          ? answer(t.name, () =>
              t.run(caller.ctx, t.inputSchema.parse(args) as never),
            )
          : notAllowed(caller, t.name, t.scope),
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
        if (caller.kind !== "signed-in" || !covers(granted, [t.scope]))
          return notAllowed(caller, t.name, t.scope);
        const { ctx } = caller;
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
    kind: "signed-in",
    ctx: toolCtx,
    granted: ctx.auth.scope,
  });
}

/**
 * /mcp's protected-resource side for one of our origins: its metadata, and
 * any request that carries a token. Made per request: it's cheap, and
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
