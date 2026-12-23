# Terpsicle v2: build playbook

**How** we build what `SPEC.md` describes. It's written for the orchestrating agent and its subagents, and for any human who picks this up later.

## 0. Read first, in this order

1. `CLAUDE.md`: conventions.
2. `docs/SPEC.md`: what to build. It wins every disagreement.
3. `docs/DESIGN.md`: why, in the owner's words, and the taste rules to apply when the spec is silent.
4. `reference/prototype/`: the clickable reference. Open `built/final.html` and look at `screenshots/`, then read its `README.md` for the known gaps against the spec. Match its look, density, spacing and copy. **Don't copy its architecture:** it's prototype code.
5. `docs/RESEARCH.md`: data sources (endpoints, selectors, gotchas), generator techniques, platform limits.
6. `docs/review-answers.json`: the raw final-review answers, if a decision needs its original wording.

Every subagent brief links the sections of these documents that apply to its task.

---

## 1. Ground rules

- **`main` is trunk.** CI runs against it and the validated main commit deploys to terpsicle.com.
- Work happens on short-lived branches named `<milestone>/<slug>` (e.g. `m1/fit`), each opened as a PR into `main`. **The orchestrator squash-merges** once CI is green and a review pass finds nothing blocking.
- **Pure logic lives in `src/core`** and is exhaustively tested. UI stays thin: read state, call core, render.
- **Mock data is first-class.** The app runs fully offline against `src/fixtures` (`pnpm dev:mock`). Every UI feature is built and tested against fixtures before real data is wired in.
- **Cloudflare: proven products only.** Workers (static assets, Cron Triggers), R2, D1. No Queues, Workflows, Durable Objects, Vectorize, or beta products. We're on **Workers Paid**. v2 exception: one SQLite-backed Durable Object class, `CourseChat`, in the same `terpsicle` Worker, for Chat only (`docs/V2.md` §8.4, §13).
- **GitHub Actions only runs CI and deploys.** All data jobs are Worker cron triggers.
- **The spec is the tiebreaker.** If something is ambiguous, pick the option most consistent with `SPEC.md` §1 and `DESIGN.md` §5, write the choice in the PR, and keep going. Don't stop to ask the owner.

---

## 2. Architecture

```
Cloudflare Worker "terpsicle"  (one deployable: src/server.ts)
┌─────────────────────────────────────────────────────────────────────────────────────┐
│ fetch                                                                                │
│   static assets (the SPA, built by Vite)                                             │
│   /data/*         → R2 objects, Cache API + ETags (manifest 60s, hashed files immutable)│
│   server fns      alerts.subscribe/confirm/unsubscribe  (createServerFn)              │
│ scheduled (Cron Triggers)                                                             │
│   (every job reads terms.json and loops over active terms; nothing names a term)      │
│   */5 * * * *     seats: sections for every dept → seats.<hash>.json + changes.json   │
│                   → seat-alert emails (D1 lookup); moderation retries; quiet hours'   │
│                   8am pushes and the owner's urgent alerts (src/jobs/notifications.ts)│
│   0 */2 * * *     catalog: SOC term list → terms.json; per term: depts + courses +     │
│                   sections → per-dept chunks + manifest; archive terms Testudo dropped │
│   41 */6 * * *    history: changed dept chunks → who taught what, per term (R2 only)   │
│   17 5 * * *      PlanetTerp: ratings, reviews metadata, grades                        │
│   23 6 * * 1      academic calendar; buildings join                                   │
│   37 * * * *      reviews-publish: published reviews' numbers (D1) → reviews/ in R2   │
│   routes: not a cron; GitHub Actions runs scripts/build-routes.ts weekly (below)    │
│ bindings: R2 DATA (terpsicle-data) · D1 DB (terpsicle) · AI (Workers AI) · secrets     │
└─────────────────────────────────────────────────────────────────────────────────────┘
Browser
  React (TanStack Start/Router, Base UI) · Zustand stores · Dexie (plans, settings, catalog cache)
  Web Worker (Comlink): catalog index, search, fit, generator
```

