# Phone parity: every desktop function, on a phone

The owner's one condition for the new design (2026-12-05): "while it does look cleaner on mobile i just want to make sure that we're able to pack in the same functionality that you'd expect."

This is every function Terpsicle has on a desktop: each action, filter, panel, rail and drawer tool, menu item, setting and view, taken from the code on 2026-12-05. Each line says how it's reached on a desktop and where it lives on a phone in the new design (`hybrid.md`). Nothing is dropped; it's laid out tighter, in sheets, pushed pages, ⋯ menus and segmented controls.

**How to use it.** A PR that moves a product onto the new phone layout ticks that product's lines once it has checked each one at 390×844 and 360×780, and writes the widths after the line: `- [x] **Switch plan** … (390 ✓ 360 ✓)`. A line that turns out wrong is corrected here in the same PR, never deleted. A new desktop function gets a line here in the PR that adds it.

**Paths** are under `src/`. "Both" means the same control on a desktop and a phone. A few things are desktop-only by their nature and say so: resizing a sidebar the phone doesn't have, and hover previews, which a tap replaces (it opens or switches, with Undo). Keyboard shortcuts are listed with the control that does the same job on a phone.

**Found while taking stock** (things missing on a phone today, which the new layout fixes):
- Todo's item details (the only place that says "From ELMS" or "Yours") open only from the desktop grid.
- Plan's saved state, its credits bar and "sync now" are screen-reader text, hidden, or absent on a phone.
- Undo and Redo on Schedule and Plan live only in a toast on a phone; they get a lasting place in ⋯.
- A phone with sign-in off has no way to Feedback, Support or About.
- Settings, including Your data (which works signed out), has no link when signed out.
- Long-press in Chat has no reactions; Todo's "What you can type" can't be reached by touch.
- Hover-only words (a course's full problem text, a section's seat detail, the main plan's meaning, grade segment counts, a room's description) get words on the row or a tap.

Not found anywhere today, so nothing to carry over: adding, removing or reordering a Plan term by hand; blocking a Chat user; Chat message search; calendar settings (days and hours are automatic).

## Frame, account and navigation

New phone layout: one bottom tab bar, Home, Schedule, Chat, Plan, Todo, in color order (Reviews joined it again on 2026-12-22: six tabs). Every page's header is its title, its context (term and plan, room) and at most two controls at its end; the account (avatar or Sign in) stays at the end of every phone bar, and its sheet holds what the account cluster holds today. Pushed pages (a course, a room, a Schedule or Plan tool) hide the tab bar and lead with Back. From `md` the tab bar becomes a Rhea sidebar: the umbrella, Home, the five products (Reviews included) with their marks and names, and the account at its foot; it collapses to marks.

As built in the frame PR (`v3/hybrid-frame`): the five-tab bar, Reviews through Home, the marks without offsets, and the scheduler's bar and the drawers' tabs at 200% text. Pushed pages for Schedule's and Plan's tools come with those products' phone layouts; the desktop's Rhea sidebar is its own PR (`hybrid.md` §6).

- [x] **Switch product** — desktop: family bar tabs (≥1100px) or the product menu (768–1100px) — phone: tab bar; Reviews through Home's To review, always there (its "View reviews" link, and with nobody left one quiet line), a course's reviews and Plan's ⋯ → View reviews; Reviews' pages have their own tab again (2026-12-22) — `components/product-tabs.tsx`, `product-menu.tsx`, `tab-bar.tsx` (390 ✓ 360 ✓)
- [x] **Reviews' own pages while they're off in production (link out to PlanetTerp)** — desktop: product tab with an outside arrow — phone: Home's Reviews part, "PlanetTerp" with the same arrow (checked by `e2e/reviews-link-out.spec.ts`) — `lib/products.ts:88` (390 ✓ 360 ✓)
- [x] **Go Home** — desktop: wordmark / product menu — phone: Home tab — `app-bar.tsx:111` (390 ✓ 360 ✓)
- [ ] **Tap the current tab to scroll to the top** — phone: kept — `tab-bar.tsx:86`
- [ ] **Tab bar steps aside** (keyboard up, a room, a pushed page) — phone: kept, and now on every pushed page — `styles.css` (`data-hides-tab-bar`)
- [x] **Pages without the tab bar** (`/`, sign-in, admin, privacy, terms, 404) keep a way to every product — phone: the product menu sheet, as today: Home, the five products, About, Privacy, Terms (seen on `/privacy`, `/terms`, `/signin`) — `core/routing/tab-bar.ts` (390 ✓ 360 ✓)
- [x] **Header title at rest** (wordmark on Home; term and plan; room; product name) — both; at 200% text the scheduler's term and plan wrap to two lines inside the bar — `app-bar.tsx:166`, `schedule/plans-menu.tsx` (390 ✓ 360 ✓)
- [x] **Beta note** (then "Early access") — desktop: chip ≥1536px, and now the account menu's foot at every width — phone: account sheet foot — `components/beta.tsx` (390 ✓ 360 ✓)
- [x] **About Terpsicle, Privacy, Terms** — desktop: product menu foot, the account menu's foot (About there too since `v3/hybrid-account`, so it's reachable above 1100px), page footers — phone: account sheet foot — `account-cluster.tsx:121`, `legal-menu-items.tsx` (390 ✓ 360 ✓)
- [x] **Account menu** (avatar or Sign in; unread dot) — desktop: bar end — phone: the end of every phone bar, opening the account sheet; the dot checked by `e2e/notifications-bell.spec.ts` at both widths — `features/auth/account-button.tsx:40-160` (390 ✓ 360 ✓)
- [x] **Sign in** — both: account sheet; product first screens — `account-button.tsx:192` (390 ✓ 360 ✓)
- [x] **Name, email, sync status** — both: account sheet — `account-button.tsx:248` (390 ✓ 360 ✓)
- [x] **Settings** — both: account sheet, signed in and (since `v3/hybrid-account`) signed out, where Your data works — `account-button.tsx:264` (390 ✓ 360 ✓)
- [x] **Watching for a seat** — both: account sheet → `/settings/seat-alerts` — `account-button.tsx:270` (390 ✓ 360 ✓)
- [ ] **Admin** (admins) — both: account sheet — `account-button.tsx:287`
- [x] **Sign out; Sign out and remove plans** — both: account sheet and Settings — `account-button.tsx:295-310` (390 ✓ 360 ✓)
- [x] **Theme: System, Light, Dark** — both: account sheet; the More menu where sign-in is off — `theme-toggle.tsx` (390 ✓ 360 ✓)
- [ ] **Install app** — both: account sheet; Settings → Notifications → This device — `features/pwa/install-entry.tsx`
- [x] **Send feedback** (kinds, fields, include what I was doing, screenshot, crop and black out, Send) — desktop: Feedback button — phone: account sheet → feedback drawer — `features/feedback/sheet.tsx` (390 ✓ 360 ✓)
- [ ] **Admin pin notes** — desktop-first by nature (it picks by hover); the sheet's controls stay reachable on a phone — `features/feedback/admin-layer.tsx`
- [x] **Support (coffee)** — desktop: bar — phone: account sheet — `features/coffee/coffee-button.tsx` (390 ✓ 360 ✓)
- [ ] **Sign-in flag off on a phone** — a ⋯ "More" menu stands in for the account menu: the theme, Install, Settings, Send feedback, Support, About, Privacy, Terms (`v3/hybrid-account`; checked by `src/features/auth/account.test.tsx`; not yet seen in a browser, since the fixture server has sign-in on) — `account-cluster.tsx:73`
- [ ] **Sign-in page; toasts; Update ready; push-ask sheets; install host** — both — `routes/signin.tsx`, `__root.tsx`

