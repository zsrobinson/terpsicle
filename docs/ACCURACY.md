# Data accuracy

Terpsicle should show exactly what UMD's Schedule of Classes (Testudo) shows, so students can trust it (the owner, 2026-12-05). This page says where every piece of course data comes from, how far behind Testudo each can be, how we checked, and how the drift check keeps checking. Layout and schemas are in `DATA.md`; job budgets in `BUILD.md` §2.

## 1. Where the data comes from, and how stale it can get

Times are worst cases from Testudo changing something to a student's open tab showing it, with everything working. Failure modes follow each row.

| Data | Source | Path to the student | Worst-case lag |
|---|---|---|---|
| Terms (which exist, active or archived) | Testudo's term dropdown (`/soc/`) | catalog job → `catalog/terms.json` → client (`termsQuery`) | one catalog interval (2 h since #319, 6 h before) + ~2 min crawl + 60 s edge cache |
| Courses: which exist, title, credits, gen-eds, prerequisite, corequisite, restriction, description, notes, grading, permission, "contact department" | Testudo department pages (`/soc/{term}/{DEPT}`) | catalog job → `catalog/{term}/dept/{DEPT}.{hash}.json` + manifest → client poll | one catalog interval (2 h) + crawl + 60 s edge + 60 s poll |
| Sections (added, cancelled), instructors, meetings (days, times, building, room, kind), delivery, non-standard dates, section notes and restrictions | Testudo's sections endpoint (`/soc/{term}/sections?courseIds=…`) | seats job (every 5 min, when Testudo's stamp moved, else hourly) → rewritten department chunk + `changes` → client poll | about 10 min after Testudo's hourly update (observed); 65 min if Testudo changes a section between updates without moving its stamp (not observed) |
| Open seats, total, waitlist, holdfile | the sections endpoint | seats job → `seats.{hash}.json` + manifest `seats.asOf` → client poll | about 10 min after Testudo's own "Open Seats as of" time; terms without a stamp (summer) refresh hourly, so up to 65 min |
| Who taught what in past terms | our own copies of the catalog (history job, every 6 h at 41 minutes past), PlanetTerp grades and umd.io (one-off backfills) | `history/`, `offered/` | 6 h 41 min after the crawl that read it; a department whose section count drops by a quarter is held back for two days, or until someone checks once its term is archived (`DATA.md` §3.5) |
| Course index (Plan, every term) | the catalog chunks | catalog job → `courses/` → client (checked once per page, then every 2 h) | catalog interval + 2 h for an open Plan tab |
| Ratings, grades, PlanetTerp instructor names | PlanetTerp API | PlanetTerp job, daily 05:17 UTC → `planetterp/` | 1 day; grades stop at PlanetTerp's latest term |
| Terpsicle reviews' numbers | D1 | reviews-publish job, hourly → `reviews/` | 1 h |
| Academic calendar, buildings | provost.umd.edu, UMD maps | weekly job | 1 week |
| Public Reviews pages (HTML) | the files above | Workers Cache: 10 min fresh, then stale-while-revalidate up to a day | up to a day for a page nobody opened since |

Caches between R2 and the student:

- **Worker Cache API** (`dataCachePolicy`, `src/core/schema/keys.ts`): `terms.json` and catalog manifests 60 s at the edge, browsers revalidate every time (`no-cache` + ETag). Hashed files are cached for a year, which is safe: a changed file gets a new name.
- **Client** (TanStack Query, `DATA.md` §5.1, §5.5): a saved copy shows at once from IndexedDB (`terpsicle-query`), then the manifest is checked. An active term's manifest is polled every 60 s while the page is visible, by one tab per browser. A hidden tab doesn't poll; it checks again when shown if its copy is over a minute old. Offline, the saved copy stays and the top bar says "Offline · showing saved data".
- **Service worker**: never caches `/data`, so it adds no lag.
- **MCP server** (`/mcp`, `src/server/mcp/data.ts`): reads R2 directly; terms and manifests fresh each request, hashed files kept per isolate (they never change). Same data, no extra lag.

Failure modes, each silent before 2026-12-05:

