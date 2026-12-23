// The app's side of connected apps (docs/MCP.md, "Signing in"): the
// consent page's facts, and Settings > Connected apps' list and Disconnect.
// Registered in ./api-routes.ts with `auth: "user"`.
import type {
  AgentGrantsResult,
  ConsentViewResult,
} from "~/core/schema/agents";
import { apiError } from "../api/http";
import { deleteGrant, listGrants } from "./agent-grants";
import type { IdentityRouteContext } from "./api";
import { consentView, oauthOrigin, revokeGrants } from "./oauth";

export interface AgentsEnv {
  DB: D1Database;
  /** The OAuth library's records (wrangler.jsonc). */
  OAUTH_KV: KVNamespace;
}

export async function consent(
  env: AgentsEnv,
  input: { handle: string },
  ctx: IdentityRouteContext,
): Promise<ConsentViewResult | Response> {
  const user = ctx.session?.user;
  if (!user) return apiError("unauthorized");
  const view = await consentView(env, input.handle, user.id);
  return view ? { status: "ok", consent: view } : { status: "expired" };
}

export async function listAgents(
  env: AgentsEnv,
  ctx: IdentityRouteContext,
): Promise<AgentGrantsResult | Response> {
  const user = ctx.session?.user;
  if (!user) return apiError("unauthorized");
  return { grants: await listGrants(env.DB, user.id) };
}

/**
 * Ends a person's tokens in KV, once their rows in D1 are gone. Those rows
 * are what stops an app, so KV failing here is logged and never answered as
 * if nothing had happened: tokens left behind open nothing and lapse.
 */
export async function endTokens(
  env: Pick<AgentsEnv, "OAUTH_KV">,
  request: Request,
  userId: string,
  grantIds: readonly string[] | "all",
): Promise<void> {
  const origin = oauthOrigin(new URL(request.url));
  if (!origin) return;
  try {
    await revokeGrants(env, origin, userId, grantIds);
  } catch (error) {
    console.error({
      agents: "tokens not revoked",
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

/**
 * Ends one connection now: its D1 row first, which /mcp checks on
 * every call with a token, then its tokens in KV. No undo: the app has to ask again.
 */
export async function disconnectAgent(
  env: AgentsEnv,
  input: { id: string },
  ctx: IdentityRouteContext,
): Promise<{ status: "ok" } | Response> {
  const user = ctx.session?.user;
  if (!user) return apiError("unauthorized");
  await deleteGrant(env.DB, user.id, input.id);
  await endTokens(env, ctx.request, user.id, [input.id]);
  return { status: "ok" };
}
