# Status

Which switches are on in production, what's known to be wrong, and what waits on the owner. Switches checked against `wrangler.jsonc` on 2026-12-23. What each product does: `docs/SPEC.md` (Schedule), `docs/V2.md`, `docs/V3.md`; how a merged change went: its PR.

## Production switches

| Switch | Production | Notes |
|---|---|---|
| `SEARCH_INDEXING` (`src/core/seo/origin.ts`) | `false` | Every response carries `X-Robots-Tag: noindex` (#273). Titles, canonicals and the sitemap stay ready (#272). |
| `REVIEWS_ENABLED` / `REVIEWS_PAGES_ENABLED` | `off` / unset | The purple tab links out to PlanetTerp; `/reviews` addresses 302 there (#258–#263). Mock mode and e2e keep our pages on. |
| `CHAT_ENABLED` | `on` | |
| `PLAN_ENABLED`, `TODO_ENABLED` | on | |
| `SIGN_IN_ENABLED`, `PUSH_ENABLED`, `SEAT_ALERTS_ENABLED` | `true` | Previews: test-mode sign-in, push off, no email binding. |
| CSP | enforced (#333) | Was report-only since `v2/security-headers`. |

## Known issues

- On phones a row's ⋯ action sheet is shorter than the drawer's peek, so the drawer's handle shows above it; family-bar controls are 32px wide (#304, #321).
- The 8B chat model is off Workers AI's public list but still answers; the monitor (#327) is the warning.
- The help line's "once per stretch" lives in page memory, so a reload can show it again (#303).
- A department that has never published can't carry `catalogAsOf`; only the drift check notices it (#322).
- `useTerpsicleReviews` and `state/query/review-numbers.ts` have no callers while our Reviews pages are off (#330).
- PlanetTerp name join: about 10% of Testudo instructor names have no exact PlanetTerp match (`_jobs/planetterp/unmatched.json`; 394 of 3,904 when last counted).
- PlanetTerp's reviews stopped on 2026-05-01 and its grades end at Spring 2025; the preview says "No new PlanetTerp reviews since …".
- A catalog schema bump republishes on the next crawl (up to 2 h); run `pnpm tsx scripts/ingest.ts catalog --target r2` after deploying one (DATA.md §2.3).
- Local Playwright: agent sandboxes ship an older Chromium; `playwright.config.ts` falls back to it. CI installs the matching browser.
- The scheduler takes about 7s to show a plan at 4× CPU slowdown (Chromium 153, a cold `?demo=1` load: the shell at ~3.5s, then the term, the plan tabs and Share together ~3.3s later), on main's code as on PR 429's. For the interaction PR (product model's PR 2): measure what runs between the first paint and the plan arriving (hydrating local data, the catalog's terms, the demo's load, the bar's first measures) and cut it. Found in review round 10's CI, where slower runners took six tests' first loads past their 5s waits.
- Home's "Today's classes" list may drop its gliding fill between two rows: `e2e/interaction/glide-neighbours.spec.ts` "Home's lists glide" fails about 2 runs in 5 with the fill hidden at (453, 258), the 4px gap above the second class row after the walk between them, on PR 429's code as on a00c02a's (Chromium 153, 1280×900). Twelve standalone walks over the same path never reproduced it. For the interaction PR (product model's PR 2): find the cause; if a person can see the fill drop there, it breaks docs/RULES.md §8, to fix in `src/components/ui/glide.tsx`, not a test to retry.
- For later PRs, from review round 12 (the owner's words):
  - Course details' description toggle: collapsed it's 12/16 grey, expanded 12/20 near-black, and the text shifts 4px.
  - Plan: Back pushes every clicked course; "11 of 11 planned" is clipped at 320 and 768px, with a 57px band at 768; Plan's dropdown doesn't match Schedule's tabs.
  - Samples are CS-only (samples are being scrapped anyway).
  - Winter and summer are still in the ⋯ menu.
  - No grab cursor on draggable rows.
  - Home's section headers.
  - A hint sits over the day header's rule.
  - "No classes before" wording.
- For later PRs, from review round 13:
  - Chat's headers are 2px off each other (55 vs 57px).
  - A course description's colour changes as it expands, rgb(87,86,83) to rgb(16,15,15).
  - Clicking a block opens a 288px toolbar holding ~110px of icons, and the block shows no selected state.
  - At 390px the week's 50px band holds only the view toggle.
  - At 1920px the calendar's words are ~11px in 290px-wide blocks.
  - One screenshot showed the whole app in the fallback font 3s after load, not reproduced in four reloads: Geist is `font-display: optional` and preloaded on every route with a matching URL, type and crossorigin, so a cold first visit whose font misses the ~100ms block window keeps Arial (metric-matched) for that page's life; worth a look at the font's cache headers and whether the preload starts early enough. (2026-12-18: `fallback`, which would swap Geist in, was tried and moves words: the bar's marks by 2px, and Privacy's end on a phone by 91px. `optional` stays; `src/styles/fonts.css` has the numbers.)

## Owner actions open

- Store production's Cloudflare token on the GitHub `production` environment (#309); until then its jobs fall back to the repository token.
- MCP Registry listing (DNS verification); Google brand verification and the `/terms` URL in Google Auth Platform; the friendly email to PlanetTerp.