## Notifications
- [x] **Bell with unread count** — desktop: bar — phone: unread dot on the avatar and "Notifications · N unread" in the account sheet (`e2e/notifications-bell.spec.ts` at both widths) — `features/notifications/bell.tsx` (390 ✓ 360 ✓)
- [x] **Inbox: groups, open an item, Mark all read, Show older, Retry, Notification settings** — desktop: popover — phone: sheet, from the account sheet's Notifications — `inbox.tsx` (390 ✓ 360 ✓)

## Settings (`/settings`, `/settings/notifications`)
- [ ] **Account: avatar, name, email, Directory ID, Google Account link; pending deletion; signed-out panel** — both — `settings-account.tsx`
- [ ] **Watching for a seat: Stop with Undo, open in Schedule** — both — `features/alerts/settings-section.tsx`
- [ ] **Your data: Download; Add a data file (preview, add, Undo)** — both — `features/your-data/your-data-section.tsx`
- [ ] **Delete account (Undo signs back in)** — both — `settings-account.tsx:232`
- [x] **Notification switches (seat openings, mentions, replies, digest, due tomorrow), quiet hours, show message text** — both — `notification-settings.tsx` (390 ✓ 360 ✓)
- [ ] **This device: turn on or off here, send a test, Install row; devices list with Remove and Undo** — both — `notification-settings.tsx:497-699`
- [ ] **Calendar feed: make the link, Apple, Google, copy for Outlook, new link** — both — `calendar-feed.tsx`

## Home (`/home`)

New phone layout: the mock's Home. A date line and greeting; Today (the next class as a card with its room, then the day's other classes); Due soon (with check boxes); then rows for Chat (unread), Plan (credits), Reviews and next term's Schedule. Signed out, a first screen that says what each product does with one action each.

- [ ] **Greeting, date, "Week N of term"** — both — `features/home/home-page.tsx:165`
- [x] **Section headings link to their product** — both — `section.tsx` (390 ✓ 360 ✓)
- [ ] **Today: now, next, later, next class day; link to Schedule** — both; the class under way or next is a card in its course's tint, its walk "about" N min (an estimate) — `today-section.tsx`
- [ ] **This week and Coming up: deadlines, "+N more", meter; check off with Undo and Retry** — both — `week-section.tsx`, `coming-up-section.tsx`, `check-off.ts`
- [ ] **Chat: unread rooms** — both — `chat-section.tsx`
- [ ] **Next term's Schedule: plan, credits, problems → `/schedule/problems`; open seats on watched sections** — both — `schedule-section.tsx`, `seat-watches.tsx`
- [ ] **Four-year plan: credits, progress** — both — `plan-section.tsx`
- [ ] **To review: your instructors (Reviews page or PlanetTerp ↗), Dismiss with Undo; always there, one quiet line with nobody left** — both — `reviews-section.tsx`
- [ ] **Set up: a row each for Sign in, Connect ELMS, your class chats, the next term's schedule and a four-year plan, what you'd get under each; Don't show this again with Undo** — both — `callouts.tsx`

## Reviews (pages on in mock data only)
- [ ] **Front door: search (autocomplete, `?q=` results), Write a review, stats, recent, most taken, review your classes, your reviews, grades across UMD, most reviewed, where this comes from** — both — `features/reviews/home-page.tsx`, `to-review.tsx`
- [ ] **Search on inner pages** — desktop: bar box — phone: magnifier → search sheet — `features/reviews/frame.tsx`
- [x] **Course page: offered in, teaching now, write / pick who taught you / edit yours, instructor filter, rating summary, grades, who taught it** — both — `course-page.tsx` (390 ✓ 360 ✓)
- [ ] **Instructor page: course filter, taught, write, grades by course, rating** — both — `instructor-page.tsx`
- [ ] **Taught-only page; not found with Did you mean** — both — `taught-only-page.tsx`, `not-found.tsx`
- [x] **Sort; Show more; PlanetTerp chip (an outside link, with its arrow); rating math** (desktop: tooltip; phone: a standalone badge opens its math in a sheet, a badge inside a row link stays plain and the row leads to it) — both — `reviews-section.tsx`, `rating.tsx` (390 ✓ 360 ✓)
- [ ] **Write or edit; delete with Undo; report; sign-in prompt** — both — `composer.tsx`, `review-card.tsx`, `report-button.tsx`
- [ ] **`/reviews/mine`, `/reviews/policy`** — both — `mine-page.tsx`, `policy-page.tsx`