- **Crons stay within their limits** (`RESEARCH.md` §3):
  - Jobs under an hour apart get 30 s CPU, hourly-or-slower get 15 min, and memory is 128 MB.
  - Crawls fetch at concurrency ≤ 4 and parse **per department with a streaming parser** (htmlparser2), writing as they go. They never hold a whole term in memory.
  - Waiting on network doesn't count as CPU time, but every cron is killed after 15 minutes of wall time. A job's requests stop after 10 (`JOB_REQUESTS_MS`, `src/jobs/job.ts`), and what's left unread keeps its last data.
  - Jobs keep their memory in R2 under `_jobs/` (DATA.md §2.6): the seats job's diff baseline, the PlanetTerp grade rotation, routes already solved. So every run does a bounded amount of work.
- **Ingest code is platform-agnostic.** It takes a `fetch` and a `BlobStore` interface, so the same code runs in the Worker (R2 binding), in Node scripts (local filesystem or R2), and in tests (in-memory).
- **Routes run from a script, not a cron.** A Worker can't fetch the routing token from `maps.umd.edu`: Cloudflare answers **526** (invalid certificate) because UMD serves an incomplete TLS chain (verified 2026-09-25 from the edge; STATUS.md). `scripts/build-routes.ts` runs in Node with the two missing intermediates (`scripts/certs/umd-intermediates.pem`) from `.github/workflows/routes.yml`, weekly and on manual dispatch (an owner-approved exception to "Actions only for CI and deploy"). It writes to R2 through R2's S3 API. It's incremental: only new pairs, pairs whose entrances changed, and missing geometry are solved. A full build is about 230 requests and 3 minutes.
- **Terms are data, not config** (`SPEC.md` §3.0).
  - `catalog/terms.json` comes from Testudo's term dropdown on every catalog run.
  - Jobs iterate the active terms, and the client builds the term switcher and picks the default from it.
  - There must be no term ids anywhere in source outside fixtures and tests. A lint check (grep for `20[0-9]{2}0[158]|20[0-9]{2}12` in `src/` excluding `fixtures`/tests) enforces this.
  - A new term appearing, or an old one disappearing, needs no code change or deploy.
- **The catalog is static data.**
  - Content-hashed per-department files, plus a small `manifest.json` listing each department's hash.
  - Clients diff the manifest against IndexedDB and fetch only the departments that changed.
  - Seats are a separate file, polled every 60 s while the tab is visible.
  - A `schemaVersion` bump forces a full refetch.
- **Plans store a snapshot** of their sections' meetings. `core/catalog/diffPlanAgainstCatalog` turns catalog changes into "moved / cancelled" problems.
- **Share links:** `/schedule?plan=<base64url(deflate(json))>`, versioned, with the codec in core.
- **Travel data:** `geo/routes.<hash>.bin` holds distances (feet) per building pair, standard and accessible. Geometries live in `geo/route/<from>-<to>-<mode>.json` and are fetched only when a connection's map is opened. Tiles are a College Park PMTiles extract, `geo/tiles.pmtiles`.

---

## 3. Repository layout

One package at the root: one `package.json`, one Biome config, one Vitest config with projects, and one TypeScript setup (`tsconfig.base.json` plus app, worker and node programs, because browser and Workers globals conflict; `pnpm typecheck` checks all three). There's no monorepo: nothing is published separately. Import boundaries are enforced by lint rules instead.

