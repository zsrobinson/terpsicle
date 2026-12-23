# Terpsicle

UMD academic planning tools at terpsicle.com. Five products, in color order: **Schedule** (red, `/schedule`), **Reviews** (purple, `/reviews`), **Chat** (blue, `/chat`), **Plan** (green, `/plan`) and **Todo** (yellow, `/todo`). Words for these and everything in them: `CONTEXT.md`, the glossary. What's been decided, by whom, and when to revisit it: `docs/decisions.md`.

**The current goal is cohesion** (owner, 2026-09-27): the five products should feel like one product, built from the same shell and components. `docs/COHESION.md` is the plan and checklist. Build new UI from the shared kit it describes; don't hand-roll a header, empty state, list row, toast action or form control.

## Use the platform first

Before you write infrastructure (routing, URL or state sync, lazy loading, caching, retries, scheduling, forms), check what the framework or platform already does. Prefer it, even if that means reshaping the feature. If you still hand-roll it, say why in the PR body. How-tos: the `framework-first` skill.

- **TanStack Start and Router:** routes and nested routes, `validateSearch` with search params as state, loaders, automatic code splitting, `Link` preloading (`defaultPreload: "intent"`), `useNavigate` and history, and SSR where a route uses it.
- **TanStack Query:** every copy of server data (published `/data` files, `/api` answers): `queryOptions` factories per area, `useQuery`, `ensureQueryData` in loaders, stale times, refetch on focus, `refetchInterval` for polling, retries, `useMutation` for optimistic writes, and the per-query persister for published data offline. No hand-rolled `once`, in-flight maps, `visibilitychange` refetches or poll timers. Local-first data in Dexie (plans, four-year docs, synced prefs) stays out.
- **Cloudflare:** Workers, D1, R2, Durable Objects, Cron Triggers, Workers AI and Email.
- **Libraries:** Base UI (styled in Ink) for components, Tailwind, zod, Dexie, zustand for app state that isn't URL state, and PostHog.

**The scheduler's routes:** each rail tab and drill-in is a route under `/schedule` (`src/routes/_app/schedule.*.tsx`) that the router splits and preloads; the sidebar keeps their components mounted, and `src/features/schedule/schedule-nav.ts` moves between them (`src/features/schedule/README.md`, "URL state").

