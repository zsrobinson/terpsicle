# Testing and diagnostics

Keep the merge gate small, deterministic and useful. Keep richer inspection
tools available without running them for every commit.

## Required on code changes

- Typecheck, lint, tracked-file hygiene, production build, lazy-module rules,
  committed route tree, and the build-only recovery tests.
- All correctness Vitest projects: core (with its existing coverage threshold),
  ingest, scripts, UI and Worker. Parser goldens, properties, schemas, migration,
  authorization, privacy and sync tests stay in the gate.
- `pnpm test:e2e:ci`: existing journeys tagged `@critical` on desktop Chromium,
  plus `@phone` journeys on phone Chromium and WebKit. The selection covers
  scheduling/search/generation/export, saved and offline data, sync conflicts,
  transcript import, sign-in and authorization, Reviews, Chat, Todo, seat
  alerts, push, calendar feeds, CSP and representative keyboard accessibility.
  Phone checks cover course navigation, drawer interaction, the drawer with
  the keyboard up, menus as sheets, product tabs, history and narrow reflow.
- **Screens** (the quality gate, [QUALITY-GATE.md](QUALITY-GATE.md)): every
  state of every screen in `e2e/screens/registry.ts`, at phone and desktop
  sizes in light and dark, checked for covered or clipped text, more than one
  filled button per view, sideways scroll, axe, layout shift and one `<h1>`.
  A new route or state goes in the registry.
- Both browser suites are split over several jobs in `ci.yml`, and both test a
  build of the mock app (`pnpm preview:mock`), not the dev server, which
  compiled the app during the tests. A test that holds back or fails a file
  names it as the dev server and the build each do
  (`e2e/frame.spec.ts` has one). Run a suite as CI does with `E2E_BUILT=1`.
- Same-repository PRs deploy the checked build to a preview and run read-only
  live smoke tests. Fork PRs skip the secret-dependent preview. The aggregate
  **Check, build, e2e** requires every applicable job; documentation-only PRs
  skip code jobs, not failed jobs. A PR whose every file is on the short list
  in `ci.yml`'s "Changed paths" job (core's tests, most of `src/ingest`, the
  lint and drift scripts) also skips the browser jobs; anything else, and
  every push to main, runs them.

Production deploys only after the exact main commit passes that same gate.
Preview and production reuse its build artifact. Production deployments are
serialized, skip a superseded main commit and smoke-test the public pages
after deployment. A scheduled read-only monitor checks pages and active-term
catalog/seats freshness separately from PR validation, and fails when
`/data/status/moderation.json` says a moderation model didn't answer or is
over 30 hours old.

## Explicit investigations

Actions → **Browser diagnostics** → **Run workflow**, on the branch to inspect:

- **regression** runs the complete existing Chromium desktop/phone suite
  (including broad axe, tooltip and presentation checks), in five jobs: three
  shards of desktop and two of phone. A wait there gets 15 s, not the PR
  gate's 5 s, for a busy runner (`playwright.regression.config.ts`).
- **visual** renders all six main screens at desktop and phone widths in both
  themes. Empty URL uses the signed-in mock app; a URL inspects a deployment
  signed out. Download the `page-renders` artifact and inspect its grids.
- **performance** runs the timing-sensitive Vitest `perf` project. Benchmark
  failures warrant investigation, but shared-runner timings do not block merges.
  Live transfer sizes are reported against guides, not merge-blocking limits.

Actions → **Mobile lab** remains available for any deployment, selected
scenarios and WebKit, Android or iOS engines. Screenshots are on by default;
recordings are opt-in. It is neither a PR dependency nor a nightly matrix.
See [MOBILE-TESTING.md](MOBILE-TESTING.md) for capabilities and limitations.
Playwright WebKit is a useful engine smoke test, not proof of iPhone keyboard,
toolbar or native-browser behavior.

**Push through a real push service:** `pnpm tsx scripts/push-smoke.ts`
subscribes headless Firefox to Mozilla's push service with test mode's VAPID
key, sends a "Due tomorrow" push with the app's own sender, and checks that
the service worker gets the same words. The Worker tests' fake push service
checks our encryption and dedupe; this checks a real push service takes our
VAPID JWT and body. It reaches the network, so it's local only, and it sends
to a subscription it makes and throws away. It isn't proof for a phone: the
owner's iPhone and Android checks are in the PR that added it.

Artifacts expire (7 days for gate reports, 14 for diagnostics); output stays
git-ignored. Preserve valuable evidence outside Git before expiry.

CI records a Playwright trace only for a failed test's retry. A capture has no
retry: read its picture and findings, or run it locally with `--trace on`.

## Local work

Follow CLAUDE.md's shared-machine load rule: `pnpm check:changed` (one
typecheck, Biome on the changed files, and the unit tests that reach them, one
worker), and relevant browser specs with `--workers=1`. Stop servers you
start. CI supplies the full correctness verdict; dispatch the broad regression suite when changing shared shell, navigation,
browser storage or accessibility behavior.

For visual work, start `pnpm dev:mock`, then:

```sh
pnpm shots --signed-in --only schedule,todo
pnpm shots --url https://terpsicle.com
pnpm tsx scripts/mobile-lab/run.ts --engine chromium --url http://localhost:3000 --only keyboard-at-half,rotate --no-video
```

Use the available Chromium in agent sandboxes rather than installing browsers.
Phone renders are diagnostic evidence to inspect, not baseline snapshots to
approve automatically.

## Adding tests without adding routine work

Put each regression at the cheapest layer that catches it. Pure logic belongs
in core; API permissions, persistence and jobs belong in Worker tests;
component states belong in UI tests. Add a required browser journey only for a
new high-risk user flow or a genuinely browser-specific seam. Do not multiply
the same API/data assertions across viewports. Keep broad presentation and
device probes explicit, and remove obsolete duplicates deliberately rather
than disabling a failing test.

Reuse existing journeys and Playwright tags, fixtures and reports rather than
building another runner. Give mutable browser tests fresh server-side users,
including retries; contexts alone do not isolate D1 data. Shared push capture
lives in `e2e/push-service.ts`.

**Time limits.** Vitest's 15 s limit (`vitest.config.ts`) is a ceiling for slow
runners, not a budget; timing budgets live in the `perf` project. Nothing
retries there: a flaky test is fixed.

**Waiting in a browser test.** Wait for what the page shows, with assertions
that retry (`toBeVisible`, `toHaveText`, `expect.poll`), not for a time.
`scripts/check-test-waits.ts` (part of `pnpm lint`) holds each file's
`waitForTimeout`, `test.setTimeout` and `test.slow` calls to
`e2e/waits-budget.json`: a count that rises fails, and one that falls lowers
the budget with it (`--lower`).

Watch the gate's critical path and retry failures. Aim for a few minutes of
routine feedback, not a fixed runner-time promise. Revisit the selection when
a production escape exposes a missing seam, or setup/flake costs dominate it.