```
.
├── CLAUDE.md
├── docs/                       SPEC, DESIGN, BUILD, DATA, V2, V3, decisions, COHESION, per-area docs (AUTH, MODERATION, ANALYTICS, …), STATUS, PLAN (history)
├── reference/                  prototype + v1 snippets: read-only, excluded from build/lint/tests
├── config/                     tracked settings the Worker bundles (admins.txt)
├── src/
│   ├── server.ts               Worker entry: { fetch, scheduled }
│   ├── routes/                 TanStack file routes, one per page and view: / (marketing), /home, /schedule/* (each rail tab and drill-in), /reviews/*, /chat, /plan/*, /todo/*, /settings, /signin, /privacy, /terms, /admin/*. All but / are under `_app/`, whose layout (`_app.tsx`) draws the one top bar
│   ├── features/<name>/        one folder per feature, every product's (course-details, generate, reviews, chat, four-year for Plan, todo, notifications, pwa, …)
│   │   └── schedule/           the scheduler's shell: top bar, rail, sidebar + drill-in, drawer, calendar region, its URL state and actions (README.md)
│   ├── components/             views every product shares: the family bar (app-bar) and a page's part of it (page-bar), product menu, theme toggle, panel pieces, brand/ (Mark, Wordmark, logo), workbench/
│   │   └── ui/                 the page kit and the Base UI controls every product composes (docs/COHESION.md)
│   ├── hooks/                  React hooks every product shares (use-media-query, use-scrolled)
│   ├── lib/                    non-view code every product shares: analytics, the activity log, config, theme, shortcuts, products and cross-links, head scripts, brand/ marks and tokens, the TanStack Query client
│   ├── state/                  the data layer: Zustand stores, Dexie persistence, undo, published-data loading, and query/ (TanStack Query factories and the query cache's persister)
│   ├── worker/                 Comlink web worker (the generator)
│   ├── core/                   PURE domain logic, one module per area (README.md has the map)
│   ├── ingest/                 sources → normalized catalog (soc, planetterp, buildings, routes, calendar, publish); platform-agnostic
│   ├── jobs/                   cron handlers wiring ingest to R2/D1 (Worker-only)
│   ├── server/                 the Worker: the JSON API (api/), one folder per area (auth, chat, reviews, todo, …), and fns/, the browser's typed client for it
│   └── fixtures/               deterministic mock term + builders (aCourse, aSection, aPlan, …)
├── scripts/                    Node CLIs: run ingest locally, build routes, record parser fixtures, seed R2, import checks
├── e2e/                        Playwright specs (against dev:mock)
├── wrangler.jsonc
├── env/                        Vite client env files (.env, .env.mock, .env.development)
├── migrations/                 D1 migrations
├── vite.config.ts · vitest.config.ts · playwright.config.ts · biome.jsonc · tsconfig*.json
└── .github/workflows/          ci.yml (PRs/main), deploy.yml (validated main), routes.yml, mobile-lab.yml, preview-cleanup.yml
```

**Import boundaries** (Biome `noRestrictedImports` overrides per folder, plus `scripts/check-imports.ts` for relative paths, the clock in core and the sealed feed link; checked in CI):

| Folder | May import | Must not import |
|---|---|---|
| `src/core` | zod, small pure libraries | react, DOM, `cloudflare:*`, fetch, the clock, or any other `src/*` folder |
| `src/ingest` | `core`, parsing libraries | react, `cloudflare:*`, the UI folders (`components`, `hooks`, `lib`, `features`), `state` |
| `src/jobs`, `src/server` | `core`, `ingest`, `cloudflare:workers`, `~/config` | react, the UI folders, `state` |
| `src/server/fns` (runs in the browser) | `core`, zod | `cloudflare:*`, `ingest`, `jobs`, the rest of `server` |
| `src/features`, `src/routes` | `core`, `components`, `hooks`, `lib`, `state`, `worker`, each other, React stack | `ingest`, `jobs`, `server` (except `server/fns`), `cloudflare:*`, `fixtures` |
| `src/components`, `src/hooks`, `src/lib` (the shared layer) | the same as features | the same, and `features/schedule`: the scheduler's shell sits on the shared layer, not under it |
| `src/features/chat`, `reviews`, `four-year`, `todo` (the other products) | the same as features | the same, and `features/schedule` |
| `src/components/ui` (the page kit) | `core`, React stack | the rest of `components`, `hooks`, `lib`, `features`, `state`, `worker`, `server` (fns too), `ingest`, `jobs`, `fixtures`: what it shows comes in as props |
| `src/state`, `src/worker` (the data layer) | `core`, `server/fns`, `fixtures` (mock mode), React stack | `components` (the kit too), `hooks`, `lib`, `features`, `ingest`, `jobs`, the rest of `server`, `cloudflare:*` |
| `src/fixtures` | `core` | everything else |

