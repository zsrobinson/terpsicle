# Status

What's live on terpsicle.com and what state each part is in, as of 2026-12-06 (main at #338, with #333–#336). The orchestrator keeps this current (`BUILD.md` §7). Plans: `docs/V2.md`, `docs/V3.md`; decisions: `docs/decisions.md`.

## Production switches

| Switch | Production | Notes |
|---|---|---|
| `SEARCH_INDEXING` (`src/core/seo/origin.ts`) | `false` | Every response carries `X-Robots-Tag: noindex` (#273). Titles, canonicals and the sitemap stay ready (#272). |
| `REVIEWS_ENABLED` / `REVIEWS_PAGES_ENABLED` | `off` / unset | The purple tab links out to PlanetTerp; `/reviews` addresses 302 there (#258–#263). Mock mode and e2e keep our pages on. |
| `CHAT_ENABLED` | `on` | |
| `PLAN_ENABLED`, `TODO_ENABLED` | on | |
| `SIGN_IN_ENABLED`, `PUSH_ENABLED`, `SEAT_ALERTS_ENABLED` | `true` | Previews: test-mode sign-in, push off, no email binding. |
| CSP | enforced (#333) | Was report-only since `v2/security-headers`. |

## Products

### Schedule (`/schedule`, red)
- Live: calendar, Courses (with blocks), Search, Generate (with wildcards), Problems (with walks), Register, Share; seat watches by email and push; works fully signed out.
- First-visit polish, rounds 1–3 (#287, #288, #290, #292, #296–#298, #300, #307):
  - the calendar's hint never covers a class; the bar keeps the plan's name at tablet widths; a shared plan's ✕ is reachable on phones;
  - panel headers state facts ("2 blocks · 3.5 hours a week", "No courses yet"); an empty plan has no problem count;
  - course details: "Usually offered" strip only when there's a pattern, grades' instructors as a menu over four, honest unknown-course text, course color matches its ghosts;
  - Generate: "2 ways" instead of "×2", filter chips say "150 out", "Pick one of several"; a phone scrolls to finished results;
  - Register names overlaps ("Overlaps CMSC330"); Problems' switch tooltip says when the new section meets.
- Accuracy against Testudo (#314, #326, #328): section notes shown whole with "More on Testudo ↗"; gen-ed choices as one chip; prerequisites never truncated; every seat list says how old its counts are; "Full · 3 on holdfile"; course details say when they may be behind Testudo.

### Reviews (`/reviews`, purple)
- Production links out to PlanetTerp (owner, 2026-10-05, "Reviews link out to PlanetTerp"). Schedule's reviews preview is PlanetTerp's alone, credited, with stars and each count said once (#291); its rating is PlanetTerp's only (#330).
- Our own pages, writing and moderation stay in the code behind the flags, running in mock mode and e2e.

### Chat (`/chat`, blue)
- Live: a room per course and section from your synced main plans, replies, reactions, edits, mentions, read markers, push, reports.
- Moderation (#280, #303, #327): nobody reviews chat. Rules and the small model keep out only the nastiest things, which aren't posted (only the author sees them). One report hides a message for the reporter, 3 reporters hide it from the room. When models are down it posts on its rules and re-reads later. A writer who talks about self-harm sees a help line only they can see. Llama Guard plus `llama-3.1-8b-instruct-fp8-fast` stay; a daily probe publishes `/data/status/moderation.json` and the production monitor fails if a model stops answering.
- First-visit polish, rounds 1–3 (#284): clickable links, "New messages ↓", offline state in the room, toasts above the composer, steady unread pills, "View CMSC351 chat" for courses already in your plan.
- Membership is kept only for people who've opened Chat (#318). Tab title "CMSC351 chat · Terpsicle" (#336).

### Plan (`/plan`, green)
- Live: four-year board, search across every term's course index, transcript paste import (stays in the browser), samples, GenEd progress, prerequisite problems, offering patterns, share links, sync when signed in; works signed out.
- Polish rounds 1–5 (#293, #295, #301, #315, #323, #325):
  - a second tab's edits no longer erase the first's (#293);
  - credits stay honest after an import; labs that Testudo allows "concurrently" can share the lecture's semester; variable-credit courses show Testudo's range;
  - an example plan on the first visit; "Adding to [semester ▾]" in Search; codes Testudo doesn't list can be added;
  - offering patterns are labelled estimates; GenEd says "4 of 11 done, 7 with what's planned"; the CS sample says what's a stand-in;
  - keyboard moves keep focus, 44px phone targets, problems and search counts announced to screen readers; a phone's plan sheet shows where the plan is saved and has Sync now.

### Todo (`/todo`, yellow)
- Live: one week (a list of days below ~1240px), ELMS calendar feed every ~20 minutes, own tasks in plain words, calendar file import, "Due tomorrow" push, Terpsicle's own calendar feed.
- ELMS reading (#275, #289): all-day assignments are due 11:59pm; extensions and section overrides keep their check; Canvas's 400 "Invalid Feed" breaks a feed after three strikes; cut-off calendars keep the last good data; the link only travels in a POST body and the cron skips accounts being deleted.
- "Due tomorrow" runs 6–9pm and works for own tasks without ELMS (#275); it says when it leaves ELMS out, and "Nothing due" shows only while ELMS is trusted (#332).
- Polish rounds 1–7 (#281, #286, #294, #302, #304, #321): honest sync state and failure reasons, a Reminder row with its one step, nothing covering a deadline, screen-reader announcements only on change, 44–48px phone targets.

## Cross-cutting

### Accounts, sync and privacy
- Google sign-in, UMD accounts only. Sync is on whenever you're signed in; synced docs are sealed with a per-account key held in R2. Your data: download, add back, delete (7-day grace, then purge).
- Privacy review, phases 1–2 (2026-12-05): Workers request logs off and query strings redacted (#305); push devices, seat watches (#306), the notification inbox (#308), ELMS and imported items (#310) and own tasks' courses and times (#320) sealed with the account's key; Chat membership opt-in (#318).
- `/privacy` and `/terms` in plain words, with nothing to accept (#278). Sign-in explains Google's "organization blocked" error (#334).

### Notifications
- Web push from the Worker (seat openings, chat, "Due tomorrow"), inbox and settings at `/settings/notifications`. Calendar feed shown as Settings rows (#289).
- `scripts/push-smoke.ts`: an on-demand real push through Mozilla's service (#282). iPhone and Android checks stay manual.

### Home, front door and frame
- `/` is the front door: "Free planning tools for UMD students", one step per product with a live sample, then "Good to know" (#276, #283, #285, #299). Returning people skip it.
- Home leads the product menu (#274); Home's setup callouts are quieter and come last on phones (#279); Settings has one rule per section and one button size (#277, #285). Toasts sit above the page footer (#335).

### Data and catalog accuracy
- Catalog crawl every 2 hours (#319); seats every 5 minutes; history every 6 hours; PlanetTerp nightly; routes weekly through GitHub Actions in the `production` environment (#309).
- Audit fixes: Summer GEOL publishes despite a stray course id (#311); department notes stay out of the approved prerequisite (#313); plain-text grading methods (#316); prerequisite lists split at commas first (#331).
- A department Testudo won't give us carries `catalogAsOf` / `seatsAsOf` in the manifest (#322), and the app says so (#328).
- `scripts/drift-check.ts` compares a rotating sample of Testudo with terpsicle.com field by field using a reader of its own; `docs/ACCURACY.md` maps every source and its worst-case lag (#317).

### Security
- CSP enforced (#333), with hashed inline scripts and a per-response nonce; HSTS; a rate limit on every API route; per-account keys in R2.

### MCP server
- `https://terpsicle.com/mcp`: public, read-only, eleven `umd_*` tools, 600 calls a minute per address (#270); v1.1 adds `fits_with`, `days_off`, share links and Eastern seat times (#271). Not yet in the MCP Registry (owner action: DNS verification).

### Admin and moderation
- `/admin` is the owner's only: the reviews queue (idle while Reviews is off), decision log, health, feedback inbox, "Paste a chat link". Reviews keep the 70B policy model. `docs/MODERATION.md`.

### Testing and CI
- One gate, "Check, build, e2e": typecheck, lint, Vitest projects and `@critical`/`@phone` browser journeys; PR previews with live smoke; production deploys only after main passes. `docs/TESTING.md`.
- Fixed flakes: seat watches' late forwarded calls (#312); Generate's Escape caught by a tooltip, and the PlanetTerp-only rating now in the gate (#330).

### Design and cohesion
- The cohesion plan (`docs/COHESION.md`): phases 0–4 are done (one frame, one kit, every product moved onto it). Phase 5's first-visit rounds ran on every product in #272–#332; its box stays unticked until a full round turns up nothing.
- The hybrid direction (Rhea's shape, Flexoki color, phone first) was approved 2026-12-05: plan and phone-parity checklist (#324), then tokens (#329: rounded corners, soft shadows, Geist, rem type, a hue per product, soft course tints, the `hit` utility) and the kit (#338: Rhea's shapes, buttons in the product's hue, pill chips, 44px phone hit areas).

## In flight

- The hybrid, `docs/design/hybrid.md` §6: the kit is on Rhea's shapes with hit areas (#338); next the frame (five-tab phone bar, pushed pages, Rhea sidebar from `md`), then Home, Schedule, Plan, Todo and Chat on phones, each ticking `docs/design/phone-parity.md`.

## Known issues

- Phone parity gaps the hybrid is meant to fix (`phone-parity.md`): Todo's item details and "What you can type" by touch, a lasting Undo, Feedback with sign-in off, hover-only words.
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
  - /reviews leaves for planetterp.com.
  - A hint sits over the day header's rule.
  - "No classes before" wording.
- For later PRs, from review round 13:
  - Chat's headers are 2px off each other (55 vs 57px).
  - A course description's colour changes as it expands, rgb(87,86,83) to rgb(16,15,15).
  - Clicking a block opens a 288px toolbar holding ~110px of icons, and the block shows no selected state.
  - At 390px the week's 50px band holds only the view toggle.
  - Plan's samples.
  - Winter and summer in the term menu.
  - A hint sits over the day header's rule.
  - /reviews leaves for planetterp.com.
  - At 1920px the calendar's words are ~11px in 290px-wide blocks.
  - One screenshot showed the whole app in the fallback font 3s after load, not reproduced in four reloads: Geist is `font-display: optional` and preloaded on every route with a matching URL, type and crossorigin, so a cold first visit whose font misses the ~100ms block window keeps Arial (metric-matched) for that page's life; worth a look at the font's cache headers and whether the preload starts early enough. (2026-12-18: `fallback`, which would swap Geist in, was tried and moves words: the bar's marks by 2px, and Privacy's end on a phone by 91px. `optional` stays; `src/styles/fonts.css` has the numbers.)

## Owner actions open

- Store production's Cloudflare token on the GitHub `production` environment (#309); until then its jobs fall back to the repository token.
- MCP Registry listing (DNS verification); Google brand verification and the `/terms` URL in Google Auth Platform; the friendly email to PlanetTerp.

## History

| When | What |
|---|---|
| Sep 2026 | M0–M8: the scheduler, real data, Generate, live seats, seat alerts, launch QA and the UX redesign. |
| Sep–Oct 2026 | v2: `/schedule`, sign-in, sync, PWA, push, seat watches, Reviews, Chat, admin, the Ink brand. v3: Plan and Todo. Cohesion phases 0–4 and TanStack Query everywhere. |
| Oct 2026 | Per-account encryption (#249, #257), Your data (#264), privacy and terms (#266), Reviews link out to PlanetTerp (#258–#263). |
| Nov 2026 | The public MCP server (#270, #271). |
| Dec 2026 | First-visit polish rounds on every product, privacy review phases 1–2, the Testudo accuracy audit, noindex, CSP enforced, the hybrid's plan, tokens and kit (#272–#338). |
