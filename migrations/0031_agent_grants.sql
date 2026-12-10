-- Migration: 0031_agent_grants
-- The signed-in MCP server (docs/MCP.md, "Signed-in server"): one row per
-- app a person let act for them at /mcp/account. The OAuth records
-- themselves (apps, grants, tokens by hash) live in KV OAUTH_KV, kept by
-- @cloudflare/workers-oauth-provider; this row is what Settings > Connected
-- apps lists, and what /mcp/account checks on every call, so Disconnect and
-- account deletion stop an app at once, whatever KV still holds.
--
-- id: a random reference, also sealed into the grant's token props.
-- client_domain: the verified domain of an app with a Client ID Metadata
-- Document; null for one that registered itself (its name is its own word).
-- scopes: space-separated (read, plans:write, todo:write, alerts).

CREATE TABLE agent_grants (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  client_id TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_domain TEXT,
  redirect_host TEXT NOT NULL,
  scopes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  last_used_at TEXT
);

CREATE INDEX agent_grants_by_user ON agent_grants (user_id, created_at);