Tests may also import `~/fixtures`. So the layers run one way: core, then the data layer and the kit, then the shared components, hooks and lib, then features (the scheduler's shell among them), then routes.

The layout follows TanStack Start's and shadcn's conventions: `routes/` and `router.tsx` where the framework expects them, `components/` for views (`components/ui` for the kit), `hooks/` and `lib/` for the rest, and a folder per feature. What isn't a view doesn't live in a view folder.

Path aliases: `~/core`, `~/ingest`, `~/features/*`, `~/components/*`, `~/hooks/*`, `~/lib/*`, `~/state`, `~/fixtures`, `~/ui` (→ `components/ui`: import the kit this way, never as `~/components/ui`), and `~/config/*` (→ the root `config/`, tracked settings the Worker bundles, like `config/admins.txt`).

---

## 4. Stack

| Area | Choice |
|---|---|
| Language/runtime | TypeScript `strict` (plus `noUncheckedIndexedAccess`), ESM, Node 22 for scripts |
| Package manager | pnpm |
| App | TanStack Start (React 19) with `@cloudflare/vite-plugin`, custom server entry. The scheduler (`/schedule`) is client-rendered (`ssr: false`); the marketing page at `/` and the other static pages are server-rendered. The Worker mostly serves assets and data. `/` sends returning visitors straight to `/schedule` (`docs/V2.md` §2: the session cookie in `src/server/routing.ts`, the returning flag and saved plans in `src/features/marketing/returning.ts`). |
| UI | Tailwind 4, Base UI (`@base-ui/react`: every kit primitive, the phone drawer and sheets), lucide, Geist + Geist Mono, `sonner` (toasts) |
| State | Zustand, Dexie; undo is a snapshot stack in the plans store (pure reducer in `core/plans`) |
| Validation | zod 4 at every boundary |
| Parsing | htmlparser2 (streaming, runs in Workers and Node) |
| Search | MiniSearch in the worker, with a custom scorer for course codes |
| Map | MapLibre GL + PMTiles; route lines from UMD GIS geometry |
| Email | Cloudflare Email Service through the Worker's `send_email` binding (`env.EMAIL.send(...)`); terpsicle.com is onboarded for sending, no API key. Previews have no email binding. |
| Analytics | PostHog (`posthog-js`), anonymous and cookieless through PostHog's managed proxy at `rabbit.zsrobinson.com`, with typed events in `src/lib/analytics.ts`, server events in `src/server/analytics.ts`. See `docs/ANALYTICS.md`. |
| LLM | **Workers AI** through the `AI` binding (`env.AI.run(...)`); no external keys. Pick a current instruction-tuned text model from the Workers AI catalog, and cap daily generations in code. Tests mock the binding. |
| Lint/format | Biome |
| Tests | Vitest projects: `core` (node), `ingest` (node), `ui` (happy-dom + Testing Library), `worker` (`@cloudflare/vitest-plugin`, formerly vitest-pool-workers, with real R2/D1 bindings via Miniflare), plus `scripts` for the repo's lint scripts. `fast-check` for properties. Playwright for e2e. |
| CI/deploy | GitHub Actions: `ci.yml` on PRs/main (typecheck, lint, correctness Vitest projects, focused Playwright, build); reusable `deploy.yml` after the main gate |

---

## 5. Testing

| Layer | What | Bar |
|---|---|---|
| Core | fit, legs, problems, plan reducer and undo, generator, search scoring, share codec, ics, catalog diff, time utils | ≥ 90% lines; each bug fix gets a regression test |
| Properties (fast-check) | generator results never overlap and always respect must-haves; the share codec round-trips; undo(apply(x)) = x; manifest diff is minimal | in CI |
| Parsers | SOC, PlanetTerp and provost calendar against **saved real pages** in `src/ingest/__fixtures__/` (`scripts/record-fixtures.ts` refreshes them) | goldens change only deliberately |
| Jobs and server (workers pool) | cron handlers against in-memory fetch mocks, writing to a local R2; seat-alert subscribe, dedupe, confirm, unsubscribe-with-confirmation, emails via a mock sender | seat alerts are e2e-tested before the feature flag turns on |
| Components | calendar layout (overlaps, ghost grouping and cap, Saturday column, async strip), section rows, filter chips, drawer | critical states covered |
| e2e (Playwright on `dev:mock`) | first visit → search → hover ghosts → open course → switch via ghost → fix a problem → export codes; generate → save 2 plans; share link → save a copy; drag a block; travel pace change updates pills; undo; mobile drawer at 390px | selected critical desktop and phone journeys in CI; full suite on demand (docs/TESTING.md) |
| Performance | generator (7 courses × 20 sections) < 200 ms; search keystroke < 16 ms; first load < 1.5 MB compressed; each cron within its CPU limit on a recorded full term | timing benchmarks on demand; bundle totals advisory, never-eager rules required |

**Bundle budgets.** `pnpm check:bundle` (`scripts/check-bundle.ts`, after `pnpm build`) totals each entry route's eager JS and CSS, gzip -9, and prints it against a guide size. It fails only when a module that must load on demand is eager; a total over its guide is a note, not a failure (the owner, 2026-09-26: page size shouldn't hold up merges). The guides:

