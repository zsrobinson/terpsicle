// Every signed-in JSON API route (`auth: "user"`), and what the signed-in
// MCP server does with it: a tool stands in for it, or it stays in the app
// for a written reason. ./ledger.test.ts fails when a route is missing, so
// a new route can't skip the question (docs/MCP.md, "Signed-in server").
// The tools say which routes they cover (./tools.ts `routes`); this file
// holds the reasons for the rest. The excluded list is the owner's
// (2026-12-05), plus the calls marked "ours" for the owner to revisit.

/** Why a route has no tool. */
export const AGENT_EXCLUSIONS: Record<string, string> = {
  // Grades: never shown to an agent. They live only in the four-year doc,
  // and terpsicle_get_four_year_plan drops them (sync/pull, below, is a tool).

  // Account: the owner's.
  "account/delete":
    "Deleting the account stays a person's own act, in Settings.",
  "account/export":
    "An export holds everything, Todo's sealed link aside; agents read through tools instead.",

  // Plans: until plans:write ships, writes stay in the app.
  "sync/push":
    "Plan writes come with the plans:write tools; until then plans change only in the app.",

  // Chat: the owner's (posts), and ours for the rest: Chat is between
  // people, and its rooms list who else is in a class.
  "chat/unread": "Chat stays between people (ours, to revisit).",
  "chat/follow": "Chat stays between people (ours, to revisit).",
  "chat/unfollow": "Chat stays between people (ours, to revisit).",
  "chat/mute": "Chat stays between people (ours, to revisit).",
  "chat/members": "Other people's names: never to an agent.",
  "chat/latest": "Other people's messages: never to an agent.",
  "chat/joins": "Other people's names: never to an agent.",

  // Reviews and reports: the owner's.
  "reviews/submit": "Reviews are a person's own words; no agent writes them.",
  "reviews/edit": "Reviews are a person's own words; no agent writes them.",
  "reviews/delete": "Reviews stay with their author, in the app.",
  "reviews/mine": "Reviews stay with their author, in the app.",
  "reports/create": "Reporting someone is a person's own judgment.",
  "reports/withdraw": "Reporting someone is a person's own judgment.",

  // Todo's ELMS feed: the owner's. Its link is a secret: whoever holds it
  // reads the person's ELMS calendar.
  "todo/connect":
    "ELMS's feed link is a secret; it never passes through an agent.",
  "todo/disconnect":
    "ELMS's feed link is a secret; connecting it stays in the app.",
  "todo/refresh": "Fetches ELMS's secret link; stays in the app.",
  "todo/import-file": "ELMS's calendar file stays in the app, like its link.",

  // Devices: the owner's.
  "push/subscribe": "Push devices are the person's own browsers.",
  "push/unsubscribe": "Push devices are the person's own browsers.",
  "push/devices": "Push devices are the person's own browsers.",
  "push/remove": "Push devices are the person's own browsers.",
  "push/test": "Push devices are the person's own browsers.",

  // Ours, to revisit: not in the owner's list of tools.
  "notifications/settings/set":
    "Where Terpsicle reaches someone stays theirs to set (ours, to revisit).",
  "notifications/inbox": "Not in the agreed tools (ours, to revisit).",
  "notifications/read": "Not in the agreed tools (ours, to revisit).",
  "notifications/unread": "Not in the agreed tools (ours, to revisit).",
  "calendar/feed":
    "The calendar link is a secret anyone holding it can read (ours, to revisit).",
  "calendar/feed/reset":
    "The calendar link is a secret anyone holding it can read (ours, to revisit).",

  // Connected apps themselves: managed by the person, not by an app.
  "agents/consent": "The consent page's own call.",
  "agents/list": "Connected apps are the person's to see, in Settings.",
  "agents/disconnect": "Disconnecting is the person's, in Settings.",
};
