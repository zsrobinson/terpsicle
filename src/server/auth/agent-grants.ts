// D1's side of the MCP server's account tools (docs/MCP.md, "Signing in";
// migrations/0031_agent_grants.sql): one row per app a person let act for
// them. KV (the OAuth library's) holds the tokens; this row is what Settings
// lists and what /mcp checks on every call with a token, so deleting it stops
// the app at once, wherever KV's copies still are.
import { knownScopes } from "~/core/agents/scopes";
import { type UserRow, UserRowSchema } from "~/core/schema";
import {
  type AgentGrant,
  type AgentGrantRow,
  AgentGrantRowSchema,
} from "~/core/schema/agents";

/** Last-used is written at most this often per grant: a call is a read, not a write. */
export const LAST_USED_WRITE_MS = 5 * 60_000;

/**
 * A grant nobody has used in this long is gone from KV too (the refresh
 * token's idle lifetime, ./oauth.ts), so the daily job deletes its row.
 */
export const GRANT_IDLE_DAYS = 30;

export async function insertGrant(
  db: D1Database,
  row: AgentGrantRow,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO agent_grants (id, user_id, client_id, client_name, client_domain,
         redirect_host, scopes, created_at, last_used_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    )
    .bind(
      row.id,
      row.user_id,
      row.client_id,
      row.client_name,
      row.client_domain,
      row.redirect_host,
      row.scopes,
      row.created_at,
      row.last_used_at,
    )
    .run();
}

export function grantFromRow(row: AgentGrantRow): AgentGrant {
  return {
    id: row.id,
    clientName: row.client_name,
    clientDomain: row.client_domain,
    redirectHost: row.redirect_host,
    scopes: knownScopes(row.scopes.split(" ")),
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  };
}

/** The person's connected apps, most recently used first. */
export async function listGrants(
  db: D1Database,
  userId: string,
): Promise<AgentGrant[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM agent_grants WHERE user_id = ?1
       ORDER BY COALESCE(last_used_at, created_at) DESC`,
    )
    .bind(userId)
    .all();
  return results.map((r) => grantFromRow(AgentGrantRowSchema.parse(r)));
}

/** The person's grant ids (the purge and Disconnect revoke these in KV). */
export async function grantIdsOf(
  db: D1Database,
  userId: string,
): Promise<string[]> {
  const { results } = await db
    .prepare("SELECT id FROM agent_grants WHERE user_id = ?1")
    .bind(userId)
    .all<{ id: unknown }>();
  return results.flatMap((r) => (typeof r.id === "string" ? [r.id] : []));
}

/** Deletes every grant of the person's (deleting the account). */
export async function deleteGrantsOf(
  db: D1Database,
  userId: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM agent_grants WHERE user_id = ?1")
    .bind(userId)
    .run();
}

/** Deletes the person's grants for one app (a new Allow replaces them). */
export async function deleteGrantsOfClient(
  db: D1Database,
  userId: string,
  clientId: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM agent_grants WHERE user_id = ?1 AND client_id = ?2")
    .bind(userId, clientId)
    .run();
}

/** Records a token refresh as use (at most every few minutes, like calls). */
export async function touchGrantById(
  db: D1Database,
  id: string,
  now: Date,
): Promise<void> {
  const cutoff = new Date(now.getTime() - LAST_USED_WRITE_MS).toISOString();
  await db
    .prepare(
      "UPDATE agent_grants SET last_used_at = ?2 WHERE id = ?1 AND (last_used_at IS NULL OR last_used_at < ?3)",
    )
    .bind(id, now.toISOString(), cutoff)
    .run();
}

/** Deletes one of the person's grants; false when it isn't theirs or is gone. */
export async function deleteGrant(
  db: D1Database,
  userId: string,
  id: string,
): Promise<boolean> {
  const result = await db
    .prepare("DELETE FROM agent_grants WHERE id = ?1 AND user_id = ?2")
    .bind(id, userId)
    .run();
  return (result.meta.changes ?? 0) > 0;
}

/**
 * A grant that still holds: its row is there, it's this person's, and their
 * account is active (one being deleted stops every app with its sessions).
 */
export async function liveGrant(
  db: D1Database,
  id: string,
  userId: string,
): Promise<{ grant: AgentGrantRow; user: UserRow } | null> {
  const [grant, user] = await db.batch([
    db
      .prepare("SELECT * FROM agent_grants WHERE id = ?1 AND user_id = ?2")
      .bind(id, userId),
    db
      .prepare(
        `SELECT users.* FROM agent_grants JOIN users ON users.id = agent_grants.user_id
         WHERE agent_grants.id = ?1 AND agent_grants.user_id = ?2 AND users.status = 'active'`,
      )
      .bind(id, userId),
  ]);
  const grantRow = grant?.results[0];
  const userRow = user?.results[0];
  if (!grantRow || !userRow) return null;
  return {
    grant: AgentGrantRowSchema.parse(grantRow),
    user: UserRowSchema.parse(userRow),
  };
}

/** Records a call, unless one was recorded in the last few minutes. */
export async function touchGrant(
  db: D1Database,
  grant: AgentGrantRow,
  now: Date,
): Promise<void> {
  const last = grant.last_used_at ? Date.parse(grant.last_used_at) : 0;
  if (now.getTime() - last < LAST_USED_WRITE_MS) return;
  await db
    .prepare("UPDATE agent_grants SET last_used_at = ?2 WHERE id = ?1")
    .bind(grant.id, now.toISOString())
    .run();
}

/** The daily job: rows of grants unused for GRANT_IDLE_DAYS. Returns how many. */
export async function sweepIdleGrants(
  db: D1Database,
  now: Date,
): Promise<number> {
  const cutoff = new Date(
    now.getTime() - GRANT_IDLE_DAYS * 86_400_000,
  ).toISOString();
  const result = await db
    .prepare(
      "DELETE FROM agent_grants WHERE COALESCE(last_used_at, created_at) < ?1",
    )
    .bind(cutoff)
    .run();
  return result.meta.changes ?? 0;
}