## Schedule

New phone layout: the header's title is the term and plan (it opens the plans sheet), then ⋯ (the tools). The Day | Week control is in the drawer's corner (corrected 2026-12-18: it was planned for the header, then built at the top of each view; see `docs/decisions.md`, "A phone's Day | Week switch is in the drawer").

As built in `v3/hybrid-schedule-sheets`: the drawer is the courses sheet. Its strip, where the seven-tab rail was, names the tool you're in and opens the Tools menu (every tool, Problems with its count), with Search beside it; at rest the strip and the plan's header are the tray. A tool is a pushed page (the drawer at full, the tab bar stepped aside) led by Back to Courses; a course's details and a generated plan stay at half, over the calendar, where their sections show as ghosts. Day is the default: a day picker (today first, each day with class-count dots), then the day's classes as an agenda with "~N min walk" between them, labelled an estimate. Week is today's grid, restyled; at large text sizes Week shows Day. A courses tray sits above the tab bar: "5 courses · 18 cr" opens the courses sheet (today's Courses tab), beside Search for a course. The rail's tools (Search, Problems, Travel, Blocks, Generate, Register) are their routes, pushed over the schedule with Back and no tab bar, and listed in ⋯ with Problems' count; the drawer goes.

### Plans and term (the plans sheet)
- [x] **Switch plan** — desktop: plan tabs — phone: plans sheet — `features/schedule/plan-tabs.tsx:423`, `plans-menu.tsx:859` (390 ✓ 360 ✓)
- [x] **New plan; Copy the current plan; Generate plans…** — desktop: `+` menu — phone: plans sheet — `plan-tabs.tsx:710-732` (390 ✓ 360 ✓)
- [x] **Rename** — desktop: double-click or ▾ — phone: plans sheet — `plan-tabs.tsx:598` (390 ✓ 360 ✓)
- [x] **Delete, with Undo** — desktop: ▾ — phone: plans sheet — `plan-tabs.tsx:585` (390 ✓ 360 ✓)
- [ ] **Make main plan; open the main plan from a draft** — both: plans sheet and the courses sheet's draft line — `features/courses/main-plan-line.tsx`
- [x] **Main-plan mark, with its explanation** — desktop: tooltip — phone: the plans sheet says it in words — `plan-tabs.tsx:493` (390 ✓ 360 ✓)
- [x] **Switch term (active, past)** — desktop: term switcher — phone: plans sheet's Term group — `term-switcher.tsx` (390 ✓ 360 ✓)
- [ ] **Open the next term that lists a course** — both: course page — `course-details.tsx:282`
- [ ] **Shared link: read-only view, Save a copy, Close, bad-link toast** — both: a pill under the header on a phone — `shared-pill.tsx`, `app-shell.tsx:212-289`
- [ ] **Four-year handoff (`?from=plan`); "Add them"; View four-year plan** — both: courses sheet — `plan-handoff/four-year-line.tsx`

### Courses (the courses sheet)
- [x] **Open a course** — desktop: Courses row — phone: courses sheet row, or a class on the calendar → course details at half, over the calendar — `courses-panel.tsx:241` (390 ✓ 360 ✓)
- [ ] **Change course color** — both: the row's dot and the course page's header — `courses/color-picker.tsx`
- [x] **Row ⋯: Sections, Color, Bookmark instead, Copy section number, Remove** — desktop: ⋯ or right-click — phone: long-press (sheet), or a tap, which opens the course: Color, Bookmark instead and Remove are at its top and a tap on its section has Copy section number — `courses/course-rows.tsx`, `courses/course-menu.tsx` (390 ✓ 360 ✓)
- [ ] **Bookmarked: pick a section, remove** — both — `courses-panel.tsx:324`
- [x] **Seat meter, Watching mark, problem words; the full problem text** — desktop: tooltip — phone: the problem's words on the row — `courses-panel.tsx:201-322` (390 ✓ 360 ✓)
- [x] **First visit: Search for a course, Generate plans** — both — `courses/first-visit.tsx` (390 ✓ 360 ✓)
- [x] **"N courses · N credits"** — both: the tray and the sheet's header — `courses-panel.tsx:88` (390 ✓ 360 ✓)

### Day and Week
- [x] **Day agenda (new): classes in time order, room, Testudo's times, walk between classes labelled "about N min walk", the gap, and "Tight" or "Not enough time" in words** — phone default while the term's classes are on, Week otherwise, and then whichever you picked; Day | Week in the drawer's corner (the end of its resting row, and beside the grabber at half), offered once the plan has a timed class; "No set time" at the end of the day's list; desktop keeps Week — `features/calendar/agenda.tsx`, `features/calendar/view-switch.tsx` (390 ✓ 360 ✓)
- [x] **Week grid** — both; the class blocks are soft tints with a ring and a bar (`tint.ts`); at large text sizes Day replaces it — `features/calendar/calendar.tsx` (390 ✓ 360 ✓)
- [x] **Open a class → course; tap again or empty time closes** — both — `calendar.tsx:671-746` (390 ✓ 360 ✓)
- [x] **Class context menu: See details, Bookmark instead, Remove** — desktop: right-click — phone: long-press, and the same items on the course page — `calendar.tsx:730` (390 ✓ 360 ✓)
- [x] **Ghost sections: tap to add or switch; "Pick one of N sections"** — both (on Week; Day has the switch to it while a course is open) — `entries.tsx:405-502` (390 ✓ 360 ✓)
- [ ] **Hover previews (search result, ghost, section row, Generate result, Travel fix)** — desktop: hover — phone: a tap opens or switches, with Undo (by design) — various
- [ ] **↑ ↓ ↵ section preview, roving arrows** — desktop: keys — phone: taps — `calendar.tsx:339-631`
- [ ] **Ghost hint card; Previewing a generated plan; untimed strip "See X's sections"; registered and watching marks** — both — `strips.tsx`, `entries.tsx:145`
- [ ] **A block: opens its form** — both — `entries.tsx:250`
- [ ] **Travel pill → connection** — both (Week); Day's walk line links to the same connection — `entries.tsx:523`
- [ ] **Weekend days and hours appear when something meets then** — both — `calendar/layout.ts:729`

