# Terpsicle v2: product spec

The canonical description of **what** we're building. **How** we build it is in `BUILD.md`.

Decisions come from three prototype rounds (`prototypes/app-shell` on branch `claude/loving-volta-dzve8b` of [`terpsicle-bitcamp`](https://github.com/zsrobinson/terpsicle-bitcamp)) and the final review (answers recorded 2026-09-25).

**v2 (2026-09-26):** the owner added Google sign-in, plan sync, Terpsicle Reviews (`/reviews`) and Terpsicle Chat (`/chat`), and moved the scheduler to `/schedule`. `docs/V2.md` is the plan; where it and this spec differ, V2.md wins. The lines marked "v2" below changed.

**v3 (2026-09-26, evening):** Terpsicle Plan (`/plan`, a four-year planner) and Terpsicle Todo (`/todo`, deadlines from ELMS) join the suite. The five products, in color order: Schedule (red), Reviews (purple), Chat (blue), Plan (green), Todo (yellow). `docs/V3.md` is their plan and wins over this spec where they differ. The lines marked "v3" below changed.

---

## 1. What it is

A class scheduler for University of Maryland students. It's fast and clear, and gets out of the way. It covers building a schedule and nothing else: no degree audit and nothing major-specific. (v3: Terpsicle Plan adds the four-year view, with credits, GenEd progress and prerequisite order, and still no degree audit and nothing major-specific; `docs/V3.md` §2.)

**Principles**
1. **One home for each kind of information, and one way to open things.** Clicking a course *anywhere* opens the same course details.
2. **See every option.** Opening a course shows every one of its sections on the calendar at once; click one to switch.
3. **Honest, not naggy.** Problems are listed where you can find them, but people mid-decision aren't yelled at. For example, two courses you're choosing between may overlap on purpose.
4. **Built for poking around.** People use it a few times a semester, so every control must be obvious on first sight, with light keyboard shortcuts on top.
5. **Words before charts.** A chart only appears where it's clearer than a sentence.
6. **Local-first; an account is optional (v2).** Everything in the scheduler works signed out, in the browser. Signing in with a UMD Google account syncs plans between devices and unlocks Chat, writing reviews and seat alerts. terpsicle.com sets a cookie only once someone signs in, and signing out removes it. Server-side user data is what `docs/V2.md` lists: the account (Google name and picture, UMD email, directory ID), synced plans, seat watches, notification settings, reviews and chat messages. v3 adds synced four-year plans (with any grades the person imported) and, for Todo, the encrypted ELMS calendar link, the deadlines it lists and done marks (`docs/V3.md` §5).
7. **AI only on the backend, and only where it's clearly better.** No chatbot and no natural-language input (Chat is people talking to each other). v2: models are used only for moderation (owner, 2026-09-29: "let's remove all AI features for reviews"). The sparkles icon marks LLM output, and only LLM output.

**Not in the first release:** final exams, comparing plans side by side (future), credit-limit warnings (the limit depends on major), and hiding courses from search. A picture of the week came later, in Share (docs/decisions.md, "Share: link, picture or calendar"). (v2: accounts and plan sync are in; `docs/V2.md` §4–5.)

---

## 2. Layout

```
┌───────────────────────────────────────────────────────────────────────────────┐
│ ▣ terpsicle / Spring 2027 ▾ / [Plan A ▾] [Plan B] [+]          16 credits  ⚠ 2 │  top bar
├──────┬──────────────────────────┬─────────────────────────────────────────────┤
│Courses│  sidebar panel           │  calendar (Mon–Fri, +Sat only when needed)  │
│Search │  (one tab at a time;     │                                             │
│Generate│  drills in to details   │                                             │
│Problems│  with one Back)         │                                             │
│Register│                         │                                             │
└──────┴──────────────────────────┴─────────────────────────────────────────────┘
```

- **Top bar:**
  - logo · term switcher · plan tabs · `+`;
  - right side: credits, and a problem count that opens Problems. It counts errors and warnings; notes are counted apart ("2 problems · 1 note").
  - The term switcher tags the term in session **Now** and the next fall or spring **Next** (`docs/V2.md` §5.5), and its menu names each term's main plan.
  - The active plan tab has a ▾ menu: Rename, Duplicate, Make main plan (on a draft), Delete. Double-click to rename. With two or more plans, the **main plan**'s tab starts with a small red square (`docs/V2.md` §5.5); where only the open tab fits, the other plans are in its ▾ menu too.
  - `+` opens: **Empty plan**, **Copy of <current>**, **Generate plans…**.
- **Rail:** icons with text labels: Courses, Search, Generate, Problems, Register (docs/decisions.md, "Schedule has five tools"). Clicking the active tab again **collapses the sidebar** (click any tab to reopen). There is no separate collapse button.
- **Sidebar:** one panel at a time. Opening details (a course, a connection, a generated plan) **drills in** over the current tab, under **one Back** ("‹ Search  CMSC351", v2): a chevron and the short name of the view you came from, never a trail of crumbs, even going from course to course. Back, `Esc` and the browser's Back are the same thing, and return to exactly where you were.
- **URL (v2):** the scheduler's URL says where you are (term, plan, tab, open course, Search's text and filters), so reload, Back/Forward and a copied link land on the same view. Going somewhere adds a history entry; typing doesn't. The table is in `src/features/schedule/README.md`, "URL state".
- **Calendar:** always visible on desktop, and it **stretches to fill the screen**. Hour height is computed from the available height, so the plan's hours fit without scrolling; it only scrolls when the window is too short for a readable minimum (~36px per hour). Nothing sits below the grid (no tips or footers).
- **Mobile:** the same shell. The sidebar becomes a **bottom drawer** with snap points (peek / half / full), and the rail becomes the drawer's tab strip. The calendar stays a week grid. There are no bespoke mobile screens, so new features only need to work in the sidebar.
- **Print:** every page prints as the page alone, in light colors whatever the theme: no bars, rail, sidebar or buttons that only add something. A schedule's week fits one sheet under its name and term, and a four-year plan prints every year.

---

## 3. Features

### 3.0 Terms (fully automatic)
Nobody should have to touch the app when a new semester appears.
- **The Schedule of Classes is the source of truth for which terms exist.** Every catalog run reads the term dropdown on `app.testudo.umd.edu/soc/` and publishes `terms.json` (id, name, status).
- Every term listed there is crawled: fall, spring, summer and winter.
- **New terms appear in the term switcher automatically** as soon as Testudo lists them.
- **Old terms** that drop off Testudo stay in R2 as *archived*: still viewable, and plans for them still open, but seats stop updating. With nothing left to act on, a full or nearly full section there isn't a problem and offers no seat watch (one still on can be stopped). The same goes from the day after a term's last day of classes, while Testudo still lists it. The switcher shows them under "Past terms".
- **Default term:** the newest fall or spring term Testudo lists, which is the one people are registering for. A person's last-used term is remembered until its season is over; then Schedule opens on the default again (a link to it still opens it).
- Plans belong to a term. Switching terms shows that term's plans, and switching never mixes sections across terms.
- **Anything per-term is looked up, never hard-coded:**
  - dates and breaks for .ics come from the provost calendar, matched by term;
  - seat-poll and crawl schedules apply to all active terms;
  - if a term's calendar dates aren't published yet, .ics export for that term says so plainly.
- Buildings and routes grow on their own: new building codes seen in any term are joined to the map data, and their routes are computed on the next routes run.


### 3.1 Plans
- Many named plans per term, stored locally (IndexedDB).
- Tabs in the top bar (they overflow into a menu past ~5).
- Every change is undoable (`⌘Z` and an Undo button in the pop-up message), so there are no confirmation dialogs anywhere. Undoing or redoing a change in a term that isn't on screen says which ("Undone in Spring 2027"), and leaves the schedule you have open alone. Stopping a seat watch has Undo too (§3.12).
- A new plan can start empty, as a copy of the current one, or from the generator.

### 3.2 Courses tab (formerly "Plan")
- The courses in the current plan. Each row is three lines: the dot in the course color, code and title; section, instructor and times; the seats meter and words. A fourth says what's wrong, only when something is. A section with a seat watch on has a filled bell after its seats. "Add a course" is the list's last row, and the header's menu renames, duplicates, shares or deletes the schedule.
- **Bookmarked:** courses you're considering but haven't placed (a bookmark icon). You add a section, not a course; a course is bookmarked from its details. Opening its row lists its sections to add one from: nothing picks a section for you. On a touch screen, no course here has a ⋯ and no block a ×: a tap opens the place that has those actions.
- **Course color:** clicking a course's color dot opens a small palette of preset colors. The color is per course and the same in every plan.
- **First visit:** "Build your <term> schedule" with **two equally weighted paths**, stacked (same size and style; neither is secondary; the line under the heading reads "Two ways to start. You can switch anytime."). Each card is a title, a one-line summary and its button, short enough that both buttons fit in the phone drawer at half height:
  - **Build it yourself:** "Search, pick sections, fix what's flagged." Button: **Search for a course**.
  - **Generate plans:** "Tell it what you need, then pick a plan." Button: **Generate plans**.
  - The same two paths appear whenever a plan is empty.
  - v2: first-time visitors at `/` see a marketing page; anyone with saved plans or a session goes straight to the app at `/schedule` (`docs/V2.md` §2).

### 3.3 Calendar
- **Blocks show:** course code (monospace), time, and building + room. Discussions and labs are labeled as such.
- **Colors:** soft tints (light fill, darker text) from a fixed palette that works in both themes. Colors can be changed per course (§3.2).
- **Hours:** fit to the plan (at least 8am–5pm), growing as needed.
- **Saturday** column only when a plan has a Saturday meeting.
- **Online classes with no set time** get a strip under the grid ("No set time: ENGL393 0312 · online"; a section Testudo gives no times at all is its code alone), and on a phone's day, the same line at the end of the day's list.
- **Overlapping classes** sit side by side in columns, with **no red outline**, while every column can hold a course code whole. Where one can't, the last ones fold into one neutral block that names its first class and counts the rest ("CMSC351 +1"), a dot in each one's color; it opens a list of them. Two at once fit side by side from a window about 1000px wide and three from about 1280px, at the default sidebar. The overlap is listed in Problems but not shouted about on the calendar.
- **Showing every section.** Opening a course (from anywhere):
  - Every other section of that course appears as a **dashed ghost**, labeled with section code and instructor, plus "Full" or "Overlaps" where true. One that meets for part of the term says its dates in its tooltip, and in the list a merged ghost opens. Other classes dim.
  - Click a ghost to switch. Hover a ghost or a section row, or use `↑`/`↓`, to preview it solid. `↵` switches.
  - A one-line hint in a small card floating over the foot of the grid (the canvas hint, there only while a hint is: a course open, a plan previewed, the Search or Generate tab) explains this while it's active. It's never a bar under the family bar, and it waits while a toast is up, unless it's in use: a color picked from its dot leaves it there, under the toast. On a phone the drawer says all of it instead, beside its grabber and on its resting row, so nothing covers the days: what a tap does ("Tap a section to add it"), what a previewed schedule changes ("Outlined classes are changes from Schedule A."), and in Generate's results "Tap a schedule to see it above".
  - **A course with no set times** has nothing to click, so the hint says so instead, in Testudo's words where it has some ("AGNR388 has no set times. Testudo says “Contact department or instructor for details.”"), and the panel opens with its first section and Add in view. A phone's drawer says "No set times". A section's row has Testudo's sentence where its times would be, everywhere, never a paraphrase.
  - A click or tap on empty time closes the course (as `Esc` does) instead of starting a block; Back reopens it. Blocks are drawn only while no course is open.
  - **Courses with many sections:** sections with identical meeting times collapse into one ghost ("0101–0106 6 sections"), and that ghost's popover lists them. A narrow ghost says its first code and how many more ("0101 +5"). If more than ~12 distinct ghosts remain, the calendar shows the first 12 by section order, and the sidebar list shows the rest.
- **Search hover:** hovering a search result shows all of that course's sections as ghosts. This is how people compare across upper-level courses with one section each.
- **Travel pills** between every back-to-back pair of classes in different buildings: "6 min" with a route icon. Back to back means a gap of 30 minutes or less. A walk that's tight or too long gets a pill whatever the gap.
  - Neutral when fine, amber when tight (needs ≥ 75% of the gap), red when there isn't enough time.
  - Hover for the numbers; click to open connection details.
- **Drag to block time:** with no course open, drag on an empty part of the grid; a small popup asks for a name, with suggestions (Lunch, Work, Gym, Club). This is discoverable through a hover tooltip on empty grid space and the Courses tab's Blocks, never through text under the calendar.

### 3.4 Course details (drill-in)
- **Header:** code, credits, gen-eds, title. You add a section, not a course, so nothing in the header adds one and no button is filled: **Bookmark** (bookmark icon) for a course not in the plan, "Bookmarked" once it is, and Remove from plan / Bookmark instead for a placed one.
- **Usually offered** (`v3/offering-patterns`; changed 2026-10-05, the owner: "i'd like it to be a thing we always display, even if something is offered every semester"): a fact row with Prerequisite, Restriction and Permission, always there once the history is in: "Usually offered  Spring only · Next likely Spring 2028" ("Next Spring 2027" when a later term Testudo lists has it), "Fall and spring", "Rarely", or plainly "Not enough history to tell" / "Too new to tell". The offering strip goes under it only when there's a pattern to show (not for a course offered every fall and spring, and never under "Not enough history to tell"). Its tooltip counts the record and says it's a pattern, not a promise. From the instructor history (`useCourseOffering`, CONTEXT.md "Offering pattern").
- **A course the term doesn't have** (a link, or Search's greyed row): its title, "CMSC473 isn't offered in Spring 2027.", the same Usually offered fact, and "Open Fall 2026" when a term Testudo lists has it (switches term and opens it there).
- **One section list for every course,** whether it has one section or ninety: a one-section course shows the same row as any other (owner, 2026-09-26).
- **One level of grouping, by professor,** and only when there's more than one (TBA sections next to a named professor are a group too). Section codes already say which sections share a lecture, so there's no lecture layer.
  - The group header shows the instructor, with their rating, review count (wearing Reviews' mark) and average GPA in this course on a line under the name. Groups can be collapsed.
  - With one professor there's no header, just a line saying who teaches (with rating, GPA and Reviews), or "Testudo hasn't named instructors for these sections yet."
  - Rows are sorted by **section code** within a group; groups come in the order of their lowest code (no re-sorting by instructor name).
  - The "Sections" label shows how many fit ("Sections 2 of 4 fit"); a group's header doesn't count its own.
- **Each section row:**
  - code;
  - **every meeting** on its own line: days, times, building and room, then its kind (Lecture, Discussion, Lab) when the course has more than lectures. Never "the lecture once in a header, the discussion in the row";
  - **what's wrong, in words,** on a line of its own only when something is: Overlaps ENGL393 · Not enough time after CMSC330. One that fits says nothing, and the plan's own is marked by its check;
  - seat words in Testudo's own fields ("Seats 36 · Open 12 · Waitlist 0", "Seats 36 · Open 0 · Waitlist 9 · Holdfile 3"), never rounded into "Full", with the meter on hover;
  - Testudo's notes, whole, under the status line: who can register in amber, the rest muted, and a "click here" sentence as "More on Testudo ↗";
  - one **icon button** with a tooltip (and its key, `↵`): plus adds the section, arrows switch the plan's section to it, and the plan's own shows a check (a minus on hover) that takes it back out, undoably;
  - on hover or focus, a copy button for its number under the code, and a bell on low or full sections (§3.12): "Watch for a seat", then "Watching" with a filled bell;
  - on a touch screen the icon button is the row's only one. A tap anywhere else on the row opens the kit's menu, which on a phone is a sheet named for the section ("CMSC351 0101") with its times under it: the same add, switch or remove, then **Copy section number** and the bell, in words. Signed out, or the first time, the bell's row opens what it needs in the same sheet. A watched section's row keeps a small filled bell.

  Sections that don't fit stay in place, with their label. **Full sections can be added** like any other; the plan then shows the "full" problem, whose fix is to watch for a seat (§3.6).
- **Many sections** (over 20) add the plan's own section pinned under the Sections bar; "Only fits" appears from 9 sections.
- **Seat freshness:** "Seats as of 2 minutes ago · Check Testudo" under the facts, and the time on every list of seat counts (Courses, Register, a generated plan's courses, Problems with seat problems); the live dot only while counts are under an hour old; "Offline · seats as of 2 hours ago" offline. While a course's details may be behind Testudo too, that line gives both times: "Details 8 hours ago, seats 2 minutes ago · Check Testudo".
- **Opening it** starts at the title. The Sections action, in a class's tools and a course's menu, lands on the section list instead: that's what it names.
- **One page, no tabs** (the owner's option A): the title, what you can do with it, the facts, prerequisites and the description (four lines, then "Show more") come first; then the sections, each professor's rating, reviews and GPA on a line under their name; then one Grades section. What each part shows:
  - **Instructors:** a line per instructor with rating, reviews count and average GPA in this course; the count, after Reviews' mark, opens a preview of their reviews (a popover, a sheet on phones: the rating, the grades sentence, the three newest reviews, "View reviews"). v3: all PlanetTerp's, credited, and while our Reviews pages are off it leads to PlanetTerp ("Read all 88 on PlanetTerp", "Review on PlanetTerp"; `docs/V2.md` §7.8).
  - **Grades:** a sentence ("64% of letter grades were A or B · GPA 2.93"; the bars' shares count W and Other too, so the sentence names what it's of) above **PlanetTerp-style bars**: one bar each for A, B, C, D, F, W and Other. Each letter bar is split into +/plain/− segments, and hovering a segment shows its count and percentage. Under the bars, a picked instructor's line ends with the term they last taught it.
  - **About:** description, prerequisites and restrictions as text (not enforced), cross-listings.

### 3.5 Search
- **One course search everywhere** (owner, 2026-09-28: "familiarity carries over"). Schedule's Search, Plan's Search and Generate's course field share one engine (`~/core/search`), one box (`CourseSearchField`), one line of chips (`FilterChips`) and one result row (`CourseResultRow`, all in `src/components/ui`). Each matches on what it has loaded: Plan's course index has no instructors or sections, so it can't find by instructor and has no Fits my plan or Open seats chip, and says nothing about either.
- Search by course code, title or instructor, with typo tolerance. Every word matches the start of a word ("intro psych" finds Introduction to Psychology), and small words ("to", "of", "the") don't have to be there. Apostrophes don't matter ("obrien" finds O'Brien, "womens" Women's Health). "Intro to" a department opens on its 100- and 200-level courses, whatever their titles say ("intro to stats", STAT100). A 1 to 4 beside other words is the title's I to IV too: "calc 2" finds Calculus II, the lowest level first. Schedule and Generate also match a department by its name ("english 101" finds ENGL101, "comp sci 132" CMSC132), always after every code and title match, so "history" still starts with the titles that say it. Plan's course index has no department names, so it doesn't. A short list of what students call a department or course ("cs 216", "orgo 2", "poli sci 170"; `src/core/search/nicknames.ts`) is searched as what it stands for first. Where words match about as well, 100- and 200-level courses come first, and graduate courses and numbers ending in 8 or 9 (topics, research, seminars) come later.
- **Code patterns:** after a four-letter department, `x` is any digit: `cmsc4xx` lists every CMSC 400-level (special topics and honors included), `cmsc42x` the 420s, and `cmsc4x` reads as `cmsc4xx`. With words it narrows them ("cmsc4xx data"). It's the wildcards' own matcher (`parseWildcard`), so Generate and Plan's placeholders read the same patterns.
- **Filter tokens:** a word that names a filter chip, and isn't a department or course code, filters at once, and on space or Enter it becomes its chip and leaves the box: a GenEd ("DSNS", checked against the term's departments), a level ("400s", "400-level") or credits ("3cr", "4credits"; "5cr" or more is "5+"), a number and its unit typed apart too ("3 credits", "400 level"). Backspace in an empty box takes the newest typed chip off (then the line's last). "open" and "online" aren't tokens: they're words in titles. Nor is a gen-ed's name ("humanities"), but one that finds no courses ("natural science lab", "history gen ed") names its gen-ed: Schedule offers its courses, and Plan says the code to type. Generate has no chips, so there a GenEd stays in the box, narrowing the courses under its "Any DSHS course". The empty state and the chips' tooltips say how.
- **Keys, the same in every box:** ↓ ↑ move through the results and stop at the ends; Enter turns a trailing token into its chip, or acts on the highlighted result (the top one when none is); Esc clears the box, and in an empty box it's the page's (leave, go back).
- **Sort** (Schedule's Search, under the box beside the count): Best match (default), Course code, Instructor rating and Open seats, in the URL (`?sort=`). Rating is the best PlanetTerp rating among the course's instructors this term; open seats sum its sections'. Only data already loaded: ratings come from the departments whose PlanetTerp file has loaded (it loads when you open one of their courses), and the option says "Ratings for 3 of 12 departments so far" rather than fetching per row. A course with nothing to sort by goes last, in best-match order. Sorted by rating or seats, each row shows its number.
- **Filters:** one line of chips under the search box. Schedule's shows Fits my schedule and Gen-eds, and keeps the rest in one Filters menu whose chip counts what's on. Each is a dropdown or toggle, and fills with color when active:
  - Gen-eds ▾ (multi-select);
  - Credits ▾;
  - Fits my plan (considers classes, blocks and travel time);
  - Open seats (a section whose count we don't know passes, as in Generate; while the term's counts aren't in, every course does, and the line over the results says "Seat counts haven't loaded");
  - Level ▾ (100–800).
- **Results:** a list of courses showing code, credits, gen-ed tags, title, and "4 sections · 2 fit" ("fits", "overlaps" or "not enough time" after the time of a one-section course; "On your schedule" for one already there).
  - Hover a result (with a mouse) to see its sections as ghosts on the calendar. On a touch screen a tap opens it instead.
  - Click to open course details, where you pick a section: a result has no add button of its own.
  - Sections are never listed in the results.

### 3.6 Problems
- A tab, plus the count in the top bar. No banners, and ordered by severity.
- **Error:**
  - not enough time between classes (one problem for the days with the same walk and gap; a day whose walk differs has its own);
  - a section was cancelled or changed since you added it (from catalog updates).
- **Warning:**
  - overlap (listed calmly);
  - tight connection;
  - section full;
  - few seats left;
  - restricted section.
- **Info:** online with no set times; instructor TBA.
- A section marked **Registered** (§3.10) is never full, few seats left or restricted: you have your seat.
- Each kind has its own icon, the same in Problems, on its course's row, on the week and in a phone's day. The color is the severity's.
- Each problem opens the related course or connection. It also offers a one-click fix ("Switch to 0205", or "Switch ENGL393 to 0205" where either of two courses could move) when a section fixes it without creating new problems. Of sections that fix it as well, one with a seat comes before a full one, and someone in a full section can be offered another's last seat. Under the button, a line says what the switch changes: the meetings that move and the new section's seats ("TuTh 3:30pm, F 10am · Open 12"). A switch that solves several problems is one button, on the first; the others say it fixes them too.
- A full section's fix is **"Watch for a seat"** (bell icon), not a switch: full sections stay a choice. Once on, the watch takes care of it: the problem becomes a note, "Watching for a seat in CMSC351 0101", whose button says "Watching" with a filled bell (and stops it, with Undo), as the section's row and the Courses tab do. The watch needs sign-in, and signing in is part of the fix when signed out (§3.12).

### 3.7 Travel
- **Walks**, the Problems tab's second group, under the problems:
  - **Settings:** one line ("Typical pace · no extra time · standard routes"), and a button that opens **Walk settings** (drill-in): pace (Slower 2.5 mph / Typical 3.0 / Faster 3.5), **Accessible routes** (never "step-free"), and extra time per trip (none, +2, +5).
  - **Explanation**, in Walk settings: one line ("Estimates use campus paths at your pace.") with a **How?** link that shows the math for one real connection.
  - **Connections:** every one, the same walk on several days as one row: back to back first, then longer breaks. They never add to the problem count.
- **Connection details** (drill-in):
  - the verdict ("Not enough time: 18 min to get there, 10 min between classes. You'd be about 8 min late.");
  - leave and arrive times and places, and the estimate math, distance and all;
  - a **map of the actual route**: the path line from UMD's campus routing network (standard or accessible), on campus map tiles. **Never a straight line;** if route geometry is missing, the map is hidden;
  - "Sections that fix this", each previewable on the calendar.
- Blocks have **no places**, and never affect travel time.

### 3.8 Blocks
- The Courses tab's last group: a list of blocks, then "Add a block". Adding or editing one is a drill-in with the form: name with suggestions, days, from and to. Saving, adding or removing goes back to where you were. Blocks can also be added by dragging on the calendar.
- Blocks count as busy time for "Fits my plan", Problems and the generator. That's their whole job.

### 3.9 Generate (first-class, no sparkles)
Generating **creates plans**; it doesn't edit one with a course on it. An empty open plan is filled instead. Entry points: the Generate tab, `+` → Generate plans…, and the first-visit guide.
- **Courses:** type or pick courses. Each is **Required** or **Optional**, with a "pick N of these" group for things like "any 1 DSHU from this list".
  - Until you change the list, it starts with the open plan's courses: placed ones required, bookmarked ones optional. Under the last row it says where they came from ("From Schedule A.") until a course is added or removed; changing a filter, Prefer or a Required keeps the words, so nothing moves. A list you've changed, even emptied, is never replaced.
- **Wildcards (owner request, 2026-09-26):** for "some upper-level, not sure which". The course field takes a pattern or a gen-ed code as well as a course, and suggests it first: `CMSC4XX` is "Any CMSC 400-level", `CMSC42X` "Any CMSC 420–429", `ARTTXXX` "Any ARTT course", and `DSHS` "Any DSHS course". Typing a department ("CMSC", "CMSC4") offers its pattern after the courses.
  - A wildcard is one course picked from its set; the generator tries each and ranks them with everything else. Adding the same wildcard again asks for one more course from it ("Any CMSC 400-level ×2"); ✕ takes one away. It's Required or Optional like a course.
  - X only fills the end of the number, in all three places: `CMSC4X` and `CMSC4X1` aren't patterns, and the field says how to fix them. `BUSI758X` is a course (X as its suffix letter).
  - **Suffix letters match:** `CMSC4XX` includes CMSC498A and honors versions like AAAS400H.
  - **Gen-eds:** a course matches when it can count for the code. A choice ("DSHS or DSHU") counts for each. A conditional code ("DSNL if taken with GEOL110") doesn't count, since a wildcard can't promise the condition.
  - A wildcard never picks a course that's listed on its own, a course with no sections this term, or the same course as another wildcard.
  - Each result names the course it took ("with CMSC420 + ANTH210"), and its details list them under "Picked for your wildcards".
  - Nothing to pick from is said plainly: the suggestion reads "Spring 2027 has no ARTT courses." and can't be added; after a run, "None of the 37 CMSC 400-level courses fits your filters and required courses." A required wildcard gets the relaxation "Make any … optional".
  - To stay fast, a wildcard offers the search at most 40 section groups: sections that break a must-have or overlap every section of a required course go first, then each course's best section by the ranking, a course at a time. When that leaves some out, the results say so ("Tried the 40 most promising of 408 DSHS courses").
- **The panel, in four parts** (PRODUCT-MODEL `/schedule/generate`, rebuilt 2026-12-08): **Courses to fit**, then **Filters** as settings rows, then **Prefer**, then a pinned footer with the one filled button, **Generate plans**. With no courses it isn't disabled: pressed, it focuses the add field and says "Add a course first" under it. An untouched list starts with the open plan's courses and the four-year plan's semester for the term ("from Schedule A and your four-year plan"). Pointing at a course's row, or tabbing to it, draws its sections on the calendar as ghosts, and pressing it opens the course. Filters take plans out; Prefer puts them in order. The two never look alike.
- **Filters** (the must-haves in code) are settings: a label at the left, its control at the right. Each one that's on says under its label how many plans it took out ("Hides 38 plans", from a what-if run without it; "38+" when that run hit its budget; nothing when it took none). The three most used show:
  - No classes before a time (a menu of hours);
  - Days off ("Fridays", "Mon, Fri");
  - Only open seats.
  - **More filters** opens the rest on a click (never a hover), and while it's closed says how many of them are changed ("· 1 changed"): No classes after a time; a credit range; Time to walk (enough time between classes, at your pace in Walk settings; on by default); Keep my blocks free (on; off and dimmed with no blocks).
- **Prefer** is one select of six: Compact days, Fewer days (on campus), Later starts, Best-rated (instructors), Higher GPAs, Safest seats. Compact days to start. Of schedules about as good, the ones with fewer full sections come first. It's stored as the generator's preset. It replaced six chips that cycled off, on and "counts double" (docs/decisions.md, "Generate ranks by one preference"); an old link or saved draft that mixed several ranks by its heaviest.
- **A control's card** (owner, 2026-10-05: "hovering should display more information, like that histogram thing"): hovering or focusing a filter or Prefer, or pressing and holding it on a phone, opens a card under its tooltip's words. Prefer's is a histogram of the plans on screen on what it ranks by ("Gaps between classes, a week", "Days on campus", "Average start of a class day", "Average instructor rating", "Average GPA in past sections", "Open seats in the tightest section"), the top plan's bar marked ("Your top plan: 10:30am avg start"), the end it ranks higher named, and plans it can't place counted ("12 plans with no ratings, not shown"). A filter that's on shows what it took out of the run ("Without it, 620 plans", then Kept and Took out on one bar); one that's off charts the plans on what it would look at: the first class of the week (No classes before), when the last one ends (No classes after), days on campus (Days off) and open seats (Only open seats). Time to walk, Keep my blocks free and Credits keep a plain tooltip.
- **The filters and Prefer are the URL** (`/schedule/generate?prefer=later-starts&off=F&seats=1`), each absent at its default, so Back undoes a change and a copied link keeps them.
- **Results** replace the form in the same panel. The header's Back reads "Edit"; its title says how many ("24 plans"). Prefer stays above the list; changing it, or a filter after Edit, runs again on its own (**live results**): the run waits for changes to settle for a moment, runs in the worker, and the last results stay on screen, dimmed, until the new ones land. Generate plans on an unchanged form shows the same results without a new run.
  - Each result is a row, every row built the same: a mini-week; its title, always the week's shape ("Fri off · 9am–3pm"); then one muted line, in this order: when the classes meet that tell it from the other rows with that title ("ENGL101 Tu 12:30pm", each row its own, the first too; a course is said once, by its section's number where one time doesn't tell it apart), Prefer's mark ("~10:30am avg start", "4 days on campus", "★ 4.1"), and the courses it took where that varies, less any its times have named. What every result shares is said once, over the list ("All: No gaps · with MUSC130"), and on no row.
  - Results that differ only in time-identical sections are merged (its details say "Same week: 3 ways" and list them). Adding one adds the merged section with the most open seats, and the seats a result shows are that section's.
  - Hovering a result (with a mouse), or moving to it with the arrow keys or Tab, previews it on the calendar, as Search does; the canvas changes the whole time the tool is in use. Its arrow (and a click anywhere on the row) previews it and drills into its details.
  - **While it runs**, the results' header counts the combinations it has checked ("Generating  1,240 checked") beside Stop, and skeleton rows stand where the list will be. Nothing covers the calendar. (No "of N": the search prunes as it goes, so there's no honest total to count toward.)
  - **Offline**, it works on the saved catalog and says so above the form ("Offline · using the catalog from 2:10 PM").
- **A result's details** list every course and section: title, section, instructor with their PlanetTerp rating when there is one, each meeting's days, times and room, seats, the wildcard it's for, and what changed from the open plan ("New", "Was 0101"). Its credits are a range where a course's are ("4–9"), as in Courses. Then the walks between classes with their verdicts, and its problems. The one action, at the bottom, is **Add as Plan C** (the next default plan name): it opens the new plan, with Undo. While the open plan has no course, placed or bookmarked, it's **Add to Plan A** and fills that one, and the details compare with nothing. Either way the courses keep the colors the preview showed. There's no multi-select.
- **When nothing fits:** one sentence ("No plan fits all five. CMSC351 and MATH240 always overlap.", the second part when two required courses can never share a week), then each one-click loosening as a row with what it would unlock ("Allow classes before 10am · 38 plans"; as many as its list then holds, same weeks merged, and "133+" when more fit than the list keeps), then the closest near-misses with their conflicts marked. A search cut short with nothing found says that instead ("No schedule found before the search stopped"): one may still fit.
- It runs in a Web Worker, stays responsive, and stops at a budget with "showing the best 200".

### 3.10 Register (was Export until 2026-09-28)
Registration day's checklist (`/schedule/register`; old `/schedule/export` links land here).
- **What to register for:** the current plan's sections in suggested registration order (the section most likely to fill goes first). Each row has:
  - a **Registered** checkbox ("2 of 5 registered" over the list);
  - its course and section codes, each a button that copies it, for Testudo's Drop/Add fields ("Copied 0101");
  - its seats, and a **seat watch** bell when it's low or full (§3.12);
  - a **backup section** that also fits the plan.
- **Registered** is part of the plan (it syncs, and ⌘Z undoes a tick, with no toast). A registered section isn't a problem for being full, nearly full or restricted (§3.6), a fix never switches it away, its row says "Registered" instead of its seats, and its calendar block shows a small check (tooltip "Registered"). Removing the course takes its mark too, so adding it again starts unmarked.
- **Copy all course and section codes**, the panel's one filled button: one course to a line ("CMSC351 0101"), in the list's order. With some registered it's "Copy the rest" and leaves those out; with all of them registered it copies them all again.
- **Cancelled sections** aren't in the list. One line above it names them and leads to Problems ("GEOL200 0101 was cancelled. See Problems.").
- **Register on Testudo ↗**, under the list's heading, opens Testudo's Drop/Add. A seat alert's email has the same way there as its one button.
- **After you register:** **Add to your calendar (.ics)**: weekly events from the first real meeting day, on a section's own dates where Testudo lists them (even outside the term's), the correct time zone, breaks and holidays excluded (from the provost's academic calendar), and stable event IDs.
- Sharing isn't here: it's the Share button over the calendar (§3.11).

### 3.11 Share and shared links
- **Share:** an icon in the family bar beside the bell, Feedback and the account, at every width (docs/decisions.md, "One bar at the top"). It opens a popover right below it: the link in a read-only field, **Copy link** ("Copied link"), and one sentence: the link holds a copy of this plan in the URL itself, so it won't change when you edit the plan later. Under that, Schedule's adds the week: a small preview, **Copy picture** ("Copied picture") and **Add to calendar** (the term's .ics). On a phone or tablet with a share sheet, the buttons read **Share link** and **Share picture** and hand off to it (docs/decisions.md, "Share: link, picture or calendar"). The plan is encoded in the URL, with no server. Plan has the same button over its semesters (`docs/V3.md` §2.14).
- Opening a share link shows the shared plan **read-only, in place of your plan tabs**: a light-red rounded pill in the top bar reading "Shared plan · Save a copy · ✕". Below 1024px the bar drops the problem count and the save dot for it.
- Nothing about you changes until you click Save a copy. ✕ returns to your plans.
- There are no names (we don't know who shared it).

### 3.12 Seat alerts ("Watch for a seat", signed in)

Seat alerts are a signed-in feature (`docs/V2.md` §6.5). The owner calls it **Seat watch**; the words people see are **"Watch for a seat"** and, once on, **"Watching"**.
- **Where:** a bell on low or full sections in course details, and the full-section problem's fix (§3.6). Full sections can be added like any other.
- **Signed in:** one click starts the watch, with Undo in the toast ("Watching CMSC351 0101. We'll let you know when a seat opens."). No email to type, no confirmation link.
- **Signed out:** the bell opens a small sign-in sheet ("Sign in and we'll let you know when one opens."). The app remembers the section for this tab and turns the watch on when the person comes back signed in.
- **Watching shows everywhere the section does:** a filled bell and "Watching" on its row in course details and in the Courses tab; a small bell on its calendar block, with "Watching for a seat" in the tooltip; and in Problems, where the full problem becomes a note, "Watching for a seat in CMSC351 0101" (it's taken care of, so it no longer counts as a problem).
- **The Watching list:** Settings › Seat alerts (`/settings/seat-alerts`, "Watching for a seat" in the account menu), and in Register while there are any. Stop is immediate, with Undo. No confirmation dialogs anywhere.
- **When a seat opens:** an email from `alerts@terpsicle.com` when a full section reopens, at most once per 30 minutes per watch and 20 a day per person. Web push joins when `v2/push` lands. The email's one-click unsubscribe (RFC 8058) stops that watch; its links go to the course and to the Watching list.
- **Limits:** 30 watches per person. Watches end when their term does.
- It ships when it's end-to-end tested, and not before (`e2e/seat-watches.spec.ts`).

### 3.13 Look & feel
- **Theme:** Tailwind 4 + Base UI, Geist Sans and Geist Mono (codes, times, numbers).
- **Color:**
  - Accent is **black/white** (primary buttons, selection).
  - **UMD red only for the logo.**
  - Semantic colors: green ok, amber warning, red error.
  - Light and dark themes both first-class, following the system setting with a toggle.
- **Density:** compact, on Rhea's 14px base (`text-sm`; docs/decisions.md, "Rhea's own type scale").
- **Tooltips on everything interactive.** Shortcuts appear in tooltips: `/` search (and `⌘K`, the product's search, from anywhere in it), `1`–`5` tabs, `↑`/`↓` preview section, `↵` switch, `Esc` back/close, `⌘Z` undo.
- **Keys on request:** holding ⌘ (Ctrl off Apple) alone for half a second shows each on-screen control's key as a badge, gone the moment it's let go, another key is pressed or the window loses focus, and never while typing; `?` opens Keyboard shortcuts, every shortcut grouped by product (docs/decisions.md, "Hold ⌘ to see the keys").
- **Remember** the open tab and drilled-in item between visits (per browser).
- **Microcopy:** plain words, active voice, specific errors. The sparkles icon marks LLM output only; no student-facing page has any (owner, 2026-09-29).
- **Times in words (owner, 2026-09-28):** a relative time reads "just now", "1 minute ago", "3 hours ago", then by College Park's calendar "yesterday" and "3 days ago", and past six days the date ("Sep 21"; "Dec 30, 2025" in another year), from `relativeWords` in `~/core/words`. A span of time reads "3 hours" (`spanWords`). Whole words everywhere, never "3 hr", "3 h" or "2m". Clock times ("2:14pm") and walking times ("18 min walk") are times of day and distances, not relative times, and keep their own words.
- **Contractions (v3, owner):** copy uses contractions everywhere, in the app and on marketing pages: "it's", "you'll", "don't", "we'll", "isn't". The product should feel a little personal. Write "Nothing's due tomorrow", not "Nothing is due tomorrow"; "We couldn't read that link", not "The link could not be read".

---

## 4. Data

| Data | Source | Notes |
|---|---|---|
| Terms, departments, courses, sections, seats, meetings, delivery, notes | Testudo Schedule of Classes (scraped) | The term list comes from Testudo too (§3.0). Seat counts refresh every 5 min for active terms. |
| Instructor ratings, reviews, grade distributions (+/−, W) | PlanetTerp API | We're OK using it; cache politely and link back. v3: one nightly crawl only, and Reviews links out to PlanetTerp (`docs/V2.md` §7.8). |
| Building codes → numbers → coordinates | Testudo building popup + UMD ArcGIS BuildingAllSearch | Checked-in `buildings.json`. |
| Walking distances **and route geometries** (standard + accessible) | UMD GIS DynamicRouting (`gis.umd.edu`), precomputed per building pair | Built by a resumable cron job (or a script if Workers can't reach UMD's token server), stored in R2. OSRM/OSM is the fallback for distances only. |
| Term dates, breaks, holidays | `provost.umd.edu/calendar.md` | For .ics. |
| Accounts, synced plans, seat watches, reviews written on Terpsicle, chat messages (v2) | D1, and the `CourseChat` Durable Object for messages | `docs/V2.md`; tables in `DATA.md` §7.5. |
| Every course across known terms, with GenEd codes and parsed prerequisites (v3, Plan) | The catalog job, from the terms' department files | R2 `courses/` family (`docs/V3.md` §2.2). |
| Deadlines and exams (v3, Todo) | The student's ELMS calendar feed (`.ics`), fetched by a cron about every 20 minutes | Stored in D1, link encrypted (`docs/V3.md` §3). Never an ELMS or Gradescope password. |

No Jupiterp data. No final exam data.