- **A department that fails the catalog crawl keeps its previous chunk** (or, if it never published, isn't there at all). Summer 2027's GEOL failed every crawl from 2026-12-01 to 2026-12-05 over a stray course id and was missing (#311).
- **A department that fails in the seats job keeps its previous counts and section details**, while the term's "Seats as of" time moves on.
- **A department whose sections or courses suddenly vanish is held back** for up to 12 hours (`DATA.md` §2.4), since Testudo sometimes answers with an empty page. If they really were cancelled, they show until then.
- **The stamp skip**: the seats job refreshes a term only when Testudo's stamp moved (or an hour passed). Testudo's sections showed new counts one to four minutes before its stamp moved, and the job reads after the stamp moves, so nothing was missed; but a section change Testudo publishes between its hourly updates would wait up to an hour.
- **New or removed courses and course-level text** change only on the catalog crawl. A course Testudo drops keeps its row, with no sections, until then.
- **A term added or dropped** shows after the next crawl; a dropped term is archived and its seats freeze.
- **A tab holding an old manifest** (hidden, offline, or failing to reach the server) shows what it saved, with no time on it except seats'.

## 2. The audit (2026-12-05)

An extractor written for the audit (`scripts/lib/drift/testudo.ts`: happy-dom's HTML5 parser and CSS selectors, sharing nothing with `src/ingest/soc`'s streaming htmlparser2 state machine) read Testudo; the comparison (`scripts/lib/drift/compare.ts`) turned both sides into the same plain words and compared them field by field.

- **Sample:** every department of every active term: Summer 2027, Spring 2027, Winter 2027 and Fall 2026. 633 department pages, 10,998 courses, 17,587 sections, 1,271 Testudo requests at two at a time with a pause after each.
- **Fields:** course listed, title, credits, gen-eds, prerequisite, corequisite, restriction, contact department, grading, permission, description; section listed, instructors, each meeting's days, start, end, building, room and kind, delivery, non-standard dates, notes, open and total seats, waitlist, holdfile.
- **Grading, permission and description** were added after the crawl and compared from its saved pages.
- **Also:** the published files on terpsicle.com, the public MCP's `umd_get_sections`, and the words the app renders (`src/core/seats`, `src/features/course-details/words.ts`).

What it found:

| Cause | Count | Examples | Fix |
|---|---|---|---|
| Parser: a stray course id failed the whole department | 1 department, 8 courses (Summer 2027 GEOL) | `GEOL110` + backtick in Testudo's list; the sections request answered 400 | #311 |
| Normalization: a department's free-text note appended to the approved prerequisite or restriction | 86 courses across the four terms | ENGL388V "… Repeatable to 12 credits. permission of department. Repeatable to 12 credits. Contact …"; JOUR472 "JOUR320 or JOUR360. JOUR320 or JOUR360." | #313 |
| Parser: a grading method printed without `<abbr>` | 4 courses | TLPL305A "NGI" shown as nothing | #316 |
| Cadence: new, dropped and reworded courses waited up to 6 h for the catalog crawl | 11 departments changed course text in one 6-hour window (production logs) | | #319 (every 2 h) |
| Timing only | 28 sections (seats, waitlist) | MATH241-0141 6/25 vs 4/25 at 19:33 UTC; terpsicle.com's 19:35 refresh agreed | none needed |

Instructors, meetings, rooms, delivery, dates, section notes, titles, credits and gen-eds matched for every one of the 17,587 sections.

## 3. The drift check

`scripts/drift-check.ts` repeats the audit on a small rotating sample, for monitoring. It reads only public pages, writes nothing anywhere but its metrics file, and is safe to run from anywhere.

```sh
pnpm tsx scripts/drift-check.ts --metrics /path/to/terpsicle.prom --interval-minutes 15
```

| Flag | Default | Meaning |
|---|---|---|
| `--metrics <file>` | required | Prometheus text file, written whole (to `<file>.tmp`, then renamed) |
| `--interval-minutes <n>` | 15 | How often you run it. Each run takes `ceil(departments / runs per day)` departments per term, after the previous slot's, so a day of runs covers every department |
| `--term <id>` | every term Testudo lists | Only this term; repeatable |
| `--dept <code>` | the rotating sample | Only this department; repeatable |
| `--recheck-minutes <n>` | 8, and never more than the interval less 2 | How long to wait for terpsicle.com's next seats refresh before re-checking a section difference. Kept under the interval so a timer never starts a run on top of one that's waiting |
| `--origin <url>` | `https://terpsicle.com` | The site to check (a preview, say) |
| `--delay-ms <n>` | 500 | Pause after each Testudo request |
| `--concurrency <n>` | 2 | Testudo requests at once (1 or 2) |

**Contract.**

- stdout: one JSON line per mismatch, `{term, dept, course, section, field, terpsicle, testudo, seenAt, testudoStamp, catalogCrawledAt, seatsFetchedAt}`. Only public catalog data; nothing about any person.
- stderr: a one-line summary, a line when a re-check starts waiting, and any department that couldn't be read.
- Exit 0 when the comparison ran, mismatches or not; 1 when it couldn't (Testudo's or terpsicle.com's term list unreadable, or no department readable from both sides), with `terpsicle_drift_up 0` written and the last success kept; 2 for bad flags.
- **Timing rule:** a section-level difference (seats, waitlist, holdfile, instructors, meetings, delivery, dates, notes, a section listed on one side only) waits for terpsicle.com's next seats refresh (at most `--recheck-minutes`), then both sides are read again. Gone then: counted in `terpsicle_drift_timing_differences`, not a mismatch. Still there: a mismatch. Course-level fields change only on the catalog crawl, so they're reported at once, with `catalogCrawledAt` beside them.
- **Cost:** at 15-minute runs, about 25 Testudo requests and 20 seconds a run (about 10 departments over four terms); add up to `--recheck-minutes` (8) and a few requests when a re-check waits. That happens when terpsicle.com hasn't caught up yet: just after Testudo's hourly update, or, for a term without a seats stamp (summer), until its hourly refresh. Give the timer that much room (a 15-minute timer with a 13-minute timeout fits). About 2,400 Testudo requests a day, a tenth of what Terpsicle's own jobs make (each catalog crawl is about 1,300, and the seats job about 800 an hour).

**Metrics** (all gauges, from the last run):

| Metric | Labels | Meaning |
|---|---|---|
| `terpsicle_drift_up` | | 1 when the last run compared the two, 0 when it couldn't |
| `terpsicle_drift_last_success_timestamp_seconds` | | Unix time of the last run that completed; kept across failed runs |
| `terpsicle_drift_duration_seconds` | | How long the last run took |
| `terpsicle_drift_requests` | `source` (`testudo`, `terpsicle`) | Requests the last run made |
| `terpsicle_drift_mismatches` | `term`, `field` | Mismatches after the timing re-check. `field` is `term`, `department`, `course`, `title`, `credits`, `gen_eds`, `prerequisite`, `corequisite`, `restriction`, `contact_department`, `grading`, `permission`, `description`, `section`, `instructors`, `delivery`, `meetings`, `dates`, `notes`, `seats`, `waitlist` or `holdfile`. Every field is written, 0 included |
| `terpsicle_drift_timing_differences` | `term`, `field` | Differences terpsicle.com's next refresh resolved |
| `terpsicle_drift_checked_departments`, `_courses`, `_sections` | `term` | What the last run compared |
| `terpsicle_drift_errors` | `term` | Departments the last run couldn't read |
| `terpsicle_catalog_age_seconds` | `term` | Seconds since terpsicle.com's catalog crawl of the term |
| `terpsicle_seats_age_seconds` | `term` | Seconds since terpsicle.com last refreshed the term's seats |
| `terpsicle_seats_lag_seconds` | `term` | How far terpsicle.com's seat time is behind Testudo's own "Open Seats as of" (0 when level) |

Suggested alerts: `terpsicle_drift_up == 0` or a last success over an hour old; any `terpsicle_drift_mismatches > 0` for two runs in a row; `terpsicle_seats_lag_seconds > 1200`; `terpsicle_seats_age_seconds > 7200`; `terpsicle_catalog_age_seconds` over twice the crawl interval.

The comparison's own tests (`scripts/lib/drift/*.test.ts`) run both parsers over every saved Testudo page in `src/ingest/__fixtures__/soc` and expect them to agree, then change the published side one field at a time and expect each change to show.
