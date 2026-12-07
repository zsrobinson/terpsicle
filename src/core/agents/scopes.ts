// What an app connected to the signed-in MCP server may do (docs/MCP.md,
// "Signed-in server"). Four coarse scopes, agreed with the owner: people
// read them on the consent page and in Settings, so each is one plain line.

/** Every scope Terpsicle grants, in the order the consent page lists them. */
export const AGENT_SCOPES = [
  "read",
  "plans:write",
  "todo:write",
  "alerts",
] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

/** What any connection needs, so apps ask for it first; more comes by step-up. */
export const BASE_SCOPES: readonly AgentScope[] = ["read"];

/** The consent page's and Settings' words for each scope. */
export const SCOPE_WORDS: Record<AgentScope, string> = {
  read: "See your schedule plans, four-year plan (never your grades), Todo list, settings and seat watches",
  "plans:write": "Change your schedule plans and four-year plan",
  "todo:write":
    "Add, check off and delete your own Todo tasks, and hide courses in Todo",
  alerts: "Watch sections for an open seat, and stop watching",
};

/** Short names for a list of scopes: "Read, Todo". */
export const SCOPE_NAMES: Record<AgentScope, string> = {
  read: "Read",
  "plans:write": "Plans",
  "todo:write": "Todo",
  alerts: "Seat alerts",
};

export function isAgentScope(scope: string): scope is AgentScope {
  return (AGENT_SCOPES as readonly string[]).includes(scope);
}

/** The scopes we know among `requested`, once each, in our order. */
export function knownScopes(requested: readonly string[]): AgentScope[] {
  return AGENT_SCOPES.filter((s) => requested.includes(s));
}

/** Whether a token's scopes cover everything `needed` names. */
export function covers(
  granted: readonly string[],
  needed: readonly AgentScope[],
): boolean {
  return needed.every((s) => granted.includes(s));
}

/**
 * What to ask for when a tool needs more than the token has: everything the
 * token already holds plus what's missing, so stepping up never drops a
 * scope the person granted before.
 */
export function stepUpScopes(
  granted: readonly string[],
  needed: readonly AgentScope[],
): AgentScope[] {
  return knownScopes([...granted, ...needed, ...BASE_SCOPES]);
}

/** "Read, Todo and Seat alerts". */
export function scopeList(scopes: readonly string[]): string {
  const names = knownScopes(scopes).map((s) => SCOPE_NAMES[s]);
  if (names.length <= 1) return names[0] ?? "Nothing";
  return `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
