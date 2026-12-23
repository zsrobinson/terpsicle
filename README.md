# Terpsicle

A fast, clear class scheduler for University of Maryland students. Live at [terpsicle.com](https://terpsicle.com).

> [!NOTE]
> This is a ground-up rewrite. The original Terpsicle was a Bitcamp hackathon project that grew into a CS degree-planning tool. It's archived at [zsrobinson/terpsicle-bitcamp](https://github.com/zsrobinson/terpsicle-bitcamp) and still runs at [bitcamp.terpsicle.com](https://bitcamp.terpsicle.com).

- What we're building: [`docs/SPEC.md`](docs/SPEC.md)
- How we're building it: [`docs/BUILD.md`](docs/BUILD.md), with progress in [`docs/STATUS.md`](docs/STATUS.md)
- Conventions for contributors and agents: [`CLAUDE.md`](CLAUDE.md)
- The words we use: [`CONTEXT.md`](CONTEXT.md), the glossary
- What's been decided and when to revisit it: [`docs/decisions.md`](docs/decisions.md)
- Agent skills and the reviewer agent: [`.claude/skills/`](.claude/skills) and [`.claude/agents/`](.claude/agents)
- Analytics and privacy: [`docs/ANALYTICS.md`](docs/ANALYTICS.md)
- Research: [`docs/RESEARCH.md`](docs/RESEARCH.md). The UI prototypes behind the spec are in the Bitcamp repo on branch [`claude/loving-volta-dzve8b`](https://github.com/zsrobinson/terpsicle-bitcamp/tree/claude/loving-volta-dzve8b/prototypes/app-shell).

## Stack

One Cloudflare Worker serves the app (TanStack Start, React 19, Tailwind 4, Base UI), the catalog data from R2, and runs the data pipeline on cron triggers. D1 holds seat-alert subscriptions only.

## Develop

Node 22 and pnpm 10.

| Command | What it does |
|---|---|
| `pnpm i` | Install |
| `pnpm dev:mock` | Run the app on fixtures, fully offline (http://localhost:3000/schedule; add `?demo=1` for the demo plans) |
| `pnpm dev` | Run the app on live data from terpsicle.com |
| `pnpm check` | Typecheck, lint (with import boundaries and the term-id check), all correctness unit tests. Follow the local load rule in CLAUDE.md. |
| `pnpm test` / `pnpm test:watch` | Unit tests; add `--project core` (or `ingest`, `ui`, `worker`, `scripts`) for one project |
| `pnpm test:e2e` | Full browser diagnostic suite on the mock data (see below) |
| `pnpm test:e2e:live` | Playwright on real data against a deployment: `LIVE_URL=<url> pnpm test:e2e:live` |
| `pnpm fix` | Format and apply safe lint fixes |
| `pnpm build` | Production build |
| `pnpm check:bundle` | After `pnpm build`: the eager JS and CSS for `/schedule` and for `/` against their budgets, and nothing that must stay lazy (MapLibre, the generator, fixtures; Dexie and the app on `/`) in them |
| `pnpm deploy` | Build, migrate D1 and deploy (CI deploys the validated main commit's build) |
| `pnpm cf-typegen` | Regenerate `worker-configuration.d.ts` after changing `wrangler.jsonc` |

### End-to-end tests

`pnpm test:e2e` starts `pnpm dev:mock`, which applies the local D1 migrations and puts the mock bucket into local R2 first (for Chat's rooms), and runs Playwright against it. Several checkouts can run e2e on one machine at once:

- **Each checkout has its own pair of ports**, derived from its path (`scripts/e2e-checkout.ts`): an even port in 3100–3898 for the app, and the next one for the seat-alert harness (`e2e/alerts-harness`). Set `E2E_PORT` to choose the app's port; the harness takes the one after it.
- **A running server is reused only if it's this checkout's.** Playwright waits on `/__checkout/<id>`, which only this checkout's dev server and harness answer with 200. If another checkout's server holds a port, the run stops with "port in use" instead of silently testing that checkout's code.
- To keep a server warm between runs, start it on this checkout's port: `pnpm dev:mock --port $(pnpm -s e2e:port)`.
- CI never reuses a server, and tests a build of the mock app (`pnpm preview:mock`), not the dev server. To run what CI runs, set `E2E_BUILT=1`: it builds first, about 10 s. The focused gate runs desktop Chromium and phone Chromium/WebKit journeys; the complete suite and phone/desktop renders are on demand. Commands and selection policy: [docs/TESTING.md](docs/TESTING.md).
- On the dev server, a `warm-up` project loads the scheduler and `/` once before any other test, so no test waits on a fresh server's first compile.

### Performance budgets

BUILD §5 separates performance diagnostics from structural build checks:

- search keystroke, generator and seats-job CPU: the on-demand `perf` Vitest project (`pnpm test:perf`), medians of several runs;
- the eager bundles for `/schedule` and `/`: `pnpm check:bundle` reports guide sizes and enforces never-eager module rules;
- the first visit's transfer on real data: `e2e/live/preview.spec.ts`, against each PR's preview.

## License

[MIT](LICENSE)

## Credits

- Colors: [Flexoki](https://stephango.com/flexoki) by Steph Ango, MIT License.
- Type: [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) and [Geist Mono](https://vercel.com/font), SIL Open Font License 1.1.