| Route | Guide | When set |
|---|---|---|
| `/schedule` (and `/schedule/courses`, `/schedule/course/$code` with it) | 345 KB | 335 KB (`perf/schedule-bundle`; 378 KB before it); 348 KB for `/schedule/courses` once each view was a route (`v2/schedule-routes`; 362 KB before it) |
| `/` (the marketing page) | 240 KB | 232 KB (`v3/landing-bundle`; 330 KB before it) |
| `/settings`, `/signin`, `/privacy`, `/terms` | 215 KB | 193 KB (v2 routes) |

What `/` loads on first use, not up front (each has a rule in `MARKETING_NEVER_EAGER`). Its first load is its search ranking, and it shows none of the app's frame:
- **The router's loading, failure and 404 states**, which bring the family bar with its menus, the bell and Feedback where the frame isn't there yet (`src/features/site/lazy-route-states.tsx`). The server renders them from a static import. Every other page preloads their files from its head (`<link rel="modulepreload">`, the list from `scripts/pwa-precache.ts`) and takes them up at boot; `/` fetches them when a navigation starts.
- **The account menu**, for a signed-in visitor at `/?stay`; "Sign in" holds its place, unseen, until it's here (`marketing/frame.tsx`).
- **Tooltips**, on the first mouse move, key press or focus (`components/lazy-tooltip.tsx`; the root carries only their shared delay, `~/ui/tooltip-provider`). A finger never opens one, so on a phone they only arrive later, with the demos and the toasts.
- **Toasts** (sonner), mounted once the browser is idle (`src/routes/__root.tsx`).
- **The products**, so a link into the app opens at once (`marketing/app-link.tsx`): the scheduler once the browser is idle, each other one as its step comes up. That's their code alone: what a page reads as it opens (Reviews' data) waits until someone reaches for its link, and so does the code where the browser saves data. The service worker precaches them all on a first visit anyway.
- No query observers: `/` has the query client, for router context, and reads nothing with it up front.

Code loaded on first use never fails the page: `~/lib/lazy-component` shows a stand-in when a chunk doesn't arrive and asks again on the next mount and when the browser comes back online. The failure state's stand-in is plain words and Reload, without the bar; the toasts' is nothing, until they arrive. The service worker precaches what every page loads on first use (`ON_DEMAND_SHELL` in `scripts/pwa-precache.ts`: the route states, the toasts, the tooltips and the family bar), so it's there offline after a deploy too.

The browser's build treats every module under `src/` as free of side effects on import (`vite.config.ts`), so a barrel brings only what's used from it: `~/core/schema` no longer carries every schema. Code that must run on import belongs in a module whose exports are used (docs/decisions.md); `scripts/check-imports.ts` flags a bare `import "~/…"` outside tests.

