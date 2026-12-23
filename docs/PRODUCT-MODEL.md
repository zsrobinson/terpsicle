# Terpsicle: the product model

Dec 7, 2026 (v2, a clean sheet; it replaces an earlier draft that never landed in the repo). Written from the owner's design rounds and picks, the motion spec, and the repo at `main` (101ae50: CLAUDE.md, CONTEXT.md, COHESION, DESIGN, UX-PRINCIPLES, ACCESSIBILITY, QUALITY-GATE, decisions.md, the scheduler README, `src/routes`, `src/components/ui`, `e2e/screens/registry.ts`) and the live screens as of Dec 7.

It is the design source of truth for the redesign it plans (§8). `docs/COHESION.md` stays the checklist, and `docs/decisions.md` records each call as it's built. The `design-critic` agent (`.claude/agents/design-critic.md`) reviews UI PRs against `docs/RULES.md`, which wins over this document for how anything looks (2026-12-18).

This is a document, not a mockup. Every layout below uses the existing kit (Base UI in Rhea's shapes, Flexoki tokens, Geist, Tailwind tokens) and is meant to be built on a preview branch and captured by the Screens job before anyone judges it. Where today's structure blocks a better design, it says "replace", and the build plan carries the replacement.

What the earlier draft got wrong, in one line: it made the course a place of its own (a Courses hub and course pages). The owner's reaction to 19C, "entirely different pages that don't feel like they're in the app", is the correction, and it turns out to be the theory.

---

## 1. The theory

### What Terpsicle is for

Terpsicle is where a UMD student decides what to take and then lives with the decision. It is a tool for deciding, not a site for looking things up. PlanetTerp and Testudo are where you look things up; Terpsicle is where the looking-up happens next to the thing it changes.

That gives the one rule everything else follows from:

> **Yours on the canvas, the university's beside it.**
> Every screen shows something of yours (a week, four years, a week of deadlines, a room) and, beside it, the catalog facts that bear on it. The catalog never gets a place of its own, because a fact about a course only matters next to the decision it changes.

This is why 19A is right and 19C was wrong. A course page shows the university's data with nothing of yours on screen, so it felt like another site. A drill-in shows the same data beside your week, with every section drawn on it. Same facts, but now they answer "should I take this, with whom, when?" instead of just existing.

### The objects

Two families, as in v1. This part held.

**The university's (read-only, the same for everyone, exactly as Testudo and PlanetTerp have it)**

- **Course** (`CMSC351`): credits, prerequisites, GenEds, offering pattern, grades.
- **Term**: a semester. One is tagged **Now**, one **Next**.
- **Section**: a course in a term, with meetings, seats and an instructor.
- **Instructor**: ratings, grades, history, PlanetTerp's reviews.

**Yours (editable, saved on the device, synced when signed in)**

- **Four-year plan**: courses and placeholders per semester, plus Before UMD, with grades once a semester is over.
- **Plan** (Plan A, Plan B): sections, blocks and bookmarks for one term. One per term is the **main plan**.
- **Seat watch** and **Registered**: marks on a section in a plan.
- **Deadline** and **task**: hang off a course in the Now term.
- **Room** and **message**: derived from the Now term's main plan.
- **Review**: what you say about an instructor once a course is over.

### The spine: one course list, seen from four distances

A student has one real thing: the courses they take, term by term. Each product is that list at a different distance from today.

| Distance | Question | Product | Canvas (yours) | Beside it (the university's) |
|---|---|---|---|---|
| The degree | Do my semesters add up? | **Four-year** (today "Plan") | Semesters as cards | Offering patterns, prerequisites, GenEds, credits |
| The term | Which sections, and can I get them? | **Schedule** | The week of one term | Sections, seats, instructors, grades, walk times |
| The week | What's due? | **Todo** | This week's deadlines | ELMS |
| The moment | What are my classmates saying? | **Chat** | A room | The people in your sections |
| Afterwards | How did it go? | **Reviews** | Your finished courses | PlanetTerp's ratings and reviews |

**Home** is the nearest distance of all: today, plus one line from each of the others, ordered near to far.

A course moves down this table over its life: planned in a semester (Four-year), given a section (Schedule), lived (Todo, Chat), graded and reviewed (Four-year's grade, Reviews). The products aren't five peers that happen to share a bar. They are one list at five zooms, and a course is the thread through them.

Three things follow at once, and each is a present complaint:

1. **Zooming must be visible and two-way.** A semester card in Four-year and a term in Schedule are the same commitment. Each names the other in the same place, every time: the semester card's menu, and the Next term's header, say "View schedule" (for terms Testudo lists); Schedule's term menu ends with "View four-year plan". Today the link is one-way and occasional, which is most of why Plan "feels a little weird": it looks like a second scheduler rather than Schedule's zoom-out.
2. **Farther feeds nearer.** What you planned in Four-year is offered first in Schedule ("Add MATH141 and CMSC132 from your four-year plan"). The main plan's courses are Todo's and Chat's courses. A finished term's courses are what Reviews and Four-year's grades ask about. Nothing is typed twice.
3. **The layout is the same at every distance**, because the rule is the same: your canvas, with a panel of catalog and tools beside it. The workbench (rail, panel, canvas) is not "the scheduler's layout that Plan borrowed". It is the rule drawn as a layout. That tests the spine the owner asked to have tested: it holds, but for a better reason than history, and the reason prunes it (§2, the rail test).

### One word, one meaning

"Plan" names two things today (Plan A, and the green product). The glossary needs a carve-out for it and the screens show the cost: "Add to Plan A" under a tab called Plan. Under the model the green product is the four-year plan and nothing else, so its tab reads **Four-year** and "plan" alone always means Plan A. (Question 1. The rest of this document says Four-year.)

---

## 2. The frame

One frame. Nothing renders outside it except the marketing page at `/` on a first visit, and `/oauth/consent`.

### 2.1 Two page kinds

| Kind | What it is | Who uses it |
|---|---|---|
| **Workbench** | A canvas of yours, a panel beside it. Width: full. | Schedule, Four-year, Todo, Chat |
| **Reading page** | One column of rows and sections. Width: note 560, reading 720 or app 1120, from the kit. | Home, Reviews, Settings and its sections, Sign in, Import transcript, the missing page, Privacy, Terms of use, Agents |

There is no third kind. In particular there is no "catalog page": a course or instructor always opens in a workbench's panel (§2.6).

**The workbench, exactly.** Left to right on a desktop: the **rail** (only where there is more than one tool: Schedule, Four-year), the **panel** (360px default, resizable, one shared width across products as today), the **canvas**. The panel has a fixed anatomy: a 48px header (the tool's name, or Back and the object's name in a drill-in), one scroll area, an optional pinned footer for the panel's one action. Todo's panel is its sidebar (ELMS, Add a task, the week by course). Chat's panel is the room list. Same component, same width, same header height, so moving between the four products changes the canvas and the panel's contents and nothing else.

**The rail test.** A tool earns a rail tab only if (a) the canvas changes while you use it and (b) you come back to it. Fails (a): it's a page. Passes (a) but not (b): it's a panel view opened from a menu or an empty state, with Back, not a permanent tab. This cuts both rails:

- **Schedule: seven tabs become five.** Courses, Search, Generate, Problems, Register. **Blocks** moves into Courses as its last group ("Blocks", with "Add a block"): a block is a thing in the plan, like a course. **Travel** moves into Problems as a second group ("Walks", the day's connections with times), and a connection still opens from the gap between two classes on the canvas; its drill-in and map are unchanged. Shortcuts become `1` to `5`. (Question 4.)
- **Four-year: five tabs become two.** Overview (credits, GPA, the GenEds left and the problems: where the plan stands) and Search. **Samples** is a panel view opened from the first visit and the plan's menu (it previews on the canvas but is used once). **Import** is a reading page (it has steps and draws no canvas until its last one).

### 2.2 The top bar (desktop, from `md`)

One 48px bar, as merged in #364 and #373. Left to right:

1. Wordmark (goes Home).
2. Product tabs: marks, the current one a tinted pill with its name. Hover or focus opens a tab's name to its right, over the divider and the context, which fade out under it and never move (the owner's 9/29 pick; the one hover-reveal in the app, allowed because it never moves the target under the pointer).
3. A divider, then the **context slot**. It answers "which thing of mine, at which time" and holds nothing else: term tag and plan tabs in Schedule; the four-year plan's name in Four-year; the week's dates with Back, Today, Ahead in Todo; the room in Chat; the page's name on reading pages.
4. The **status slot** (workbenches only): the save dot (§6.1), then the problem count in Schedule. Fixed widths, reserved at first paint.
5. Share (an icon, workbenches that share).
6. The account cluster, identical everywhere: Feedback, bell (signed in), coffee, account.

**Removed:** the magnifier (it belonged to Search everything). Credits leave Four-year's bar (they live once, on the canvas). "Saved in this browser" as bar text leaves (the dot carries it).

**Tab order follows the spine, not color:** Schedule, Four-year, Todo, Chat, Reviews. The pair you plan with, the pair you live with, then looking back. Schedule stays first because it's the front door and works signed out. (Question 3.)

**No shift, by construction.** The bar paints from a **frame snapshot**: a small synchronous record (term label, plan names, panel width and open state, signed-in or not, save state) written to `localStorage` on every change and read in the head script that already sets the theme. First paint equals settled. Whether you're signed in is the server's word first: a page asked for with a session is marked so in its HTML (`src/routes/__root.tsx`), so a browser with no record yet holds the account's place and never offers "Sign in". Anything the snapshot doesn't know has a fixed-width slot with tabular figures. This is the fix for every `frame-shift` known failure.

### 2.3 Phones (below `md`)

- **Bottom tab bar**, 17B's form (icons, the current tab a named pill, its animation kept; #398): Home, Schedule, Reviews, Chat, Plan, Todo, in color order (docs/decisions.md, "Phones get a tab bar", amended 2026-12-22).
- **Top bar**: the context slot only (the left is never empty), then Share where there is one, then the account. No magnifier.
- **A workbench on a phone** is the canvas with the panel as a bottom **drawer**, only where you need to see the canvas while using the panel (Schedule, Four-year, Todo). The drawer has three detents and rules for each:
  - **Peek** (56px above the tab bar): one row, the tool's name and its one-line status ("Courses · 4 courses, 14 credits"). The drawer rests here whenever its tool is empty or you've just navigated. It never covers an empty state.
  - **Half**: the panel, with the canvas above still showing what the panel previews (ghost sections).
  - **Full**: the panel alone; the tab bar steps aside.
- **The drawer's header is one row.** Base view: the **tool strip**, which is the rail turned sideways, drawn with the same component as the tab bar (icons, current tool a named pill, the same sliding motion). Five tools fit 390px. Drill-in: Back and the object's name, replacing the strip. The panel under it has no title row of its own: its counts and its ⋯ are its first line. The strip ends in Schedule's Day | Week, and so does a drill-in's Back row (a generated schedule's ends in "‹ 3 of 176 ›" instead). Today a drill-in stacks two header rows ("‹ Search ▾" over "‹ Search CMSC351"); that goes. Replace the "Courses ▾" tool menu and the separate Search button: a menu hides the tools, and the strip shows them.
- **Chat on a phone** doesn't need both at once, so the panel is the page (your rooms) and a room pushes over it. **Todo on a phone** has the drawer: the week's list is the page, and the panel ("Your tasks · 3 of 10 done", with a +) rests under it. Both are the same rule applied honestly: a drawer only when the canvas must stay visible.
- Push and pop are the only navigation that moves (§5).

### 2.4 ⌘K

⌘K (Ctrl K on Windows) opens or focuses **the search of the product you're in**. No global palette, no results box over the page.

| Where | ⌘K does |
|---|---|
| Schedule | Opens the Search tab, focuses its box (same as `/`) |
| Four-year | Opens its Search tab, focuses its box |
| Chat | Focuses the course finder at the top of the room list |
| Reviews | Focuses its search field |
| Home, Todo, Settings, reading pages | Nothing |

On a phone's hardware keyboard the same; the drawer opens to half. The shortcut shows in each search field's tooltip and in the 13C key list. `src/features/palette`, `search-everything.tsx` and the glossary's "Search everything" are removed (§6.5).

### 2.5 Account and settings

**One account control, last in the bar, at every size.** Signed in: your initials in a circle. Signed out: a labeled "Sign in" button (outline, never filled; its icon alone under 431px, quiet like the bar's other icons) that goes to `/signin`, with a "More" (⋯) menu beside it for the rest, as today where sign-in is off.

**The account menu** (the kit's `ActionMenu`: a menu from `md`, a sheet below), top to bottom:

1. Your name and UMD address (text, not a control).
2. One status line, the long form of the save dot: "Saved to your account · 2 minutes ago", or "Saved in this browser", or "Offline. Changes stay on this device until you're back." This is where a phone reads sync state.
3. Settings.
4. Theme: a three-segment control (System, Light, Dark) in the row, not a submenu.
5. Install Terpsicle (only where the browser offers it).
6. On phones only: Send feedback, Buy Terpsicle a coffee.
7. About: Privacy, Terms of use, AI agents (the shared legal items).
8. Sign out.

No avatar picture, no plan or badge, and the Beta words sit in its About group (2026-12-18; "Early access" until 2026-12-21). Notifications stay on the bell. Signed out, the ⋯ menu is rows 3 to 7.

**Settings** stays 15B: a reading page listing sections, each its own page (`/settings/account`, `/notifications`, `/seat-alerts`, `/travel-times`, `/connected-apps`, `/your-data`). Product-specific settings live there, never in a product's panel, with one exception: a setting you'd change while looking at the canvas (Generate's filters) is a tool, not a setting.

### 2.6 How a course opens (19A)

**A course opens in the panel of the workbench that can act on it.** One component, `CourseDetails` (`src/features/course-details`), in both workbenches:

- **In Schedule**: `/schedule/course/CMSC351`. The panel shows the details; the canvas shows every section as a ghost; the canvas hint says what a click does (on a phone, the drawer does, at the end of its Back row). One Back returns to where you came from (Search, Courses, Generate, Problems).
- **In Four-year**: `/plan/course/CMSC351` (new route; today it's selection state). The panel shows the same details with the offering strip leading; the canvas rings the semesters where the course sits or could sit.
- **From Home, Todo, Chat and Reviews**, a course code is a View link (with Schedule's mark) to Schedule's drill-in in that course's term. These products can't act on a course, so they hand it to the one that can, visibly.
- **Old `/courses/CMSC351` links** redirect to `/schedule/course/CMSC351` in the term students are registering for, with Search as the base view so Back stays in Schedule. `?view=sections|instructors|grades|about` becomes an anchor in the one scrolling panel.

**The details panel, top to bottom** (one scroll, no tabs; UX-PRINCIPLES §3 on the cost of tabs):

1. Header: code (mono, semibold), credits, title as the `<h2>` (the page's one `<h1>` is the product's).
2. The product's one action for this course. Schedule: none filled; each section row has its own add control. Four-year: "Add to Fall 2027" (the semester you came from, or the first that fits), outline until it's the screen's only action.
3. The facts, one to a row: Gen-eds, Offered, Avg GPA, Open seats (on a phone, its "3 sections ↓" jumps to the list, in Schedule), then "Seats as of 10 minutes ago · Check Testudo" under them.
4. Prerequisites, restrictions, the description (clamped, "More" expands on click).
5. Sections, grouped by instructor, each group with the instructor's rating, reviews and GPA on a line under the name (Schedule only; Four-year shows who usually teaches it).
6. Grades (PlanetTerp, credited), then the reviews preview with "Read reviews on PlanetTerp".
7. Ways out where their facts are: Check Testudo under the facts, PlanetTerp with the grades. The "Course page" link is gone.

An **instructor** opens the same way: a drill-in from a section group's name, one Back.

---

## 3. Every page, by route

Conventions used below. **States** every route declares in the registry: *empty, loading, error, signed out, offline, full* (many items or long names). Shared behavior, stated once:

- **Loading** is the final layout with static skeleton rows in the real rows' geometry (no pulse, no spinner), shown only if data takes over 150ms. Row counts come from the frame snapshot where known.
- **Error** is the kit's `InlineError` in the place the content would be, with Try again. Never a banner, never red chrome.
- **Offline**: anything already on the device works and is editable. The save dot turns amber. A fact that can go stale says its time where it's shown. A control that needs the network stays where it is and says "Needs a connection" in its tooltip and in one muted line beside it. No toast, no banner.
- **Signed out** is one template (§4.4), except Schedule and Four-year, which work fully signed out.

### `/` (marketing, first visits only)
- **Purpose**: say what Terpsicle is to someone who has never seen it. Returning people skip it.
- **Change**: it repeats its filled "View schedule" at the end. The closing one becomes an outline button. Otherwise untouched; it's outside this model's scope.

### `/home`
- **Purpose**: the nearest thing on your schedule, what's due and who wrote, then one line from each farther distance. An index, not a dashboard.
- **Desktop** (two columns at 1120, always: the owner's two-thirds and one-third): the header is the date as the `<h1>` ("Monday, December 7") with the status line "Week 15 of Fall 2026", which also says how today stands when no class of today's is listed ("No classes today", "Today's classes are done", a break's name). Left, **Now**. First what your schedule leads with (`homeDay`): today's classes while any are left, the next one tagged, walks between; once they're over, the next day with some, under its own name ("Tomorrow", "Monday", "Back Monday, March 22"); between terms, the term to come, its plan's credits and problems and its first day's classes; with no schedule for it, that term with "Build your schedule". Then This week (a row per class: its next deadline with its checkbox, "Due in 2 hours", "Overdue 8pm", and "3 of 5 done" for a class with more than one thing due; on Saturday and Sunday also what's due in the next six days, titled "This week and next", and on Monday what was missed on Sunday, neither in the count) and Unread chat. Once a term's classes are over, This week and Unread chat come before the term to come: work is still due. Right, **Next and beyond**, near to far: the Next term's main plan (credits, problems, seats that opened) unless it leads, Four-year (credits, GenEds), To review (finished courses' instructors), then Set up, a row for each thing not set up yet. A part with nothing in it isn't there. Each section header carries its product's mark, and one View link where nothing in the part already goes there.
- **Phone**: one column in the same near-to-far order.
- **Primary action**: "Build your schedule", only when there's no schedule to lead with. Otherwise none: its controls are View links and checkboxes. What isn't set up is a row each in Set up, the page's last part, signing in first, Todo's and Chat's last; no filled button among them. Planning the next term is one of them only in registration season.
- **States**. *Empty* (no plan anywhere): the same page, led by the term to build, with Set up beside it. *Signed out*: what leads and the Next plan work from the device; the sections that need an account are Set up's sign-in row, not one each. *Loading*: each section reserves its rows; a late section fills its own rows and never pushes another. *Error*: per section; a part that fails shows, saying so and with Try again, even where the last visit left it out. *Offline*: seats line shows its time; chat counts show as of last sync. *Full*: a day lists all its classes; This week at one row per class; long course titles truncate with a tooltip.
- **Changes and why**: the date as title (one `<h1>` naming the object in view); the page never opens on a part saying it's empty; what isn't set up is a row each at the very end, so a row that arrives late moves nothing; a count is remembered only once settled, and what's under a part that could still grow waits for it (`homeShape`); sections ordered by the spine so Home teaches the model.

### `/schedule` and its tools
`/schedule` opens the last tool (Courses by default). The frame is §2; the canvas is the week (Day or Week on a phone).

**`/schedule/courses`** (tool 1)
- **Purpose**: what's in this plan.
- **Panel**: header "Plan A" with "14 credits · 4 courses" beside it: the one home in Schedule for the plan's credits, so they come first and a narrow panel cuts the count. Groups: Courses, Bookmarks, Blocks (with "Add a block"). A draft says "Draft" and names the main plan in one line. When the four-year plan has courses for this term that aren't here: one row group at the top, "From your four-year plan", listing them with one "Add" each and "Add all".
- **Primary**: none when filled.
- **Empty (the first visit, redone)**: the `EmptyState` sits **on the canvas**, centered over the real, faint week grid. Nothing is behind it: no example week, no dashed card. Mark, "Plan A is empty", one sentence ("Search for a course, or tell Generate what you need."), primary **Search for a course**, outline **Generate plans**. When the four-year plan has this term's courses, the primary becomes "Add MATH141 and CMSC132" with "From your four-year plan" as the sentence, and Search becomes the outline. The panel says "No courses yet" and nothing else. On a phone the drawer rests at peek, the empty state fills the canvas, and Day/Week doesn't show until there's a class.
- **Other states**. *Loading*: the grid and the panel header paint from the snapshot; rows are skeletons in the snapshot's count. *Error* (catalog failed): `InlineError` in the panel; the canvas still draws saved sections from the device. *Signed out*: identical; only seat watch asks for sign-in, at the moment you use it. *Offline*: fully editable; seats carry their time. *Full*: 8 or more courses scroll in the panel; the calendar's blocks shorten by rule (§6.8, item 7).
- **Changes**: empty state moves from the panel to the canvas (the canvas is the subject; fixes the overlap, the clipped "Example", and two filled buttons at once); Blocks joins this panel; credits live here and not in the bar.

**`/schedule/search`** (tool 2; ⌘K and `/`)
- **Purpose**: find a course and try it.
- **Panel**: the search field (sticky), filter chips, results as rows (code, title, credits, a fit word, open seats). A row click opens the drill-in. Focusing a row with arrows previews its sections as ghosts; hover does not expand anything.
- **Empty**: before typing, recent searches and "From your four-year plan" if any. No results: "No courses match 'cmsc 9'", one line on what the box accepts.
- **Loading / Error / Offline**: results skeletons; `InlineError`; offline searches the persisted catalog and says "Catalog as of Dec 7, 2:10 PM" once under the field.
- **Changes**: none structural. It gains ⌘K.

**`/schedule/course/$code`** (drill-in): §2.6. *Full*: 92 sections group by instructor, collapsed past the first three groups, with "Only fits" on by default. *Error*: `InlineError` under the header; Back still works. *Empty* (not offered this term): the offering strip and "Not offered in Spring 2027", with "View four-year plan" to place it in a term when it runs.

**`/schedule/generate`** and **`/schedule/result/$resultId`** (tool 3)
- **Purpose**: say what you need, get whole plans.
- **Today's problem** (the live screen, Dec 7): a settings form in a sidebar beside a blank week, six rank chips with "click again to count double", and a disabled filled button at the bottom. Nothing on the canvas changes while you fill it in.
- **Panel, rebuilt**: (1) **Courses to fit**, pre-filled from the open plan and the four-year plan's semester, each a row with remove that opens the course, plus one add field. A row with nothing to open (a level, a gen-ed, a course not offered) doesn't light up under the pointer. (2) **Filters** as settings rows, the three most used showing (No classes before, Days off, Only open seats); "More filters" expands on click to the rest. (3) **Prefer**: one `Select` (Compact days, Fewer days, Later starts, Best-rated, Higher GPAs, Safest seats), replacing the six chips and the double-count trick. (4) A pinned footer with the one filled button, **Generate plans**. With no courses it isn't disabled: it reads the same and, pressed, focuses the add field with "Add a course first" beside it.
- **Results** replace the form in the same panel (Back reads "Edit"): rows with a one-line summary each. Arrowing through rows previews each on the canvas as ghosts, so the canvas is live the whole time. A result's drill-in has "Add as Plan B" as the screen's primary.
- **States**. *Empty results*: "No plan fits all five. CMSC351 and MATH240 always overlap." with the one-click loosenings as rows. *Loading*: a count line ("Checked 1,240 of 8,000") in the results header, no spinner over the canvas. *Offline*: works on the persisted catalog, with its time.
- **Changes**: the form becomes rows on the kit, the canvas previews throughout, one primary. This is the screen the owner called out; the fix is the rail test applied (a tool must change the canvas while you use it).

**`/schedule/problems`** (tool 4), **`/schedule/connection/$connectionId`**
- **Purpose**: what's wrong and what it costs to fix. Two groups: Problems (each with its Fix), Walks (each day's connections with times; a row opens the connection drill-in and its map).
- **Empty**: "No problems in Plan A." Walks still lists. **Changes**: Travel's tab folds in here (the rail test: it's the same check, read the same way). `/schedule/travel` redirects.

**`/schedule/register`** (tool 5)
- **Purpose**: registration day. Sections in order, codes to copy, Registered marks, seat watches, then Add to your calendar.
- **Primary**: "Copy all section codes". **Empty**: "Nothing to register for yet" with a View link to Search. **Signed out**: everything works; "Watch" opens sign-in at the moment of use, then resumes. **Offline**: Copy works; Watch says "Needs a connection".

### `/plan` (Four-year) and its tools
The canvas is the four-year grid. The rail is Overview, Search.

**The four-year grid (the canvas)**
- The canvas starts with the semesters: the plan's totals are Overview's, beside it.
- **Before UMD**, then **years**, as groups: a quiet heading ("Year 1", "2026–27") over cards, fall beside spring. "+ Winter" and "+ Summer" are small buttons at the heading's end; an added one is a card under the term it follows.
- **A semester card**: the term's name, its term tag (Now, Next), its credits and its GPA. Then one line per course: code (mono), title, the grade (a button; a dash where one can be set), credits; ⋯ takes the credits' place on hover and focus, and isn't there on touch, where a tap opens a place with the same actions and a long press opens the menu. A placeholder reads "Any DSHU course". Then "Add a course". Cross-product links are in the card's ⋯ menu, and one is a button in the header of the Now and Next terms. While the term's main schedule has sections of courses the card doesn't, its last line says so, with "Add them": the reconcile row of Schedule's Courses panel, the other way (question 5).
- **The Now term**'s edge is a step darker. A done term's name stays ink, as every heading does (docs/DESIGN.md §7.8): its grades say it's done. A problem is a small glyph beside the grade, never a tint on the row.
- **Interactions**: clicking a course opens its drill-in in the panel and rings where else it could go. "Add a course" opens Search scoped to that semester ("Adding to Fall 2027" as a chip in the search header, removable). Courses move by drag, and by "Move to…" in the row's ⋯ or the semester in its drill-in (the same list, so drag is never the only way; WCAG 2.5.7). Every change has Undo.
- **Desktop widths**: two cards per row from 1024px, the panel open or not; at 1440 with it open each card is about 480px, which holds code, title and credits on one line.
- **Phone**: one column, cards stacked. The bar shows the plan's name and its count of problems. The drawer rests at peek and says the credits ("Overview · 51 of 120 credits"), which nothing over it does.

**`/plan` (Overview, tool 1)**: where the plan stands. The plan summary: the credits, one slim meter in three colors with its key (complete, in progress, planned), and the GPA in the corner, only once there's a grade. Then the GenEds still needed, each a row that searches for its courses, with the met ones folded to one line. Then the problems (prerequisites out of order, a course in a term it doesn't usually run, a light semester), each with a Fix; the bar's count opens here. The way to UAchieve, for a major's requirements, stays at the foot.

**`/plan/search`** (tool 2; ⌘K): the same course search as Schedule's, one engine, one row. Its add control reads the scoped semester, with the plan's credits beside it. Rows say when the course runs ("3 cr · Fall and spring") instead of seats. Before anything's typed it lists the GenEds still needed.

**`/plan/course/$code`**: §2.6.

**`/plan/problems`**: gone, taken in by Overview; old links go to `/plan`, their semester kept.

**`/plan/samples`**: gone (docs/decisions.md, "Sample plans are gone; Plan starts empty or from a transcript"); old links go to `/plan`.

**`/plan/import`** (reading page, 720): the transcript steps, each a section; the last step shows what will be added as a list, with "Add 14 courses" as the primary. The transcript stays in the browser, said once.

**`/plan/shared`** (`plan_.shared`): the grid read-only in the frame, the context slot reading "Shared four-year plan", one primary "Copy to my plan".

- **Empty (first visit)**: `EmptyState` on the canvas, nothing behind it: "Start your four-year plan", one sentence, the semester you started in, primary **Start your plan** (empty semesters, with Search open), outline **Import your transcript**. The kit's two-equal-filled variant (`equal`) is removed.
- **Loading**: the panel's width and open state come from the snapshot, so the board doesn't move 359px after hydration. The semesters' cards are drawn from the first frame at the real cards' sizes, their rows as skeletons, until the plan and the term list are in. **Error**: `InlineError` on the canvas; the device's plan still draws. **Signed out**: fully works, saved in this browser, and the save dot's popover says so and offers sign-in. **Offline**: editable; offering patterns are persisted data. **Full**: five years, 20 or more cards, scrolls; long titles truncate with tooltips; codes never truncate.
- **Changes and why**: the rail drops to three and mirrors Schedule's; one home per number; two-way links to Schedule on every listed term; Samples and Import stop being permanent tabs. This is the hard look the owner asked for: Plan made little sense because it was a copy of the scheduler's shell without the scheduler's reason. Now it's Schedule's zoom-out and reads that way.

### `/todo`, `/todo/connect`
- **Purpose**: this week's deadlines and your own tasks.
- **Desktop**: panel (ELMS state, Add a task, the week by course) and the week as the canvas, seven columns, or a list when seven don't fit. The context slot moves the week.
- **Phone**: the week as a list of its days, each with a + that starts a task on it, and the panel in the bottom drawer, at rest "Your tasks · 3 of 10 done" and a +.
- **Primary**: none when filled (checking off is the action). In `/todo/connect`, "Connect ELMS".
- **States**. *Signed out*: the shared template, with an example week below it in flow. *Empty week*: "Nothing's due this week." in the canvas, the grid still drawn. *No ELMS yet*: one row in the panel ("Connect ELMS", outline), decided from the snapshot before paint. *Loading*: the grid is fixed; tasks fill columns that scroll inside themselves, so the week never moves. *Error* (feed failed): `InlineError` in the panel with Try again; own tasks still show. *Offline*: check-offs and own tasks work and sync later; ELMS items show "as of" once in the panel. *Full*: a day with 9 or more shows 6 and "3 more", expanding on click inside the column.
- **Changes**: the panel takes the shared anatomy and width; the three `cls` known failures are fixed by the fixed grid and the snapshot. Confetti on finishing the week stays (an owner decision), and only here.

### `/chat`, `/chat/$course`, `/chat/$course/$room`
- **Purpose**: talk with the people in your classes this term.
- **Desktop**: panel (course finder at the top, your rooms grouped by course) and the room as the canvas: messages, 22C quoted replies, the composer pinned at the bottom.
- **Phone**: the room list is the page; a room pushes over it; the tab bar steps aside for the composer.
- **Primary**: Send (the composer's one filled control). On `/chat` with no room open on a desktop, the canvas shows the most recent room, not a blank pane with instructions.
- **States**. *Signed out*: the shared template; the "Before you sign in" facts are the template's list. *Empty* (signed in, no main plan this term): "No Spring 2027 classes yet" with primary "View schedule". *Empty room*: who's there, who the room is for, and two starters above the composer. *Loading*: rooms from the snapshot; messages fill from the bottom, the composer never moves. *Error*: `InlineError` in the canvas; "Reconnecting…" is one muted line above the composer, not a banner. *Offline*: a message you send shows in place as "Sends when you're back online" with Undo. *Full*: 12 or more rooms scroll in the panel; reactions wrap; a 2,000-character message clamps with "Show more" (click).
- **Changes**: 23C's picker (§6.2); the panel anatomy; no blank pane.

### `/reviews` and writing a review
Reviews is "afterwards" on the spine. Two cases, because our own Reviews pages are behind `REVIEWS_PAGES_ENABLED` and off in production.

**While our pages are off (today).** The tab is a way out to PlanetTerp, the only tab that leaves the app, which is the largest exception to "nothing lives outside the frame". Recommendation (question 2): `/reviews` becomes one thin reading page in the frame.
- **Layout** (reading, 720): `<h1>` "Reviews", a search field (⌘K) over courses and instructors, then two sections of rows: **Your courses** (signed in: the Now and finished terms' instructors, each row with rating, GPA and two controls, "Read on PlanetTerp" and "Write on PlanetTerp", both ways out with the arrow) and **Most reviewed**. A course row also has "View in Schedule".
- It hosts no review text and writes nothing, so the owner's 10/5 point stands (no pages of our own that just redisplay PlanetTerp). It gives the tab a current state, ⌘K a meaning, and the missing page somewhere to send an instructor.
- **Primary**: none (a reading page of ways out). **Signed out**: Most reviewed only, with the one sign-in callout in Your courses' place. **Loading**: fixed row counts (fixes the known `cls`). **Error / Offline**: `InlineError`; persisted index with its date.
- If the answer is no, the tab stays a way out exactly as built, and "To review" on Home links straight to PlanetTerp.
- **The demo** (`/reviews/demo`, one link from the status line): all of our own pages, walkable, with real numbers for four departments and sample reviews, saving nothing (docs/decisions.md, "A demo of Reviews at /reviews/demo").

**Writing a review, when our pages are on** (`?write` on an instructor's or a course's page). A dialog over the page, a sheet on a phone, so what you were reading stays put (docs/decisions.md, "Reviews as the place to look a class up").
- **Entry**: from a finished course (Home's To review, a done semester's course in Four-year, Your courses on `/reviews`). You never start from a blank "who do you want to review?"; the course and instructor are already filled in, because the spine knows what you took.
- **Layout**: "Write a review", with whom and which course under it (each a `Select` only when there's a choice). Then the rating (the kit's `RatingInput`, half stars), when you took it and your grade (`Select`s, optional), and your review (`Textarea` with a count and the policy linked beneath). One primary, **Post review**. What you typed is kept if you close it or look at another page, in the tab's memory only, until it's posted or you sign out (`src/features/reviews/unsent.ts`).
- **States**. *Signed out*: the shared template (you can read; writing asks at Post, then resumes with the draft kept). *Error on post*: `InlineError` under the button, the text kept. *Checking* (moderation): the review shows to you at once with "Checking" beside it. *Offline*: "Posts when you're back online" with Undo. *Posted*: you land on the instructor's reviews with yours first and an Undo toast (no "are you sure").
- Nothing a reader, the admin or moderation sees carries the author. No AI anywhere on it.

### `/courses/$code` (removed)
Redirects per §2.6. The route file, `src/features/course-page`, the glossary's "Course page" and its three registry states and known failure are deleted.

### `/settings` and `/settings/*`
- **Purpose**: your account and what's sent to you. A reading page (720) of section rows; each section a page, with "Settings ›" in the bar as its way back.
- **Primary**: none on the list. A section has at most one (e.g. "Download your data"). Delete account is press-twice in place (14B).
- **States**. *Signed out*: the list shows the device-only sections (Travel times, Theme lives in the menu) and one sign-in callout for the rest. *Loading*: `/settings/notifications` renders its real rows at once with values filling in (its row count is static), fixing the known `cls`. *Error*: per section; a part that fails shows, saying so and with Try again, even where the last visit left it out. *Offline*: switches that need the server say "Needs a connection".

### `/signin`
- **Purpose**: one thing. The kit's `Card`, centred in the note column (560), with the page footer under it: the Terpsicle mark, `<h1>` "Sign in", one sentence ("Use your TERPmail or UMD Google account."), the `GoogleButton`, then three plain lines on what signing in adds and "Schedule works without an account.", its fine print at 14px. No filled button of ours on the page: the Google button is the action and is drawn Google's way (§6.4).
- **States**. *Error* (not a UMD account): the sentence is replaced by the specific error, with the button still there. *Offline*: "Needs a connection" beside the button.

### The missing page (25C)
- **Purpose**: turn a dead address into the nearest live thing. Rendered by the splat route (`src/routes/_app/$.tsx`, whose loader finds the match; the root's `notFoundComponent` stays the fallback for a 404 thrown under another route), in the frame, tab bar and all.
- **Layout** (note, 560): `<h1>` "Nothing's at this address". Then:
  1. **The closest match**, if the address reads like something we have. A course code anywhere in the path (`/courses/cmsc13l`, `/schedule/course/CMSC13`): "Did you mean **CMSC131**, Object-Oriented Programming I?" with the primary **View CMSC131** (Schedule's drill-in). Matching uses the course engine in `src/core/search` on the path's words; only a confident match shows (exact after normalizing, or one edit away). An instructor's name: a row to them on Reviews (or PlanetTerp). A room path, signed in: the room.
  2. **The products**, five `ListRow`s with marks and one line each of what you'd find there (plain, no taglines: "Schedule · Build a week for Spring 2027").
- **Primary**: the match's button when there's a match; otherwise none.
- **States**. *Loading*: there is none to see. The match is worked out before paint, in the route's loader: on the server from the published course index and PlanetTerp's (so a dead link's first page has it), in the browser from /data, given at most 1.5 seconds. Without it the page shows the product rows alone and never adds a match afterwards, so nothing is pushed. A typo that's one edit from two courses (`CMSC13` is a letter from CMSC131 and CMSC132) matches neither. A room path isn't a missing page: Chat's room route answers every one. *Offline*: a page already drawn keeps its match; a new dead address offline shows the product rows alone. *Signed out*: no room matches. *Full*: a very long address wraps in a muted line under the title and never widens the page.

### `/privacy`, `/terms`, `/agents`
Reading pages (720) in the frame, with the footer. No change beyond the frame, but for `/agents`: what it is in a line, the address and the three apps, then "Try asking", what the server can do as questions that copy, each with a sample answer drawn in our own rows (`agent-prompts.tsx`). The samples are what the public tools answer over the fixtures, held to it by a test; Todo's is made up. Their links go only where a link can't go stale; a sample schedule's share link is said, not given, since its sections go with their term.

---

## 4. Design rules that follow from the theory

Each rule is checkable. The check is named; "gate" means the Screens job, "tokens" the design-tokens test, "critic" the rubric in §9.

### 4.1 Yours and the university's
1. Every workbench capture shows a canvas of the student's and at most one panel. No route renders catalog data without a canvas beside it. *Critic.*
2. A course code is always a control: in a workbench it opens that workbench's drill-in; elsewhere it's a View link to Schedule's. No third behavior. *Lint: codes render through one `CourseCode` component.*
3. Catalog facts that can go stale carry their time where they're shown, once per panel ("Seats as of 2:10 PM"). *Critic.*
4. Catalog values are Testudo's, character for character: section ids, times, rooms, seat counts. We never round, relabel or reorder them. PlanetTerp's are credited and linked. *Existing accuracy reader; critic checks the credit line.*

### 4.2 One number, one home
5. A figure of yours (credits, GPA, GenEds, problem count, done count) appears once per screen. The canvas or the panel header owns it; the bar never repeats it. *Gate, new check `repeat`: the same labeled figure twice in one capture fails.*
6. Two figures about the same thing use the same words and the same math. *Critic.*

### 4.3 One primary action
7. At most one filled button per view (the gate's `primary`), with no exceptions list. The kit's `EmptyState` loses `equal`. Two equally valid paths are a filled and an outline button side by side: equally reachable, not equally loud.
8. A workbench's filled button lives in the panel's pinned footer or in an empty state on the canvas. Never in the bar.
9. A disabled filled button is not allowed. The button stays live and says what's missing when pressed. *Gate: `button[data-variant=default][disabled]` fails.*

### 4.4 States
10. Every route declares all six states in the registry, or says why one can't occur. *Gate: a missing state fails.*
11. **Empty** is the kit's `EmptyState`, on the canvas (workbench) or in the content's place (reading page): mark, a title naming the object, one sentence saying what to do, one filled, at most one outline. It has no slot for anything behind it. An example, where one helps, sits below it in flow under a visible "Example" label (the kit's `EmptyExample`, changed from "behind the card" to "below the card", which draws its frame and hides it all from screen readers). *Gate: `covered` and `clipped`.*
12. **Signed out** is one template, `SignedOutPage`, on the start page every product's first visit uses too (`StartPage`, RULES §9; Plan's sat centered in the leftover height until 2026-12-18): the product's mark, an `<h1>` naming what you get, one sentence, the `GoogleButton`, then an optional plain list ("Before you sign in") and an optional example below. The page is always the app width, with its words at the reading width, so every product's signed-out page starts at the same left edge (Dec 8: Chat's sat narrower and further right than Todo's). Chat's and Todo's are today different widths, structures and button fills. *Tokens: the `GoogleButton` may be rendered on a signed-out page only through `SignedOutPage` or `/signin`.*
13. **Loading** holds the final geometry: skeletons are static and row-shaped; nothing that loads later may push anything already painted. *Gate: `cls` 0.02 and `frame-shift` 0, with the known-failures list empty.*
14. **Error** is `InlineError` with Try again, in place. **Offline** follows §3's shared behavior. No banners, no toasts for connectivity, no red outlines.

### 4.5 The frame
15. One `<h1>` per page, naming the object in view. *Gate.*
16. The bar's left of the divider and the account cluster are pixel-identical across every route at a given width and sign-in state. *Gate, new check `frame-same`: compare those two regions' boxes across all captures of a size.*
17. The panel is 48px header, one scroll area, optional pinned footer, in all four workbenches. A drill-in's header is Back plus the object's name, one row. *Gate, new check `panel-anatomy`: header height and a single scroll container.*
18. Page widths come only from the page kind. *Tokens (existing), allowlist emptied.*
19. Nothing opens as a dialog if it has an address worth returning to. Dialogs: the first seat watch's explainer, and nothing else today. Centered, no tint behind. *Tokens: `Dialog` imports are allowlisted by file.*
20. No confirmation dialogs. Undo; press-twice for whole-thing deletes.

### 4.6 Surfaces and color
21. No colored left edges, on anything. *Tokens: `border-l-*` with a color token fails outside the allowlist of zero.*
22. A product's hue appears in four places: its mark, its current tab, its one filled button, and "now" markers (the Now ring, today's column). Reading pages outside a product (Home, Settings, Sign in, the missing page) use ink. Hue is never status.
23. A control that reaches into another product wears that product's mark (the shared `IntegrationLabel`), never its fill.
24. Status is words first: "Full", "Fits", "Offline". Color may accompany a status word and never stands alone. *axe plus critic.*
25. A third party's mark is drawn only by its component, on the fill its brand requires, in every interactive state. *Tokens (existing) plus gate, new check `brand-fill` (§6.4).*

### 4.7 Behavior
26. Expand on click, never on hover. Hover may highlight (the 4B glide) and show a tooltip; it never changes layout. The family bar's tab names are the one recorded exception. *Critic, with hover captures for rows that expand.*
27. Every control has a tooltip, with its shortcut if it has one. *Existing `e2e/tooltips.spec.ts`.*
28. Anything done by drag has a non-drag way in the same menu. Every target is 44px on phones. Focus is always visible and follows the reading order. *axe plus the existing touch-target check.*
29. Schedule and Four-year work fully signed out. Sign-in is asked at the moment a feature needs it, and the action resumes after.

### 4.8 Words
30. Glossary words only. "Plan" means Plan A. Cross-links say "View …"; ways out name the site and carry the arrow.
31. No taglines, no subheads under titles that describe the product. A page header is a title and, at most, one status line of facts; a panel's facts sit beside its title, on one line. An empty state's sentence says what to do.
32. Contractions, active voice, specific errors, whole-word times (SPEC §3.13).

---

## 5. Motion

Motion shows a relationship from the model, or it isn't there. Navigation between products, tools and pages is instant on a desktop. Under Reduce Motion nothing moves; state simply changes.

### Tokens (in `styles.css`)

| Token | Value | Use |
|---|---|---|
| `--dur-quick` | 120ms | exits, text and icon swaps |
| `--dur-glide` | 140ms | a list's one hover fill, sliding to the next row |
| `--dur-base` | 180ms | popups in, rows making room, the sliding pill, a name opening beside its icon |
| `--dur-slow` | 280ms | accordions, toasts, a progress bar filling |
| `--dur-push` / `--dur-pop-back` | 350ms / 300ms | a phone's push and pop (unchanged) |
| `--dur-sheet` | 450ms | sheets and drawer detents (unchanged) |
| `--ease-out` | `cubic-bezier(0.23, 1, 0.32, 1)` | entrances, swaps |
| `--ease-in-out` | `cubic-bezier(0.77, 0, 0.175, 1)` | things that move while staying on screen |
| `--ease-spring` | a `linear()` spring, about 4% overshoot | switch thumb |
| `--ease-sheet` | `cubic-bezier(0.32, 0.72, 0, 1)` | sheets, drawer, panel (unchanged) |

Rules: only `transform`, `opacity` and a small `filter: blur` animate; heights open with `grid-template-rows: 0fr → 1fr`, or, where the shut state still shows some of it (a clamped description), from one measured `height` to the other (`useGrow`); never `transition: all`; exits are faster than entrances; every value is a token (*tokens test: a raw duration or bezier fails*), except on the landing page, which names its own once, at the top of `marketing.css`.

### What moves

| # | Moment | Why (the model) | How |
|---|---|---|---|
| 1 | A section enters or leaves the week; a course enters or leaves a semester | Something of yours changed | Settles from 98% scale with a fade, `--dur-base`, `--ease-out`. A ghost fades in, never pops. Undo plays it back. |
| 2 | Rows make room | Same | `Collapse` (grid rows) with a fade, `--dur-base`; neighbors glide. Courses, Todo, seat watches, chat messages, reactions. |
| 3 | A number recomputed | The canvas answered | `Digits`: only changed digits roll, tabular figures, `--dur-quick`. Credits, seats, GPA, counts. |
| 4 | A state you set | Confirmation in place | `SwapText` (soft blur cross-fade): Watch to Watching, Copy link to Copied, press-twice labels. The kit `Checkbox` draws its check left to right (`kit-check`, `--dur-base` on `--ease-out`): Registered, a done task. A copy's check draws the same way (`CopiedIcon`). |
| 5 | Which one of several | Position in the frame | One `SlidingPill`, `--dur-base`, `--ease-in-out`: the phone tab bar (17B, as is), the drawer's tool strip, the rail's current tool, segmented controls. |
| 6 | Where a floating thing came from | Anchoring | Popups grow from their trigger (Base UI's `--transform-origin`), 96% and fade in on `--dur-base`, out on `--dur-quick`. Tooltips arrive late, travel between neighbors without re-fading, leave at once. Dialogs from 97%, no backdrop. Toasts rise with a fade, three deep. |
| 7 | Depth on a phone | Going in and coming back | Push and pop slide, and never fade; the drawer snaps between detents on `--dur-sheet`. One or the other: a push that moves the drawer slides nothing in it. |
| 8 | The save dot | Saving | A pulsing ring while saving (opacity only), still otherwise. |
| 9 | The hover glide (4B) | Where the pointer is | One fill slides between the rows of every list and menu, on `--dur-glide`, and rests on a selected row (docs/RULES.md §8). |
| 10 | Accordions | Disclosure | `Collapse` with the chevron turning, `--dur-slow`. |
| 11 | A row's fact makes room for its ⋯ | Nothing covered, nothing hidden | The fact slides left by the button's 24px as the button fades in from the edge (`ROW_YIELD`, `ROW_ENTER`), on `--dur-quick`. With something right beside the fact it fades out in place instead (`ROW_YIELD_FADE`). |
| 12 | A sample answer on `/agents` as you reach it | A question, then its answer | Settles from 98% with a fade, `--dur-slow`, `--ease-out`, once (`useSettleInView`). What's on screen when the page opens stays still, Back to where you were included, and nothing below moves. |

Left out on purpose: page and product cross-fades, skeleton pulses, error shakes, tilt, gradient text, and anything else on scroll. Confetti exists once, on finishing Todo's week. The sparkles shimmer is defined but unused, since no student-facing page has LLM output.

The names before these (`--dur-pop`, `--dur-control`, `--dur-reveal`, `--dur-tab`, `--ease-pop`, `--ease-control`) were retired with PR 14 rather than kept as aliases: every caller names its moment's token, and the glossary's "Push, pop and tab" no longer says a tab switch cross-fades.

---

## 6. Settled calls

### 6.1 Offline and the save dot (24 and 12B)
One answer for both, leaning to less. It is option D with the dot made quieter and more accessible.

- **One dot, one place.** The status slot of a workbench's bar (Schedule, Four-year, Todo) holds an 8px dot in a fixed 24px slot reserved from first paint. It replaces `SyncSlot`'s glyph-and-word and Four-year's "Saved in this browser" text.
- **Three states, each a shape as well as a color** (color is never the only signal): **saved**, a small filled green dot; **saving**, the same dot with a pulsing ring; **not saved to your account yet** (offline, or a save failed), a hollow amber ring.
- **Tooltip** on hover and focus says the sentence. **Click** opens a small popover with the same sentence and what to do, if anything: "Saved to your account · 2 minutes ago." / "Saved in this browser. Sign in to keep it on every device." (with the Google button) / "Offline. Changes stay on this device and save when you're back." / "Couldn't save. Try again." The word does not slide open on hover (expand on click).
- **On a phone** the dot sits beside the account control only when it isn't the saved state; its slot is always reserved. The account menu's status line (§2.5) has the sentence at all times.
- **Nothing else announces offline.** No word in the bar, no badge, no toast, no banner, no dashed outlines. The only other signs are the three places being offline changes what you see: a stale fact's time ("Seats as of 2:10 PM"), a queued chat message ("Sends when you're back online"), and a control that can't work ("Needs a connection").
- Screen readers get a polite live region: "Saved", "Offline, changes are kept on this device", "Back online, saved". Sighted users get no "back online" message; the ring simply fills.

### 6.2 Any emoji as a reaction (23C)
- **The picker** is a popover from a message's React control (a sheet on phones), built from the kit's `Popover`, `SearchField` and a roving-focus grid of our own. Data comes from a Unicode emoji data package (names and keywords only); no third-party picker UI.
- **Layout**: search on top (focused on open), a "Frequently used" row (per device, up to 16, starting with the old five so nothing feels lost), then the categories as one scrolling grid with quiet labels. 8 columns at 36px on a desktop; 7 at 44px on a phone. Arrow keys move, Enter picks, Esc closes and returns focus to the message.
- **On the message**: reactions are chips (emoji, count) that wrap under the text; yours has the ring. The first reaction opens its row with `Collapse`, so the list makes room rather than jumping. Clicking a chip toggles yours. The chip after the last is "Add reaction".
- **Screen readers** hear the emoji's name: "thumbs up, 3 reactions, you reacted. Button."
- **Moderation and schema**: `REACTIONS` in `src/core/schema/chat.ts` becomes a zod check for exactly one RGI emoji (a single grapheme from the data set; no text, no sequences outside it). At most 12 distinct reactions per message; the picker says "This message has all 12 reactions it can hold" in place. Skin-tone variants count as their base for the cap. Reports cover reactions with the message.

### 6.3 The missing page (25C)
As specified in §3. It is in the frame, offers the closest match first and the five products second, and has no search box of its own.

### 6.4 The two tweaks
- **Google's button.** One `GoogleButton`, Google's neutral button in both themes, the "G" on the button's own fill with nothing behind it (no chip, circle or tint), in rest, hover, focus and pressed. At `main` the component already takes no variant or className and draws the neutral fill, yet the Dec 7 live screens still show product-filled buttons in Chat and Todo, so either a deploy lagged or a state (hover's "a tenth toward the words", a `data-product` primary bleeding in) tints it. The fix PR finds which by capture, and the new `brand-fill` check keeps it fixed: in each state and theme, the pixels inside the G's box that aren't the G's paths must equal the button's fill, and the fill must equal `--google-fill`. (As built in PR 6 it reads the page's styles rather than pixels, because the gate's test mode doesn't draw the G: the fill must equal `--google-fill`, and nothing inside the button may paint a fill, background image or shadow of its own.)
- **The empty Plan/Schedule on a phone.** Fixed by §4.4 rule 11 and §3: the empty state is on the canvas with nothing behind it; the drawer rests at peek, so the card can't sit over an example or under the tab bar; the "Example" label only ever exists below an empty state in flow; one filled button, one outline.

### 6.5 Undoing #391 (the global ⌘K)
- Remove `src/features/palette`, `src/components/search-everything.tsx`, the bar's magnifier (desktop and phone), and the "Search everything" and "One search from anywhere" entries (the decision gets a "changed 2026-12-07" line, per the repo's habit, not a deletion).
- ⌘K is bound per product (§2.4) in the existing shortcuts module; products without a search bind nothing. The 13C key list (#403, to be rebased on this) shows it as "Search this product".
- Keep what #391 added to `src/core/search` and the shared queries; the product searches use them.
- Registry: drop the palette's states; add "search focused by ⌘K" to `/schedule/search` and `/plan/search`.

### 6.6 Undoing #390 (course pages)
- Remove `src/routes/_app/courses.$code.tsx` as a page and `src/features/course-page`. `/courses/$code` becomes a redirect route (§2.6), so every link already shared lands inside the frame.
- Add `/plan/course/$code`. Both drill-ins render the one `CourseDetails`, keeping #389's facts card.
- Every "Course page" link and every `Link to="/courses/$code"` is replaced by the `CourseCode` component, which picks the drill-in or the View link by where it is.
- Glossary: "Course page" removed, "Course details" becomes the one name. Decision "One page per course" gets its "changed" line.

### 6.7 Smaller calls made here
- **Home's greeting** goes; the date is the title.
- **Home's setup callouts are rows** in one Set up group at the page's end, not cards (changed 2026-12-18: one callout became a row each, so none waits for the next visit).
- **`/chat` on a desktop** opens the most recent room rather than a blank pane.
- **Generate's "count it double"** goes with the six chips.
- **The Four-year grid** is specified in §3; **the account menu** in §2.5; **writing a review** in §3.

### 6.8 How each known failure in QUALITY-GATE.md is fixed

| # | Known failure | Fix | Where |
|---|---|---|---|
| 1 | `/schedule` first visit: two filled buttons | Search is filled, Generate is outline; the empty state moves to the canvas | §3, PR 6 |
| 2 | `/plan` first visit: two equal filled paths | "Start from a sample" filled, "Import your transcript" outline; `EmptyState`'s `equal` removed from the kit | §3, PR 6 |
| 3 | `/` repeats its filled "View schedule" | The closing one becomes outline | PR 6 |
| 4 | `/plan/samples`: faded kept semesters under 4.5:1 | Nothing is faded. Kept semesters are untouched with a "Stays as is" tag; the sample's additions are ghosts with full-contrast text | §3, PR 9 |
| 5 | Scheduler routes, `frame-shift`: the bar fills in as data loads | The frame snapshot paints the term, plan tabs and status slot at their final widths; fixed-width slots for anything else | §2.2, PR 4 |
| 6 | Scheduler routes, `cls`: calendar drops 50px, lists move | The grid's position is fixed from first paint (the hint floats, never in flow); panel rows are skeletons in the snapshot's count; the phone drawer opens at peek and doesn't resize as rows arrive | PR 4 and 5 |
| 7 | `/schedule/course/$code`, long title, phone: a week block narrower than a course code | A block shortens by rule, never by clipping: a code is one word: `text-2xs` and less side padding in a narrow lane, then a "+N" block with the classes beside it (changed 2026-12-18, agent) | PR 7 |
| 8 | Four-year routes, `cls`: the sidebar opens after hydrating and pushes the board | Panel width and open state are in the snapshot and applied by the head script before paint | PR 4 |
| 9 | Four-year routes, `frame-shift`: the bar's credits change width | Credits leave the bar; the summary line on the canvas is their one home, in tabular figures with a reserved width | PR 9 (slot reserved in PR 4) |
| 10 | `/home` signed in, `cls` | Sections reserve their rows; callouts are decided before paint or wait a visit | PR 10 |
| 11 | `/reviews` signed out, `cls` | Fixed row counts in skeletons; or the route is the thin page (same rule) | PR 13 |
| 12 | `/courses/$code` long title, `cls` | The route is gone | PR 3 |
| 13 | `/settings/notifications` signed in, `cls` | Its rows are static; render them at once and fill values in | PR 12 |
| 14 | `/todo` (ELMS connected, no ELMS yet) and `/todo/connect`, `cls` | Fixed week grid with columns that scroll inside; the connect row decided from the snapshot; the steps render at once | PR 11 |

When PR 13 lands, `KNOWN_FAILURES` is empty and the type can require an expiry date for any future entry.

---

## 7. Open questions (the plan proceeds on the recommendation)

Five, each changing what gets built, for the owner. The plan proceeds on the recommendation unless the owner says otherwise.

1. **Does the green product become "Four-year"?** "Plan" would then always mean Plan A, with no carve-outs. The tab, the 17B pill and Home's section read "Four-year"; the address stays `/plan`. *Recommendation: yes.* The other way (Schedule's plans become "schedules") touches far more copy, and the owner liked "plans" there.
2. **Does the Reviews tab stay a way out to PlanetTerp, or become a thin page inside the frame?** The thin page (§3) hosts no review text: a search, your courses' instructors, and ways out to read or write on PlanetTerp. *Recommendation: the thin page.* It's the one tab that currently leaves the app, and the owner's own lesson from 19C was that nothing should. The five-tab branding is untouched either way.
3. **Do the tabs follow the spine instead of color order?** Schedule, Four-year, Todo, Chat, Reviews on a desktop; Home, Schedule, Four-year, Todo, Chat on a phone. *Recommendation: yes.* It's the cheapest way to make the theory visible, and color order explains nothing to a student.
4. **Does Schedule's rail go from seven tools to five?** Blocks into Courses, Travel into Problems (walk times stay on the calendar and in a connection's drill-in). *Recommendation: yes.* Seven equal tabs say seven peers; the job has three steps (build, check, register). The risk is Travel being less visible, which the "Walks" group and the calendar's gaps cover.
5. **Should a term's main plan and its four-year semester become one list?** Today they're two lists reconciled by a line of text ("MATH141 and CMSC132 aren't here. Add them"). One list would make the spine literal, but it's a data-model and sync change. *Recommendation: not in this redesign.* Keep two lists, make the reconcile row identical in both places with one-press Add, and revisit after the redesign ships.

---

## 8. Build plan

One task per PR, in order. One heavy build at a time (marked H); small ones (S) can ride between them. Each PR adds or updates its registry states and removes the known failures it fixes; a PR is done when the Screens job is green and the design critic (§9) passes its captures. Open polish PRs: #398 (17B) lands before PR 5; #403 (13C) rebases on PR 2; #402 (21B) rebases on PR 5.

| # | PR | Touches | Screens and states that should change |
|---|---|---|---|
| 1 | **The model in the repo, and the critic** (S). Docs only: this model as `docs/PRODUCT-MODEL.md`; pointers from CLAUDE.md and COHESION §4; "changed" lines on the decisions it revises; the rubric as `.claude/agents/design-critic.md`; the registry's six-state requirement as a failing-soft report (hard in PR 6). | docs, `.claude/agents`, `e2e/screens/registry.ts` (types only) | None. The run's summary gains a "states not declared" list. |
| 2 | **⌘K opens the product's search** (S). Undo #391 per §6.5. | `features/palette`, `search-everything.tsx`, `app-bar.tsx`, shortcuts, `CONTEXT.md` | Every capture loses the magnifier. New: `/schedule/search · ⌘K`, `/plan/search · ⌘K`. Palette states removed. |
| 3 | **Courses open inside the product** (H). Undo #390 per §6.6: redirect, `/plan/course/$code`, one `CourseDetails`, `CourseCode`. | `routes/courses.$code.tsx`, `routes/plan.course.$code.tsx`, `features/course-details`, `features/course-page` (deleted), `features/four-year/course-panel.tsx` | `/courses/$code` states removed (known failure 12 gone). New `/plan/course/$code` (filled, long title, error). `/schedule/course/$code` loses "Course page". |
| 4 | **The frame paints once** (H). Frame snapshot and head script; fixed status and context slots; the save dot (§6.1); the account menu (§2.5); `frame-same` check. | `app-bar.tsx`, `account-cluster.tsx`, `workbench/status.tsx`, `workbench/layout.tsx`, `features/sync`, `styles.css`, gate checks | Every capture's bar. Known failures 5, 8, 9's slot, and part of 6 removed. New: save dot's three states and its popover; account menu signed in, signed out, phone sheet. |
| 5 | **The phone workbench** (H). Drawer detents and rules, the tool strip (shared `SlidingPill` with 17B), one header row, peek when empty; `panel-anatomy` check. | `workbench/drawer.tsx`, `workbench/rail.tsx`, `tab-bar.tsx`, `ui/tab-bar-item.tsx`, `workbench/back-bar.tsx` | All phone captures of `/schedule/*` and `/plan/*`. Rest of known failure 6. |
| 6 | **Empty and signed-out states, one way** (H). `EmptyState` without `equal`; `EmptyExample` below, not behind; `SignedOutPage`; empty Schedule and Four-year on the canvas; `/` closing button; `GoogleButton` state captures and `brand-fill`; six-state requirement becomes hard. | `ui/empty-state.tsx`, `ui/empty-example.tsx`, `ui/google-button.tsx`, `features/auth`, `features/schedule` first visit, `four-year/first-visit.tsx`, `features/marketing`, gate checks | First-visit and signed-out states of `/schedule`, `/plan`, `/todo`, `/chat`, `/`, `/signin`. Known failures 1, 2, 3 removed. |
| 7 | **Schedule's rail: five tools** (H; question 4: yes, the owner, 2026-12-09). Blocks into Courses, Travel into Problems, redirects, shortcuts. Codes that stay whole in a narrow column (§6.8, item 7) came before it. | `routes/schedule.blocks.tsx`, `schedule.travel.tsx`, `features/blocks`, `features/travel`, `features/problems`, `features/calendar`, `schedule/README.md`, `CONTEXT.md` | `/schedule/courses`, `/schedule/problems`, all rail captures; new `/schedule/block/$blockId`, `/schedule/walk-settings` and `/schedule/connection/$connectionId`. |
| 8 | **Generate, rebuilt** (H). Rows, three filters and More, one Prefer select, live canvas preview, results in the panel. | `features/generate`, `routes/schedule.generate.tsx`, `schedule.result.$resultId.tsx` | `/schedule/generate` (empty, filled, no results, running), `/schedule/result/$resultId`. |
| 9 | **Four-year: the grid, three tools** (H). Summary line as the one home, semester card anatomy, two-way View links, scoped Search, Progress panel, Samples as a panel view with ghosts, Import as a page. | `features/four-year/*`, `routes/plan.*.tsx`, `schedule` term menu | All `/plan/*` captures. Known failures 4 and 9 removed. New `repeat` check on. |
| 10 | **Home** (S to H). Date title, near-to-far order, one callout, reserved rows. | `features/home/*` | `/home` all states. Known failure 10 removed. |
| 11 | **Todo and Chat on the shared panel; any emoji** (H; may split in two). Panel anatomy; fixed week grid; `/chat` opens the latest room; the 23C picker and schema. | `features/todo`, `features/chat`, `core/schema/chat.ts`, `server/chat`, `ui/popover` | `/todo`, `/todo/connect`, `/chat/*`. Known failure 14 removed. New: picker open, search, cap reached; a message with wrapped reactions. |
| 12 | **The missing page; Settings' loading** (S). 25C per §3; static rows in notifications. | `features/site/route-states.tsx`, `core/search`, `features/settings` | New `not found` states (course match, instructor match, no match, offline). Known failure 13 removed. |
| 13 | **Reviews in the frame** (S to H; after question 2). The thin page, or just fixed rows if the tab stays a way out; the review composer page tidied to §3 behind the flag. | `features/reviews`, `routes/reviews.*` | `/reviews` all states; composer states in mock mode. Known failure 11 removed; `KNOWN_FAILURES` empty. |
| 14 | **Motion kit** (H). Tokens and aliases; `SwapText`, `SwapIcon`, `Digits`, `Collapse`, the drawn check, `SlidingPill`; applied per §5's table; raw-duration lint; glossary fix. | `styles.css`, `ui/*` (new pieces), `core` helpers, callers | Still captures unchanged (the gate settles after animations). Recorded clips in the PR's report. |
| 15 | **Names and order** (S; after questions 1 and 3; can land any time after PR 4). "Four-year" label, tab order, `CONTEXT.md` and copy sweep. | `product-tabs.tsx`, `tab-bar.tsx`, `brand`, copy | Every capture's bar and tab bar; Home's section title. |

Report shape after each heavy PR: the changed states' captures (phone and desktop, light and dark) from the preview branch, the critic's verdict, and three lists: shipped, in review, left.

---

## 9. The design-critic rubric

**Replaced 2026-12-18** by `docs/RULES.md` §12 and the rubric in `.claude/agents/design-critic.md`; kept for what each item was about. It read this model, then the PR's captures (every changed state, phone and desktop, light and dark) and the gate's findings. Each item is pass or fail. **Any fail blocks merge**; the critic names the capture, the element and the rule number. It reviews against this document, not taste; if it wants something the document doesn't say, it proposes a rule instead of failing the PR.

**A. The gate (precondition)**
1. Screens job green with no new known failures added.
2. Every route the PR touches declares all six states, at both sizes and both themes.

**B. The theory**
3. In each workbench capture, something of the student's is on the canvas and the catalog is in the panel. No capture shows catalog data alone (§4.1).
4. Every course code is a control and behaves per rule 2.
5. Cross-links between distances are present where the model says (semester card to Schedule; Schedule's term menu to Four-year; main plan to Todo and Chat) and use "View …" with the product's mark.
6. No figure of the student's appears twice in one capture; figures about one thing agree in wording and value.

**C. The frame**
7. The bar left of the divider and the account cluster are identical to `main`'s at that size and sign-in state.
8. The context slot holds only "which thing, which time". Nothing is under the bar on a workbench.
9. The panel has its 48px header, one scroll area and at most one pinned footer; a drill-in shows one header row with one Back.
10. On a phone, the drawer is at peek in every empty state and never covers a title, an empty state or the tab bar; the tool strip shows the current tool as a named pill.
11. The page's kind and width are from the kit; nothing invented.
12. Nothing new is a dialog that could be a page; any dialog is centered with no tint.

**D. Actions and states**
13. At most one filled button in the capture, and it's the thing a student most likely came to do. No disabled filled button.
14. The empty state is the kit's, with nothing behind it; any example is below it, labeled.
15. Signed-out captures use the one template; the Google button is Google's neutral button with nothing behind the G, in both themes.
16. The loading capture has the filled capture's geometry (overlay them: the bar, panel header and canvas origin match).
17. Errors are inline with Try again. No banner, toast-as-error, red outline or shake in any capture.
18. Offline shows only the amber ring and in-place notes.

**E. Surface**
19. No colored left edge. No card inside a card. Lists are rows; a card is one standalone object.
20. The product's hue appears only in its four places; no hue is used as status; another product's presence is its mark.
21. Type is on the scale; the hierarchy reads title, then object names, then facts; nothing bold is also muted.
22. Spacing is on the 4px rhythm and aligned: codes, status and row actions sit in the same columns on every row of a list.
23. Text is never clipped mid-word without truncation and a tooltip; codes are never truncated.
24. Dark and light captures are both deliberate: same hierarchy, contrast passing, no element that reads as an inverted afterthought.

**F. Words**
25. Glossary words only; "plan" means Plan A; ways out name the site.
26. No tagline or descriptive subhead anywhere. Empty-state sentences say what to do.
27. Catalog text matches Testudo's exactly; PlanetTerp is credited where its numbers show.

**G. Behavior (from the PR's interaction captures or clip)**
28. Nothing expands or shifts on hover; expansion is on click.
29. Every control has a tooltip; shortcuts show in them; focus is visible and in reading order; drag has a menu twin.
30. Destructive actions have Undo (or press-twice for whole things); no confirmation dialog.
31. Motion uses the tokens, appears only for §5's moments, and is absent under Reduce Motion. Navigation is instant.

**H. One product**
32. **The swap test.** Put this PR's captures beside the same state of the other three workbenches (or two other reading pages). Bar, panel header, row heights, empty state, buttons and type must be the same components at the same sizes. Any element a student would read as "a different app's version of that" fails.
33. **The stranger test.** Covering the product tab, could you tell which product this is only from its canvas and its hue, and from nothing structural? If the structure itself gives it away, the PR invented structure; fail.
34. **The stays-put test.** Stepping through the captures in nav order, the only things that change between products are the canvas, the panel's contents and the context slot.
35. Nothing in the capture feels outside the frame: no page without the bar and tab bar (other than `/` and consent), no link that leaves the site without the arrow and the site's name.

---

## What wasn't verified when this was written

- Signed-in screens beyond what the registry describes, and any dark-mode capture: the model's claims about them come from the docs and code, not from pictures.
- The source of the tinted Google button: the component at `main` looks correct, so the fix PR must find it by capture (§6.4).
- Whether 17B (#398) is merged; the screens seen then still showed five labeled tabs.
- The cost of the frame snapshot under SSR on routes that render on the server; PR 4 should say in its body which routes it covers and how.
- How Four-year selects a course today (it has a course panel but no route); PR 3 confirms before adding `/plan/course/$code`.
