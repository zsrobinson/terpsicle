# Status

The orchestrator keeps this current on `main` (`BUILD.md` §7).

## Milestones

| Milestone | State | Notes |
|---|---|---|
| M0: Foundations | Done (#3, #21, #26) | Package, lint and boundaries, Vitest projects, Playwright, CI (one run per PR) + PR previews, deploy, Worker entry, bundle and data budgets in CI, per-checkout e2e ports. |
| M1: Core domain | Done (#1, #4, #7) | Schema + DATA.md, fixtures and mock catalog, all pure domain logic. |
| M2: Ingest and jobs | Done (#2, #8, #13) | Real data for every listed term in R2; crons refresh catalog (6 h), seats (5 min), PlanetTerp (daily), calendar + buildings (weekly); routes weekly via Actions. PlanetTerp name matching at 91%. |
| M3: Shell and calendar | Done (#5, #9) | |
| M4: Sidebar features | Done (#10, #15, #17) | Courses, Problems, Blocks, Export, Search, course details, Travel with the real route map. |
| M5: Generate | Done (#14, #18) | |
| M6: Live data | Done (#12) | IndexedDB cache, manifest diffing, seat polling, offline, `/data` Range. |
| M7: Backend features | Done (#6, #20) | Review summaries (Workers AI; removed 2026-09-29 by the owner) and seat alerts, on in production. |
| M8: Polish and launch | Done, final QA in flight | Polish (#16), QA rounds 1–2 (#19, #22), accessibility and mobile (#25, axe in e2e), UX redesign WP0–WP7 (#23, #24, #27–#33). QA round 3 (post-redesign regression) in flight. |

## v2 (owner decisions, 2026-09-26)

Three products on one origin: Terpsicle at `/schedule`, Terpsicle Reviews at `/reviews`, Terpsicle Chat at `/chat`, with Google sign-in (UMD accounts only), plan sync, one PWA and a light `/admin`. Earshot and Orgs are shelved. The plan, with every table, route, binding and the PR order, is `docs/V2.md`; its §15 lists the PRs by wave.

| Milestone | PRs (`docs/V2.md` §15) | State |
|---|---|---|
| V0: Plan | `v2/plan` | In review |
| V1: Foundations | `v2/routes`, `v2/identity`, `v2/pwa`, `v2/chat-rooms`, `v2/moderation` | In flight |
| V2: Accounts and sync | `v2/sync-merge`, `v2/sync-api`, `v2/sync-engine`, `v2/avatars`, `v2/security-headers`, `v2/privacy` | `v2/sync-merge` (#57) and `v2/sync-api` (#58) merged; `v2/sync-engine` in review |
| V3: Notifications and seat alerts | `v2/push`, `v2/seat-watches` | Both in review |
| V4: Reviews | `v2/reviews-api`, `v2/reviews-ui`, `v2/reviews-publish` | `v2/reviews-api` merged (#69); `v2/reviews-ui` in review |
| V5: Chat | `v2/chat-do`, `v2/chat-ui`, `v2/chat-notify` | `v2/chat-do` merged (#70); `v2/chat-ui` merged; `v2/chat-notify` in review |
| Marketing | `v2/marketing`, `v3/marketing-live` | The page at `/`: the hero over the plain week, then one step per product beside a sticky sample of the scheduler that each step adds to (the Problems tab with working fixes and a seat watch, a rating, a chat room, a semester of Plan, Todo's due dates), SEO (meta, OG image, JSON-LD, robots, sitemap). The detangle hero is gone. |
| V6: Admin and launch hardening | `v2/admin-shell`, `v2/install-triggers`, `v2/account-delete`, `v2/csp-enforce`, `v2/e2e` | `v2/admin-shell` in review |

**v2 decisions** (details in `docs/V2.md`):
- **Synced data is encrypted on the server with a key per account** (owner, 2026-10-04; resolves the flagged "plain server-side storage" call). Sync is on whenever you're signed in, grades included, and we never call it end-to-end: the server can still decrypt, which is what lets Chat derive rooms from plans. Built in `v2/sync-encryption` ("Privacy", below; `docs/decisions.md`).
- **Plan sync is not a sync engine:** one doc per plan plus one settings doc, saved whole with per-doc rev compare-and-swap. A conflicting plan is never merged; the person gets both, the local one as "<name> (copy)". The core (`src/core/sync`) is in `v2/sync-merge`; the D1 tables and `sync/push`, `sync/pull` in `v2/sync-api` (`DATA.md` §7.7); the device side (Dexie v2, the engine, the status, both sign-outs) in `v2/sync-engine` (`V2.md` §5.3), loaded only once someone is signed in.
- **PR previews sign in with a fixed test mode** (`AUTH_TEST_MODE`, fixture identities), not a production broker: previews run unreviewed code and have their own D1, and CI needs a deterministic sign-in anyway. Cloudflare's version preview URLs, which share the Worker's secrets, were ruled out too: they also share its bindings, so a preview would use production D1 (`docs/AUTH.md`).
- **Identity** (`v2/identity`, `docs/AUTH.md`): Google sign-in with `hd=*`, `prompt=select_account` and a `login_hint` from a `__Host-hint` cookie; users keyed on the directory ID with both addresses in `user_identities`; name and picture refreshed from Google at every sign-in, pictures cached in R2 `USER_CONTENT` (so `v2/avatars` folded in); sessions refresh daily with a new token; account deletion with a week's grace and the daily purge (finished in `v2/account-delete`: chat messages in every course object, reviews and reports kept with no author, every other row deleted, resumable, with `PURGE_LEDGER` naming each table); admins from `config/admins.txt`. The route table's `auth` field (with the origin check) landed here too, since every later route builds on it.
- **Security headers** (`v2/security-headers`, V2.md §12): the CSP is enforced (`v2/csp-enforce`, after report-only from 2026-09-26); our inline head scripts are allowed by hashes built from their source at build time (`src/lib/inline-scripts.ts`), TanStack's per-request scripts by a per-response nonce; Zod runs jitless so it never needs eval; reports are sampled into the logs with no PII. The Worker sends HSTS (Cloudflare wasn't). `account/delete` gets its per-user limit, and `route()` refuses a route with no limit.
- **Seat alerts retire the email-token flow** rather than migrate it; nothing is public, and the only real subscriptions were the owner's deleted test rows.
- **Seat watches** (`v2/seat-watches`, DATA.md §7.1): "Watch for a seat" is signed in, one click with Undo; signed out, the bell's sign-in turns the watch on when you're back. "Watching" shows on the section, its calendar block, in Problems (the full problem becomes a note) and in Settings' Watching list. Email only until `v2/push`; the email's one-click unsubscribe stops that watch. 30 watches per person, 20 alerts a day, and watches end with their term.
- **One Worker** (`terpsicle`) with one Durable Object class (`CourseChat`, one object per course per term), the one exception to BUILD.md §1's no-Durable-Objects rule.
- **Migrations are pre-numbered** `0003`–`0009` so parallel PRs don't collide.
- **Notifications** (`v2/push`, V2.md §6.4 "As built", DATA.md §7.11): `0006_notifications`; web push from the Worker with WebCrypto only (`src/core/push`: RFC 8291 encryption and RFC 8292 VAPID, checked against both RFCs' examples); `push/subscribe|unsubscribe|devices|remove|test` and `notifications/settings[/set]`; `notify(env, userId, …)` in `src/server/notifications`, the one entry point for seat watches, chat and Todo, with settings, per-channel dedupe and pruning of gone devices; and the `/settings/notifications` page, linked from `/settings` (what to send, this device, "Send me a test", devices with Remove and Undo). Seat watches push through it as well as email, each per the person's settings; the other types show "Coming soon" until their features call `notify`. `PUSH_ENABLED` is `"true"` in production (owner, 2026-09-27; the VAPID pair was rotated then, before any device subscribed); the real-device check (iPhone Home Screen app, Android Chrome) happens live. Previews keep it off; mock mode has it on, with a fixed test key pair.
- **Chat's server** (`v2/chat-do`, DATA.md §7.9): `0009_chat`, the `CourseChat` object (core's protocol over hibernatable sockets, the moderation pipeline, edits, deletes, reactions, one-level threads, typing, read markers, retention alarms), `/api/chat/socket`, `chat/unread|follow|unfollow|mute|members`, and `chat_members` rewritten after each `sync/push`. `CHAT_ENABLED` is `"off"` in production and `"on"` in previews, where each preview's `COURSE_CHAT` is its own namespace. Moderation handlers are now `moderationHandlers(env)`, since Chat's reaches its object through a binding.
- **Chat's UI** (`v2/chat-ui`, V2.md §8.6 as built): `/chat` reads your rooms from your synced plans (`sync/pull`) and the catalog from `/data`, never the scheduler's stores, on its own bundle guide (307 KB); course details links in with "Join CMSC351 chat · 42 people", loaded on demand. Chat messages take reports (`reports/create` reaches the message's object). `pnpm dev:mock` now seeds local R2 with the mock bucket and runs Chat with offline stand-ins for the moderation models, so e2e covers two people talking.
- **Reviews' UI** (`v2/reviews-ui`, `src/features/reviews`): `/reviews` (find a course; your classes from this browser's plans, read with a raw IndexedDB read), `/reviews/courses/$code`, `/reviews/instructors/$id?course=`, `/reviews/mine` and `/reviews/policy`. The combined rating is `combineRatings` (`src/core/reviews/combine.ts`, landed here rather than in `v2/reviews-publish`); until the `reviews/` R2 family publishes our numbers, our side is read from `reviews/list` (at most 10 pages per instructor; a course page reads its current instructors' lists, at most 12). Writing, reporting and sign-in prompts open in place (no popovers or dialogs); deleting waits out an 8 s Undo toast, and a closing page sends it with `keepalive`. The header's account corner is a light link (Sign in, or your picture to Settings) so Reviews shares as little code as possible with `/schedule`: each shared module splits the scheduler's chunk, and gzip counts the pieces separately. Reviews pages have their own bundle budget (270 KB). `pnpm dev:mock` has `REVIEWS_ENABLED` on; its Worker has no PlanetTerp files, so new reviews there get minted instructor ids and, with no Workers AI, wait for a person.
- **Reviews for search engines** (`v2/reviews-seo`): the public Reviews pages render on the server from route loaders (`src/features/reviews/page-data.ts`), which read R2 through the Worker's render context (`serverContext`, `src/server/pages/context.ts`) and `/data` in the browser. Each page's title, description, canonical URL, Open Graph and JSON-LD come from `src/core/seo`; unknown instructors and courses are real 404s with "Did you mean". Workers Cache keeps those pages (`wrangler.jsonc` `cache`) with hash-based CSP. The Worker's one `/sitemap.xml` (`src/server/seo/`, from the marketing rebuild) now lists every course and instructor page after the site's own; its `/robots.txt` points to it. The PlanetTerp job now publishes `planetterp/index.<hash>.json` (DATA.md §4.1); until its first run, instructor pages without `?course=` render without a 404 check. `/reviews` gained Most taken, Recently reviewed (`reviews/recent`), Departments (`?q=<DEPT>`) and where the numbers come from.
- **The admin's author actions** (`v2/admin-author-actions`, V2.md §10 as built, MODERATION.md §6): a removal can stop its author (reviews 30 days, Chat 7) through the item, applied by Reviews or the message's `CourseChat` object so the panel only learns when it ends; Undo lifts it (`0013_author_stops`). `admin/chat/remove` behind "Paste a chat link", and held reviews show their instructor, rating, term and grade. "Merge into a PlanetTerp instructor" isn't built: V2 describes the `manual` rule but no admin action for it.
- **Production builds no longer include the fixtures.** `createDataSource` imports them only in mock and test builds (as `?demo` already did), so no production chunk can reach them.
- **Brand: Ink** (owner-locked 2026-09-26; `v2/brand`, docs/DESIGN.md §7): Flexoki paper and ink, Bricolage Grotesque with Geist Mono for codes, square corners, hard offsets on buttons and floating layers, a subtle paper grain, and the Pixel star marks. The marks are data in `src/lib/brand/marks.ts`, and `scripts/build-icons.ts` redraws every icon file from them. The product menu is the brand's app switcher.
- **Reviews' numbers in R2** (`v2/reviews-publish`, DATA.md §4.6): the hourly job publishes per-department ratings from published Terpsicle reviews, never text; course details combine them with PlanetTerp's once `REVIEWS_ENABLED` isn't `off`; summaries read both sources and pass Llama Guard before they're stored. Interpretations, flagged for the owner:
  - the newest review is published as a month (`latestReviewMonth`), not V2 §7.6's `latestReviewAt`, since an exact time beside an instructor would undo §7.5's month rounding; summaries likewise count our newest review by its month;
  - an instructor's numbers cover all their courses and appear in each department they have a published review (or a published name) in, so an instructor reviewed only in CMSC shows PlanetTerp's numbers alone in a MATH course;
  - `names` also carries the owner's `manual` fixes, which beat PlanetTerp's join in the browser as they do on the server; a minted name yields to PlanetTerp's;
  - a summary is withheld for any Llama Guard category, not only S5, and when the check itself fails.
- **Wildcards in Generate** (`v2/wildcards`, owner request): `CMSC4XX`, `ARTTXXX` and gen-ed codes (`DSHS`) as "pick one course from this set", with the matcher in `src/core/catalog/wildcard.ts` for the four-year planner to reuse. Interpretations, flagged for the owner:
  - suffix letters match (`CMSC4XX` includes CMSC498A and honors "H" courses);
  - a conditional gen-ed ("DSNL if taken with GEOL110") doesn't count; a choice ("DSHS or DSHU") counts for each code;
  - X only fills the end of the number (`CMSC4X1` isn't a pattern) and needs all three places (`CMSC4X` isn't one);
  - a wildcard never picks a course listed on its own; adding one again asks for one more course from it (up to 6);
  - each wildcard offers the search at most 40 section groups (pruned, then best first a course at a time), and the results say when that left courses out;
  - a gen-ed wildcard loads the whole term; PlanetTerp files for its departments are fetched only when ranking by ratings or GPA.

**Owner actions** (`docs/V2.md` §14; the sync decision was settled on 2026-10-04): the Google OAuth client is done (External, published, scopes `openid email profile`, redirect `https://terpsicle.com/api/auth/google/callback` plus localhost; `GOOGLE_CLIENT_ID` in vars, `GOOGLE_CLIENT_SECRET` set on the Worker). `AUTH_SECRET` and `VAPID_*` are set and the `terpsicle-user-content` buckets exist. Admins are the git-tracked `config/admins.txt` (first entry `robinson`, the owner), bundled at build time, so they need no owner action. Later: brand verification once `/privacy` is live, a sign-in trial with a TERPmail and a UMD Gmail account, and emailing PlanetTerp about review text.

## v3: Terpsicle Plan and Terpsicle Todo (owner decisions, 2026-09-26, evening)

Two more products, built after v2's core lands: **Terpsicle Plan** (`/plan`, green), a four-year planner, and **Terpsicle Todo** (`/todo`, yellow), deadlines from ELMS. The five products are ordered by color everywhere: Schedule, Reviews, Chat, Plan, Todo. The plan, with its tables, routes, cron and PR order, is `docs/V3.md`; its §11 lists the PRs by wave.

| Milestone | PRs (`docs/V3.md` §11) | State |
|---|---|---|
| W0: Plan | `v3/plan` | In review |
| W1: Parsers, index, brand | `v3/course-index`, `v3/transcript-parser`, `v3/ics-parser`, `v3/brand` | Not started (the parsers wait on owner fixtures) |
| W2: Core and APIs | `v3/four-year-core`, `v3/four-year-sync-api`, `v3/todo-api` | Not started |
| W3: UIs | `v3/plan-ui`, `v3/todo-ui` | `v3/todo-ui` done (#86); `v3/plan-ui` in review |
| W4: Sync, import, templates, handoff, reminder | `v3/four-year-sync`, `v3/transcript-import`, `v3/templates`, `v3/schedule-handoff`, `v3/todo-notify` | `v3/todo-notify` in review; `v3/schedule-handoff` in review |
| W5: Links and e2e | `v3/cross-links`, `v3/e2e` | `v3/cross-links` in review |

**v3 decisions** (details in `docs/V3.md`):
- **Plan's first release has no degree requirements:** credits, GenEd progress from Testudo's codes, prerequisite problems as information, transcript paste import, sample templates (Computer Science first) and "View schedule". Reading requirements from the catalog with a model is a later phase (§9.1).
- **A four-year plan is a third sync doc kind** (`four-year`), local-first and signed-out like the scheduler; `0010_four_year_sync` rebuilds `sync_docs` for the new `kind`. Clients skip doc kinds they don't know, and the upgrade resets the sync cursor once.
- **Grades stay private:** only in the four-year doc's `grades` map (browser, and our server when signed in), never in events, logs, links, pushes or anything another person sees.
- **Transcript import is a pure core parser** with golden tests on redacted real pastes; the paste never leaves the browser.
- **Wildcards** (`CMSC4XX`, `ARTTXXX`, "any DSHS") are placeholder blocks, using the shared matcher from `v2/wildcards`.
- **Todo uses the ELMS calendar feed**, stored on the server encrypted (AES-GCM, key `TODO_FEED_KEY` in Worker secrets) so reminders work with the app closed; fetched every 20 minutes (6 h for idle feeds, paused after 120 days), with exponential backoff and a `broken` state for revoked links. The link is never logged.
- **No Gradescope detection** (owner, 2026-09-28): never a password or a gradescope.com fetch, and no tag either. Gradescope work linked in ELMS comes through the feed like any assignment; a student-exported `.ics` can be dropped in.
- **Todo is a calendar** (owner, 2026-09-28): week (Monday first), month and list, with a side panel for adding tasks in plain words and each course's weekly completion.
- **One new notification type, `todo-due`**, the owner's approved exception to "no more types": push only, 6pm New York the day before, at most one a day, off until ELMS is connected.
- **Copy uses contractions** everywhere (SPEC §3.13).

**v3 owner actions** (`docs/V3.md` §10): a fresh, privately shared unofficial-transcript paste; a real ELMS feed recorded with `scripts/record-ics-fixture.ts` (and confirming the Calendar Feed link and its host at UMD). Grades sync with the four-year plan (owner, 2026-10-04). The orchestrator sets `TODO_FEED_KEY`.

## Privacy (owner direction, 2026-10-04)

Terpsicle stays free with no billing; sync is on whenever you're signed in, grades included; synced data is encrypted on the server with a key per account, and never called end-to-end; `/privacy` and `/terms` are plain words, and open source is how people check them (`docs/decisions.md`, App-wide).

| PR | What | State |
|---|---|---|
| `docs/privacy-direction` | The owner's direction in `docs/decisions.md` and CLAUDE.md | In review |
| `v2/sync-encryption` | `src/server/security/seal.ts` from Todo's crypto; per-account keys in `user_keys`, wrapped by `USER_DATA_KEY`; `sync_docs.body` and Todo's task text sealed and bound to their rows; deleting an account destroys its key first; existing synced data cleared and re-uploaded. Keys moved to R2 `USER_KEYS` in `v2/keys-in-r2`, so a D1 restore can't bring a deleted account's key back | Planned |
| Reviews' anonymity | Not needed: Reviews links out to PlanetTerp and nobody writes reviews here (owner, 2026-10-05; `docs/decisions.md`, "No anonymous-reviews change while our pages are off"). `/privacy` and `/terms` lose their reviews sections | Dropped |
| `v2/privacy-and-terms` | `/privacy` rewritten from what was built, and a new `/terms`, linked from the footer, the account menu and sign-in | In review (owner: add `https://terpsicle.com/terms` in Google Auth Platform → Branding; optionally ask UMD's Student Legal Aid Office to read both pages) |

## Reviews with PlanetTerp, version A (owner, 2026-10-05)

"let's go with the first verison, linking out." `docs/V2.md` §7.8. Owner action once it's live: the friendly email to PlanetTerp the report drafts, from the owner's own address.

| PR | What | State |
|---|---|---|
| `v3/planetterp-pages-flag` (#258) | `REVIEWS_PAGES_ENABLED`; the purple tab, tab bar, product menu and marketing step link out | Merged |
| `v3/planetterp-redirects` (#259) | 302s from every `/reviews` address to PlanetTerp; sitemap without them | Merged |
| `v3/planetterp-preview` (#260) | Schedule's preview PlanetTerp's alone, credited, linking out; Plan's link; Home's rows with Dismiss | Merged |
| `v3/planetterp-crawl-only` (#261) | No page-visit fetch; the job keeps only what the preview shows | Merged |
| `v3/planetterp-switch` (#262) | Production: `REVIEWS_ENABLED=off`, pages unset | Merged, last |
| `v3/planetterp-docs` (#263) | V2 §7.8, DATA, SPEC, STATUS | Merged |

## UX redesign (owner request, 2026-09-25)

`docs/UX-PRINCIPLES.md` (research) and `docs/UX-REVIEW.md` (audit, plan, before/after). Owner decisions: course details is one page with no tabs (1A); many-section courses group by meeting time (2A, superseded 2026-09-26: one level of grouping, by professor, every row with all its meetings, and Bookmark for the course-level save; SPEC §3.4); the sidebar is draggable, 320–480px. The design system is enforced by `src/components/design-tokens.test.ts` (type scale, 4px spacing, no raw colors). Rule added to DESIGN.md §5: design for 1, a few and many sections.

## In flight

- `m8/qa-3`: post-redesign regression on production.
- v2 wave 1: `v2/plan`, `v2/routes`, `v2/identity`, `v2/pwa`, `v2/chat-rooms`, `v2/moderation`.
- `v2/brand`: the Ink brand in the app (tokens, type, buttons, grain, marks, icons, product menu).
- `v3/plan`: the plan for Terpsicle Plan and Terpsicle Todo (`docs/V3.md`).

## Decisions

- **Server API is plain `POST /api/*` JSON routes** (not `createServerFn`), validated both ways with `~/core/schema`; the browser client is `~/server/fns/api.ts` (M7).
- **Review summaries:** Workers AI `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, cached per instructor in R2, daily cap, reviews fenced as untrusted input. Removed on 2026-09-29 (owner: "let's remove all AI features for reviews").
- **Seat alerts** send only when a full section reopens, with cooldown and daily caps; subscribe answers identically for every address (no leak of who watches what).
- **Blocks are per term; course colors are global per course code; saved-for-later is per plan.**

- **Seat alerts are on** (`SEAT_ALERTS_ENABLED: "true"`, 2026-09-25) after two checks passed:
  - an automated end-to-end test, `e2e/seat-alerts.spec.ts` (now `e2e/seat-watches.spec.ts`, the signed-in flow): the real router and alert code in a local harness Worker (`e2e/alerts-harness`, real migrations, a capturing `EMAIL`) behind the mock app. It covers bell → email → confirm page → Watching in the app and Export → reopen → alert email → stop page → Export updates;
  - a real run through Email Service on real Fall 2026 data (CMSC216 0101, full), to the owner only, subjects prefixed `[Test]`: the confirmation (`<EZWAtMkzK06BaupbdFttCeNuYFVMK0yDsOhv@terpsicle.com>`) and the alert (`<ivfH6Anc0UVjvmuIErXWh9KkVRwjbgtomPXy@terpsicle.com>`) were both accepted. It ran the real code locally over a local D1 (confirmed with a known token written by `wrangler d1 execute`), so nothing was deployed and no production rows were written. The test rows were deleted.

  "false" turns them off again without losing subscriptions. An alert fires only when a full section reopens, so on a section with a few seats left the bell says "Get an email if it fills and a seat opens again".
- **Seat-alert email uses Cloudflare Email Service** (the `send_email` binding `EMAIL`), not Resend. The owner granted it and terpsicle.com is onboarded for sending, so there's no API key or extra DNS work. Previews get no email binding.
- **PostHog analytics, anonymous, through a first-party `/ingest` proxy.** Only terpsicle.com with live data reports. Details: `docs/ANALYTICS.md`.
- **PR previews use `wrangler preview`** (Workers Previews), not `wrangler versions upload --preview-alias`: Cloudflare now recommends Previews for branches and PRs, since aliased version URLs share production bindings. Previews are on `pr-<n>-terpsicle.zsrobinson.workers.dev` and read production R2 but use their own D1 database (`terpsicle-preview`). Crons never run on previews.
- **Three TypeScript programs** (app, worker, node) under one `tsconfig.json`, because DOM and Workers globals conflict (`caches.default`, `fetch` types). Shared code (`core`, `ingest`, `fixtures`) is checked in each program that uses it.
- **Vitest 4.1**, not 5: `@cloudflare/vitest-plugin` (the renamed vitest-pool-workers) supports `^4.1` only. Bump when it does.
- **TypeScript 7** (the native compiler). `tsc -b` checks all three programs.
- **`cn`** (the `cn` package) replaces `clsx` + `tailwind-merge`. There's no shadcn CLI: every kit primitive is Base UI (`docs/decisions.md`, "Base UI for every primitive"), and a new one is written in `src/components/ui` by hand.
- **Client env files live in `env/`**, not the root: wrangler and the Cloudflare Vite plugin would otherwise load a root `.env` into the Worker's env and types.
- **Import boundaries:** Biome checks package and `~/` alias imports per folder; `scripts/check-imports.ts` forces cross-folder imports through aliases and keeps `Date.now()` out of core. Interpretation of BUILD.md §3: the data layer (`src/state`, `src/worker`) may import `~/fixtures` for mock mode; components may not; tests anywhere may. UI may import typed server functions only from `~/server/fns/*`.
- **`/data/*` caching** is `dataCachePolicy` in `~/core/schema`, the one source of truth for the Worker: content-hashed files are immutable for a year; `terms.json` and manifests are `no-cache` for browsers (they revalidate with `If-None-Match` and get a 304) and kept 60 s at the edge (catalog) or an hour (others); calendars an hour, route geometry a day, tiles a week; `_jobs/` and `summaries/` are 404. `Range` requests (MapLibre reading `geo/tiles.pmtiles`) get 206 or 416. Responses carry `Access-Control-Allow-Origin: *` so `pnpm dev` can read production data from localhost.
- **The client's data cache** (M6) is TanStack Query's per-query persister since `v3/query-catalog-b` (DATA.md §5.5): every published file is a query, mock and live apart by key. A manifest's fetch brings the new versions of the files saved from it before it's saved, so a saved manifest never names a changed file it lacks. A schema version bump in a new build drops that family's rows (the buster); a newer version on the server marks the tab stale and it reloads on the next visibility change (DATA.md §2.3). The seat poll is the manifest's `refetchInterval`, from one tab of the browser.
- **First load on real data** (M6, measured on #12's preview with Spring 2027's 199 departments, Chrome on a CI runner, compressed): a first visit transfers 366 KB of app and 1,057 KB of data (1.4 MB, under BUILD §5's 1.5 MB), shows a section on the calendar in 1.8 s and has the whole catalog in 6.7 s; a repeat visit transfers 1 KB of data (no department files) and shows the section in 0.38 s. `pnpm test:e2e:live` logs these for every PR preview.
- **Problems appear once the plan's own departments load**, not the whole term (~7 s on a first visit); until then the top bar shows a neutral placeholder. A section in a department that hasn't loaded, or failed to, is never called cancelled (`pendingDepts` in core).

- **Routes are built by a script in GitHub Actions, not a Worker cron.** Evidence (2026-09-25): a Worker on Cloudflare's edge (`wrangler dev --remote`) got **HTTP 526** (invalid SSL certificate) from `https://maps.umd.edu/api/PortalToken/tokens.js`, while `gis.umd.edu`, Testudo, PlanetTerp and the provost site all answered 200. `maps.umd.edu` sends its leaf certificate twice and no intermediate, and a Worker can't add CAs. `scripts/build-routes.ts` adds the two intermediates (`scripts/certs/umd-intermediates.pem`) and runs weekly plus on demand (`.github/workflows/routes.yml`). The `41 * * * *` cron is gone.
- **Scripts write production R2 through R2's S3 API** (`aws4fetch`), with credentials derived from `CLOUDFLARE_API_TOKEN` (key id = the token's id, secret = SHA-256 of the token) unless `R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY` are set. Conditional writes use `If-Match`/`If-None-Match: *`, like the Worker's R2 binding.
- **Route geometry stays one file per ordered pair and mode** (DATA.md §4.3): maps fetch lazily per connection, so small files beat a per-mode bundle. About 9,000 files of 1–2 KB.
- **Routing matches UMD's own map app:** its one barrier polygon (`ColeConstPoly`, between Knight Hall and the Clarice Smith center) is sent with every solve, and card-only entrances are left out of standard routes.
- **Co-instructors are sorted by name:** Testudo returns them in a different order from one request to the next, which would otherwise show up as a section change every run.
- **Seats refresh:** a term is re-crawled when Testudo's "Open Seats as of" stamp moves, and at least hourly otherwise (terms outside registration show no stamp). A full refresh of all four listed terms took 7 s of CPU in Node; the cron limit is 30 s.
- **Deploys and old build files** (QA round 2). Workers static assets are uploaded per Worker version, and a deploy swaps the whole set at once. The previous version's hashed `/assets/*` files stop being served right away, and Cloudflare keeps no older versions. So a tab opened before a deploy that lazily loads a chunk (the map, the generate worker, a route), or HTML served just as the deploy switches over, asks for files that are gone. What handles it:
  - The Worker sends HTML with `Cache-Control: no-cache`, so a browser always checks for the current copy. It answers a missing `/assets/*` with a plain `404` and `no-store`, so no cache keeps the miss.
  - `public/_headers` makes `/assets/*` `immutable` for a year. The files are content-hashed; before this, the default was `max-age=0, must-revalidate`.
  - A head script (`src/lib/load-recovery.ts`) reloads the page once when a build file is gone: the entry script failing, or a lazy chunk or stylesheet that answers 404 when asked again (a deploy removed it). A chunk that only the network lost is left to the app, which asks for it again (`~/lib/lazy-component`). Plans and the open tab are saved, so the reload lands the person where they were. A `sessionStorage` timestamp allows at most one automatic reload per 5 minutes; after that, a card explains and offers Reload: in the middle only when the app never starts, otherwise a small note at the bottom, with Dismiss, added only once the app has started (`markBooted`), so it never lands in a page that's still hydrating. `e2e/build` checks `/` on the production build with a demo chunk dropped and removed (`pnpm test:e2e:build`, in CI's build job). The generate worker reports its own load failure (#19).
  - **We don't serve old versions' files from R2.** We considered copying every build's `assets/` to R2 in the deploy workflow and falling back to it from the Worker for missing files. That needs upload credentials in CI, a retention and pruning policy, and a second source of truth for build files, all to save a single reload that already lands in the same place.
- **Service worker (`/sw.js`, served by the Worker from `src/server/service-worker.ts`): the installable app, offline loads and push** (`v2/pwa`; V2.md §3.2, DATA.md §5.2).
  - Pages are network-first, so every online load gets the current deploy; offline, the last copy of that page is used, else the page kept most recently (every path serves the same app).
  - The app shell's hashed files are precached at install, from the client build's chunk graph (`scripts/pwa-precache.ts` hands the list to the Worker's build). Other `/assets/*` are cache-first as they're fetched, capped at 400 files.
  - `/api`, `/auth`, `/avatars`, `/data` and `/ingest` are never cached, navigations included. For `/data`, IndexedDB already holds it, and stale-while-revalidate would fight the manifests' `no-cache` (the 60 s poll would see a new catalog one poll late).
  - A new version waits; open tabs show a quiet "Update ready" toast with Reload (`src/features/pwa/update-toast.tsx`), and a tab checks for one when it comes back into view (at most every 30 min).
  - Push: shows `PushPayloadSchema` payloads with the badge; a click focuses a window on the URL, else navigates an open one, else opens a window. `pushsubscriptionchange` re-subscribes with the old VAPID key and posts to `/api/push/subscribe`.
  - Registered on every page in production builds on terpsicle.com only (not previews), and on localhost with `VITE_SW_DEV=1`. e2e registers it by hand.
  - To retire it, serve a `/sw.js` that calls `self.registration.unregister()`. Browsers check `/sw.js` on every navigation, so the change spreads on the next visit. Bumping `SERVICE_WORKER_VERSION` (now 2) drops its caches.
- **Installable app** (`v2/pwa`): the manifest is built from the theme tokens (`scripts/pwa-manifest.ts`: the dev server answers `/manifest.webmanifest`, the build writes it, and the head's two `theme-color` tags read the same tokens). Icons are the brand's (`pnpm tsx scripts/build-icons.ts`, from `src/lib/brand/marks.ts`), and it also draws the notification badge (`/icons/badge-72.png`, white on clear). The manifest's colors are the Ink `--bg` tokens, read with `src/lib/brand/css-tokens.ts`. `e2e/pwa.spec.ts` runs Chrome's own installability check (`Page.getInstallabilityErrors`, what Lighthouse reports) in a real profile, since incognito can't install.
- **Install prompt** (`v2/pwa`): `requestInstallPrompt(trigger)` from `~/features/pwa/install-store`, with V2.md §3.4's rules. `alert-on` is wired to today's seat-alert confirm page until `v2/seat-watches` moves it to the bell. "Install app" is in the account menu (and the phone menu), and for people who haven't signed in at the foot of the rail (the theme menu on phones); `InstallAppSetting` is ready for `/settings/notifications`.
- **Moderation (V2 §9, `docs/MODERATION.md`):**
  - Reviews use `@cf/meta/llama-3.3-70b-instruct-fp8-fast` for policy. Chat uses `@cf/meta/llama-3.1-8b-instruct-fp8-fast`, measured on the labeled set on 2026-09-26: chat p95 end to end was 1.4 s over 75 messages, and no `graded-work` case was missed.
  - Every chat message is read. When nothing flagged the message, only `targets-person` acts on it: letting all the small model's labels act held 4 of 23 good messages.
  - Model failures retry every 5 minutes before reaching the owner.

- **The MCP server** (`v3/mcp-server`, docs/MCP.md): `https://terpsicle.com/mcp`, public and read-only, eleven `umd_*` tools over the published data (search, a course, sections and seats, offering patterns and look-ahead, course history, instructors, the schedule check and the generator), on the official MCP SDK (2026-07-28 and, statelessly, 2025-era clients), with a server card at `/mcp/server-card` and 600 calls a minute per address. Not yet in the MCP Registry (an owner action: DNS verification). v1.1 (`v3/mcp-fits-and-sharing`): `fits_with` and `days_off` on search and sections, share links on both schedule tools, seat status words and a `seatCounts` time in Eastern, and walking `pace`.

## Known issues

- **Local Playwright browsers:** agent sandboxes ship an older Chromium under `PLAYWRIGHT_BROWSERS_PATH`; `playwright.config.ts` falls back to it when the expected build is missing. CI installs the matching browser.
- **PlanetTerp name join:** 394 of the 3,904 Testudo instructor names in the active terms have no exact PlanetTerp match (mostly people PlanetTerp doesn't list yet). `_jobs/planetterp/unmatched.json` lists them after every run; a small alias map could recover a few.
- **PlanetTerp reviews stopped on 2026-05-01** and grades end at Spring 2025, so ratings and summaries won't move until PlanetTerp resumes.
- **Catalog schema bumps** republish on the next catalog run (up to 2 h); run `pnpm tsx scripts/ingest.ts catalog --target r2` after deploying one (DATA.md §2.3).
