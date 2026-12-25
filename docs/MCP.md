# The MCP server

`https://terpsicle.com/mcp` is Terpsicle's [Model Context Protocol](https://modelcontextprotocol.io) server, and its only address. It lets AI apps (Claude, ChatGPT, Gemini, anything that speaks MCP) reason about University of Maryland courses with the data Terpsicle already publishes: the public `umd_` tools touch no one's data, since every answer comes from the files under `/data` (`docs/DATA.md` §2). The same server's account tools act on the signed-in person's own plans, Todo and seat watches. Everything on it needs a UMD sign-in since 2026-12-25 ("Signing in", below).

## Connecting

`/agents` covers the three personal AI apps the owner supports, Claude, ChatGPT and Gemini: the address with Copy, and a link to each app's own help page on adding a custom connector, never steps of ours, since those apps change their menus often (docs/decisions.md, "Three apps on /agents, their own help pages"). Under them, "Try asking" shows what the server can do as questions that copy, each with a sample answer; the samples (`src/core/mcp/samples.ts`) are what the public tools answer over the fixtures, and `src/server/mcp/samples.test.ts` fails when a tool's answer moves away from one. Todo's sample is made up, checked only for real courses. The links were checked 2026-12-10:

- **Claude:** [Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp). Free plans get one custom connector.
- **ChatGPT:** [Connecting custom MCP servers in ChatGPT](https://help.openai.com/en/articles/12584461) (Plugins, then Add custom MCP server; web only).
- **Gemini:** [Connect & manage custom apps for Gemini Apps](https://support.google.com/gemini/answer/17209137). It needs the US, 18 or older and a personal Google account: work and school accounts, Terpmail included, can't add one. Terpsicle's own sign-in is still the person's UMD account.

For developers and CLIs (not on `/agents`): any MCP client can add a Streamable HTTP server at `https://terpsicle.com/mcp`, such as `claude mcp add --transport http terpsicle https://terpsicle.com/mcp`. It signs in with OAuth when it connects ("Signing in"); Codex and Grok Build do it from their own login commands.

`GET /mcp` in a browser explains this in plain text (with a `405`, as the protocol asks). `GET /mcp/server-card` is the server card (SEP-2127) for registries and clients.

## Tools

The public tools (public data, not public access) are below. The account tools are listed beside them ("Signing in").

All public tools are read-only, idempotent and closed-world (`readOnlyHint`, `idempotentHint`, `openWorldHint: false`). Names start with `umd_` so they don't collide with other servers' (a Canvas server has courses too).

| Tool | What it answers | Reads |
|---|---|---|
| `umd_list_terms` | Terms Testudo lists, the default one, each term's calendar, how far the history goes, how current PlanetTerp's grades are | `catalog/terms.json`, `calendar/<term>.json`, history and PlanetTerp manifests |
| `umd_list_departments` | A term's departments, names and course counts | the term's manifest |
| `umd_search_courses` | Courses by words, department, gen-eds, level, credits or open seats; matches the term doesn't have, with when they run (`notOfferedMatches`, as Schedule's search shows them). `fits_with` (section keys) keeps courses with a section that fits around them (`fittingSections`); `days_off` keeps sections that meet on none of those days | course index search rows, the offered file, the term's department chunks and seats |
| `umd_get_course` | One course: text, prerequisites (words and parsed), the term in short, the offering pattern, PlanetTerp grades overall and by instructor | department chunk, course index, history, PlanetTerp |
| `umd_get_sections` | A course's sections: meetings, rooms, instructors with ratings, live seats with the scheduler's status words, dates, restrictions; with `fits_with`, each section's fit ("Fits", "Overlaps CMSC330", "Not enough time after ARTT210") | department chunk, seats, PlanetTerp |
| `umd_check_offerings` | For courses × terms: yes / no (terms Testudo lists, and past terms from the record: unknown when the term isn't on it) or likely / unlikely / unknown (later terms, from the pattern) | history, course index |
| `umd_course_history` | Who taught a course each term on record, newest first | history department file |
| `umd_find_instructors` | Instructors by name, with slugs | PlanetTerp index |
| `umd_get_instructor` | Rating, what they teach now, every course on record, grades by course | PlanetTerp, history |
| `umd_check_schedule` | A set of sections run through the scheduler's Problems (`planProblems`), with the week (a class with its own dates says them), fixes and a `shareUrl` | chunks, seats, routes |
| `umd_generate_schedules` | The generator (`generatePlans`) over a list of courses and limits, each schedule with a `shareUrl`; relaxations and near misses when nothing fits | chunks, seats, routes, PlanetTerp |

The core logic is the app's own. Offering patterns are `offeringSummary` read as Plan reads them: history plus the course index, cross-listings merged, and a term no source has counted as unknown (`src/core/mcp/offering.ts`). Problems, the generator, search ranking (`searchCourses`), instructor matching (`matchInstructors`) and grade math (`gradeSummary`) are reused unchanged. `src/core/mcp` shapes their results for agents; `src/server/mcp` reads the files and serves the protocol.

### Answers

- **Compact JSON as text.** Plain words where a person would read them ("MWF 10am–10:50am · IRB 0324", "Fall 2027"), and ids where an agent needs one for the next call (section keys, slugs, term ids). There's no `outputSchema`: eleven schemas would cost more in every `tools/list` than they'd save, and the JSON describes itself.
- **`detail: "concise" | "full"`** on the two big answers (`umd_get_course`, `umd_get_sections`); concise is the default.
- **Paging** with `limit` and `offset`, and `nextOffset` in the answer (search, sections). A search reads at most 40 departments' sections, answers from those, then asks the agent to narrow. `nextOffset` can lead to an empty page when every course left is filtered out: the search stops reading once the page is full.
- **Inputs** are zod schemas in `src/core/schema/mcp.ts`. Codes and terms are plain strings there, so a mistake gets the tool's own error rather than the SDK's validation message.
- **Errors an agent can act on.** A bad course code, term, gen-ed or section comes back as the tool's answer with `isError` and words that say what to try ("Testudo doesn't list sections for Fall 2030. Terms with sections: …. For whether a course is likely to run in a later term, use umd_check_offerings."). Anything else (R2, the SDK) answers one fixed line, "Terpsicle's data didn't load just now. Try again in a minute.", and goes to the logs. Protocol errors are only for protocol problems.
- **Terms** are taken as an id (YYYYMM) or a name ("Fall 2027") and named both ways in answers. Omitted, a tool uses the term students are registering for (`pickTerm`, as the scheduler opens).

### Seats, fit, pace and share links (v1.1)

- **Seat counts** are Testudo's own, as of its "Open Seats as of" stamp. Every answer that carries counts has one `seatCounts: {asOf: "Thu Nov 5, 4:30pm ET", asOfUtc}` (the stamp, else when we fetched them; `campusMoment` in `src/core/time`). The seats job checks every 5 minutes but refreshes only when the stamp moves or an hour has passed, so the same time for up to an hour is normal. Each section's `seats.status` is the scheduler's `seatStatus` words; `waitlist` and `holdfile` are null when Testudo doesn't show them. `open_seats_only` (search) and `open_only` (sections) leave out only what's known to be full: a missing count passes, and with none for the term the answer's `note` says so.
- **What fits around classes** is the scheduler's own "Fits my plan" (`buildFitContext`, `sectionFits`, `fitLabel` and `resultFitWords`), built from `fits_with` by `src/server/mcp/fits.ts`: overlaps, and enough time to walk between buildings. A tight walk still fits there, as in the app; only `umd_check_schedule` flags it. The courses in `fits_with` are never results. `days_off` is `meetsOnAny` (`src/core/time/week.ts`), which Generate's "days off" reads too.
- **Pace** is the scheduler's own travel setting: slower 2.5, typical 3.0 (default), faster 3.5 mph. There's no bike mode, and "Not enough time" stays an error, as in the app.
- **Share links** are the scheduler's own (`sharePayloadFromPlan`, `shareUrl`, DATA.md §8) on the request's origin, so a preview links to itself. They open the read-only shared view, with Save a copy.
- **Not here, on purpose:** review text (Reviews pages are off, and reusing PlanetTerp's text is an open owner action) and degree rules (degree audit is out of scope).

The server's `instructions` say how the tools fit together, the formats, and how current the data is.

## How it's served

- **SDK:** the official `@modelcontextprotocol/server` (v2), `createMcpHandler`. It speaks the 2026-07-28 protocol (stateless, no `initialize`, no session id) and answers 2025-era clients statelessly too (its default `legacy: "stateless"`). A fresh `McpServer` per request, so any isolate answers any call. Cloudflare's `agents` package wraps the same handler but needs `nodejs_compat` and a large dependency tree; hand-rolling JSON-RPC would mean owning the protocol's header and version rules.
- **Route:** `src/server/worker.ts` sends `/mcp`, `/mcp/*` and `/.well-known/oauth-protected-resource[/*]` to `handleMcp` (`src/server/mcp/handler.ts`), beside `/data` and `/api`. The SDK stays in the server bundle; no client chunk imports it. `/mcp/account`, where the account tools lived until 2026-12-09, answers `410` with a pointer to `/mcp`.
- **Origins:** CORS `*`, like `/data`, with `Authorization` allowed and `WWW-Authenticate` exposed. The spec's Origin check guards local servers against DNS rebinding; a server that reads no cookies, only bearer tokens, has nothing for it to protect.
- **Limits:** 600 calls a minute per connected app, from Cloudflare's rate-limiting binding (`MCP_RATE_LIMIT` in `wrangler.jsonc`; counted per Cloudflare location), and an hourly one ("Limits and logs"). Over either: `429` with `Retry-After`. A call with no token has no limit: it's a fixed `401` that reads nothing, and hosted clients share a few addresses among all their users. Previews have no binding, so only the hourly limit. Request bodies are capped at 64 KB, tool arguments at 400 elements, and the generator at 150,000 search steps (about a second).
- **Reads:** `src/server/mcp/data.ts` reads R2 `DATA` and checks each file against its schema, through a reader made per request: a read in flight is shared only within its request (workerd won't let another request wait on it). Across requests an isolate keeps settled values only: up to 48 hashed department files and, in a pool of their own that a broad search can't empty, the index files (search rows, the offered file, PlanetTerp's index, the routes) and what's derived from them (the search index over ~15,000 courses, the decoded routes). Hashed files never change (`DATA.md` §2.2). Fixed-name files (the term list, manifests) are read fresh each request, since they say which hashed files are current. It keeps checked values rather than reusing `r2PublishedFiles`' raw JSON because checking the big files against their schemas is the cost; the Worker has no TanStack Query.
- **Caching:** answers are `no-store` (they depend on the body). `tools/list` carries a public one-hour cache hint: it's the same list for everyone, whatever they allowed.

## Testing

`src/core/mcp/*.test.ts` cover the views, terms, offering answers and the schedule check. `src/server/mcp/handler.test.ts` runs every tool through the handler over a seeded bucket, as a 2025-era client and as a 2026-07-28 one, signed in, plus the card, the browser `GET`, CORS, the rate limit, the 40-department cap and section keys however they're written. `src/server/mcp/data.test.ts` covers what the cache keeps. The account tools and sign-in are tested in `src/server/mcp/account/` ("Signing in"); `testing.ts` there connects an app for a test.

To try it by hand against production data, point any MCP client at a preview (`https://pr-<n>-terpsicle.zsrobinson.workers.dev/mcp`) or production, or use the MCP Inspector: `npx @modelcontextprotocol/inspector`, transport Streamable HTTP.

## Later

- List it in the MCP Registry as `com.terpsicle/terpsicle` (`mcp-publisher`, with DNS verification of terpsicle.com: an owner action).
- Course and section resources (`terpsicle://course/CMSC351`) if clients start reading resources well.
- Major requirements: Plan has none and won't (`docs/decisions.md`, "Major requirements stay out of Plan").

## Signing in

Every call to `/mcp` is for one person, from an app they allowed: course data, and their own plans, four-year plan (never grades), settings, Todo and seat watches. Since 2026-12-09 this is the only address (docs/decisions.md, "One MCP address"); the separate `/mcp/account` is gone. Since 2026-12-25 it needs a sign-in from the first request ("Sign in to use the MCP server"); before that, course data was open and only account tools asked.

### A token on every request

`/mcp` is an OAuth protected resource (RFC 9728). The library's `OAuthResourceServer` answers every request to it (`src/server/mcp/account/handler.ts`):

- **No token:** `401`, `initialize` and `tools/list` included, with `WWW-Authenticate: Bearer realm="OAuth", resource_metadata="<origin>/.well-known/oauth-protected-resource/mcp", scope="read plans:write todo:write alerts"`. There's no `error` code, because the request had no token (RFC 6750 §3.1). Asking on the first request is what lets an app see that the server signs in as it's added, and asking for every scope means one sign-in covers every tool.
- **A token:** the library checks it (audience `<origin>/mcp`, expiry) and the D1 grant row, then the server answers for that token's account. A bad, expired or disconnected token gets `401 invalid_token`, naming every scope again.
- **A token missing a scope** (the person unticked it): `403 insufficient_scope` naming every scope to ask for (step-up, below).
- **A host that isn't ours:** `404`. Sign-in is never offered on a forged Host, so there's nothing to serve there, the server card included.

Open without a token: `OPTIONS`, the plain-text page a browser gets (a `GET` that accepts HTML; any other `GET` is a `401`), the server card and the metadata.

`tools/list` is the same whatever the person allowed. Each account tool's description ends "Needs the … scope (…)", so a model can reach for one and the app then asks for its scope. Every tool carries `_meta.securitySchemes`, `oauth2` with its scopes (`read` for the public ones), which ChatGPT reads and other clients ignore.

**How clients sign in** (from each client's docs or source, checked 2026-12-09, when only account tools asked; not yet watched live in each app since):

| Client | Signing in |
|---|---|
| Claude (web, desktop, mobile) | When the connector is added. Its dialog marks what it detects; a connector's sign-in method can't be changed later, so one added as "No sign-in" before 2026-12-25 has to be removed and added again |
| Claude Code | `/mcp`, then sign in |
| ChatGPT (developer mode, apps) | When the server is added |
| VS Code (Copilot) | On any `401` or `403`, it signs in and retries |
| Gemini (custom apps) | When the app is added. Discovers `/.well-known/oauth-authorization-server`, registers by DCR (its redirects are on `oauth-redirect*.googleusercontent.com`), and asks for its own default scopes, not the challenge's. An app that names none of ours starts from all of them on the consent page; there's no step-up mid-chat. It sends no `resource`, and the library's tokens are then for `/mcp`, its only resource (tested). It reuses one refresh token, which the library allows: the token presented stays valid as the previous one |
| Codex | `codex mcp login terpsicle` |
| Grok Build | Its MCP menu |

### Connecting

Add `https://terpsicle.com/mcp` as a Streamable HTTP server; there's nothing else to add. Connecting opens Terpsicle's sign-in in any client that speaks MCP's authorization spec (2026-07-28, and the 2025 ones): UMD-only Google sign-in, then the consent page (`/oauth/consent`). That page shows the app's name, its verified domain (or that it named itself), where access goes, the scopes and the account. The scopes the app asked for start ticked, which is all of them for an app that follows our `401`, or that names none of ours; the person can untick any but `read`. Settings > Connected apps lists every app with its scopes and when it was last used; Disconnect ends one at once. `/agents` covers this under "Connect it" and "What it can do for you", and Connected apps links there.

### Authorization

Terpsicle is the OAuth 2.1 authorization server, with [`@cloudflare/workers-oauth-provider`](https://github.com/cloudflare/workers-oauth-provider) 1.x (`src/server/auth/oauth.ts`). It needs no nodejs_compat (Web Crypto and KV only), so it fits beside the rest of the Worker. It does need the `global_fetch_strictly_public` flag, so a Client ID Metadata Document's fetch can't reach one of our own hosts.

- **Discovery:** `/.well-known/oauth-protected-resource/mcp` (RFC 9728; `resource` is `<origin>/mcp`, `scopes_supported` is every scope offered), also served at the bare `/.well-known/oauth-protected-resource`, and `/.well-known/oauth-authorization-server` (RFC 8414; every scope). Any other resource's metadata is a `404`. The issuer is the request's own origin when it's ours (production, a PR preview, localhost), so a preview's tokens name the preview. On any other host `/mcp` and its metadata are a `404`.
- **Clients:** Client ID Metadata Documents first (the app's `client_id` is an https URL whose document names it), with Dynamic Client Registration at `/oauth/register` as the fallback. PKCE S256 is required of every client: the library asks it only of public ones, so `/oauth/authorize` refuses any request without it, confidential clients included. Redirect URIs must match exactly, every redirect carries `iss` (RFC 9207), and tokens are for `<origin>/mcp` alone (resource indicators, RFC 8707).
- **Tokens:** access tokens last an hour. Refresh tokens rotate on use and end after 30 days unused (`refreshTokenIdleTTL`) or 180 days in all. A refresh counts as use for "last used" and the daily idle sweep. Migration 0032 deleted the grants made for `/mcp/account` before 2026-12-09: their tokens name the old resource, and their rows are gone.
- **Scopes offered:** `read`, `plans:write`, `todo:write` and `alerts`. A scope is offered (consent page, `scopes_supported`) only once its tools exist, so nobody allows something that gains power later without a new yes. KV `OAUTH_KV` keeps tokens, codes and secrets only as hashes; the token's props hold only the grant's id.
- **Consent:** `GET /oauth/authorize` checks the request, then sends someone signed out through `/signin` and back. The request waits in KV for ten minutes, since its URL is too long for a return path. Then it opens `/oauth/consent?h=<handle>`. The handle works once, for ten minutes, in that browser (the library's `__Host-` cookie) and for that account. The page posts Allow or Don't allow with fetch and gets `{ location }` back, because the app's CSP (`form-action 'self'`) would stop a plain form's redirect to the app.
- **Grants:** each Allow writes a row in D1 `agent_grants` (DATA.md §7.13). `/mcp` checks that row on every call with a token, along with the account being active. Disconnect and deleting the account (at its start, not a week later) delete the rows and revoke the grants in KV, so an app stops on its next call and can't refresh. Cancelling a deletion doesn't bring apps back: people connect them again. The purge revokes anything left. A new Allow for the same app (a step-up, or connecting again) replaces its earlier grant. The old tokens stop and Settings lists the app once, so a second device on the same app takes over from the first.
- **Step-up:** a tool whose scope the token lacks answers `403` with `error="insufficient_scope"` and every scope to ask for (what the token has, plus the missing one), before anything runs.

### Tools

Every account tool works on the account its token was granted by; the tool context is built from the grant's row, and no tool takes an account, user or directory ID. Each calls the same service function as the app's route, with the token's account as the session. Annotations on every tool (`readOnlyHint`, `destructiveHint` on deletes, `idempotentHint` where it holds).

| Tool | Scope | Stands in for |
|---|---|---|
| `terpsicle_list_plans` | read | `sync/pull` (plans, main plans) |
| `terpsicle_get_four_year_plan` | read | `sync/pull` (four-year docs, without `grades`) |
| `terpsicle_get_settings` | read | `sync/pull` (travel, blocks, main plans) |
| `terpsicle_get_notification_settings` | read | `notifications/settings` |
| `terpsicle_list_todo` | read | `todo/list` |
| `terpsicle_create_plan`, `terpsicle_rename_plan`, `terpsicle_delete_plan`, `terpsicle_add_course`, `terpsicle_remove_course`, `terpsicle_set_registered`, `terpsicle_add_four_year_course`, `terpsicle_move_four_year_entry`, `terpsicle_remove_four_year_entry` | plans:write | `sync/push` |
| `terpsicle_save_task`, `terpsicle_set_task_done`, `terpsicle_delete_task`, `terpsicle_hide_todo_course` | todo:write | `todo/save-task`, `todo/done`, `todo/delete-task`, `todo/hide-course` |
| `umd_watch_section`, `umd_unwatch_section`, `umd_list_watches` | alerts | `alerts/*` (`src/server/alerts/agent-tools.ts`, unchanged) |

**Plan writes** (`plans:write`; `src/server/mcp/account/plan-writes.ts`): `terpsicle_create_plan`, `terpsicle_rename_plan`, `terpsicle_delete_plan`, `terpsicle_add_course`, `terpsicle_remove_course`, `terpsicle_set_registered`, and for Plan `terpsicle_add_four_year_course`, `terpsicle_move_four_year_entry`, `terpsicle_remove_four_year_entry`. Each works as another of the person's devices: it reads the stored docs with their revs (`docsForChange`), applies one action with the app's reducer (`plansReducer`, `fourYearReducer`), and pushes what changed through sync's own `push` (so Plan's flag, the four-year schema check and Chat's membership all apply) with the read rev as each doc's base. On a conflict it reads again and retries once, then answers `conflict` and saves nothing. A new course's color goes into the settings doc, as in the app, and so does the next main plan when the main one is deleted (`mainPlansAfterDelete`); if only the settings meet a conflict, the retry finds the plan gone and still passes main on. Which plan is main, in every answer, is `mainPlanFor` over the plans after the change. `terpsicle_add_course` with no section on a course already in the plan saves it for later. Four-year docs come whole for this, grades included, only so the push keeps them; answers drop them before shaping. Sections are checked against Testudo's data and placed with the app's snapshot.

**Todo writes** (`todo:write`; `src/server/mcp/account/tools.ts`): the app's routes answer `ok` for a uid or course the person doesn't have, since its screens only name what they show. An agent can mistype one, so the tools say there's no such item, that no item is in that course, or that they've hidden as many courses as Todo keeps. `terpsicle_save_task` with a uid changes only the fields given; `null` clears a course, date or time.

**Grades** never reach a tool: `agentDocsOf` in `src/server/sync/store.ts` drops a four-year body's `grades` map as it opens it, before anything else reads the body, and the views' type has no `grades` (`src/core/agents/views.ts`). A worker test checks no tool's answer carries one.

**The parity ledger** (`src/server/mcp/account/ledger.ts`): every `auth: "user"` route is a tool's (`routes` on each tool) or a written exclusion, and `ledger.test.ts` fails on one that's neither. Excluded by the owner: grades, Chat posts, reviews, reports, account delete and export, the ELMS feed (connect, disconnect, refresh, import: the link is a secret), push devices, sign-out and admin. Excluded by us, for the owner to revisit: the rest of Chat (other people's names and messages), notification settings changes and the inbox, and the calendar feed's link (a secret).

### Limits and logs

Each connected app gets 600 calls a minute (the same binding, keyed by the grant) and 1,200 tool calls an hour (D1 counters), so people on a hosted client's shared addresses don't share a limit. `GET /oauth/authorize` (a person's browser) allows 120 an hour per address; `/oauth/register` 600 an hour per address and `/oauth/token` 6,000 an hour per client id, since hosted apps call both from a few shared addresses. The consent POST needs the session and our origin. Each tool call logs its name, how it ended and how long it took; never its arguments, its answer or who called it. The OAuth library's errors log their code and status only.

### Testing

`src/server/mcp/account/account.test.ts` runs the whole flow through the Worker: both metadata paths, calls with no token (`initialize`, the list, a public tool and an account tool: the `401` challenge with every scope), another host's `404`, each tool's scope in the list, a bad token, the old address's `410`, registration, sign-in and back, consent, the code for tokens, refresh with rotation, and tool calls; then a wrong redirect URI, no PKCE, Don't allow, another account's consent page, token A against B's data, grades in no answer, scope step-up, the public tools with a token, Disconnect, account deletion and the purge. On a preview, sign in with test mode's users (`/auth/test`) to try a real client; a real Google sign-in on production needs a person.
