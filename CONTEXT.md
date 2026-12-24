# Terpsicle

The words we use for Terpsicle's five products and what's in them, in copy, code, docs and PRs. It's a glossary and nothing else: how things work lives in `docs/`. When a word here and a word in older docs disagree, this one wins for new work. Add a term in the same PR that introduces it (the `glossary` skill).

## Products

**Terpsicle**:
The suite of UMD academic planning tools at terpsicle.com, and the name of its brand.
_Avoid_: Planet Terpsicle, anything borrowing PlanetTerp's name

**Schedule**:
The class scheduler at `/schedule`, red, first in the product order. Older docs call it "the scheduler" or plain "Terpsicle"; copy calls it Schedule.

**Reviews**:
Course and professor reviews, purple. While our **Reviews pages** are off, its tab is a way out to PlanetTerp.

**Reviews pages**:
Our own `/reviews` pages, with writing and moderation: kept in the code behind `REVIEWS_PAGES_ENABLED` and off in production, where their addresses go to PlanetTerp's.

**Reviews demo**:
The pages under `/reviews/demo`: all of Reviews as it would be with everything here, over PlanetTerp's real numbers for four departments and **sample reviews** (text we wrote, always marked "Sample"), with nothing sent or saved. They're the Reviews pages themselves over data of their own, up whether or not those are. Not Schedule's `?demo=1`, which is a sample schedule.

**Chat**:
Class chat rooms at `/chat`, blue.

**Plan**:
The four-year planner at `/plan`, green. In code it's `FourYear`, because a scheduler **plan** is something else.
_Avoid_: degree audit

**Todo**:
Deadlines from ELMS and your own tasks on a calendar at `/todo`, yellow.

**Color order**:
Schedule, Reviews, Chat, Plan, Todo (red, purple, blue, green, yellow). Menus, marketing and docs list the products in this order.

**Product menu**:
The menu for moving between products on a phone, from the wordmark. From `md` the top bar shows every product's mark instead. The owner sometimes says "app switcher".

**Top bar**:
From `md`, the one bar across the top of every page: the wordmark (Home), the products as marks whose names slide open on hover, the product's context (off the products, the page's name once its title has scrolled away), and at its end the bell and the account. It's one bar, mounted once: it stays as pages change, and a page puts its own part in with `PageBar`. There's no app sidebar any more; a workbench's sidebar (the panel beside a product's rail) keeps that name. Code says `AppBar`.
_Avoid_: header, nav bar, app sidebar

**Tab bar**:
The phone's bottom bar: Home, Schedule, Reviews, Chat, Plan and Todo, six tabs; the one you're on is a capsule on the hover fill with its mark and name, the others their marks alone, in gray. It replaces the product menu on phones, and steps aside while the workbench drawer is pulled all the way up, the keyboard is up, or a Chat room is open. Code says `TabBar`.
_Avoid_: bottom nav, dock

**Last place**:
Where you were last in a product during this visit: its page, its search params that are state and its scroll. The product's tab returns to it, from the tab bar or the top bar; tapped where you already are, the tab goes to the product's own page, then to its top. Code says `Place` (`~/core/routing`) and `useLastPlaces`.
_Avoid_: last location, history