What the scheduler loads after its first load, not in it (each has a rule in `SCHEDULE_NEVER_EAGER`, so it can't drift back):
- **Every tab and drill-in**, each its own route whose component the router splits into a chunk (`src/routes/_app/schedule.*.tsx`): a block's form, Generate and Register with what only they use (the generator's Comlink client, `.ics`, Base UI's Select) have rules; Courses, Search, Problems and course details load with the first view that shows them (`/schedule/courses` on a first visit, `/schedule/course/$code` from an email), which `check:bundle` measures with `/schedule`. The other tools' code and course details' come once the term is in, so a first tap has them (`FollowsTheView`, `src/features/schedule/README.md`, "Speed"). Where the browser saves data (`~/lib/saves-data`) they come on first use instead, or just before it: hovering or focusing a rail tab (a touch on a drawer tab, hovering a travel pill) preloads the route everywhere. Until it's there the panel's skeleton shows, and a chunk that can't load says so in the panel, with Reload.
- **The phone drawer** (Base UI's Drawer, `src/components/workbench/drawer.tsx`). `app-shell.tsx` loads it only at the phone width, starting as soon as the app's code runs, so it arrives alongside the data; a resting edge holds its place meanwhile. Its sizes live in `drawer-heights.ts` for the shell and the calendar. Chat's room info sheet loads on phones only too, so Base UI's Drawer (beyond the sheet indent every page has) is never in a first load (`check-bundle.ts`).
- **MiniSearch.** `~/state/search-engine` loads it and builds each list's index in steps: the term's once the term is in (with data saved, when Search or Generate first opens), Plan's when its Search opens. Eager code imports `~/core/search/filters` and `~/core/search/summary`, never the `~/core/search` barrel, which would pull it back in.
- MapLibre, the generator's worker and the mock fixtures, as before (`NEVER_EAGER`).

Every route's chunk, and what it imports statically, is in the service worker's precache (`scripts/pwa-precache.ts`), so since the scheduler's tabs became routes an installed app has all of them offline, at the cost of a bigger install. A new tab or drill-in is a route, so it's split for free (`src/features/schedule/README.md`, "Add a tab panel or a drill-in view"); anything big that only one feature uses should get a never-eager rule.

**Fixtures** (`src/fixtures`) cover a realistic mock term of 60+ courses. Take shapes from `reference/prototype/src/data.ts`, expanded to include:
- **two or more terms** (one active, one archived) so term switching and archiving are tested;
- a many-section course like CMSC131;
- a course with over 12 sections;
- async sections, Saturday meetings, full, low and restricted sections, and TBA instructors;
- time-identical sections;
- PlanetTerp-style grades with +/−/W.

Builders make one-off variants trivial.

---

## 6. Milestones

Each milestone ends green and deployed. The orchestrator checks the acceptance criteria before moving on.

**M0: Foundations**
- Root package: pnpm, TypeScript, Biome with boundary rules, Vitest projects, Playwright.
- CI and deploy workflows.
- `src/fixtures` skeleton.
- TanStack Start + `@cloudflare/vite-plugin` with the custom `src/server.ts`.
- `wrangler.jsonc` with the R2, D1 and cron bindings.
- Create the Cloudflare resources.
- Deploy to **terpsicle.com** (Worker custom domain, plus `www` → apex). Don't touch `bitcamp.terpsicle.com` or any other DNS record.
- Accepted when `pnpm check` passes, CI is green on a PR, and https://terpsicle.com serves the shell.

**M1: Core domain** (pure)
- Schema, time, travel legs, fit, problems.
- Plan reducer with undo.
- Share codec, ics, catalog diff, search scoring.
- Generator (the recipe in `RESEARCH.md` §2): relaxations, near-misses, "pick N of these", equivalents merged.

**M2: Ingest and jobs**
- SOC adapter with golden tests and delivery inference.
- PlanetTerp (+/−/W grades).
- Buildings join.
- Routes: distances plus geometries, standard and accessible, incremental (a script in GitHub Actions; see §2).
- Academic calendar.
- Publisher: chunks, manifest, seats, changes.
- Cron handlers.
- Accepted when the real Spring 2027 catalog is in R2, validates, and refreshes on schedule.

**M3: Shell and calendar** (fixtures)
- Top bar with plans (tabs, menu, rename, `+` → Empty / Copy / Generate…).
- Labeled rail; clicking the active tab collapses the sidebar.
- Drill-in with breadcrumb; mobile bottom drawer; themes; tooltip layer with shortcuts; undo toast; persistence.
- Calendar:
  - fills the viewport height (hour height derived from the available space, with a readable minimum), with nothing below the grid;
  - layout and side-by-side overlaps (no red outline);
  - tints and the per-course color picker;
  - Saturday column and async strip;
  - dashed ghosts (merged when time-identical, capped at ~12);
  - hover and keyboard preview;
  - travel pills;
  - drag to add a block.

**M4: Sidebar features** (fixtures)
- Courses: first-visit screen with two equal paths (build it yourself / generate plans), saved for later.
- Search: one-line filter chips, hover ghosts.
- Course details: collapsible instructor groups in section order, "N fit", fit words, seat meter and freshness, instructor cards, PlanetTerp-style grade bars.
- Problems.
- Travel: settings, "How?", connections, connection details with the **real route map**.
- Blocks.
- Export: checklist with backups, codes, share link, .ics.
- Shared-link pill view.

**M5: Generate**
- Its own tab, plus the `+` and first-visit entry points.
- Required/optional/pick N, must-haves, ranking and custom weights.
- Results with thumbnails and merged equivalents; preview and drill-in; save one or many as plans.
- Relaxations and near-misses. No sparkles icon.

**M6: Live data**
- `/data/*` from R2 with caching.
- Manifest diffing and the IndexedDB cache.
- Seat polling and the freshness label.
- Catalog-change problems.
- Term switcher from `terms.json` (active and past terms, default = newest fall/spring), plans per term, archived terms read-only for seats.
- Live data vs. fixtures is one config flag.

**M7: Backend features**
- On-demand review summaries with Workers AI: generated on the first open, stored in R2, concurrent first requests coalesced, a daily generation cap, hidden on failure, the sparkles icon. (Removed 2026-09-29 by the owner.)
- Seat alerts: D1, subscribe/confirm/unsubscribe with confirmation, dedupe, cron emails. Flagged until tested end to end.

**M8: Polish and launch**
- Accessibility pass.
- Empty, loading and error states.
- Performance budgets.
- Copy pass against `SPEC.md` §3.13.
- A visual comparison against `reference/prototype/screenshots`.
- Final e2e and a production deploy.

**Parallelism after M0:** M1, M2 and M3 run concurrently and meet at `src/core/schema`. M4 splits into one subagent per feature. M5 needs M1. M6 and M7 need M2.

---

## 7. How the orchestrator runs

1. Keep `docs/STATUS.md` on `main` current: milestones, in flight, decisions made, known issues.
2. For each task, write a brief:
   - the goal;
   - links to the relevant SPEC, DESIGN and reference files and screenshots;
   - the files it owns;
   - its acceptance tests;
   - what not to touch.

   Then spawn a subagent in an isolated worktree on a `<milestone>/…` branch.
3. When a subagent returns, follow CLAUDE.md's local load rule, read the diff, and do a code-review pass. CI runs the correctness gate; dispatch broader diagnostics when warranted (docs/TESTING.md). For UI work, also take a Playwright screenshot and compare it with the reference. Fix or bounce back, open or update the PR, and squash-merge when green.
4. The orchestrator changes shared contracts (schema, store shapes, public core APIs) first, then fans the work out.
5. After each merge, CI deploys. Smoke-check terpsicle.com.
6. Never skip, disable or weaken a failing test to get to green.

---

## 8. Operational setup

| Name | Where | Used for |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Claude Code environment variables **and** GitHub Actions secrets | wrangler: deploy, R2, D1, custom domain |
| `CLOUDFLARE_ACCOUNT_ID` | same two places | wrangler |

GitHub keeps production apart from previews the conventional way, in one Cloudflare account: every job that writes production (`deploy.yml`, `routes.yml`) runs in the `production` environment, whose deployment branches are `main` only, and production's `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` live there as environment secrets. The repository-level pair is only for previews (`ci.yml`'s preview job, `preview-cleanup.yml`), which run for same-repository PRs only, so a fork never gets a token. Until the environment has its own pair, its jobs fall back to the repository's. A Cloudflare token's Workers and D1 permissions cover the whole account, so a previews token can't be fenced off from the production Worker by permissions alone; what keeps a PR from reaching production is that its runs never get production's token.

v2 adds secrets and vars for sign-in and push (`GOOGLE_CLIENT_SECRET`, `AUTH_SECRET`, `VAPID_PRIVATE_KEY`; `docs/V2.md` §13–14). Admins are the git-tracked `config/admins.txt`, not an env var. Before v2 there were no other secrets: seat-alert email goes through Cloudflare Email Service (the `EMAIL` `send_email` binding; terpsicle.com is onboarded for sending), and the PostHog project token is public (`env/.env` for the client, `vars.POSTHOG_TOKEN` in `wrangler.jsonc` for the Worker).

Cloudflare resources (all in place since M0, declared in `wrangler.jsonc`):
- Worker `terpsicle`, with custom domains `terpsicle.com` and `www.terpsicle.com` (www 301s to the apex in `src/server.ts`), no production `workers.dev` route;
- PR previews (`wrangler preview --name pr-<n>`, from `ci.yml`) on `pr-<n>-terpsicle.zsrobinson.workers.dev`, deleted when the PR closes;
- R2 bucket `terpsicle-data` (production and previews);
- D1 database `terpsicle` (production) and `terpsicle-preview` (previews);
- the cron triggers in §2;
- the `AI` binding (Workers AI) for moderation;
- the `EMAIL` binding (Cloudflare Email Service) for seat alerts.

`bitcamp.terpsicle.com` keeps serving v1 and must not be modified.
