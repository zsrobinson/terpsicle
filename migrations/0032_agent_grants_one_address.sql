-- Migration: 0032_agent_grants_one_address
-- The account tools moved from /mcp/account to /mcp (docs/MCP.md, "Signing
-- in"; docs/decisions.md, "One MCP address, sign in when needed"). Tokens
-- name the resource they're for, so every grant made for /mcp/account is
-- for an address that no longer answers. Deleting the rows ends them: /mcp
-- checks a token's row on every call, and Settings lists only rows. Their
-- KV records can't be used at /mcp either (the audience is wrong) and
-- expire with their refresh tokens. Only the owner had any.

DELETE FROM agent_grants;
