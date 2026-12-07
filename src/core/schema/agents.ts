import { z } from "zod";
import { AGENT_SCOPES } from "~/core/agents/scopes";
import { IsoDateTimeSchema } from "./primitives";

// The signed-in MCP server's routes for the app (docs/MCP.md, "Signed-in
// server"): the consent page's facts and Settings > Connected apps. Out of
// the barrel (./index.ts): only those two pages load it.

export const AgentScopeSchema = z.enum(AGENT_SCOPES);

/** Why the consent page has nothing to ask (`/oauth/consent?error=`). */
export const CONSENT_ERRORS = ["invalid", "unverified", "expired"] as const;
export const ConsentErrorSchema = z.enum(CONSENT_ERRORS);
export type ConsentError = z.infer<typeof ConsentErrorSchema>;

/** The consent page's handle from the authorization server: opaque, short. */
export const ConsentHandleSchema = z
  .string()
  .min(16)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);

// ---------- POST /api/agents/consent ----------

export const ConsentViewInputSchema = z.strictObject({
  handle: ConsentHandleSchema,
});

/**
 * What the consent page shows. `clientDomain` is the verified domain of an
 * app with a Client ID Metadata Document; null for one that registered
 * itself, whose name is only its own word. `redirectHost` is where the
 * access goes, and `redirectIsLoopback` says that's an app on this computer.
 */
export const ConsentViewSchema = z.strictObject({
  clientName: z.string().max(200),
  clientDomain: z.string().max(253).nullable(),
  redirectHost: z.string().max(253),
  redirectIsLoopback: z.boolean(),
  requested: z.array(AgentScopeSchema),
});
export type ConsentView = z.infer<typeof ConsentViewSchema>;

export const ConsentViewResultSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("ok"), consent: ConsentViewSchema }),
  /** Ten minutes went by, it was used, or it's another account's. */
  z.strictObject({ status: z.literal("expired") }),
]);
export type ConsentViewResult = z.infer<typeof ConsentViewResultSchema>;

/** What the authorize step keeps in KV for the consent page, ten minutes. */
export const PendingConsentSchema = z.object({
  userId: z.string(),
  clientId: z.string(),
  consent: ConsentViewSchema,
});

/** POST /oauth/authorize's answer to the consent page: where to go next. */
export const ConsentDecidedSchema = z.object({ location: z.url() });

// ---------- POST /api/agents/list ----------

export const AgentGrantSchema = z.strictObject({
  id: z.string().min(1).max(64),
  clientName: z.string().max(200),
  clientDomain: z.string().max(253).nullable(),
  redirectHost: z.string().max(253),
  scopes: z.array(AgentScopeSchema),
  createdAt: IsoDateTimeSchema,
  /** Null until its first call. Recorded at most every few minutes. */
  lastUsedAt: IsoDateTimeSchema.nullable(),
});
export type AgentGrant = z.infer<typeof AgentGrantSchema>;

export const AgentGrantsInputSchema = z.strictObject({});
export const AgentGrantsResultSchema = z.strictObject({
  grants: z.array(AgentGrantSchema),
});
export type AgentGrantsResult = z.infer<typeof AgentGrantsResultSchema>;

// ---------- POST /api/agents/disconnect ----------

export const AgentDisconnectInputSchema = z.strictObject({
  id: z.string().min(1).max(64),
});
export const AgentDisconnectResultSchema = z.strictObject({
  status: z.literal("ok"),
});

// ---------- D1 agent_grants ----------

export const AgentGrantRowSchema = z.object({
  id: z.string(),
  user_id: z.string(),
  client_id: z.string(),
  client_name: z.string(),
  client_domain: z.string().nullable(),
  redirect_host: z.string(),
  scopes: z.string(),
  created_at: z.string(),
  last_used_at: z.string().nullable(),
});
export type AgentGrantRow = z.infer<typeof AgentGrantRowSchema>;
