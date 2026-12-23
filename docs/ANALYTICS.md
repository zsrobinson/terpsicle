# Analytics

Terpsicle uses [PostHog](https://posthog.com) to learn which parts of the app people actually use, so we can make those excellent and cut the rest (`DESIGN.md` §5). Analytics use a daily visitor ID and never link visits to an account.

## What's tracked

Every browser event gets the same in-memory snapshot when PostHog starts (`AnalyticsContext` in `src/core/analytics/automatic.ts`). A change later in the tab doesn't rewrite that snapshot.

| Property | Value |
|---|---|
| `app_version` | Build's short commit SHA (`__APP_VERSION__`, or `dev` without Git). |
| `$geoip_disable` | Always `true` on browser and Worker events (`AnalyticsPrivacy`). |
| `viewport` | `phone` below 768px, `tablet` from 768px to 1023px, `desktop` from 1024px. Exact screen and window dimensions are excluded. |
| `theme` | Resolved `light` or `dark` at startup. |
| `signed_in` | Boolean from the account flag on the page. Before the account check finishes this can come from the page request or the browser's last answer. |
| `installed` | Boolean. Open as an installed app, including standalone on iOS. |

PostHog supplies these events (`AutomaticEvents` in the same file). The route is the scrubbed `$pathname` or the path in `$current_url`.

| Event | Properties to read | Why |
|---|---|---|
| `$pageview` | Route, including in-app path changes | Entrances and movement between products. Includes `/` and reading pages like `/privacy`. |
| `$pageleave` | `$prev_pageview_pathname`, `$prev_pageview_duration` in seconds | Time on the last page when the browser reports an exit. In-app moves put these on the next `$pageview`. |
| `$web_vitals` | `$web_vitals_LCP_value`, `$web_vitals_INP_value` (ms), `$web_vitals_CLS_value` (unitless), `$current_url` | Loading, response to input and layout shifts. Metrics can arrive separately. No element attribution. |
| `$exception` | `$exception_level` (error), `$exception_list` with `type`, optional `value` and `stacktrace.frames` (`platform` web:javascript, bundle `filename`, `lineno`, `colno`) | Uncaught errors and unhandled rejections per release. No console capture. |
| `$autocapture` | `$event_type`, `$elements_chain`, optional `$elements` and `$prev_pageview_pathname` | Clicks and submissions on interactive elements. |
| `$rageclick` / `$dead_click` | Same element fields | Where people click repeatedly or get no apparent response. |

Autocapture, rage clicks and dead clicks skip private elements, feedback controls and the routes in `NO_AUTOCAPTURE_ROUTES` (`src/core/analytics/routes.ts`), including Home at `/home`, Chat, Plan, Todo, Settings, Admin, your reviews and sign-in. Named events still count there. Input values, copied text, campaign parameters and search keywords stay out.

- **Named events** from `track()` in `src/lib/analytics.ts`. Every event and its properties is declared in the `AnalyticsEvents` interface there:

  | Event | Properties | Why |
  |---|---|---|
  | `app_loaded` | `dataSource` | Visits that reach a working app, and whether they're on live data. |
  | `plan_created` | `source`: `empty` · `copy` · `generate` · `shared` | Do people keep several plans, and which way of starting one do they use? Weighs the two first-visit paths against each other. |
  | `plan_deleted` | | Do people prune plans, or only add them? |
  | `plan_renamed` | `via`: `menu` · `double-click` | Whether double-click rename is discovered, or only the ▾ menu. |
  | `plan_made_main` | `via`: `menu` · `panel` | Whether people pick a main plan, and from the tab's ▾ menu or the Courses panel's draft line. |
  | `tab_opened` | `tab`, `via`: `click` · `shortcut` | Which sidebar tabs get used, and whether anyone uses the `1`–`5` / `/` shortcuts. |
  | `sidebar_collapsed` | | Whether people want more calendar room (clicking the open rail tab). |
  | `term_switched` | `status`: `active` · `archived` | How often people leave the default term, and whether past terms are worth keeping. |
  | `theme_changed` | `preference`: `system` · `light` · `dark` (formerly `theme`) | Whether the toggle is found and used, or the system theme is enough. |
  | `undo_used` | `via`: `shortcut` · `toast` · `menu` · `place` (an Undo left where the change was) | Whether undo is doing the job confirmation dialogs would have. |
  | `shared_link_opened` | `outcome`: `ok` · `invalid` · `newer-version` | How many shared links arrive, and how many are broken. |
  | `shared_plan_saved` | `droppedSections` | How often a shared plan becomes the viewer's own, and how often sections have gone missing since it was shared. |
  | `section_switched` | `via`: `ghost` · `list` · `keyboard` | Whether people pick sections on the calendar (ghosts), in course details, or with ↑/↓/↵: the case for "see every option". |
  | `block_created` | `via`: `drag` · `form` | Whether drag-to-block is discovered, or blocks only come from the form, which Courses opens. |
  | `course_color_changed` | | Whether anyone recolors courses (a "just for fun" feature worth keeping only if used). |
  | `first_visit_path_chosen` | `path`: `build` · `generate` | Which of the two first-visit paths people take (SPEC §3.2; DESIGN §4b calls them "equally valid"): Search, filled, or Generate, outlined beside it. With courses from the four-year plan to add, Search is the outline and adding them isn't counted here. |
  | `course_removed` | `via`: `menu` · `details` | How much people prune, and whether the Courses row menu is found. |
  | `course_saved_for_later` | `via`: `menu` · `details` | Whether bookmarking a course ("Bookmark", "Bookmark instead"; "Saved for later" until 2026-09-26, same event) earns its place. |
  | `problem_opened` | `kind` | Which problems people look into. |
  | `problem_fix_applied` | `kind` (`switch` · `accept-change`), `problem` | Whether one-click fixes get used, and for which problems. |
  | `export_codes_copied` | `count` | How many plans reach registration. |
  | `share_link_copied` | `product`: `schedule` · `plan` | Whether sharing is used, and whether advisors' four-year links are the reason (the owner's). |
  | `share_link_shared` | `product`: `schedule` · `plan` | The same, when a phone's share sheet sent the link instead of a copy. |
  | `share_picture_made` | `via`: `clipboard` · `share-sheet` · `download` | Whether a picture of the week is how people share a schedule (group chats, stories), and where it goes. Never the plan or its courses. |
  | `ics_downloaded` | `events` | Whether calendar export is worth keeping. |
  | `registration_item_checked` | | Whether the Register tab's checklist is used on registration day (a section marked Registered). |
  | `registration_code_copied` | | Whether copying one code at a time, for Testudo's two fields, is found. Never the code. |
  | `four_year_shared_opened` | `outcome`: `ok` · `invalid` · `newer-version` | How many four-year links arrive (from advisors' inboxes), and how many are broken. |
  | `four_year_shared_saved` | | How often a shared four-year plan becomes the reader's own. |
  | `seat_watch_started` / `seat_watch_stopped` | `signedInFirst` (on start: the watch was asked for signed out and began after sign-in) | Seat-watch demand from the app's side, and how many people sign in for it (the server counts watches and sends). Never who or which section. |
  | `deep_link_opened` | `outcome`: `ok` · `unknown-term` | How often seat-alert emails bring people back, and whether their terms still exist. |
  | `catalog_loaded` | `termId`, `fromCache`, `deptsFetched`, `ms` (until every department is in) | Whether the IndexedDB cache and manifest diffing keep repeat visits fast (BUILD §5), and how long a first visit waits for the whole catalog. |
  | `catalog_load_failed` | `termId` (null when the terms list failed), `reason`: `missing` · `network` · `invalid` · `timeout` · `newer-data` | Visits that saw the "couldn't load" state instead of a calendar, and which failure caused it. |
  | `generate_run` | `courses` (listed by code), `wildcards` (each wildcard item's kind, `pattern` or `gen-ed`), `mustHaves` (names of the filters on), `rankBy`, `preferences` (the one factor Prefer ranks by), `results`, `durationMs`, `truncated`, `relaxed`, `live` (a filter or Prefer changed after a run) | How big Generate requests get, whether people use wildcards, which filters and preferences people set, how often nothing fits, whether live re-ranking gets used, and whether runs stay fast on real devices. |
  | `generate_result_previewed` | `rank` | Whether people look past the first few results (is the ranking right?). |
  | `generate_plans_saved` | `count` (always 1 since results are added one at a time) | Whether Generate produces plans people keep. |
  | `generate_preference_changed` | `factor` (what Prefer was set to) | Which preferences people rank by. |
  | `generate_filter_changed` | `filter` (a must-have's name), `on` | Which filters people reach for, and whether the ones behind More filters get used. |
  | `generate_relaxation_applied` | `constraint` | Which suggested relaxations people take when nothing fits. |
  | `travel_settings_changed` | `setting`: `pace` · `accessible` · `extraMinutes`, and its new `value` | Which travel settings people change, and whether Accessible routes gets used. |
  | `travel_how_opened` | | Whether people want to see how estimates are made ("How?"). |
  | `keys_shown` | `via`: `hold` (⌘ or Ctrl held for the key badges) · `list` (`?` for every shortcut) | Whether anyone finds the keyboard layer beyond tooltips, and which way in: the case for keeping the badges. Never which keys were pressed. |
  | `connection_opened` | `verdict` | How often people look into a connection, and which kinds (tight, not enough time, fine). Counted once its verdict is known, from any way in: a pill, Problems' Walks, a problem. |
  | `route_map_shown` | `mode`, `hasGeometry` | How often a connection has a route to draw, per mode: missing geometry hides the map. |
  | `install_prompt_shown` | `trigger`: `first-sign-in` · `chat-joined` · `alert-on` · `menu`; `platform`: `ios` · `chromium` | How often the install prompt opens, and at which key moment (or from the "Install app" item). |
  | `install_prompt_result` | `trigger`, `platform`, `outcome`: `installed` · `dismissed` | Whether the prompt earns its place or annoys: mostly `dismissed` means it's asked at the wrong moments. |
  | `pwa_installed` | | Installs from any way in, the browser's own menu included (`appinstalled`). |

  | `search_performed` | `queryLength`, `results`, `filtered` | Whether search finds things (how often zero results), and how long queries are. Debounced; the text itself is never sent. |
  | `search_filter_changed` | `filter`, `via`: `chip` · `typed` | Which filter chips earn their place on the line, and whether people type them as filter tokens ("DSNS ") or pick them. |
  | `search_sorted` | `sort`: `relevance` · `code` · `rating` · `seats` | Which orders people want beyond best match. |
  | `search_result_opened` | `position` | Whether ranking works: most opens should be in the first few results. |
  | `course_details_tab` | `tab` | What people open on the course details page (one page, no tabs, since the UX review; the name stays for continuity): `instructors` for a group's Reviews, `grades` for "Grades ↓", `sections` for "3 sections ↓" in the facts, `about` for "More about this course". |
  | `course_added` | `via`: `details` · `ghost` | Where courses get into plans: course details' list, or a ghost on the calendar. |

  | `signin_started` | `from`: `topbar` · `settings` · `signin-page` · `undo` · `reviews` · `chat` · `todo` · `seat-watch` | Where people decide to sign in (the front door's pull), and how often Undo after deleting an account is used. `reviews`: from writing or reporting a review. `chat`: from signed-out `/chat`. `todo`: from signed-out `/todo` or `/todo/connect`. Home's Set up row opens `/signin`, so it counts as `signin-page`. |
  | `signin_completed` | `firstOnDevice` | Sign-ins that finished, and how many are a device's first (the future first-sign-in merge and install prompt). Sent after `?signed-in=1`. |
  | `signin_failed` | `reason` (a `SignInError` code) | Why sign-ins fail: personal accounts, other domains, cancels, Google errors. Sent from `/signin`. |
  | `push_enabled` | none | People turning on notifications on a device, from Settings. |
  | `push_disabled` | none | People turning them off there ("Turn off here"). |
  | `notifications_opened` | none | Whether people find the bell and open Notifications (V2.md §6.7). |
  | `notification_opened` | `type` (`seat-open`, `chat-mention`, `chat-reply`, `todo-due`, `admin-urgent`) | Which kinds of notification people open from the bell. Never its words, course or who it's about; the list is `data-private`. |
  | `push_ask_shown` | `moment`: `chat-post` · `todo-connected` · `seat-watch` · `home-screen`; `kind`: `card` · `iphone-setup` · `home-screen` | How often each moment asks to turn notifications on (V2.md §6.7, "Asking"), and how: our card, the iPhone's three steps to the Home Screen, or the Home Screen app's own step. |
  | `push_ask_result` | `moment`, `kind`, `outcome`: `on` · `dismissed` · `blocked` · `failed` | Whether asking at the moment works: `on` should be common; mostly `dismissed` means the moment or the words are wrong. `blocked` is the browser's prompt answered Block. |
  | `calendar_feed_created` | none | People making their calendar feed link, from Settings (V2.md §6.7). Never the link. |
  | `calendar_feed_reset` | none | People making a new link, which stops the old one. Never either link. |
  | `signed_out` | `removedLocal` | How often people sign out, and whether the shared-computer option ("Sign out and remove plans from this device") gets used. |
  | `sync_first_sign_in` | `uploaded`, `renamed`, `copies` (counts) | What a device's first sign-in does with the plans and four-year plans already on it: how many go up to the account, how many clash with a name there, and how many the account holds differently. Never plan names, courses or grades. |
  | `account_deletion_requested` | | How often people delete their account. |
  | `data_downloaded` | `from`: `account` · `browser` | How often people download their data file from Settings, signed in or not (DATA.md §5.6). Never what's in it. |
  | `data_file_added` | `plans`, `fourYear`, `tasks` (counts) | People adding a data file back, and how much it brought in. Never names, courses, titles or grades. |
  | `data_file_undone` | none | How often adding a file is undone right away: often means the preview didn't say enough. |
  | `reviews_page_viewed` | `page`: `home` · `instructor` · `course` | Which Reviews pages people read. Never which instructor or course. |
  | `review_form_opened` | | How often people start a review. |
  | `review_submitted` | `outcome`: `published` · `held` · `rejected` | How many new reviews post on their own, and how many wait for a person (V2.md §9.2's under-5% target). Never the review, instructor or course. |
  | `report_created` | `surface`, `reason` | How often readers report, and why. Never what they reported. |
  | `todo_connect_result` | `outcome` (`connected`, `invalid-link`, `unreachable`, `not-a-calendar`), and with `unreachable` and `not-a-calendar` a `reason`: a fixed code, `timeout`, `network`, `bad-redirect`, `too-large`, `http-<status>` (`http-404`) or `not-recognized` (ELMS answered, but not with a calendar) | Where connecting ELMS fails, and why, so a failure can be traced without asking the student. The reason is a code from that list and nothing else: never the link, a message or the body. Calls to our own server that fail (signed out, offline) aren't sent. |
  | `todo_disconnected` | | Churn: sent once Disconnect's Undo is gone. |
  | `todo_item_checked` | `done`, `via` (`week`, `list`, `home`) | Whether checking things off is the habit, and where (`week`: a card on a desktop's week; `list`: a phone's day-by-day rows; `home`: Home's "This week" and "Coming up"). |
  | `todo_file_imported` | `items`, `skipped` (counts) | Whether calendar files (a dropped `.ics`) are used. |
  | `todo_task_added` | `date`, `time`, `course` (booleans: whether the task got one), `typed` (boolean: the composer recognized a date, time or course in the words) | Whether "Add a task…" earns its place, whether people date their tasks, and whether they type the date rather than pick it. Never the task's words, date or course. |

  Todo's events never carry an item's or a task's title, course, date or link, nor anything from the feed. `/todo` is on the no-autocapture list, and titles and course names are `data-private`.

  | `four_year_created` | `source`: `empty` · `copy` · `import` · `template` | Which way into Plan people take. `import` counts the first visit's "Import your transcript", whether or not anything is imported; `transcript_imported` counts imports. `template` counts the first visit's "Start from a sample" and the Samples tab's "Start a new plan from it"; `template_applied` counts sample plans added. `empty` counts a new plan started from the plan menu. |
  | `four_year_course_added` | `via`: `search` · `column` · `wildcard-resolve` · `schedule` | Whether search or a semester's "+ Add a course" is found, and how often placeholders become courses. `schedule` counts a press of "Add them" on a semester's line about its schedule, however many it adds. |
  | `four_year_course_moved` | `via`: `drag` · `menu` | Whether drag is discovered, or people use "Move to…". |
  | `four_year_wildcard_added` / `four_year_wildcard_resolved` | `kind`: `pattern` · `gen-ed` | Whether placeholders earn their place. |
  | `four_year_problem_opened` / `four_year_problem_fix_applied` | `kind` (a `FourYearProblemKind`) | Whether prerequisite and credit problems help. |
  | `four_year_details_saved` | `genEds`: how many GenEds it was given; `countsAs`: whether it counts as a UMD course; `of`: `course` (a code Testudo doesn't list) or `credit` (AP, exam or transfer credit with no UMD course) | How often people describe a course Testudo can't match, and whether "Counts as" is used. Never the code, title, the course it counts as, or which GenEds. |
  | `four_year_handoff` | `outcome`: `created-plan` · `opened-plan` · `generated` | Whether "View schedule" leads somewhere: `created-plan` when the scheduler bookmarks the semester's courses in a new (or still empty) plan, `opened-plan` when it opens the term's main plan as it is; `generated` when Generate's "Generate from four-year plan" fills its list from the semester and runs. Never which courses. |
  | `home_link_clicked` | `to` (a product id) | Which of Home's parts people follow into their product (V3 §1.5). Never the course, room or item behind the link. `/home` is on the no-autocapture list. |
  | `home_callout_followed` / `home_callout_dismissed` | `callout`: `todo` · `chat` · `next-term` · `plan` · `sign-in` | Whether Home's setup callouts bring people to a product they hadn't set up, and which ones people close (V3 §1.5). Nothing else. |
  | `cross_link_clicked` | `from`, `to` (product ids: `schedule`, `reviews`, `chat`, `plan`, `todo`) | Which "View …" links between products get followed (V3 §1.2): Plan → Schedule, Todo and Reviews; Schedule → Plan; Todo → Chat and Schedule; Reviews → Schedule. Never the course, term or item behind the link. |
  | `transcript_parsed` | `recognized`, and counts: `lines` read, `choices` waiting on an "or", `skipped` lines | How often pastes read, and how much fixing they need. Sent once a paste settles, never with its text. |
  | `transcript_imported` | `lines` (entries imported) | How many pastes become plans. |
  | `template_applied` | `template` (the sample plan's id, like `cmsc-2026`, or `empty` for Empty semesters) | Which sample plans are worth curating next. Never what's in the plan. |

  Plan's events never carry a course code, grade, GPA or a course's credits, nor anything from a pasted transcript beyond the counts above. `/plan` is on the no-autocapture list, and grades are `data-private`.

  | `feedback_opened` | `product` | Whether people find "Send feedback", and from where. |
  | `feedback_sent` | `kind` (`bug` · `idea`), `product`, `hasScreenshot`, `withContext`, `reply` | Whether people keep the screenshot and "Include what I was doing" on, and how often they want a reply. Never the words, the page or the person (docs/FEEDBACK.md). |
  | `feedback_undone` | | How often Undo takes feedback back. |
  | `coffee_opened` | | Whether people open the coffee button's popover beside Feedback. |
  | `coffee_link_clicked` | `via` (`popover` · `menu`, the phone account menu's item) | How often it leads out to Buy Me a Coffee. Never who, or whether they bought one. |

  Feedback's events never carry what someone wrote, their page or who they are: `[data-feedback-ui]` (the sheet, the admin's pins and their notes) is on autocapture's ignore list too.

  Hovering and previewing sections isn't tracked: it fires on every pointer move over the calendar, and `section_switched` already says whether ghosts lead somewhere. The same goes for hovering grade bar segments.

- **No session recordings.** The owner decided against them (2026-09-26): `posthog.init` sets `disable_session_recording: true` whatever the PostHog project says, nothing calls `startSessionRecording()` (a test in `src/lib/analytics.test.ts` checks every source file), and `before_send` drops any recording data (`$snapshot`) anyway. Keep replay off in the PostHog project too.
- **Server events** from cron jobs and the `/api` endpoints, via `captureServerEvent()` in `src/server/analytics.ts` (declared in `ServerEvents`). They use one fixed id (`terpsicle-worker`) and never describe a person:

  | Event | Properties | Why |
  |---|---|---|
  | `cron_job_finished` | `job`, `durationMs` (wall time), `counts` (what the run did: departments written, sections, changes, grade requests, …), `errorCount`, `firstError` | Jobs that run long, do nothing, or keep recovering from the same error. |
  | `cron_job_failed` | `job`, `durationMs`, `error`; when a source answered with data we won't publish (PlanetTerp's list came back empty or more than 10% short, DATA.md §4.1), also `firstError` (the specific reason) and `counts` (what this run saw against the last good run) | Runs that gave up (Cloudflare marks the cron failed too), and sources that are breaking while the last good data stays up. |
  | `alert_watched` | `termId`, `via` (`app`, `agent`) | New seat watches, and how many an agent started for someone. |
  | `alert_sent` | `termId`, `count` | Alert volume per seats run. |
  | `alert_unwatched` | `termId`, `via` (`app`, `agent`, `email`) | Whether alerts are wanted, and how often the email's one-click stop is used. |
  | `alert_watches_ended` | `terms`, `watches` | Watches the daily job ended with their term. |
  | `signin_result` | `outcome` (`signed-in`, a `SignInError` code, or `sub-conflict`), `hd` (the domain only, on success) | Server-side truth for sign-in success and failure, including failures the browser never reports, and the TERPmail versus UMD Gmail split. |
  | `sync_push` | `docs`, `fourYearDocs`, `conflicts` | Plan sync's load (and how much of it is Terpsicle Plan's four-year plans) and how often two devices change the same doc (a conflict makes a "(copy)" plan). Counts only. |
  | `todo_fetch_run` | `due`, `fetched`, `notModified`, `unchanged`, `failed`, `broken`, `paused`, `durationMs` | Terpsicle Todo's feed cadence and failure rates. Counts only: never a feed, link, person or item. |
  | `feedback_received` | `kind` (`bug` · `idea`), `product`, `hasScreenshot`, `withContext`, `reply` | How much feedback arrives and whether people keep the screenshot and activity log on (docs/FEEDBACK.md). Never its words, its page or who sent it. |

  Seat-alert events never carry an address, token or IP, not even hashed: a count per term is all we need. Identity events carry no user id, directory ID, name, email or `sub`: the domain is the most specific thing they say.

## Privacy

- **No account link.** We never call `identify()`, so no person profiles exist (`person_profiles: "identified_only"`). v2 adds accounts, and this doesn't change: signing in never identifies anyone to PostHog, and events never carry a user id, name, email, directory ID or user-written text (`docs/V2.md` §11).
- **No browser storage for analytics.** [Cookieless tracking](https://posthog.com/tutorials/cookieless-tracking) is always on. The SDK writes no cookies, localStorage or sessionStorage and never opens IndexedDB. On load we clear old `ph_*` entries from localStorage and sessionStorage.
- **A visitor ID for one day.** PostHog's managed proxy receives the request, including the IP address and raw browser string. PostHog hashes those with the hostname, project ID and a salt that changes daily, then strips the IP and raw string before storing the event. Every browser and Worker event sets `$geoip_disable: true`, so even country lookup is off. Two similar browsers behind one IP can count as one visitor. A change of network can count someone twice. No cross-day tracking, returning-visitor counts or retention figures.
- **Exceptions** pass through `scrubEvent` too. Keep only standard error types, a short list of fixed browser messages (at most 200 characters, dropped if they contain private page text), and line and column numbers in our own JS assets. No free-form messages, raw stacks, function names, source snippets or breadcrumbs.
- **Mark private text `data-private`**: names, emails, initials, and anything a person wrote or named themselves (a block's label). Click observers skip these controls. The exception filter also checks the text on them.
- **Click details are allow-listed** in `src/core/analytics/clicks.ts`. The SDK masks text. Before sending, rebuild both element formats with tag, sibling positions (`nth_child`, `nth_of_type`), selected classes, scrubbed local links (`attr__href`) and fixed values of `attr__role`, `attr__type`, `attr__data-slot`, `attr__data-variant` and `attr__data-testid`. No labels, text, values, dynamic test IDs or external links. A button’s slot and style alone cannot tell two actions apart.
- **URLs are scrubbed** before any event leaves the browser (`scrubEvent` in `src/core/analytics/scrub.ts`, PostHog's `before_send`). Every URL and path property (`$current_url`, `$pathname`, `$referrer`, the session-entry and initial ones, `$prev_pageview_pathname`, link hrefs in autocapture) keeps its path and only the search params `tab`, `view`, `term`, `semester`, `step`, `from` and `error`, with short plain values; hashes are dropped. A share link's `?plan=…` (a whole plan, block labels included, DATA.md §8) becomes `?plan=shared`. Chat paths, calendar feed tokens and drill-ins become their route pattern (`/chat/:course/:room`, `/cal/:token`, `/plan/course/:code`, `/schedule/course/:code`, `/schedule/block/:blockId`, `/schedule/connection/:connectionId`, `/schedule/result/:resultId`), so neither Chat's events nor the scheduler's name a course or section.
- **No page titles.** Every title property is dropped, on every event: a tab's title can carry the name you gave a schedule or a four-year plan, and PostHog reads it before the next page has written its own, so even a Reviews page view could name one. The path already says which page it was.
- **No long text in our events.** `before_send` drops any of our own events with a property over 200 characters: a backstop in case typed or pasted text ever gets into one.
- **Seat-alert emails never reach analytics.** They're stored in D1 for sending alerts and nothing else: never pass one to `track()`, an event property, or a `data-*` attribute autocapture could read, and mark the email field `data-private`.
- **Only production reports.** Analytics are off unless the page is on `terpsicle.com` with live data, so local dev, `pnpm dev:mock`, tests, e2e and PR previews send nothing. Server events need `POSTHOG_TOKEN`, which only the production Worker has.

## How it's wired

- **Client.** `initAnalytics()` in `src/lib/analytics.ts` imports `posthog-client.ts` once. Products can start it immediately. The root layout starts it on idle everywhere else, so very early exits may be missed. `track()` queues early events, including sign-in outcomes. The SDK and privacy rules stay out of the eager bundle.
- **SDK.** `posthog-options.ts` sets `cookieless_mode: "always"`, memory-only properties, `capture_pageview: "history_change"` and `ui_host: "https://us.posthog.com"`. We pin the SDK to 1.434.13 because the client uses its internal entry points and storage adapter. The client bundles its observers locally and disables the SDK's localStorage support probe. Those unbundled files call `fetch` as a method of a module object, which a browser refuses ("Illegal invocation"), so nothing was sent until the page closed. `patches/posthog-js@1.434.13.patch` makes it a plain call. On SDK upgrades run the real storage test in `src/lib/analytics.test.ts`, which also checks the first page view leaves by `fetch`, and drop the patch if the new version doesn't need it. Enable cookieless tracking in PostHog's project settings before rollout or PostHog drops these events.
- **Transport.** The browser sends directly to `https://rabbit.zsrobinson.com`, PostHog's managed proxy. CSP allows connections there, with scripts still served locally. The service worker skips cross-origin requests and all POSTs. Worker counts still go directly to the US API.
- **Old builds.** Keep `/ingest/*` in `src/server/posthog-proxy.ts` for installed apps and open tabs for one release cycle after the 2026-12-21 switch. It forwards once, stripping visitor IP headers and cookies. Remove the route and proxy together after that cycle.
- **Token:** the public project token is in `env/.env` (`VITE_POSTHOG_TOKEN`) for the client and in `wrangler.jsonc` `vars.POSTHOG_TOKEN` for the Worker.

## Reading it

Ask these weekly, grouping browser events by day. Use that day's `distinct_id` for ordered funnels. The counts are estimates, especially on shared campus networks. Keep Worker events separate and filter to builds with `app_version` during the transition.

| Question | What to read |
|---|---|
| How many visits did we get each day? | `$pageview` count and distinct daily visitors. Pageviews count repeats. |
| Which products did people use? | Daily visitors by first segment of `$pathname`, plus `cross_link_clicked.from` and `to`. |
| How many get from Home to a first course? | `$pageview` on `/` and `/home` separately → `/schedule` → first `course_added` that day. |
| Where do people leave? | `$pageleave` by `$prev_pageview_pathname` and `$prev_pageview_duration`. |
| How often does Search find nothing? | Share of `search_performed` with `results = 0`, split by `filtered`. |
| Do Generate runs end in a saved schedule? | Share of `generate_run` followed by `generate_plans_saved` before the next run. Separate `live` reranks. |
| Where does sign-in fail? | `signin_started.from` → `signin_completed` or `signin_failed.reason`. Compare totals with `signin_result.outcome`. |
| Which controls seem broken? | `$rageclick` and `$dead_click` by route and `$elements_chain`, relative to `$autocapture` clicks. |
| Did a release introduce errors? | `$exception` per 1,000 pageviews by `app_version`, route and `$exception_list` type and frame. |
| Are pages getting slower? | p75 of each present `$web_vitals` value by path in `$current_url`, `viewport` and `app_version`. Browser metrics can span in-app moves. |
| Is the catalog reaching people? | `catalog_load_failed.reason` against `catalog_loaded`, with p75 `ms` by `fromCache`. |
| Which jobs need attention? | `cron_job_failed` and `cron_job_finished` with `errorCount > 0`, by `job`, `firstError` and `durationMs`. |

## Adding an event

1. Add it to `AnalyticsEvents` (client), `AutomaticEvents` (SDK) or `ServerEvents` (Worker) with typed properties. Shared client fields go in `AnalyticsContext`.
2. Call `track("event_name", { … })`. Name it `object_verb` in the past tense (`plan_created`, `course_opened`), and never include personal data.
3. Add a row to the table above saying why we need it.
