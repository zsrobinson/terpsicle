// `/mcp`: Terpsicle's MCP server (docs/MCP.md), over Streamable HTTP,
// stateless. The SDK's `createMcpHandler` serves the 2026-07-28 protocol
// and, statelessly, 2025-era clients; it builds a fresh server per
// request, so any isolate answers any call and nothing is kept between
// them but the published files' cache (./data.ts).
//
// One address, and everything on it needs a token: the umd_ tools, which
// read only what /data serves to anyone, and the account's own. A request
// with no token gets a 401 challenge, so an app signs in as it's added
// (./account/handler.ts).
//
// No cookies, only bearer tokens: any origin may call it (CORS `*`, like
// /data), and the spec's Origin check, which guards local servers from DNS
// rebinding, has nothing to protect here. What it does guard is cost: a
// per-app limit and a small body cap.
import { createMcpHandler } from "@modelcontextprotocol/server";
import { APEX_HOST } from "../apex";
import { oauthOrigin } from "../auth/oauth";
import {
  type AccountEnv,
  type Caller,
  OLD_ACCOUNT_PATH,
  RESOURCE_METADATA_PATH,
  RESOURCE_METADATA_PREFIX,
  resourceMetadata,
  resourceServer,
  rpcError,
} from "./account/handler";
import {
  buildMcpServer,
  MCP_INSTRUCTIONS,
  MCP_SERVER_NAME,
  MCP_SERVER_VERSION,
} from "./server";

export const MCP_PATH = "/mcp";
export const MCP_SERVER_CARD_PATH = `${MCP_PATH}/server-card`;

/** A tool call's arguments are small; nothing an agent sends needs more. */
const MAX_BODY_BYTES = 64 * 1024;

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
  // Answers depend on the request body: no shared cache keeps them.
  if (!out.headers.has("Cache-Control"))
    out.headers.set("Cache-Control", "no-store");
  return out;
}

/** What a registry or client reads to find the server (SEP-2127, Server Cards). */
export function serverCard(origin: string) {
  return {
    name: `com.terpsicle/${MCP_SERVER_NAME}`,
    title: "Terpsicle",
    version: MCP_SERVER_VERSION,
    description:
      "University of Maryland courses for agents: search, sections and live seats, prerequisites, offering patterns across past terms, instructors with PlanetTerp ratings and grades, and a schedule checker and generator, plus your own plans, Todo and seat watches. Sign in with a UMD Google account.",
    websiteUrl: origin,
    remotes: [{ type: "streamable-http", url: `${origin}${MCP_PATH}` }],
    instructions: MCP_INSTRUCTIONS,
  };
}

function json(value: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(value), {
    ...init,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...init.headers,
    },
  });
}

/** Rate-limit bindings are absent where wrangler doesn't set one up (tests, some previews). */
type Limiter = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

export type McpEnv = AccountEnv & { MCP_RATE_LIMIT?: Limiter };

/** Whether the worker should hand a path to `handleMcp`. */
export function isMcpPath(pathname: string): boolean {
  return (
    pathname === MCP_PATH ||
    pathname.startsWith(`${MCP_PATH}/`) ||
    pathname === RESOURCE_METADATA_PREFIX ||
    pathname.startsWith(`${RESOURCE_METADATA_PREFIX}/`)
  );
}

export async function handleMcp(
  request: Request,
  env: McpEnv,
  ctx: ExecutionContext,
  now: () => Date = () => new Date(),
): Promise<Response> {
  const url = new URL(request.url);
  // Null on a host that isn't ours: sign-in is never offered on a forged
  // Host, so there's nothing to serve there.
  const origin = oauthOrigin(url);
  if (request.method === "OPTIONS")
    return withCors(new Response(null, { status: 204 }));

  if (
    url.pathname === RESOURCE_METADATA_PREFIX ||
    url.pathname === RESOURCE_METADATA_PATH
  )
    return withCors(
      origin
        ? await resourceMetadata(request, env, ctx, origin, now)
        : new Response(null, { status: 404 }),
    );
  // Any other resource's metadata (the old /mcp/account's): none.
  if (url.pathname.startsWith(`${RESOURCE_METADATA_PREFIX}/`))
    return withCors(new Response(null, { status: 404 }));

  if (!origin)
    return withCors(
      rpcError(
        404,
        `Terpsicle's MCP server isn't at this address. Use https://${APEX_HOST}${MCP_PATH}.`,
      ),
    );

  if (url.pathname === MCP_SERVER_CARD_PATH) {
    if (request.method !== "GET" && request.method !== "HEAD")
      return withCors(
        new Response(null, { status: 405, headers: { Allow: "GET" } }),
      );
    return withCors(
      json(serverCard(origin), {
        headers: {
          "Content-Type": "application/mcp-server-card+json",
          "Cache-Control": "public, max-age=3600",
        },
      }),
    );
  }
  if (
    url.pathname === OLD_ACCOUNT_PATH ||
    url.pathname.startsWith(`${OLD_ACCOUNT_PATH}/`)
  )
    return withCors(
      rpcError(
        410,
        `Gone: the account tools are on ${origin}${MCP_PATH} now, with the course ones. Connect to that address and sign in.`,
      ),
    );
  if (url.pathname !== MCP_PATH)
    return withCors(
      json({ error: "Not found. The MCP endpoint is /mcp." }, { status: 404 }),
    );

  if (
    request.method === "GET" &&
    request.headers.get("Accept")?.includes("text/html")
  )
    // A person opening the URL: say what it is. Any other GET, such as an
    // app checking how to sign in, gets the 401 below.
    return withCors(
      new Response(
        `Terpsicle's MCP server: University of Maryland course data and your own Terpsicle, for AI agents.\n\nAdd ${origin}${MCP_PATH} to your MCP client as a Streamable HTTP server. Your app then asks you to sign in with your UMD Google account.\nMore: ${origin}/agents\n`,
        {
          status: 405,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            Allow: "POST",
          },
        },
      ),
    );

  const serve = async (req: Request, caller: Caller): Promise<Response> => {
    const handler = createMcpHandler(
      () => buildMcpServer(caller.ctx.mcp, now, origin, caller),
      { maxRequestBodySize: MAX_BODY_BYTES },
    );
    return handler.fetch(req);
  };
  return withCors(
    await resourceServer(origin, now, serve).fetch(request, env, ctx),
  );
}