### Search (page)
- [x] **Search text with typed chips; `/`** — desktop: field, `/` — phone: the strip's Search, and the Tools menu — `search-panel.tsx:144` (390 ✓ 360 ✓)
- [x] **Filters: Fits my schedule and Gen-eds as chips; Open seats, Credits and Level in the Filters menu; Clear; drop one or all filters** — both (menus are sheets on a phone) — `filter-chips.tsx`, `search-panel.tsx` (390 ✓ 360 ✓)
- [ ] **Sort** — both (sheet on a phone) — `search-panel.tsx:251`
- [x] **What the box takes, before a search; open a result; On your schedule; sort note** — both — `search-panel.tsx` (390 ✓ 360 ✓)

### Course page (`/schedule/course/$code`)
- [x] **Back** — both — `sidebar.tsx:124` (390 ✓ 360 ✓)
- [ ] **Color dot; Show more of the description; cross-listed links; Offered (a Terpsicle estimate)** — both — `header.tsx`, `description.tsx`, `facts.tsx`, `offering.tsx`
- [ ] **Bookmark, Remove, Bookmark instead** — both — `schedule-course.tsx`
- [ ] **Course chat ("Join CMSC351 chat")** — both, under the course's actions, on a shared schedule too — `schedule-course.tsx`, `chat/course-entry.tsx`
- [ ] **Sections: Testudo's fields verbatim, seats as of the fetch time, Only fits, Show every section, instructor groups** — both — `sections.tsx`
- [ ] **Add, Switch, Remove a section** — both — `sections.tsx:575`
- [ ] **Section summary and seat detail** — desktop: tooltip — phone: in the row's words (seats as Testudo prints them) — `sections.tsx:497`
- [ ] **Watch for a seat / stop; signed-out sign-in; Copy section number** — desktop: on the row, on hover or focus — phone: a tap on the row opens them — `sections.tsx`, `section-sheet.tsx`, `seat-bell.tsx`
- [ ] **Reviews: per instructor, labelled "From PlanetTerp, not UMD", Reviews page or PlanetTerp ↗** — both — `course-details/reviews.tsx`, `reviews-preview-sheet.tsx`
- [ ] **Grades: whose grades, bars, Shades; segment counts** — desktop: tooltip — phone: in the bar's text alternative and a tap — `grades.tsx`
- [ ] **Deep links `?tab=`** — both — `course-details.tsx:96`

### Generate (page; result page)
- [x] **Add a course, wildcard, GenEd or words; required ⇄ optional; remove; Add <Plan>'s courses; pick-one-of groups; from the four-year plan** — both — `generate/course-list.tsx` (390 ✓ 360 ✓)
- [x] **Filters and preferences** — both (sheets, press-and-hold cards) — `generate/chips.tsx` (390 ✓ 360 ✓)
- [ ] **Generate, again, Stop, See N plans, earlier plans, Edit courses; Includes chips; Show 50 more; open a result; result details; Add as Plan X; nothing fits** — both — `generate-panel.tsx`, `results.tsx`, `result-details.tsx`, `nothing-fits.tsx`

### Blocks (Courses' last group, and a block's form)
- [x] **Add a block (presets, label, days, times); edit; remove with Undo** — both — `blocks/blocks-group.tsx`, `block-details.tsx` (390 ✓ 360 ✓)
- [ ] **Drag on empty time to block it** — desktop: drag — phone: the form (by design) — `calendar.tsx:508`

### Walks (Problems' second group; Walk settings; connection page)
- [x] **Connections list; settings: pace, Accessible routes, extra time; connection details with route map and See the math; fixes with Switch and Undo** — both — `travel/*` (390 ✓ 360 ✓)

### Register (page)
- [x] **Checklist: Mark as registered, copy codes, backup section, seat bell; Copy all; Watching list with Stop and Undo** — both — `register/*`, `alerts/watching-list.tsx` (390 ✓ 360 ✓)
- [x] **Add to your calendar (.ics)** — both — `register-panel.tsx:107` (390 ✓ 360 ✓)

### Problems (page)
- [x] **Problems list, open a subject, apply a fix with Undo, links inside a message** — both — `problems/*` (390 ✓ 360 ✓)
- [x] **Problem count** — desktop: bar and rail badge — phone: the bar's count, the badge on the strip's tool name and the Tools menu's Problems item — `top-bar.tsx:436` (390 ✓ 360 ✓)