**View link**:
A link from one product into another, worded "View schedule", "View reviews", "View chat", "View four-year plan" or "View todos" (`PRODUCTS`' `view`). Each wears the product's mark (an integration) and is counted as `cross_link_clicked`. Plan's says "four-year" because in Schedule "plan" alone is Plan A or B.
_Avoid_: Open in Reviews, Go to Chat, Open the scheduler

**Way out**:
A link that leaves Terpsicle for another site: it opens in a new tab, ends with a small arrow, and its words say where it goes ("Reviews on PlanetTerp"), never "View …". Code says `OutsideLink`.
_Avoid_: external link (in copy), link-out (in copy)

**Integration**:
A place where one product shows a piece of another or links into it: Reviews' preview in Schedule's course details, "Join CMSC351 chat", Plan's "View schedule", a bell row. It always wears that product's mark before its words. Code says `IntegrationLabel`.
_Avoid_: component icon (that's the product's mark), cross-link (in copy)

## Shared

**Marketing page**:
`/` for a first visit (returning people go to `/schedule`). Its **story** is the hero, then one **step** per product in color order, beside **the screen**: a sample of Schedule with Plan A that stays in view (sticky) while the steps scroll past. Each step's **piece** lands on the screen: the Problems tab, a rating card, a section's room, a semester of Plan, a few of Todo's cards. Everything on the screen is a sample: nothing is saved or sent.
_Avoid_: landing page (in copy), the atom, the tangle or detangle (rejected designs)

**MCP server**:
`/mcp`, the one address: Terpsicle for AI agents over the Model Context Protocol. With no sign-in it serves the public data, read-only, with tools named `umd_*` (`umd_search_courses`, `umd_check_offerings`, …). Its **account tools** act for one person, for an app they allowed on the consent page: named `terpsicle_*` (`terpsicle_list_plans`, `terpsicle_save_task`, …), with seat watches keeping their `umd_*` names. Everyone sees them listed; calling one without a token asks the person to sign in (docs/MCP.md, "Signing in"). It's a way in for agents, not a sixth product: no page, mark or color.
_Avoid_: API (that's `/api`, the app's own), plugin, connector (that's the client's word for it)

_Avoid_ for the account tools: signed-in server, `/mcp/account` (both gone since 2026-12-09), private API, user MCP

**Connected app**:
An app someone allowed to use the MCP server's account tools: Claude, ChatGPT and the like. Settings lists them under "Connected apps", each with what it may do and when it was last used, and Disconnect ends one at once. In code, a grant (`agent_grants`).
_Avoid_: integration, authorized client (in copy)

**Scope** (connected apps):
What a connected app may do: `read`, `plans:write`, `todo:write` or `alerts`. The consent page and Settings say each in plain words ("Change your schedule plans and four-year plan").

**Family bar**:
The one bar on every page: the wordmark, the five products as tabs (the tab bar's on phones, where the bar keeps only the product's context), the product's context, then the page's own controls (its status, its tools, Share) and the account cluster. The product you're on shows its mark and name, the others just their marks (Home and Settings show only marks), and hovering or tabbing to a tab opens that one tab's name. Its form depends only on the window's width, so it's the same on every product. Code says `AppBar` and `ProductTabs`.

**Account cluster**:
The end of the family bar, the same on every page: Feedback (its icon, and "Feedback" from 1280px), the bell (signed in), Support (the coffee button) and the account. Pages add their controls to its left, never inside it. On phones the bell, Feedback and Support are items in the account menu. Code says `AccountCluster`.
_Avoid_: toolbar, actions (for this group)

**Mark**:
One of the six pixel drawings on a 9×9 tile: the umbrella (Terpsicle itself, black) and one per product, in its color. The app icons and favicon are the umbrella's tile alone. Code says `Mark`, drawn from `src/lib/brand/marks.ts`.
_Avoid_: logo (that's the umbrella and the wordmark together), icon (for a product's mark)

**Beta**:
The word saying Terpsicle's still in active development and may change: in the account menu's About group, and a small chip in `/`'s header. It was "Early access" until 2026-12-21.
_Avoid_: early access, preview, alpha

**Coffee button**:
The cup-with-a-heart button in the account cluster, "Support Terpsicle". It opens a short note and a "Buy Terpsicle a coffee" link to Terpsicle's Buy Me a Coffee page; its words are about supporting Terpsicle, never "me" or "the developer". Nothing opens it but a click.
_Avoid_: donate, tip

**Sheet**:
What a popover becomes on a phone: a panel that slides up from the bottom edge while the page dims and scales back behind it, closed with a swipe down, a tap above it, Back or Esc (Notifications, Send feedback). A sheet is as tall as what's in it, or has two heights: half the screen (medium) and full (large), stepped by a drag or a tap on its grabber. Code says `Sheet`. Not the scheduler's drawer, which is always there.
_Avoid_: modal, bottom sheet

**Action menu**:
A menu written once that's a menu under its button from 768px up and a sheet of the same items on a phone, headed by the menu's title (the plans, the account, the term, a sort). A submenu ("Move to…") opens beside its item on a desktop and takes the sheet's list's place on a phone, under a row that goes back. A row's right-click menu is one too: on a phone a long press opens it as the same sheet. Every menu in the products is one. A phone's tap on a to-do opens the same sheet with no button of its own (`ActionSheet`). Code says `ActionMenu`, `ActionMenuSub`, `ActionContextMenu` and `ActionSheet`.
_Avoid_: dropdown

**Key badges**:
The small keys that show on each control with a shortcut while ⌘ (Ctrl off Apple) is held, the same key its tooltip shows. Code says `KeyBadges`.
_Avoid_: hints, key hints, overlay

**Keyboard shortcuts** (the list):
What `?` opens: every shortcut in Terpsicle, grouped by where it works, everywhere first and then the products in color order. Code says `ShortcutsDialog`, and the list it reads `SHORTCUTS`.
_Avoid_: cheat sheet, help, hotkeys

**Push, pop and tab**:
How a navigation moves (a view transition). A **push** goes deeper (a list row to its details, a room from Chat's list): on a phone the new page slides in from the right over the old one, which shifts left and dims; a **pop** comes back out (Back, or a link up a level), the reverse. Where opening or Back moves a workbench's drawer, that's the whole move, and neither plays. A **tab** switch (another product or another rail tab) is instant: the new page is simply there. Under Reduce Motion a push and a pop are **none** too: nothing moves. An **enter**, from the marketing page into a product, grows the page's sample into the app at any width. Search params that stay on one screen (typing a search) don't move at all, and neither does a sheet or the drawer, which keep their own motion. Code says `ViewTransitionType`.
_Avoid_: animation (for these), slide-over

**Page kind**:
How a page sits under the family bar: note (560px: sign-in, a form), text (720px: Settings, Privacy, Terms of use, AI agents, a one-column Home), wide (1120px: Reviews' two columns, Home's two), app (1120px: admin), or full (a workbench and Todo, or Chat's split). A text or wide page is a **page of words**: its column centred, its rows at the reading size.

**Workbench**:
A product laid out like the scheduler: the rail of views, the sidebar and the canvas, with the same drawer on phones. Schedule and Plan are workbenches. Code has it in `src/components/workbench`.

**Workbench drawer**:
The sidebar on a phone: a bottom drawer that's always there, with three **detents**. **Peek** is one 56px row on the tab bar, the tool's name and its one line ("Courses · 4 courses, 14 credits"), the whole row a button that raises it; for as long as a message is up, the row is the message and its Undo. **Half** shows the tool strip and the panel with the canvas above; **full** is the panel alone, the tab bar stepped aside. Arriving at any address rests it at peek; choosing a tool raises it from peek and otherwise leaves it where it is; Back returns it to where what it closes moved it from. Code says `WorkbenchDrawer`, `DrawerSnap` and `PeekRow`.
_Avoid_: sheet (a sheet comes and goes), pushed page (a tool isn't one)

**Tool strip**:
The workbench drawer's header on a phone: the rail turned sideways, every tool a button and the one you're on a named pill, drawn with the tab bar's sliding pill. Schedule's ends in Day | Week. A drill-in's Back row takes its place, so the drawer has one header row. Code says `ToolStrip` and `SlidingPill`.
_Avoid_: tools menu, drawer tabs

**Term**:
A semester Testudo lists (fall, spring, summer or winter). A term is **active** while Testudo lists it and **archived** after, shown under "Past terms".

**Home**:
Terpsicle's first place at `/home`, where the installed app opens and the family bar's wordmark goes: the date as its title ("Monday, December 7", with "Week 15 of Fall 2026" under it), then two columns, near to far. **Now** (two thirds) opens with the nearest thing on your schedule: **Today** (the day's classes in the main plan of **Today's term**, the next one tagged "Next · in 40 min", with the walk between buildings), once they're over the next day with classes, and between terms the term to come with its first day's classes, or "Build your schedule" with no plan for it. Under it, **This week** (Todo's week a class to a row: its next deadline, checked off here, and "3 of 5 done"; at the weekend it looks into the week ahead, as "This week and next", and on Monday it still has what was missed on Sunday) and **Unread chat**; both come first once a term's classes are over. **Next and beyond** (one third): the next term's main plan with its credits, problems and seats that opened, the **Four-year plan**'s credits and GenEds, **To review** (the instructors of classes you've finished) and **Set up**, a row for each thing not set up yet. A part with nothing in it isn't there. One column on a phone, in the same order. It isn't indexed. Code says `HomePage`, `HOME_PATH`, `homeDay`.
_Avoid_: dashboard, greeting

**Today's term**:
The term Home leads with, one rule for its classes, their link and the line under the date: the term in session until its finals are over (the day its chat rooms turn read-only) and while Testudo lists it, sooner when its classes are over and your next term's have begun (a section's own dates can start before its term), later while a class of yours in it still meets; between terms, the next term to start that has a plan on this device, else the next fall or spring. Code says `todayTerm`.
_Avoid_: current term

**Setup callout**:
On Home, a row in the **Set up** group, the last part of Next and beyond, for each product you haven't set up: connect ELMS, your class chats, plan the next term or start a four-year plan. Each is its mark, the step and, under it, what you'd get; the whole row is the step. Signed out, the **sign-in callout** leads them; then what's known at the first paint, most useful first (the next term's plan in registration season); Todo's and Chat's, which wait on an answer, last, so arriving late moves nothing. Closing one keeps it closed, on every device once you're signed in. Code says `SetupCalloutId`, `setupCallouts`, `homeShape`, `SetupGroup`.

**Home snapshot**:
What the last visit to Home settled on, kept on the device: how many rows each part had, Set up's included, each stored only once it's settled. Home reads it before it paints, so a part that loads late fills rows already held for it and the columns are chosen from it. Code says `HomeSnapshot` (`terpsicle:home`).

**Term tag**:
The small tag beside a term's name wherever it's named: **Now** (an ink border) on the term in session, **Next** (a hairline) on the first fall or spring still to start, the one you're registering for. Other terms get none; winter and summer are only ever Now. Worked out from the academic calendar, as Plan's term status is, so every product agrees. Code says `TermTag`.
_Avoid_: current term, upcoming, this semester (as a label)

**Course**:
A catalog course, named by its code (`CMSC351`).

**Section**:
One offering of a course, named by a four-character code (`0101`). You add a section to a plan, never a course.

**Meeting**:
One weekly time and place of a section: its kind (Lec, Dis, Lab), days, times, building and room. A meeting with no set time is "No set time".

**Professor**:
Whoever teaches a section, or "TBA" when Testudo hasn't named one. Copy says "instructor" on the Instructors tab and its cards and for one section's own teacher (its row, its ghost, its problem: "Instructor TBA"), and "professor" for groups and rooms ("Professor TBA").

**Instructor history**:
Our own record of who taught each course in each term, kept after Testudo stops listing the term (DATA.md §3.5). Older terms come from PlanetTerp's grades and are marked as theirs. Say "taught", as in "Taught CMSC351 in Fall 2026".

**Offering pattern**:
When a course usually runs, read from the instructor history: every fall and spring, once a year in a fixed season ("Spring only"), every other year ("Every other fall"), mostly one season, or no fixed season. Copy says "Usually offered" with "Fall and spring", "Spring only" or "Every other fall", then "Next likely Spring 2028" (or "Next Spring 2027" when Testudo lists it); with too little history, plainly "Not enough history to tell" or "Too new to tell". It's always shown, every-semester courses included (the owner, 2026-10-05). A term the history has no record of is unknown, never "not offered". Never call it a schedule or a promise.

**Not offered (search row)**:
A course Schedule's search matches that the term doesn't have, after the term's own results, greyed and with nothing to add: "Not offered in Spring 2027 · Usually fall only · Next likely Fall 2027". From the offered file (DATA.md §3.5). Opening it shows its details, which offer "Open Fall 2026" when a term Testudo lists has it.

**Offering strip**:
A course's falls and springs over the last eight years in a row of small cells, a school year to a pair: filled where it ran, hollow where it didn't, dashed where the history has no record, its first and last terms named under its ends. Under course details' "Usually offered" fact, and in Plan's problem rows: always beside its words. A list of courses says the words alone ("3 cr · Fall only").

**GenEd**:
A UMD General Education code (DSHS, DSNL, FSAW, …). A course can count for one of several ("DSHS or DSHU"). The search chip reads "Gen-eds".

**Department note**:
A department's own paragraph under a course on Testudo ("Prerequisite: permission of department. Contact …"), when the course's approved text already gives that prerequisite, corequisite or restriction. Shown as written in the course's "More about" list, never merged into the approved line (DATA.md §3.2).

**Wildcard**:
A stand-in for any course matching a pattern (`CMSC4XX`, `CMSC42X`, `ARTTXXX`) or a GenEd ("Any DSHS course"). One matcher serves Generate, Plan and every course search box, where a pattern typed lists its courses.

**Course search**:
The one search box for courses, in Schedule's Search, Plan's Search and Generate's course field: the same words find the same courses, with the same chips, rows and keys. Reviews' and Chat's course finders rank courses the same way, in boxes of their own.
_Avoid_: course finder, course picker (for these three)

**Search this product**:
What ⌘K (Ctrl K) does: it opens or focuses the search of the product you're in (Schedule's and Plan's Search tabs, Chat's course finder, Reviews' search field), and does nothing where a product has none. There is no one box over every product (docs/PRODUCT-MODEL.md §2.4).
_Avoid_: search everything, command palette, global search

**Filter token**:
A word typed in a course search that names a filter chip, like "DSNS", "400s" or "3cr". It filters at once, and on space or Enter it becomes its chip; Backspace in the empty box takes it off.
_Avoid_: tag, keyword, smart filter

**Sort**:
The order of Search's results: Best match, Course code, Instructor rating or Open seats.
_Avoid_: relevance (in copy; it's "Best match")

**Seat watch**:
Watching a full or nearly full section for an opening, signed in, by push and email. The action is "Watch for a seat" (bell) and the state is "Watching" (filled bell). Copy promises "we'll let you know", not "we'll email you", since each channel has its own switch.
_Avoid_: seat alert, opening alert (in UI, except as the feature's name: Settings' "Seat alerts" section and a connected app's "Seat alerts" scope; older code and docs say "seat alert")

**Bookmark**:
A course you're considering but haven't placed a section of. "Bookmark" and "Bookmarked", with the bookmark icon.
_Avoid_: save, save for later

**Sign in**:
Google sign-in with a UMD account. Schedule never needs it; it adds plan sync, Chat, writing reviews, seat watches and Todo.
_Avoid_: log in, magic link

**Directory ID**:
The part of a UMD email before the @. It's who a person is to Terpsicle: `x@umd.edu` and `x@terpmail.umd.edu` are one account.

**Initials**:
The ink circle with someone's initials that stands for them beside their name: the account button, Settings, a chat message, a room's people. Terpsicle has no profile pictures. Code calls it `Avatar`.
_Avoid_: profile picture, photo, avatar (in UI)

**Notification**:
A push on your phone or computer, or an email, for one of the few kinds: seat openings, mentions and replies in Chat, and Todo's Due tomorrow. Each kind has its switches in Settings ("Notification", "Email").
_Avoid_: alert, push (in UI; code says push for the web push channel)

**Notifications (the bell)**:
The list behind the bell in the family bar: every notification, pushed or not, newest first, grouped into Today, Yesterday and Earlier. A popover on a computer, a sheet on a phone. The bell's number and the badge on the app icon count what's unread here. Code calls it the inbox.
_Avoid_: inbox (in UI), activity, alerts

**Quiet hours**:
11pm to 8am, when notifications wait and arrive together at 8am. On by default; seat openings come through unless you turn that off.
_Avoid_: do not disturb, snooze

**Calendar feed**:
Your private link that Apple, Google or Outlook Calendar subscribes to: your classes and Todo deadlines, with your calendar's own alerts. You can make a new link, which stops the old one.
_Avoid_: calendar sync, ICS link (in UI)

**Asking for notifications**:
Turning on notifications is asked at the moment they're worth it, in our words first: after your first post in Chat ("Hear back when someone answers?"), after connecting ELMS ("Remind you the evening before something's due?") and when a seat watch starts ("Hear the moment a seat opens?"). "Turn on" and "Not now"; Not now is remembered. On an iPhone tab the ask is the three steps to the Home Screen. Code calls it the push ask.
_Avoid_: permission prompt, opt-in, enable push (in UI)

**Device**:
A browser with notifications on, listed in Settings by what it is ("iPhone · Safari") and when it was added. "Turn on notifications on this device", "Turn off here", "Remove".

**Sync**:
Keeping a signed-in person's plans and four-year plans the same on every device. On a conflict, nothing merges: the server's copy stays and the local one is kept as "<name> (copy)". Settings follow the account too, each product's (the **room rules** you've closed, Home's closed callouts) beside Schedule's. Every workbench bar shows where your changes are in the same place, the **save dot**: saved (a filled dot), saving (a pulsing ring) or not saved to your account yet (a hollow ring), with its sentence ("Saved to your account", "Saved in this browser", "Offline. Changes stay on this device and save when you're back.", or in Todo, whose changes wait in the page, "Offline. Keep this page open and your changes save when you're back.") in its tooltip and the account menu. Todo's calendar with "Sync" beside it is Todo's sync with ELMS. Code says `SaveDot` (`src/features/sync/save-dot.tsx`).
_Avoid_: sync slot, sync status (for the dot); the cloud (for Todo's sync)

**Frame snapshot**:
What this browser last drew in the frame (your initials, the scheduler's term, whether its sidebar was closed, whether this browser has a four-year plan), kept in localStorage so the head script draws the bar at its final widths before the page's code runs. Code says `rememberFrame` (`src/lib/boot-hints.ts`).

**Data file**:
The JSON file Settings' "Your data" downloads: your plans, four-year plans with grades, settings and, signed in, what only your account holds (Todo tasks, seat watches, notification settings, class chats and your messages, reviews). "Add a data file" brings one back without replacing anything. In copy: "Download your data", "Add a data file".
_Avoid_: export (Schedule's Export tab is something else), backup, archive

**Settings**:
A list of sections, each its own page, grouped under headings: **Account and data** (Account, Connected apps, Your data), **Reminders and alerts** (Notifications, Seat alerts) and **Schedule** (Travel times). Each page's title names it, with "Settings ›" in the top bar as the way back to the list, and a product links straight to its section. The ones that need an account show once you're signed in.
_Avoid_: preferences, options, settings tabs

**Account key**:
The key each account's synced data is encrypted with on our server: plans, settings, four-year plans with their grades, and your own tasks' words. It lives apart from that data (in R2), and deleting the account destroys it, so nothing it encrypted can be read again, even from a backup (once November 4, 2026 passes: keys made before October 5 lived in D1, whose 30-day restore window still holds them until then). We can still open what it encrypts (Chat reads your main plan), so it's "encrypted on our server with a key for your account", never "end-to-end". Code calls it the account's data key, wrapped by `USER_DATA_KEY`.
_Avoid_: end-to-end (encryption), zero-knowledge, sync key

**Delete account**:
"Delete account" in `/settings`: no dialog, a week to change your mind (signing in keeps the account), then the **purge** takes everything that names the person. Published reviews stay, with no name on them.
_Avoid_: close account, deactivate

**Privacy**:
The privacy policy at `/privacy`: what we keep about you, why, who else touches it, how long, and how to delete it. Links and titles say "Privacy"; a sentence can say "privacy policy".

**Terms of use**:
The rules for using Terpsicle at `/terms`, always beside **Privacy**: in the footer, the account menu and under every sign-in ("By signing in, you agree to the terms of use and privacy policy."). Never "Terms" alone, since a **term** is a semester.
_Avoid_: terms, terms of service, ToS (in UI; Google's console calls its field "terms of service")

**Sparkles**:
The icon that marks LLM output, and only LLM output. Generate's results are algorithms and never get it. Students see none today (the owner removed Reviews' summaries on 2026-09-29); only the owner's feedback groups carry it.

**Feedback**:
What someone sends from the feedback sheet: "Report a bug" or "Suggest a feature". The owner's own notes on a page are **pinned notes**.
_Avoid_: report (that's moderation's word)

**Activity log**:
The last ~50 things someone did in the app (pages by route pattern, app events, errors, failed requests), kept in the page's memory and sent only with feedback when "Include what I was doing" is on.
_Avoid_: session recording, replay, telemetry

**Pinned note**:
An admin's note on one element of a page, left with the feedback sheet's "Pin a note" and shown as a numbered dot on that route, to admins only. Stored as feedback of kind `review` (a review of a deployment).
_Avoid_: review note, comment (in the UI: "review" is Reviews' word)

**Feedback inbox**:
`/admin/feedback`, where the owner reads feedback and pinned notes, sets each one's status (New, Planned, Fixed, Won't fix, or Spam) and hands it on: "Copy for an agent" or "Open GitHub issue".
_Avoid_: queue (that's moderation's)

**Feedback group**:
Open feedback items about the same thing, sorted together by "Group similar" (and the daily job) with a one-line summary the model wrote, shown with the sparkles.

**Try again** and **Reload**:
The two ways out of something that didn't load or go through. "Try again" asks once more, in place. "Reload" loads the page again, and only where a newer version of Terpsicle is the fix (a deploy removed a file this tab needs, or the server speaks a newer format); it always sits beside the words that say so. Code: `InlineError`'s `onRetry` and `reload`, `noteToast`'s `retry` and `reload`.
_Avoid_: "reload the page" with no button beside it

## Schedule

**Schedule** (one of them):
A named set of sections, blocks and bookmarks for one term, kept in the browser (Schedule A, Schedule B). Inside Schedule, copy calls it a schedule (the owner, 2026-12-10); names saved before then ("Plan A") keep their names. Generate's results are schedules too. Code still says `Plan` (types, stores, `plan/*` actions), which isn't copy.
_Avoid_: plan, in Schedule's copy (Plan is the four-year product, and "plan" alone in copy means that kind)

**Schedule tab**:
A schedule's tab in the top bar, with Rename, Duplicate, Make main schedule and Delete in its ⋯ menu. Short of room, the longest names give way first (cut with "…"); past that, the rest are in "N more schedules" beside them.
_Avoid_: plan tab

**Main schedule**:
The one schedule per term you're actually taking, marked with a small square in Schedule's red once the term has two or more schedules. Chat's rooms, Plan's "View schedule", Todo's courses and the calendar feed all read it, and every device agrees on it (it's synced). The first schedule of a term is main until you pick another with **Make main schedule** (the tab's ⋯ menu, a draft's Courses panel, or Chat's "Rooms from" menu), always with Undo; deleting it passes main to the next tab. Code says `mainPlans` (the settings doc) and `mainPlanFor`.
_Avoid_: main plan, chat plan, linked plan, primary plan, active plan (the open tab is the **open** schedule)

**Draft**:
Any schedule in a term that isn't its main schedule. Only Schedule shows drafts; its Courses and Register panels say "Draft" and name the main schedule in one quiet line.
_Avoid_: draft plan

**Rail tab**:
One of Schedule's five tools, each a tab on the sidebar's rail: Courses, Search, Generate, Problems, Register (`1` to `5`). Blocks and Travel were tabs until December 2026: blocks are in Courses, walks in Problems.

**Register (tab)**:
The rail tab for registration day (`/schedule/register`): what to register for, in the order to register, with each section's codes to copy, a Registered mark, its seats and a seat watch, then "Add to your calendar". It was Export until 2026-09-28; code and old links may still say `export`.
_Avoid_: Export, checklist tab

**Registered**:
A placed section you've marked as registered for in Testudo, in the Register tab. It's part of the plan: it syncs, it's no longer a problem for being full, and its calendar block shows a small check.
_Avoid_: checked, done, enrolled

**Canvas hint**:
The calendar's hint of the moment ("Showing every section of CMSC351. Click one to switch."), a small card floating over the foot of the grid while there's something to say. Never a bar of its own: Share is in the family bar. It isn't there while a toast is up, unless it's in use, and on a phone the **drawer note** says it instead. Code says `CanvasHint`.
_Avoid_: toolbar, hint strip, canvas bar

**Drawer note**:
On a phone, the drawer's own line about the week behind it, at the end of the Back row when it's up (the first line of Generate's results) and on its resting row: what a tap does ("Tap a section to add it"), why there's nothing to tap ("No set times"), or what a previewed schedule changes ("Outlined classes are changes"). Code says `useDrawerNote`, `data-drawer-note`.
_Avoid_: pick note, tap hint, drawer hint

**Hint**:
A one-time line in the canvas hint's place, the first time something worth knowing comes up in Schedule ("Two things on your week overlap. Problems says which."), with "Got it". One at a time, never beside the **first visit**'s card; gone for good after "Got it" or once you do what it says, on every device once you're signed in. Not the canvas hint of the moment, which says what the canvas is doing. Code says `HintId`, `chooseHint`, `OneHint`.
_Avoid_: tip, tour, coach mark

**Panel**:
What the sidebar shows for the open rail tab.

**Drill-in**:
A details view opened over the current tab (course details, connection details, a block's form, Walk settings, a Generate result). It has one "Back" that returns to where you came from.
_Avoid_: breadcrumb

**Base view**:
The tab's own view, put under a drill-in that was opened straight from a link (an email, a bookmark), so Back from it stays in Schedule.

**Course details**:
The one view of a course, opened in the panel of the workbench that can act on it: Schedule's drill-in (`/schedule/course/CMSC351`) or the four-year plan's (`/plan/course/CMSC351`). One scroll, no tabs: the header with the product's actions (in Schedule, Bookmark or Remove: you add a section, not a course), the facts with when they're from and Check Testudo, prerequisites and the description, Schedule's sections (the four-year plan shows who taught it), then grades with PlanetTerp's link. Elsewhere a course code links to Schedule's, in that course's term; an old `/courses/CMSC351` link lands there too. Code says `CourseDetails`, `CourseCode`.
_Avoid_: course page, course profile (for this)

**Professor group**:
A course's sections grouped by who teaches them, the only grouping there is, shown only when there's more than one professor.
_Avoid_: lecture group

**Lecture group**:
Retired. Section codes already say which sections share a lecture, so there's no lecture layer in course details or Chat.

**Section row**:
One section in a list: its code, every meeting, seats, its **Fit** only when something's wrong, and one add, switch or remove button. Copying its number and its **Seat watch** show on hover; on a touch screen a tap on the row opens them.

**Fit**:
Whether a section works with the plan: no overlap, enough time to get there, and clear of blocks. Fit labels are words ("Fits", "Overlaps ENGL393", "Not enough time after CMSC330").

**Ghost**:
A dashed preview of another section on the calendar while a course is open. Sections at identical times share one ghost, which says its codes and, after a run of them, how many that is ("0101–0106 6 sections"); a few are named each ("0701, 1501"). Where that doesn't fit it's the first and how many more ("0101 +5"), as the week's "+N" blocks count.

**Block**:
Busy time you add, with a name (Lunch, Work, Gym, Club) and no place. It counts for fit, Problems and Generate, and never for travel. The Courses tab lists them last, under **Blocks**, where you add one.

**Connection**:
Two back-to-back classes in different buildings, and the walk between them. Its **travel pill** ("6 min") sits between them on the calendar. In a line of words a walk is "Tight: about 9 min walk, 10 min between", or without the time between where there's no room (`walkPhrase`, `src/core/travel/walk-words.ts`).
_Avoid_: "~9 min", "9 of 10 min" in visible words

**Walks**:
The Problems tab's second group: every connection in the schedule, those with plenty of time too, with its time and verdict. A line under its title says the settings they're worked out with, and its button opens **Walk settings** (`/schedule/walk-settings`): your pace, Accessible routes and extra time per trip, the same ones as Settings › Travel times. Walks never add to the problem count.
_Avoid_: Travel (as a tab), connections list

**Accessible routes**:
The travel setting for routes without stairs.
_Avoid_: step-free

**Problem**:
Something about a plan worth knowing: an error (not enough time, a cancelled or changed section), a warning (overlap, tight connection, full, few seats, restricted) or info (no set time, TBA). Listed in the Problems tab, never in a banner. Schedule's and Plan's Problems share one list (`ProblemList`): bands "Won't work as planned" (errors), "Worth a look" (warnings) and "Good to know" (info), each labeled when there's more than one, and each row led by its kind's icon in its severity's color (its severity's mark in Plan), with its fix first among its buttons. Info items are **notes**: counts say "2 problems · 1 note", and notes never count as problems.

**Fix**:
The one-click remedy a problem offers: "Switch to 0205" ("Switch ENGL393 to 0205" where either of two courses could move) when a section solves it without new problems, or "Watch for a seat" for a full section. The owner calls this **auto-resolution**.

**Generate**:
Making new plans from the courses you need, filters and a preference. It creates plans; it never edits one, except that a result added while the open plan is empty (no course placed or bookmarked) fills it. Its panel has four parts: **Courses to fit**, **Filters**, **Prefer** and the footer's **Generate plans**.
_Avoid_: AI (it's an algorithm)

**Courses to fit**:
Generate's list of courses, each a row (a Required or Optional select, and Remove), plus pick-N groups and wildcards. Untouched, it starts with the open plan's courses and the four-year plan's semester for the term, and says so under its last row ("From Schedule A and your four-year plan.") until a course is added or removed.

**Generate from four-year plan**:
The "Four-year plan, Spring 2027" item in Add from…, while the four-year plan's semester has courses the list doesn't: it adds them (required) and its placeholders (as wildcards) to the list and generates. The courses it draws from are listed in the item.

**Generate result**:
One ranked candidate plan from Generate: a row with a mini week, titled by its week's shape ("Fri off · 9am–3pm"). Under it, always in this order: when the classes meet that tell it from the others with that title ("CMSC351 MWF 11am"), Prefer's mark, and the courses it took where that varies, less any its times have named. Pointing at it, or arrowing to it, previews it on the calendar. Its arrow opens its details, where "Add as Plan C" (the next plan name) makes it a plan, or "Add to Plan A" fills the open one while it's empty.

**The "All:" line**:
One line over Generate's results with what every one of them shares ("All: No gaps"), so no row repeats it.

**Filter** (in Generate):
A setting that takes plans out: every Generate result follows it ("No classes before 10am", "Days off", "Only open seats", "Time to walk"). While on, its row says how many plans it took out ("Hides 38 plans"). In code and the schema these are still `mustHaves`. A **relaxation** loosens one when nothing fits.
_Avoid_: must-have (in UI copy), constraint

**More filters**:
The disclosure under Generate's three most used filters (No classes before, Days off, Only open seats) that opens the rest on a click: No classes after, Credits, Time to walk, Keep my blocks free. Closed, it says how many of them are changed ("· 1 changed").

**Prefer** (a **preference**):
Generate's one select for what ranks the results without taking any out: Compact days, Fewer days, Later starts, Best-rated, Higher GPAs, Safest seats. One at a time; nothing counts double.
_Avoid_: weight, sort, rank by (in UI copy)

**Chip card**:
What hovering, focusing or (on a phone) holding a Generate filter or Prefer opens under its tooltip: a histogram of the plans on screen on what it looks at, with **your top plan** marked, or for a filter that's on, what it took out ("Kept 52 · Took out 568"). The name is from when these were chips. Code: `WithTooltip`'s `card`, `SpreadChart` and `RemovalBar`, from `planSpread` and `filterRemoval`.
_Avoid_: hover card, popover (for this)

**Share**:
The Share icon in the family bar, in Schedule and Plan. It opens a popover with the plan's share link, "Copy link" ("Copied link") and a note that the link is a copy held in the URL, which won't follow later edits. Schedule's adds the week: a small preview, "Copy picture" (the **picture**) and "Add to calendar" (the term's .ics). The popover always opens; on a phone or tablet with a **share sheet** (Messages, AirDrop), its buttons say "Share link" and "Share picture" and hand off to the sheet instead of copying.
_Avoid_: export, publish, send

**Picture**:
A PNG of a plan's week from Share: weekday columns, hours, each class in its course color with its code and times, and the plan's name and term over it, in the theme on screen. Copied, sent from a share sheet, or downloaded where neither works.
_Avoid_: image, screenshot, export (in UI copy)

**Share link**:
A URL that carries a whole plan. It opens read-only as a **shared plan** with "Save a copy". Plan's is a **four-year share link** (`/plan/shared`), for an advisor, without grades.

## Reviews

**Review**:
A signed-in student's rating and text for a course and professor. Readers, moderation and the admin never see who wrote it.

**PlanetTerp**:
The outside site whose ratings, reviews and grade data we show, with credit and a link.

**PlanetTerp review**:
A review written on PlanetTerp, shown on Reviews' pages among ours, newest first, with a "PlanetTerp" chip, an outside link with its arrow, whose tooltip says where it's from and which opens it there in a new tab. No author, as on PlanetTerp. The nightly PlanetTerp job keeps them current.
_Avoid_: imported review, external review

**Page address**:
Where an instructor's or a course's page lives: one level under `/reviews`, `/reviews/kruskal` or `/reviews/cmsc351`. An instructor's is PlanetTerp's slug with each underscore as a hyphen (`goldman-aaron`); a course's is its code in lowercase.
_Avoid_: slug (in copy), `/reviews/instructors/…` (the old address, which moves)

**Most reviewed**:
The professors with the most PlanetTerp reviews. Listed on `/reviews` beside **most taken**, as equals.
_Avoid_: popular, top-rated

**Review your classes**:
The quiet list in `/reviews`' narrow column, signed in, of the classes you took and haven't reviewed, newest first, each one tap from the form: from the four-year plan's past terms (the course only) and from Schedule's main plans for terms the Schedule of Classes still lists (the course and its instructors). A class without its instructor opens the course's page, which asks who taught you. Under it, your reviews, newest first. Signed out it's "Classes you took", to read about, with a line on signing in. Never a banner.
_Avoid_: Review your instructors (the old name)

**Your review**:
Under the rating on an instructor's or a course's page: the "Write a review" button and one line of what your plans know ("You took it with Keiko Ashdown in Spring 2026. How did it go?"). Once you've reviewed it, the button is "Edit your review". When your plans know the course but not who taught it, an instructor's page asks instead of claiming ("Was it with them?"). Code says `WriteReview`.
_Avoid_: review box (the old outlined box), banner, nudge (in copy)

**Instructors** (a course's page):
Its first section: everyone who teaches the course next, then everyone who has, side by side, each with their rating (from every course they teach), their average GPA in this course and a **grade strip**. Sorted by Most reviewed, Highest rated or Highest GPA. A name opens their page for the course. Code says `InstructorCompare`.
_Avoid_: Who taught it (the old list, a term at a time)

**Grade strip**:
A to F in one thin bar, darkest first: how someone's grades fell, small enough to compare down a list. Its tooltip has the percentages. Code says `GradeStrip`.

**History page**:
The page of an instructor PlanetTerp doesn't know, only our instructor history (`/reviews/jo-early?course=CMSC351`, found through the course it's opened from): their name, **your review**, a line saying nobody's reviewed them yet, and "What they taught", term by term. Once someone reviews them, they get a minted id and an instructor's page like anyone's. Code says `TaughtOnlyPage`.
_Avoid_: unknown instructor, missing instructor

**Review filter**:
The select left of the review order. On an instructor's page, "All courses" or one of theirs (`?course=`), which narrows the reviews and the grades beside them ("Reviews in CMSC351", "Grades in CMSC351"). On a course's page, "All instructors" or one, which opens that instructor's page for the course, keeping the order. Code says `ReviewFilter`.
_Avoid_: course chips (the old control), course switch

**Review order**:
How a page's reviews are sorted, beside "Reviews" at the right: Latest first (the default), Oldest first, Highest rated, Lowest rated. `?sort=` in the address. Code says `ReviewSort`.
_Avoid_: filter (it hides nothing)

**Rating filter**:
"4 stars and up", "3 to 3.5 stars" or "Under 3 stars", beside the review order: only the reviews in that band. `?rating=high|middle|low` in the address. Code says `ReviewBand`.

**Half stars**:
A rating is 1 to 5 in halves, written with the rating slider (a star's left half is its half; the arrow keys move by a half) and shown as stars filled to the number (4.6 fills four and three fifths).

**Recent reviews**:
The newest reviews anywhere, ours and PlanetTerp's, on `/reviews`, each saying who and which course it's about.

**Reviews preview**:
In Schedule's course details, the popover (a sheet on phones) an instructor's "Reviews" button opens, wearing Reviews' mark: their rating, the grades sentence and their three newest reviews, all PlanetTerp's and credited "From PlanetTerp", then "View reviews", or while our Reviews pages are off, "Read all 88 on PlanetTerp" and "Review on PlanetTerp". Code says `ReviewsPreview`.
_Avoid_: reviews tab, summary

**Folded tabs**:
The family bar's product tabs at rest, on every page: the product you're on with its name, the others only their marks (on Home and Settings, every tab a mark). Hovering or tabbing to a tab opens that one tab's name. Code says `ProductTabs`.

**Most taken**:
The courses offered now that the most students have taken, by PlanetTerp's grade data. Listed on `/reviews`.
_Avoid_: popular, trending

**Recently reviewed**:
The courses and instructors with a new review on Terpsicle, by month. Listed on `/reviews`; it names pairs, never reviews.
_Avoid_: latest reviews

**Grade data**:
The admin page (`/admin/grades`) listing the fall and spring semesters whose grades aren't in PlanetTerp's data yet, with the words of a **grade request** and a place to note when each went out.

**Grade request**:
A Maryland Public Information Act request to the university's Office of General Counsel for a semester's grade distributions, one row per section. How PlanetTerp gets its grades.
_Avoid_: FOIA request (that's federal)

## Chat

**Chat's term**:
The one term Chat shows: of the terms Testudo lists whose rooms still take messages, the one in session, or between terms the next one to start. A winter or summer term counts only for someone with a class in it; for everyone else it's the fall or spring term in session or next to start. It moves on the day a term's rooms turn read-only. It isn't picked, and another term's chats can't be joined (the owner, 2026-09-29). The bar names it with its term tag. Code says `chatTerm`.
_Avoid_: current term, this semester (as a label); a term menu in Chat

**Past term's rooms**:
A term's rooms after Chat has moved on: read-only, and kept to read until they're deleted 60 days later. The last row of Chat's list says so, "Fall 2026 · read-only until Feb 19", for someone who had rooms that term, and opens its list (`/chat?term=202608`); a link naming the term opens its rooms the same way. Where you'd write: "This term's over. The rooms stay readable until Feb 19." Code says `pastChatTerms`.
_Avoid_: archive, old chats

**Room**:
A chat for part of a course, derived from the catalog. Nobody creates one, and nothing's stored for it until its first message.

**Course room**:
The room for everyone in a course, named **Everyone** under the course's code ("CMSC131 · Everyone" where no heading says the course), open to anyone signed in. Its link is `/chat/CMSC131/everyone`.

**Professor room**:
The room for one professor's sections, only when a course has more than one professor, named by their last name: **Sadeghian's Sections**. Its link is `/chat/CMSC131/pedram-sadeghian`.

**Section room**:
The room for one section, named **Section 0303**; when and where it meets is at the top of its Options. Only courses with two or more sections have them. Its link is `/chat/CMSC131/0303`.
_Avoid_: lecture room; a section's meetings as its name

**Room path**:
A room's link, `/chat/<COURSE>/<room>` (`everyone`, a section code, or a professor's slug), with a message to show in `?message=` (a message's link; older `?thread=` links land the same way). No term: Chat is only on Chat's term. Every name and link for a room comes from one module, `src/core/chat/room-paths.ts`; older `/chat?term=…&room=…` links redirect.

**Join line**:
One small line in a room's timeline for everyone who joined between two messages on one day: "Alex, Sam and 3 others joined", as GroupMe shows it. It replaces the list of people room info had. Code says `joinGroups`, `joinWords`.

**Tombstone**:
What's left of a message its author deleted after the room saw it: "Message deleted by author", with its name and time and no text or reactions. You can delete your own even once the room is read-only. One only its author saw (held, or still sending) goes entirely.
_Avoid_: "This message was removed" (that's moderation's, and only its author sees it)

**Options**:
A room's one button in its header (icon and label; the icon alone on a phone): what the room is, mute or unmute it, leave a course you joined, and What's allowed. It replaced room info.
_Avoid_: room info, settings

**Your rooms**:
The rooms the chat list shows: your main plan's (each section's course, professor and section rooms; a bookmarked course's course room) and the course rooms you've joined. Other sections' and professors' rooms aren't listed at all. A course whose room you opened without joining sits last until you join or leave it.
_Avoid_: locked rooms, a course's room tree

**Live list**:
The chat list keeping every row current as messages land, not only the open room's: each course in it keeps its course's socket open for your rooms there. Its fallback, while a socket is down, is the minute-long poll. Code says `useLiveList`, `listLive`.

**Rooms from**:
The picker in the chat list's header naming the plan a term's rooms come from, its main plan, with Schedule's mark ("Plan A ▾"; "Rooms from Plan A, your main plan" to a screen reader). Picking another plan there makes it main everywhere, with Undo. With one plan there's nothing to pick, so it doesn't show. Signed out, Chat says "the classes you add in Schedule", never "sync".
_Avoid_: chat plan (it's the main plan, since 2026-09-28)

**Join**:
What makes a course room yours when the course isn't in your main plan: it stays in your chat list, and you can write in it. Until then you read. "Leave" undoes it; "Join CMSC351 chat" in course details does it, for a course in Chat's term only.
_Avoid_: follow, subscribe (in the UI; the API calls it `chat/follow`)

**Reading bar**:
What sits where you'd write in a course room you haven't joined: "You're reading CMSC351 · Everyone", with Join. Joining puts the composer in its place. Code says `JoinBar`.
_Avoid_: read-only (that's a room nobody can write in anymore), preview

**Posting here**:
The one plain line under the composer until your first post in any room, leading into "What's allowed": your name is on everything you post, so posting answers to graded work is a bad idea. Neutral, never a lecture, and never "a bot checks your messages". Code calls it the room rule.
_Avoid_: rules, before you post (in UI)

**Starter**:
One of the two short first messages offered over the composer in a room nobody's written in ("Hi, everyone!"). It fills the field, and you send it. Code says `ROOM_STARTERS`.
_Avoid_: suggestion, template, icebreaker

**Mention**:
"@" and a classmate's name in a message ("@Hannah Lee"). Typing "@" offers the room's members; a mention of someone in the room notifies them, even in a room they muted. Someone who has left isn't notified, and neither is a classmate who shares their first name (their full name, as it's written).
_Avoid_: tag, ping

**Reply**:
A message that answers another, as Discord does it: it sits in the room's stream in time order, with a one-line **quote** of the message it answers above it (that message's author and the start of its words, or "Original message was deleted"). Choosing the quote jumps to the original. "Reply" on a message puts "Replying to Hannah Lee" over the composer. The answered message's author hears about it ("Hannah Lee replied in CMSC131 · 0303"), unless they muted the room or replied to themselves. Code says `replyTo`, `replyPreview`.
_Avoid_: thread, "Reply in a thread", "N replies" (threads were dropped for replies, 2026-12-07)

**Chat digest**:
The once-a-day email listing mentions and replies you haven't read ("3 unread in your class chats"). Off until you turn it on.

## Moderation

**Moderation**:
Screening reviews and chat messages, model first. In Reviews only unclear cases reach a person; in Chat none do (the owner, 2026-12-05).

**Visible**:
Everyone who can read the room or page sees it.

**Checking**:
Being screened. A review's button says "Checking…". A chat message being checked looks sent to its author, with no note; classmates get it once it passes.

**Held**:
A review waiting for a person. Chat has nothing held: see **Not posted**.

**Not posted**:
A chat message the rules, the models or the spam guard kept from the room. Only its author sees it, tinted yellow with one plain line ("Not posted: it looks like it isn't allowed in Chat.", or the spam guard's own), never red, and they can edit or delete it. Nobody reviews it. Code says `held` with reason `flagged`, `repeat` or `flood`.
_Avoid_: held for review, blocked, rejected (in UI)

**Help line**:
One quiet line under a chat message of yours that talks about self-harm: call or text 988, or reach out to UMD's Counseling Center. Only you see it, and the message is posted as usual.
_Avoid_: crisis banner, warning, resources popup

**Removed**:
Taken down after review: a review moderation or the owner removed, or a chat message the owner took down with the admin tools. Nobody sees the text; its author is told.

**Report**:
A signed-in person flagging a review or message, with a reason. In Reviews, enough reports hide it until a person decides. In Chat, a report hides the message for whoever reported it, at once and with Undo, and 3 different people's hide it from the room for good; nobody reads them. Chat reports are for abuse only: harassment or hate, a threat, sexual content, spam, someone's private info, or something else, chosen from the message's menu with no note.
_Avoid_: feedback (that's the feedback sheet's)

**Spam guard**:
Chat's check across courses: one person posting the same message in 3 or more courses' chats within an hour, or flooding many courses at once, isn't posted, and its author is told which. One course's rooms count as one course.
_Avoid_: burst (that's Reviews' rule for many reviews of one instructor)

**Moderation queue**:
Held and reported reviews waiting for the owner in `/admin`. It's meant to stay small. Chat never reaches it.

**Stop (an author)**:
The owner keeping whoever wrote a removed review or message from writing more for a while: reviews for 30 days, Chat for 7. Chosen through the item, so the owner never learns who; the person sees only when they can post again.
_Avoid_: ban, block (a block is the scheduler's)

**Admin**:
The owner, the only admin and moderator. Contact is admin [at] terpsicle.com.

## Plan

**Four-year plan**:
One person's courses laid out term by term through graduation, with a "Before" column for AP and transfer credit. Copy says "Plan"; people may keep a few.

**Shared four-year plan**:
A four-year plan opened from its share link at `/plan/shared`: read-only, readable without an account ("Shared four-year plan · Read-only"), with "Save a copy". Never carries grades.

**Term status**:
Where a term in a four-year plan stands: done, in progress or planned, worked out from the academic calendar. Not the catalog's active or archived.

**Version** (of a course):
A lettered code that is the same course: CMSC250H is CMSC250, ENGL101A is ENGL101. Testudo lists both with one title and the same set credits; a topics course's letters are different courses. In Plan a version meets what its course meets, and having both is a repeat ("CMSC250 and CMSC250H are one course"). Code says `versionOf`.

**Placeholder**:
A wildcard in a four-year plan ("CMSC4XX", "Any DSHS course"), counting 3 credits by default until you pick a real course. On the four-year grid it reads in words ("Any CMSC 400-level") where a course has its code.

**View schedule (from a semester)**:
In the ⋯ menu of every semester card Testudo lists, and a button in the Next term's header: opens the term's main plan in Schedule (or makes "Plan A" with the semester's courses when the term has none). Never a copy; while that plan is short, the menu says "2 of 4 have sections in Plan A". Schedule's term menu ends with "View four-year plan", the way back to the same semester.
_Avoid_: linked plan (it's the main plan, since 2026-09-28), placed (say "have sections")

**Four-year grid**:
Plan's canvas: Before UMD, then a group per school year ("Year 2", "2026–27") holding its semesters as cards, fall beside spring where there's room and one under another on a phone. A winter or summer is added from "+ Winter" and "+ Summer" at the end of the year's heading, and then is a card like the others, under the fall or spring it follows. Code says `Board`, `YearGroup`.
_Avoid_: board (in copy), columns (they're cards)

**Semester card**:
One semester on the four-year grid: a header (its name, Now or Next, its credits and its own GPA: "15 credits · 3.82 GPA"), a row per course (code, title, grade, credits) and "Add a course". A row's grade is a button that opens the grade picker: a dash where there's none yet, once the semester is under way or done. While you point at a card's header its credits slide over for its ⋯; a row's ⋯ takes its credits' place. On touch the card's always shows and a row has none (a tap opens a place with the same actions, a long press its menu). The Now card's edge is a step darker. Its cross-product links are in its ⋯ menu; the Now term's "View todos" and the Next term's "View schedule" are also a button in its header. At its foot, while the term's main schedule has sections of courses the card doesn't, is the **schedule line**. Code says `TermColumn`.
_Avoid_: column (in copy), tile

**Schedule line**:
A semester card's one quiet line about its schedule: "From Schedule A: CMSC330 and MATH240 aren't here. Add them". Schedule's Courses panel has the same line the other way ("From your four-year plan: …"). Each adds in one step, with one Undo; nothing is ever copied without a press. Code says `ScheduleLine` and `FourYearLine`.
_Avoid_: sync, import (nothing's copied by itself)

**Grade picker**:
Where a course's grade in Plan is set: a grid with a letter to a row and its + and - to either side, the marks with no grade points (P, S, I, NG, AUD) under them with a line saying what each means, and "No grade" once one is set. It opens from the course's row, the row's ⋯ and the course's panel: a popover, or a sheet on a phone. Code says `GradePicker`.
_Avoid_: grade menu, grade list

**Plan view**:
One of Plan's places, each a route. Two are tools on its rail: **Overview** (`/plan`, `1`) and Search (`2`). **Import** (`/plan/import`) is a reading page. A course opens over a view as a drill-in.

**Overview**:
Plan's first tool (`/plan`), and the one place that says where the plan stands: the plan summary, the GenEds it still needs, each a row that finds a course ("1 needed", "1 DSNL needed"), the ones it meets folded to a line ("5 complete, 1 in progress"), then its problems. The way to UAchieve, for a major's requirements, is at its foot. It replaced Progress and the Problems view.
_Avoid_: Progress, GenEd tab, dashboard

**Complete, In progress, Planned**:
How far along a credit or a GenEd is, in the words and the hues of UMD's degree audit: green, blue and purple (`--status-*`), on the credit meter and on Overview's dots. What the plan doesn't have yet is an empty track or an open ring, never red. Term status is where they come from, and code keeps its words (`done`).
_Avoid_: earned, done (in Plan's copy), unfulfilled

**Scoped search**:
Plan's Search opened from a semester card's "Add a course": Add puts courses in that semester, which a chip under the search box says ("Adding to Fall 2027") and its ✕ removes. Before anything's typed it lists the GenEds the plan still needs, as places to start. Without a scope, Add goes to the semester its menu names. The scope is `?semester=` in the URL.
_Avoid_: target (in copy)

**Before UMD**:
The four-year plan's first group, before Year 1: AP, exam and transfer credit, however many schools it came from, in one card of the same rows. It always counts as done. Empty, it's one row, "Add credit".
_Avoid_: Transfer column, semester 0

**Transfer credit**:
Credit from another school, AP or another exam (IB, CLEP) that your transcript lists before your UMD semesters. When Testudo names a UMD course it's that course; otherwise it's credit with its own title, credits and GenEds, like "AP CHEMISTRY, CHEM 1XX, 4 credits".
_Avoid_: outside credit, external course

**Counts as**:
The UMD course something Testudo can't match stands for: transfer credit given as "CHEM 1XX", or a code Testudo doesn't list anymore. It then meets prerequisites and repeats like that course, and still shows its own title. (Where Testudo says "or", "Counts as" also names the GenEd a course counts for.)
_Avoid_: mapping, equivalent (in the UI), override

**Course info**:
What you tell Plan about a course Testudo doesn't list anymore (an honors seminar that rotated out, an old topics course): its title, credits, the GenEds it covered and what it counts as, so they count. An import fills it from the GenEds the transcript prints; an honors code whose base course Testudo lists offers "Count it as MATH141". Testudo's own data wins once it lists the code.
_Avoid_: course details (that's the scheduler's course drill-in), override

**Transcript import**:
Pasting Testudo's unofficial transcript into Plan, on its own reading page: copy it, paste it, then check what will be added and "Add 14 courses". The paste never leaves the browser and is never saved; only the courses you add are, and grades stay private.

**Template**:
A hand-made starting four-year plan for a major, credited to its source. No page offers one any more (the owner, Dec 9: sample plans are gone); the Computer Science one is Plan's demo plan at `/plan?demo=1`, for demos and tests, as the scheduler's `?demo=1`. A plan that started from one keeps its record of it.

**GPA**:
A four-year plan's grade point average, worked out as UMD does from the grades in it: done and in-progress terms by default, for one term or through a term. Every attempt at a repeated course counts; AP and transfer credit never do.
_Avoid_: GPA estimate

**Projected GPA**:
The GPA with what-if grades set in planned terms counted too, in the plan summary. A what-if grade shows muted on its course's row, and gives its semester a GPA.
_Avoid_: target GPA, expected GPA

**Avg GPA**:
A course's average grade across every grade PlanetTerp has for it, all instructors: the label in course details' facts card. Short, so the card's three labels share one line; not a plan's **GPA**.
_Avoid_: Average GPA (it wrapped alone at the 320px sidebar), course GPA

**Plan summary**:
The head of Overview, and the one home of the plan's totals: "51 of 120 credits" over one meter, how many are complete, in progress and planned as its key, and the GPA in the corner once there's a grade. A phone's resting drawer, and Search as you add, say the credits alone. A shared four-year plan has one too, with no GPA. Code says `PlanSummary`.
_Avoid_: summary line, dashboard, stats bar

## Todo

**ELMS feed**:
A student's ELMS calendar link (an `.ics` URL). It's a secret: stored encrypted, never shown back, never logged.
_Avoid_: ELMS password, access token

**Item**:
One assignment, quiz or event from the feed, with a due time and a done mark. Copy calls it a **deadline** ("Added 3 deadlines from the file").
_Avoid_: item (in the UI)

**File import**:
"Add a calendar file": an `.ics` the student exported, read in the browser. Its items say "From a file" and don't update.

**Week** (Todo's):
Todo's one view: Monday to Sunday, so a Sunday-night deadline ends its week, each week a URL. On a phone, the same days one under another.
_Avoid_: calendar view, month, list, agenda, planner, schedule (that's the scheduler)

**Sidebar** (Todo's):
Todo's workbench sidebar, beside the week: Add a task, No date, and This week (a bar for the week and one per course). On a phone it's the drawer, which at rest says "Your tasks · 3 of 10 done" beside a + that adds a task.
_Avoid_: side panel

**Composer**:
The form that adds and changes a task in Todo. It reads the date, time and course from the words ("PS3 due fri 11:59pm cmsc351"), marks them, and shows them under the field in controls that change them. It's in the panel, on a day or a task pressed on the week, and in a sheet on a phone. In copy it's just "Add a task".
_Avoid_: quick add, natural-language input (in the UI)

**Hidden course**:
A course the student hid in Todo ("Hide CMSC216", in its row's ⋯ or an item's), for what the feed carries that they don't want, like a club. Its items show nowhere and count in nothing, "Due tomorrow" included. Its row stays, saying "Hidden"; a press shows it again.
_Avoid_: muted, archived

**Confetti** (Todo's):
What leaves a bar's filling end in Todo's sidebar when a check finishes it: a few in the course's color for a course, the most for the whole week. Only a check sends it; under Reduce Motion the row flashes instead. Code says `burstConfetti`, `useCelebrate`.

**This week**:
The week by course in Todo's panel: the whole week's count and bar, then each course's ("3 of 5"). A press shows that course's items alone, and "Show all" brings the rest back.

**Own task**:
A task the student types in Todo's composer, with an optional due date, time and course. It says "Yours" where the feed's items say "From ELMS", is kept on our server, and never goes to ELMS. Copy calls it a **task**.
_Avoid_: custom todo, personal item, reminder

**No date**:
Where own tasks without a due date go: a section of Todo's panel, and on a phone a part of the week's list.

**Overdue**:
A deadline or task not done and past its due: one due at a time is overdue once that time has passed; one due any time that day, only once the day has. It says so in a word, "Overdue", beside its time, in the warn color, on every card in Todo; in its first minute, "Due now", it's neither said nor colored. Done is never overdue, and neither is an event (a lecture, an exam): once it's past it's **over**, and keeps its day and time. Code says `isOverdue` and `isOver`.
_Avoid_: late, past due, missed

**Due tomorrow**:
Todo's one notification: at 6pm in College Park, one push listing what's due the next day and not done. Connecting ELMS turns it on.

## Working on Terpsicle

**Owner**:
The person who decides what Terpsicle is. Owner decisions in `docs/decisions.md` are principles; agent ones are defaults.

**Preview**:
A PR's own deployment at `pr-<n>-terpsicle.zsrobinson.workers.dev`, with its own database, production data files, no crons, and sign-in through test mode.

**Test mode**:
Sign-in with fixture people (Test Student, Test Classmate, Test Admin) instead of Google, only on previews and localhost.

**Flag**:
A product's on switch in production (`REVIEWS_ENABLED`, `CHAT_ENABLED`, `TODO_ENABLED`, `PLAN_ENABLED`).

**Page kit**:
The shared pieces every product's pages are built from: page header, page widths, view switch, first-visit template, list row, card, page section, loading and error states, and the form controls. Shown in every state at `/admin/kit`.
_Avoid_: design system (that's the whole line from tokens to pages)

**Haptic**:
The tick an iPhone plays when a finger taps a kit control: a segment, a view, a switch, Undo, and later a tab, a menu item or a sheet's grabber. The kit decides which controls tick; feature code never does. Only a tap can tick, never a drag, a long press or a result. Code says a control's `haptic` prop, and `HapticTap` inside the kit.
_Avoid_: vibration, buzz

**Emphasis level**:
How much a line of text says "read me first": **Title**, **Heading**, **Label**, **Secondary** or **Meta** (`emph-*`, docs/DESIGN.md §7.8). Darker and bolder is more important, and a heading is never lighter than what it heads.
_Avoid_: hierarchy color, text style

**Section band**:
The tinted strip, with a hairline above and below, that heads a section in a workbench page's sidebar or panel (Schedule, Chat, Plan, Todo). A group inside a section gets a lighter band. Reading pages (Home, Reviews, Settings) have no bands; larger type heads their sections. Code says `SECTION_BAND`, `SectionHeader` and `GroupHeader`.
_Avoid_: section bar, header strip

**Page width**:
How wide a page's column is, picked by how it's read: **note** (560), **text** (720), **wide** (1120, a page of words in two columns), **app** (1120) or **full** (edge to edge). A note, text or wide column is centred, and a page's loading skeleton and its error stand in its own. A page picks one and never invents its own.

**First visit**:
What a product shows before there's anything of yours in it: its mark, a headline, one sentence and its actions, the same template in all five. Where it's the whole page (Plan's), it's a **start page**, as a **signed-out page** is. Two paths are one filled button and one outlined, never two of a weight. Schedule's sits on the canvas of an empty plan ("Plan A is empty"); Plan's is "Start your four-year plan". Code says `EmptyState`, or `StartPage` for the whole page.
_Avoid_: onboarding, welcome screen

**Start page**:
A product's whole page before you can use it: its **first visit**, its **signed-out page**, or "Chat isn't open yet". One composition: the mark a fixed way down from the sheet's top, the title, one sentence, the actions, then words or an **example**. Code says `StartPage`.
_Avoid_: landing page (that's `/`), hero, splash

**Example**:
A sample of what a product makes, drawn under its first visit with the label "Example" so it's never taken for yours: Todo's sample week. Nothing in it can be pressed. Code says `EmptyExample`.
_Avoid_: preview, demo

**Signed-out page**:
What a product that needs an account (Chat, Todo) shows signed out: a page title naming what you get, one sentence, Google's button and, where there is one, an **example**. The one place Google's button appears outside `/signin`'s own page. Code says `SignedOutPage`.
_Avoid_: sign-in wall, gate, paywall

**Load rule**:
How much an agent may run locally: `tsc` once, biome on changed files, the relevant tests with one worker. CI is the verdict.

**Quality gate**:
The CI job ("Screens") that captures every state of every screen at a phone's and a desktop's size, light and dark, and fails a PR on a mechanical UI slip: covered or clipped text, a second filled button, sideways scroll, axe, layout shift, a missing or extra `<h1>`, something painted behind Google's G.
_Avoid_: visual regression (nothing is compared to a saved picture)

**Screen state**:
One way a person can meet a screen (filled, empty, loading, signed out, signed in, error, offline, long names), listed in the gate's registry (`e2e/screens/registry.ts`). Every route declares six: empty, loading, error, signed out, offline and full, or says in a **waiver** why one can't occur there. A **capture** is one state at one size in one theme.

**Known failure**:
A gate finding listed in the registry with the reason it waits, so CI can pass while it's tracked. It's deleted once fixed, never added to quiet a check.