## Docs
- docs/RULES.md is the design law; it wins over every other doc.
- `docs/SPEC.md` (what), `docs/DESIGN.md` (why, and the owner's taste), `docs/BUILD.md` (how), `docs/DATA.md` (R2 layout, schemas, local storage). `docs/V2.md` (accounts, sync, PWA, notifications, Reviews, Chat, moderation, admin) and `docs/V3.md` (Plan, Todo) win where they differ from the older docs.
- Per area: `docs/AUTH.md`, `docs/MODERATION.md`, `docs/ANALYTICS.md`, `docs/ACCESSIBILITY.md`, `docs/MOBILE-TESTING.md`, `docs/UX-PRINCIPLES.md`, `docs/MCP.md` (the public MCP server at `/mcp`), `docs/ACCURACY.md` (where the data comes from, how far behind Testudo it can be, and the drift check), `docs/QUALITY-GATE.md` (every screen in every state, checked on every PR: how to add a state and read a run), `src/features/schedule/README.md` (the scheduler shell), `src/core/README.md` (core modules).
- The product model: `docs/PRODUCT-MODEL.md` (the theory, the frame, every page by route, the design rules, motion and the redesign's build plan). The `design-critic` agent (`.claude/agents/design-critic.md`) reviews a UI PR's captures against `docs/RULES.md` §12.
- What's on in production, known issues and what waits on the owner: `docs/STATUS.md`. Design reference: `reference/prototype/built/final.html`, screenshots in `reference/prototype/screenshots/`.
- Skills (`.claude/skills/`): `ship-a-pr`, `framework-first`, `record-a-decision`, `glossary`, `tdd`, and `grill-me` (typed by the owner). The `reviewer` agent (`.claude/agents/reviewer.md`) reviews a PR diff against all of this.

## Commands
- `pnpm i`; `pnpm dev:mock` (fixtures, no network); `pnpm dev` (live data).
- `pnpm check`: typecheck, lint and correctness Vitest projects. `pnpm test:e2e:ci`: focused browser gate; `pnpm test:e2e`: full diagnostic suite. `pnpm check:changed`: typecheck, Biome and the unit tests for what this branch changed; the one to run locally. Selection and on-demand phone renders: `docs/TESTING.md`.
- `pnpm tsx scripts/<name>.ts`: data pipeline scripts (ingest locally, build routes, record fixtures).

**Load rule for local runs:** machines are shared, so never run the full `pnpm check` or `pnpm test:e2e` locally. Run `pnpm check:changed` (`tsc -b`, Biome on the changed files, the unit tests that reach them with one worker), and at most the relevant e2e specs with `--workers=1`. Stop dev servers you started. CI is the verdict.

## Where things go
- Domain logic → `src/core`: small, pure, exported functions with tests next to them. No DOM, no fetch, no `Date.now()` (take time as an argument).
- Data sources → `src/ingest`: platform-agnostic, takes `fetch` and a `BlobStore`. Every parser has golden tests on saved real pages.
- Cron handlers → `src/jobs`. Server fns, D1, email and LLM → `src/server/<area>` (`auth`, `sync`, `push`, `notifications`, `alerts`, `reviews`, `summaries`, `chat`, `moderation`, `feedback`, `admin`, `calendar`, `todo`, `security`, `seo`, `pages`), with pure logic in the matching `src/core/<area>`. The JSON API's routes live in each area's `src/server/<area>/api-routes.ts`, composed and run by `src/server/api/router.ts`; the browser's typed client for it is `src/server/fns`.
- UI → routes in `src/routes` (a page goes under `_app/`, whose layout draws the one top bar; its own context and actions go in with `PageBar`, `src/components/page-bar.tsx`), features in `src/features/<feature>/` (the scheduler's shell is `src/features/schedule`), and what every product shares in `src/components` (views; the kit is `src/components/ui`), `src/hooks` and `src/lib` (non-view code: analytics, theme, config, shortcuts). Nothing that isn't a view goes in a view folder. Components stay thin: read state, call core, render.
- Mock data → `src/fixtures` builders (`aCourse`, `aSection`, `aPlan`, …). Don't hand-roll fixtures in tests when a builder exists.
- `reference/` is read-only: never import from it; it's excluded from build, lint and tests.

## Conventions
- TypeScript strict, no `any`, no non-null `!` without a comment saying why it's safe.
- Named exports only (routes and `src/server.ts` excepted). `kebab-case` files, `PascalCase` components, `camelCase` functions.
- Validate every boundary (network, storage, URL, env) with zod schemas from `src/core/schema`.
- Comments explain why, not what. Match the surrounding style.
- UI copy follows `SPEC.md` §3.13: plain words, active voice, contractions, specific errors. Use the glossary's words. Say "Accessible routes", never "step-free". The sparkles icon is only for LLM output.
- Tailwind tokens only (`bg-panel`, `text-muted`, …); no raw colors in components. Both themes must work.
- Tooltips only where they add something: an icon-only control, or text cut short; never one that repeats a control's or a row's visible words. A control with a shortcut shows it in its tooltip (docs/RULES.md §7).
- Don't yell at the user: no banners, no red outlines on choices still being weighed, no confirmation dialogs (use undo). See `DESIGN.md` §5.
- Never skip, disable or weaken a test to get green. Fix the cause.

## Accounts and privacy
- Schedule works fully signed out. Only the API route table's `auth` field and `src/server/auth` read the session cookie.
- Nothing a review reader, the admin or moderation sees may carry a review's author.
- Analytics stay anonymous: never `identify()`, and no names, emails, directory IDs or user-written text in events. No session recording, anywhere.
- User-written text (reviews, chat) renders as plain text, never as HTML.
- Never describe encryption as end-to-end.
- Earshot and Orgs are dropped: add none of their code, tables or routes.

## Git
- Trunk is `main`. Branch as `v2/<slug>`, `v3/<slug>`, `fix/<slug>`, `docs/<slug>` or `ci/<slug>`. One task per PR, squash-merged when "Check, build, e2e" is green. The PR body states any spec interpretation. Steps: the `ship-a-pr` skill.
- A decision that shapes future work goes in `docs/decisions.md` (`record-a-decision` skill). New names go in `CONTEXT.md` in the same PR (`glossary` skill).
