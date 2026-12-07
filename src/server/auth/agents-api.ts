// The app's side of connected apps (docs/MCP.md, "Signed-in server"): the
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
 * Ends one connection now: its D1 row first, which /mcp/account checks on
 * every call, then its tokens in KV. No undo: the app has to ask again.
 */
export async function disconnectAgent(
  env: AgentsEnv,
  input: { id: string },
  ctx: IdentityRouteContext,
): Promise<{ status: "ok" } | Response> {
  const user = ctx.session?.user;
  if (!user) return apiError("unauthorized");
  await deleteGrant(env.DB, user.id, input.id);
  const origin = oauthOrigin(new URL(ctx.request.url));
  if (origin) await revokeGrants(env, origin, user.id, [input.id]);
  return { status: "ok" };
}