### Share, undo, shortcuts, the rest
- [ ] **Share** (native share on touch, popover otherwise) — both: ⋯ → Share on a phone — `features/share/*`
- [x] **Undo / Redo** — desktop: ⌘Z / ⇧⌘Z and toasts — phone: toasts, and Undo and Redo first in the schedule's ⋯, each naming the change (a lasting way, new) — `undo-toasts.tsx`, `undo-items.tsx` (390 ✓ 360 ✓)
- [x] **Shortcuts `/`, `1`–`5`, Esc** — desktop — phone: each has a control (the strip's Search, the Tools menu, Back to Courses) — `app-shell.tsx:145` (390 ✓ 360 ✓)
- [ ] **Skip links** — both — `schedule/skip-links.tsx`
- [ ] **Resize the sidebar** — desktop only (no sidebar on a phone) — `sidebar-resize.tsx`
- [ ] **Offline note; catalog error with Try again / Reload** — both — `top-bar.tsx:408`, `catalog-error.tsx`
- [ ] **Install app (rail foot)** — desktop: rail — phone: account sheet — `schedule/rail.tsx:28`

## Plan

New phone layout: the plan's name is the header's title and opens the plan sheet; the header's end holds Share and a ⋯ menu. The page is the credits card, then one card per term stacked down the page (the current term open, done terms folded). The rail's views become pages pushed over it (GenEds, Problems, Search, Samples, Import, a course, a credit), each with Back and no tab bar. The drawer goes.

As built in `v3/hybrid-plan`: the page is the credits card (earned solid, in progress hatched, planned outlined, each named in words), then every semester as its own card, stacked down the page (no Semesters switcher, no sideways strip), then the degree-audit note. The drawer stays, as Schedule's does: it rests at GenEd, and its strip names the view you're in, opens the Views menu (GenEd, Problems with its count, Search, Samples, Import) and has Search beside it. Any view but GenEd is a pushed page (the drawer at full, the tab bar stepped aside) led by Back to GenEd; a course's or a credit's details open at half, over the semesters. The plan's name opens the plan sheet, which also holds Undo and Redo: at large text the bar gives their buttons' room to the name. Toasts sit under an open sheet, not over its rows.

### Views and navigation
- [x] **GenEd view** — desktop: rail tab (`1`) — phone: the drawer's resting view; the Views menu's GenEd, and Back to GenEd from any other — `features/four-year/plan-drawer.tsx` (390 ✓ 360 ✓)
- [x] **Problems view, with its count** — desktop: rail tab (`2`) and the bar's problem count — phone: the bar's count, and the Views menu's Problems with its count, a pushed page — `features/four-year/plan-drawer.tsx`, `plan-bar.tsx` (390 ✓ 360 ✓)
- [x] **Search view** — desktop: rail tab (`3`), `/` — phone: the strip's Search and each semester's "Add a course", a pushed page aimed at that semester — `features/four-year/search-panel.tsx` (390 ✓ 360 ✓)
- [x] **Samples view** — desktop: rail tab (`4`) — phone: the Views menu's Samples, a pushed page; first visit's "Start from a sample plan" — `features/four-year/template-panel.tsx` (390 ✓ 360 ✓)
- [x] **Import view** — desktop: rail tab (`5`) — phone: the Views menu's Import, a pushed page; first visit's button — `features/four-year/import-panel.tsx` (390 ✓ 360 ✓)
- [x] **Collapse the sidebar** (click the current rail tab) — desktop only by nature; phone: pages close with Back — `features/four-year/view-nav.ts:30` (390 ✓ 360 ✓)
- [x] **Shortcuts `1`–`5`, `/`, ⌘Z, ⇧⌘Z, Esc** — desktop: keys — phone: each has a control (the Views menu, Search, Undo and Redo in the bar and the plan sheet, Back to GenEd) — `features/four-year/plan-page.tsx` (390 ✓ 360 ✓)
- [ ] **Skip links** — desktop and phone: kept, pointing at the term list — `components/workbench/skip-links.tsx`
- [ ] **Resize the sidebar** — desktop only (no sidebar on a phone; nothing to resize) — `components/workbench/sidebar-resize.tsx`

### Plan documents (the plan sheet)
- [ ] **Switch plan** (2+ plans) — desktop: name ▾ menu — phone: title → plan sheet, radio list — `features/four-year/plan-bar.tsx:119`
- [x] **Rename** (inline field) — desktop: ▾ → Rename — phone: plan sheet → Rename — `plan-bar.tsx:61-93` (390 ✓ 360 ✓)
- [x] **Duplicate** — desktop: ▾ — phone: plan sheet — `plan-bar.tsx:136` (390 ✓ 360 ✓)
- [x] **New four-year plan** — desktop: ▾ — phone: plan sheet — `plan-bar.tsx:139` (390 ✓ 360 ✓)
- [x] **Starts in** (first term) — desktop: ▾ submenu — phone: plan sheet's radio group; also on the Samples page — `plan-bar.tsx:142` (390 ✓ 360 ✓)
- [ ] **Remove grades** — desktop: ▾ — phone: plan sheet — `plan-bar.tsx:158`
- [x] **Delete, with Undo** — desktop: ▾ — phone: plan sheet — `plan-bar.tsx:163` (390 ✓ 360 ✓)
- [x] **First visit** ("I started at UMD in", Import, Sample plan, add courses yourself, the example) — desktop and phone: the kit's first-visit page — `features/four-year/first-visit.tsx` (390 ✓ 360 ✓)

### Undo, saving and sync
- [x] **Undo / Redo** — desktop: bar buttons, ⌘Z / ⇧⌘Z — phone: the bar's buttons (at default text), the plan sheet's Undo and Redo, and every change's toast — `plan-bar.tsx`, `toasts.tsx` (390 ✓ 360 ✓)
- [x] **Saved in this browser / Not saved** — desktop: the bar's sync slot — phone: the top of the plan sheet — `plan-bar.tsx` (390 ✓ 360 ✓)
- [ ] **Account sync, press to sync now** — desktop: the bar's cloud slot — phone: the same line opens the sync sheet with Sync now (missing on phones today) — `features/sync/status-view.tsx:39`

### Credits and progress
- [x] **Credits headline** — desktop: bar from 1024px — phone: the credits card, and under the plan's name in the bar — `plan-bar.tsx`, `plan-sidebar.tsx` (390 ✓ 360 ✓)
- [x] **Credits bar: earned, in progress, planned** — desktop: sidebar foot — phone: the credits card's bar, segments told apart by fill (solid, hatched, outline) and named in text — `features/four-year/plan-sidebar.tsx` (390 ✓ 360 ✓)
- [x] **Per-term credits and Done / Now / Next** — desktop: column header — phone: each term card's header, in words — `features/four-year/board.tsx:171-182` (390 ✓ 360 ✓)
- [x] **Degree-audit note (uAchieve)** — desktop: sidebar foot — phone: under the last term card — `plan-sidebar.tsx:100` (390 ✓ 360 ✓)

### Terms and courses
- [x] **See every term** — desktop: the board — phone: stacked term cards (replaces the sideways strip) — `board.tsx:287-403` (390 ✓ 360 ✓)
- [x] **Add a course to a term** — desktop: the column's button → Search — phone: the card's "Add course" → Search page — `board.tsx:85-125` (390 ✓ 360 ✓)
- [x] **Open a course's or a credit's details** — desktop: click — phone: tap → its details at half, over the semesters — `features/four-year/block.tsx` (390 ✓ 360 ✓)
- [ ] **Pick a course for a placeholder** — desktop: click or ⋯ — phone: tap or ⋯ — `block.tsx:254`
- [x] **Move to another term** — desktop: drag, or ⋯ → Move to… (with Summer and winter) — phone: ⋯ → Move to… — `block.tsx:287-311` (390 ✓ 360 ✓)
- [x] **Reorder within a term** — desktop: drag, or ⋯ → Move up / down — phone: ⋯ → Move up / down — `block.tsx:273` (390 ✓ 360 ✓)
- [ ] **Credits for a variable-credit course** — desktop and phone: ⋯ → Credits — `block.tsx:312`
- [ ] **Counts as … (an either/or GenEd)** — desktop and phone: ⋯ — `block.tsx:326`
- [x] **About / Add or edit course info / What it counts as** — desktop and phone: ⋯ — `block.tsx:205` (390 ✓ 360 ✓)
- [x] **View reviews (or PlanetTerp ↗)** — desktop and phone: ⋯ — `block.tsx:227` (390 ✓ 360 ✓)
- [x] **Remove from term, with Undo** — desktop and phone: ⋯ — `block.tsx:363` (390 ✓ 360 ✓)
- [x] **A course's facts** (code, credits, grade, title, GenEd chips, placeholder look) — both — `block.tsx:63-98` (390 ✓ 360 ✓)
- [ ] **Problem marker on a course, with its words** — desktop: edge + tooltip — phone: edge + the problem's words on the row (the tooltip is hover-only today) — `block.tsx:531`
- [ ] **Add, remove or reorder a term** — no UI at any size today; summer and winter appear through Move to… (nothing to carry over) — `core/four-year/terms.ts:60`

### Search page
- [ ] **Search box** (codes, titles, CMSC4XX, GenEds; Enter makes a chip; ⌫ removes one; ↑/↓, Enter) — both — `search-panel.tsx:307`
- [ ] **Filter chips: GenEd, credits, level; Clear** — both — `search-panel.tsx:333, 469`
- [ ] **"Adding to <term>" menu** — both (sheet on a phone) — `search-panel.tsx:531`
- [ ] **Add a result / "Added" / "In Fall 2026"** — both — `search-panel.tsx:118-143, 279`
- [ ] **Add a placeholder or a code Testudo doesn't list** — both — `search-panel.tsx:269, 403`
- [ ] **Placeholder pick mode** — both — `search-panel.tsx:340`
- [ ] **Result → About** — both — `search-panel.tsx:160`
- [ ] **"Showing N of M", Retry, Reload** — both — `search-panel.tsx:436`

### Course and credit details
- [x] **Back** — both — `plan-sidebar.tsx:145` (390 ✓ 360 ✓)
- [ ] **Add to <term>; too-early warning with "Add to <first OK term>"; Use for <placeholder>** — both — `course-panel.tsx:151-286`
- [x] **Facts: in your plan, GenEds, prerequisites, restrictions, Worth knowing** — both, Testudo's words verbatim — `course-panel.tsx:288` (390 ✓ 360 ✓)
- [x] **Usually offered (labelled a Terpsicle estimate)** — both — `course-panel.tsx:64-133` (390 ✓ 360 ✓)
- [ ] **Course info form / credit's "What it counts as" form** — both — `course-details-form.tsx`, `credit-panel.tsx`

### GenEds, Problems, Samples and Import pages
- [ ] **GenEd progress per category; "Find a course"** — both — `gen-ed-panel.tsx:30-84`
- [ ] **Problems by severity; Show it in your terms; one-tap fix with Undo; Add course info; Choose what it counts as; offering strip** — both — `problems-panel.tsx`
- [ ] **Samples: Starts in; card with fit and preview; Add to <plan>; Start a new plan from it; See the source; Try again** — both — `template-panel.tsx`
- [ ] **Import: paste, Clear, check step, untick a row, either/or GenEd, map AP/transfer credit, unreadable lines, Keep grades, Pick a GenEd for N, Import N courses with Undo** — both (the check step sits under the paste on a phone) — `import-panel.tsx`

### Handoff, share
- [x] **View schedule on a term** ("From Plan A: N of M placed", "Not on Testudo yet") — both: on the term card — `column-links.tsx:32` (390 ✓ 360 ✓)
- [x] **View todos on the current term** — both: on the term card — `column-links.tsx:91` (390 ✓ 360 ✓)
- [ ] **Share** (link, Copy; grades left out) — desktop: bar — phone: header's Share — `share.tsx`
- [ ] **Shared plan page, Save a copy, bad-link error with Reload** — both; the shared page gets the stacked term cards on a phone — `shared-page.tsx`

## Todo

As built (since 2026-12-18): the week is the page, and the panel is the workbench's bottom drawer, as Schedule's and Four-year's. The bar keeps Back, Today and Ahead, the week's dates (the page's title) with how ELMS is under them, the sync slot and the account; at large text, where every control grows too, the bar keeps the dates and Back, Today and Ahead lead the page. The week is a list of its days with something due, and today, what's overdue first and then today, each listed day with its +, then what has no date, then "Earlier this week". The drawer at rest says "Your tasks · 3 of 10 done" with a +; its + opens the composer in a sheet; raised, it's the desktop's panel: the week by course (a press shows that course alone; its ⋯ has View chat and Hide), ELMS's link while it's missing or broken, and the evening reminder. An item's tap opens its details in a sheet: Mark done, Open in ELMS, Hide its course, and for your own task Edit, A day earlier, A day later and Delete.

### Week
- [x] **Week page with `?date=`, `?day=` and `?course=`** — both — `routes/todo.index.tsx` (390 ✓ 360 ✓)
- [x] **Back a week / Today / Ahead a week** — desktop: bar, keys P / T / N — phone: the bar's segments (44px hit areas); at large text, the top of the page — `features/todo/todo-bar.tsx` (390 ✓ 360 ✓)
- [x] **Week title** — both: header — `todo-bar.tsx:112` (390 ✓ 360 ✓)
- [x] **Week as 7 columns** — desktop (wide) — phone: the list of days (same cards) — `calendar.tsx`, `task-card.tsx` (390 ✓ 360 ✓)
- [x] **Week as a day list; Today marked; Nothing due** — both: each day by name, today first with its date filled — `calendar.tsx` (390 ✓ 360 ✓)
- [x] **Skip links** — both — `todo-page.tsx` (390 ✓ 360 ✓)
- [ ] **Load error with Retry; offline hint** — both — `todo-page.tsx:516, 603`
- [ ] **Signed-out front door and sample week; Todo-off page** — both — `todo-page.tsx:118-155`, `sample.tsx`

### Adding a task
- [x] **Composer with natural-language parsing, marked in the words and shown under them** — desktop: the panel's field — phone: a sheet over the keyboard — `composer.tsx`, `item-sheet.tsx` (390 ✓ 360 ✓)
- [x] **Date, time and course** — both: typed with the task or picked, in an own task's Edit too — `composer.tsx`, `when-picker.tsx` (390 ✓ 360 ✓)
- [x] **"What you can type"** — both: the field's example, and its description for a screen reader — `composer.tsx` (390 ✓ 360 ✓)
- [x] **Add with Enter or the button; Esc clears; "Added for Friday" toast with Show; save errors** — both — `composer.tsx`, `task-notes.ts` (390 ✓)
- [x] **Start a task (Q)** — desktop: Q — phone: the drawer's + — `todo-page.tsx`, `todo-drawer.tsx` (390 ✓ 360 ✓)
- [x] **Start a task on a day** — desktop: click a day — phone: "+" on each listed day's heading (a day with something due, today, and the day a link opened) — `calendar.tsx` (390 ✓ 360 ✓)

### An item
- [ ] **Check off, with Undo, haptic, confetti** — both — `todo-item.tsx:37`
- [x] **Item details** (title, due, course, source "From ELMS" / "Yours" / "From a file", Mark done, Open in ELMS) — desktop: popover — phone: tap the row → the kit's menu sheet, its facts under its title — `calendar.tsx`, `item-sheet.tsx` (390 ✓ 360 ✓)
- [x] **Context menu: Mark done, Open in ELMS, Edit, Move a day earlier / later, Delete** — desktop: right-click — phone: the same sheet (a tap or a long press) — `task-menu.tsx`, `calendar.tsx` (390 ✓ 360 ✓)
- [x] **Own-task ⋯ (Edit, Delete)** — desktop: ⋯ — phone: the kit's menu sheet, from a tap — `task-menu.tsx` (390 ✓ 360 ✓)
- [ ] **Edit an own task** — desktop: its details — phone: Edit in its menu sheet, which opens the form in a sheet of its own — `task-form.tsx`
- [x] **Delete with Undo** — both — `todo-page.tsx:383` (390 ✓ 360 ✓)
- [x] **Open in ELMS** — desktop: the card's ⋯ and its details — phone: the kit's menu sheet — `item-details.tsx`, `task-menu.tsx` (390 ✓ 360 ✓)
- [x] **"Due in 3 hours"** — both: the list of days; the exact time is in its tooltip, its details and for a screen reader — `task-card.tsx` (390 ✓ 360 ✓)
- [x] **No date section** — desktop: sidebar — phone: in the week's list — `sidebar.tsx`, `todo-page.tsx` (390 ✓ 360 ✓)

### The week by course
- [x] **Week progress ("3 of 5")** — desktop: sidebar — phone: the drawer, and its line at rest — `sidebar.tsx`, `todo-drawer.tsx` (390 ✓ 360 ✓)
- [x] **Per-course progress, and the week narrowed to a course** — desktop: sidebar — phone: the drawer — `sidebar.tsx` (390 ✓ 360 ✓)
- [x] **Per-course "View chat"** — desktop: its row's ⋯ — phone: the same, in the drawer — `sidebar.tsx` (390 ✓ 360 ✓)
- [x] **Hide / show a course, with Undo** — desktop: its row's ⋯, or an item's — phone: its row's ⋯ in the drawer, or an item's details — `sidebar.tsx`, `task-menu.tsx`, `item-details.tsx` (390 ✓ 360 ✓)
- [x] **View schedule** — desktop: the panel's ⋯ — phone: the same, in the drawer — `sidebar.tsx` (390 ✓ 360 ✓)
- [ ] **Empty hint** — both — `sidebar.tsx`

### ELMS
- [x] **Sync status line** (wording says "ELMS synced 3 minutes ago" only when the app has that time) — both: header — `elms.tsx:66` (390 ✓ 360 ✓)
- [ ] **Sync panel: last-synced rows, Sync now, Connect, Paste a new link, Disconnect or add a file** — desktop: popover — phone: sheet — `elms.tsx:138-294`
- [ ] **Auto-sync on open** — both — `use-todo.ts:126`
- [ ] **First-visit, broken-feed and push-ask cards** — both — `todo-page.tsx:484-672`
- [ ] **`/todo/connect`: sign in, connect, status, Disconnect with Undo, add an .ics file** — both (a file picker on a phone) — `connect-page.tsx`, `file-drop.tsx`

### Reminders
- [ ] **Due tomorrow reminder: a switch, Turn on here, Settings** — desktop: sidebar foot, Settings in the panel's ⋯ — phone: the same, in the drawer — `reminder.tsx`, `sidebar.tsx`

## Chat

New phone layout: the room list is the page ("Chat", the term in the header); a room pushes in with Back and hides the tab bar, as today. Signed out, the page shows a useful first screen (what Chat is, how rooms work) with Sign in.

As built in `v3/hybrid-chat`: the list is the page, each course a rounded card with its rooms in it (the desktop's sidebar keeps its bands). A room pushes in with an icon Back (named "Back to Your classes", as a thread's names its room) and an icon Options (the desktop's has its label too), so the room's name keeps the header at large text; Options' sheet says who's in the room (the desktop's row tooltip). The long press on a message gains React, the toolbar's reactions as a submenu. The composer grows with what's in it, a placeholder wrapped at large text too, and the cards over it (Posting here, the reminder ask) scroll in their own box past three tenths of the screen, so the messages and the composer stay on it.

### List
- [ ] **Routes `/chat`, `/chat/<COURSE>/<room>?thread=`, `?join=`, `?term=`, old-link redirects** — both — `routes/chat*.tsx`
- [ ] **Signed-out front door; Chat-off page** — both — `sign-in-moment.tsx`
- [x] **Term label (Now / Next)** — both: header — `term-label.tsx` (390 ✓ 360 ✓)
- [x] **Your classes, grouped by course; scopes Everyone / professor's sections / your section** — both — `room-list.tsx`, `room-row.tsx` (390 ✓ 360 ✓)
- [x] **Row: latest message, time, unread count, muted bell** — both — `room-row.tsx:96` (390 ✓ 360 ✓)
- [x] **Room description** — desktop: tooltip — phone: under the title of the room's Options sheet — `room-row.tsx`, `room-menu.tsx` (390 ✓ 360 ✓)
- [x] **Open a room** — both — `chat-page.tsx:432` (390 ✓ 360 ✓)
- [ ] **Course not in this term; list error with Try again** — both, in the middle of its pane — `course-finder.tsx`, `room-list.tsx` (`ClassesFailed`)
- [ ] **"Rooms from Plan A" menu: change the main plan, with Undo** — both: the list's header, with Schedule's mark (sheet on a phone) — `room-list.tsx` (`RoomsFrom`)
- [ ] **"Pick a room" pane** — desktop only by nature (the list is the phone's page) — `chat-page.tsx:276`
- [ ] **List resize** — desktop only (no second pane on a phone) — `chat-page.tsx:257`
- [x] **No classes: Find a course, View schedule** — both — `chat-page.tsx:217-324` (390 ✓ 360 ✓)

### Membership
- [x] **Course finder** — both — `course-finder.tsx` (390 ✓ 360 ✓)
- [ ] **Join, where you'd write; Join from Schedule** — both — `join-bar.tsx`, `course-entry.tsx`
- [ ] **Leave, with Undo** — desktop: Options or right-click — phone: Options sheet or long-press — `room-menu.tsx:61`

### A room
- [ ] **Header: name, course, member count, all one line; offline in its place; room detail in Options** — both — `room-view.tsx`, `room-menu.tsx`
- [x] **Back (thread → room → list); Esc** — desktop: Back and Esc — phone: the header's chevron, named where it goes — `chat-page.tsx`, `ui/page-header.tsx` (390 ✓ 360 ✓)
- [x] **Options: Mute / Unmute, Leave, What's allowed** — both (sheet on a phone) — `room-menu.tsx:77` (390 ✓ 360 ✓)
- [ ] **Unread counts, "(3) Chat" title, Mark read, Mute** — both (long-press on a phone) — `room-menu.tsx:165-180`
- [ ] **Reading clears unread; New divider** — both — `room-view.tsx:624`
- [ ] **Messages: day dividers, runs, avatars, time, (edited), join lines** — both — `room-view.tsx:700`, `message-row.tsx:168`
- [ ] **Load older; Jump to latest; typing; links** — both — `room-view.tsx:680, 775, 346`
- [x] **Message actions: React, Reply, Copy text, Copy link, Edit, Delete, Report** — desktop: hover toolbar, right-click — phone: tap for the toolbar, long-press for the sheet, React included — `message-row.tsx` (390 ✓ 360 ✓)
- [x] **Threads: reply, thread link, thread view** — both — `message-row.tsx:226`, `room-view.tsx:280` (390 ✓ 360 ✓)
- [ ] **Send (Enter, Shift+Enter), @-mentions, characters left, graded-work hint, read-only reason, failed send (Try again, Discard), Sending…** — both — `composer.tsx`, `message-row.tsx:423-483`
- [ ] **Edit and delete your own, with Undo** — both — `message-row.tsx:359-388`
- [ ] **Reactions and chips** — both — `message-row.tsx:559-651`
- [ ] **Report (reasons; Undo withdraws); held or removed notice; What's allowed; Posting here card; help line** — both — `message-row.tsx:390-542`, `room-view.tsx:97`
- [ ] **Connecting, offline, unavailable with Try again, outdated with Reload, not one of yours** — both — `room-view.tsx:312-518`
- [ ] **Push-ask after a first post; install prompt** — both — `room-view.tsx:156, 217`
- [ ] **Links to Schedule; Todo's and Schedule's ways in** — both — `chat-page.tsx:317`, `course-entry.tsx`
