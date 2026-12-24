# The scheduler's shell (`src/features/schedule`)

The layout from `SPEC.md` §2: top bar, labeled rail, one sidebar panel with drill-in, and a calendar that fills the rest. On phones (≤ 768px) the same pieces, with the sidebar in a bottom drawer. State lives in `src/state`; this folder puts it on screen.

What every product shares lives outside it (`docs/BUILD.md` §3): views in `src/components` (the family bar, the workbench, the panel pieces), hooks in `src/hooks`, and non-view code in `src/lib` (analytics, theme, shortcuts, config, head scripts). Reviews, Chat, Plan and Todo never import this folder; the scheduler's own features (`courses`, `search`, `calendar`, …) do.

Features (`src/features/<feature>/`) plug into the shell through routes: each tab and drill-in is one (below).

## The workbench (`src/components/workbench`)

The frame the scheduler is laid out in, shared with Plan (`CONTEXT.md`, "Workbench"; `docs/COHESION.md` §4). It knows nothing about either product: each passes its own bar, views and canvas.
- `layout.tsx`: `Workbench` (bar; rail, sidebar and canvas on desktop; canvas and drawer on phones), `WorkbenchSidebar` (the aside and its resize handle) and `lazyDrawer` (a product's phone drawer, in its own chunk).
- `rail.tsx`: `WorkbenchRail`, `RailButton` (with `railHint` for its tooltip) and `CountBadge`.
- `drawer.tsx`: `WorkbenchDrawer` (Base UI's Drawer, never modal or closed: its peek, half and full snaps, the keyboard, raising at once for a tapped field, and `<html data-drawer-snap>` for the shell) and its peek row; the header is the product's. Phones only.
- `tool-strip.tsx`: `ToolStrip` (its `end` is a control for the canvas) and `ToolStripItem`, the drawer's header: the rail turned sideways, on the tab bar's `SlidingPill` (`src/components/ui/sliding-pill.tsx`). Phones only.
- `back-bar.tsx`: `DrillBackBar`, a drill-in's one Back.
- `drawer-note.tsx`: `DrawerNoteProvider`, what the raised drawer says of the canvas; `drawer-return.ts`: where Back puts the drawer; `clear-of-toast.ts`: a raised panel's row scrolls clear of the toast about it. At rest the peek row is the toast (`useFrontToast`, `src/components/ui/toast.tsx`).
- `status.tsx`: the bar's `CreditsStatus` and `ProblemsStatus`.
- `sidebar-resize.tsx`: the handle below.

The scheduler's own pieces (`rail.tsx`, `mobile-drawer.tsx`, `sidebar.tsx`, `top-bar.tsx`) wire its stores to these. On a phone the drawer's header is the tool strip, `drawer-strip.tsx` on the shared `ToolStrip` (`src/components/workbench/tool-strip.tsx`): every tool, the one you're on a named pill, then Day | Week. Undo and Redo are in the schedule's ⋯. The drawer arrives at peek, one row naming the tool and its status, whatever the address; a tool is a tab, so choosing one raises peek to half and otherwise leaves the drawer where it is; a drill-in's Back row replaces the strip and keeps Day | Week (a generated schedule's has its stepper there, `~/features/generate/result-stepper`, drawn into the row by the details with `DrillControls`, so its code comes with Generate's); a course's details and a generated plan come down from full to half, over the calendar, and Back returns each layer at the height it had, even after a drag (`drawer-return.ts`; docs/decisions.md, "Back returns each layer at its own height"). Plan's are in `src/features/four-year` (`plan-page.tsx`, `plan-drawer.tsx`), and its views are routes too (`src/routes/_app/plan.*.tsx`), shown through an `<Outlet />` in its sidebar: they don't need to stay mounted.

## Add a tab panel or a drill-in view

Each rail tab and each drill-in is a route under `/schedule` (`src/routes/_app/schedule.<tab>.tsx`, `schedule.course.$code.tsx`, …). The route file names the component; its feature folder holds it.

```tsx
// src/routes/_app/schedule.problems.tsx
export const Route = createFileRoute("/_app/schedule/problems")({
  component: ProblemsPanel,
});
```

- **The router splits and preloads it.** A route's component is its own chunk (TanStack Start's automatic code splitting), so it stays out of the scheduler's first load (`docs/BUILD.md` §5). Every tool's loads once the term is in (`preloadViews`), and hovering or focusing a rail tab before then (`preloadView` in `schedule-nav.ts`) loads its own. The sidebar shows the skeleton while it loads, and a chunk that fails says so in the panel. Don't export anything else from a route file, or splitting can't move the component out.
- **The sidebar renders it, not an `<Outlet />`.** Tab panels and drill-in levels under the top one stay mounted, hidden (see "Build a panel"), which an outlet would unmount. `sidebar.tsx` shows each route's component in its own layer.
- **A drill-in reads its entry with `useDrillEntry(kind)`** (`drill-entry.tsx`), not from the route's params: a level kept mounted under the top one isn't the URL's any more. Add its kind to `DrillEntry` in `~/state/drill`, its path to `~/core/routing/schedule-location`, its URL to `viewAt`/`locationOf` (`schedule-view.ts`, `schedule-nav.ts`) and its short name to `drillName`.
- **Search params** a tab reads are its route's `validateSearch`, a zod schema from `~/core/schema/schedule-url` (`SearchTabSearchSchema`, `GenerateTabSearchSchema`). Read them with `useTabSearch(tab)`, which is null while the tab is hidden, so a hidden panel keeps what it showed.
- **Tabs:** `courses`, `search`, `generate`, `problems`, `register`. Old names in saved prefs and links read as the tab each became (`SavedRailTabSchema`), and their routes redirect with their params: `export` is `register` (since 2026-09-28), `blocks` is `courses` and `travel` is `problems` (docs/decisions.md, "Schedule has five tools"). A route without a component shows a neutral skeleton.
- **Drill kinds:** `course` and `connection` (restored on the next visit, `UiPrefs.drill`) `block` (a block's form, or a new one's) and `walk-settings`, and `generated-plan` (for the session: results aren't saved).
- **App-wide work a feature owns** (the seat-watch sync in `alerts`) is a hook the shell calls in `app-shell.tsx`.

## Build a panel

Use the pieces in `~/components/panel` so every panel looks and works the same:

- `PanelHeader({ title, facts?, keep?, status?, right? })`: the 48px header, one line ("Schedule A  16 credits · 5 courses"): `facts` after the title, the first (or first `keep`) never cut, the later ones whole or out of sight, then the title shortens; `status`, words there instead, cut before the title.
- `PanelBody`: the scroll area under the header.
- `PanelNote`: what an empty list says ("No blocks in this plan."), with at most one action.
- `ListRow` and `GroupHeader` come from the page kit in `src/components/ui` (re-exported here), which every product shares; so does `PageHeader`, whose panel size `PanelHeader` is. `/admin/kit` shows the whole kit.
- `useFocusRequest(tab)` (in `focus-request.ts`, so `~/components/panel` stays free of the scheduler's stores): a ref the shell focuses on request; `/` focuses Search's field with `useFocusRequest("search")`, selecting what's in it (`focusToReplace`, `~/lib/shortcuts`).

Panels and drill levels stay mounted while hidden, so going back (Back, `Esc` or the browser's Back) returns to exactly where the person was: scroll position, typed text, open groups. Don't reset local state on mount.

## Read and change state

Read through the hooks in `~/state/hooks`, never a plan picked by hand, so the shared-link view works everywhere:

| Hook | Returns |
|---|---|
| `useCurrentPlan()` | `{ source: "own" \| "shared", readOnly, termId, plan, blocks, colors }` or `null`. When `readOnly`, offer no edits. |
| `useActiveTerm()` | `{ term, termId, terms }`: the term on screen (the shared plan's while one is open). |
| `useTermPlans(termId)`, `useActivePlanId(termId)` | The person's plan tabs and the open one. |
| `useCreditsLabel()` | "16 credits", or a range. |
| `usePlanProblemsState()`, `usePlanProblems()`, `useProblemCounts()` | Problems for the plan on screen (core's `planProblems`), as soon as the plan's own departments have loaded. `usePlanProblemsState()` also says `checking` while they load: show a neutral state then, never "No problems". |
| `useTermCatalog(termId)` | `{ index, complete, seats, changes, manifest }`: the term's core `CatalogIndex` and published files. |
| `usePlacedSections()` | The plan's sections as core `SectionRef`s, in plan order. |
| `useFitContext()` | Core's `FitContext` for the plan on screen, built once per plan state and shared (fit labels, "Fits my plan"). |
| `usePlanConnections()` | Core `Connection`s between back-to-back classes (travel pills, Problems' Walks). |
| `useTravel()` | `{ travel, campus }`: travel settings and the campus map (routes load once the plan has a placed section). |

Published data beyond the term catalog, in `~/state/data-hooks`, read through the query cache (`~/state/query/catalog.ts`, below): each hook starts its own load (from the saved copy first, then the server), and a manifest is checked once per page:

| Hook | Returns |
|---|---|
| `useSeatsFreshness(termId)` | `{ state, text, asOf }`. Put `text` above a section list: "Seats as of 2 minutes ago" (`live`, from Testudo's as-of time, in `relativeWords`), "Seats stopped updating when this term was archived." (`archived`), "Offline · showing saved data" (`offline`), "Seats unknown" (`unknown`), or "" while `loading`. It re-renders every 30 s. |
| `useInstructors(dept)` | `{ data, state, source, retry }`: the department's PlanetTerp file (`instructors` by slug, `names` for the Testudo-name join, `grades` per course), or `null` when PlanetTerp has none; `retry` is Try again. A file the server deleted stays `loading` while the manifest is asked again, once; a newer format sets `appStale`, and the failure offers Reload. |
| `useLoadedPlanetTerp()` | The PlanetTerp files already loaded, by department, without loading more: sorting by rating and a generated plan's details read it. |
| `useAcademicCalendar(termId)` | `{ calendar, state, retry }`: the provost calendar for .ics export. `status: "not-published"`, or `ready` with no calendar (no file yet), means the dates aren't out: say so plainly. Cached, so it works offline. |
| `useCampus(load = true)` | `{ campus, state }`: core's `CampusMap` (routes and off-campus codes), `EMPTY_CAMPUS` until loaded. With `load` false it only reads (`useTravel`); the shell loads it once the plan has a placed section. |
| `useRouteGeometry(from, to, mode)` | `{ geometry, state }`: a connection's walking path for a map. `geometry` stays `null` when there's no file: hide the map, never draw a straight line. |
| `useCatalogPolling(termId)` | The seat poll. The shell runs it for the term on screen, so features don't need to. |
| `useTerpsicleReviews(dept, enabled)` | A department's Terpsicle review numbers, or `null` (loading, nothing published, failed, or `enabled` false). Read through the query cache, below. |

**Server data goes through TanStack Query** (`docs/decisions.md`, "TanStack Query for server data and its caching"). `getRouter()` (`src/router.tsx`) makes one `QueryClient` (`~/lib/query-client.ts`), puts it in router context (loaders read `context.queryClient`), and `@tanstack/react-router-ssr-query` wraps the app in its provider. Each area keeps `queryOptions` factories beside its data: published files in `~/state/query/` (`publishedFile` for hashed files, `publishedPointer` for manifests; review numbers are the first, `review-numbers.ts`), persisted to IndexedDB by `~/state/query/persister.ts` (`DATA.md` §5.5). A component calls `useQuery(factory(...))`; a loader calls `context.queryClient.ensureQueryData(factory(...))`. Don't add a `once`, an in-flight map, a `visibilitychange` refetch or a poll timer: those are the factory's `staleTime`, Query's dedupe, `refetchOnWindowFocus` and `refetchInterval`. `app.tsx` hands published queries their data source (`connectPublished`); every UI test's render sits inside a fresh test client (`src/lib/test-setup.ts`), and a test that checks caching passes its own. Signed-in data works the same way: the bell's count and inbox are `features/notifications/queries.ts`.

Stores (Zustand) for everything else:

- `useWorkspace` (`~/state/workspace-store`): plans, blocks, course colors, travel settings and the open plan per term. Change the workspace only through `commit(label, recipe, { toast? })` or `dispatch(action, label)`; both keep undo history, and `label` ("Removed CMSC351 from Plan A") becomes the Undo toast. Use `{ toast: false }` for quiet edits (renames). `setTravel` saves settings without history.
- `useUi` (`~/state/ui-store`): whether the sidebar shows (`setSidebarOpen`), `requestFocus(tab)`, `toggleGroup(key)`, the drawer's snap, the calendar fields below, and the tab and drill-in last on screen (`lastTab`, `lastDrill`: saved for the next visit, never read for what's on screen). Which tab and drill-in are open is the URL's: read it with `useScheduleView()` (`schedule-view.ts`), and move with the functions in `schedule-nav.ts` (see "URL state").
- `useCatalog` (`~/state/catalog-store`): terms; per term (`byTerm[termId]`) the `manifest`, `seats`, `changes` (the changes file; `usePlanProblems` already feeds it to core) and a core `CatalogIndex`, built from the catalog's queries (`~/state/query/catalog.ts`; every file is a query, saved on the device by the query cache). `connect(client, source)` points it at the page's query client (app.tsx; tests use `loadStores`). `ensureTerm(termId, first?)` loads every department in the background, `first` ones and anything already asked for first (the shell does this for the term on screen, with the plan's departments first), `ensureDepts(termId, depts)` a few, shown as soon as they arrive (course details asks for its course's through `useCourseDept`), `refreshTerm(termId)` asks for the manifest now, `pollTerm(termId)` is the seat poll (`useCatalogPolling`: one tab of the browser polls while visible, `~/state/query/catalog-poll.ts`), and `retry()` tries a failed load again. A new manifest from anywhere (a poll, the check on load, another tab) is applied as it lands.
  - How loading works (`DATA.md` §5.1): everything is read from the IndexedDB cache first, so a repeat visit starts instantly, and then revalidated against the server. The manifest is diffed with core's `diffManifest`, so only departments whose hash changed are fetched, and files the manifest no longer lists are evicted. A file that fails validation keeps the previous one. The same path runs in mock mode (cache keys prefixed `mock:`).
  - `byTerm[termId].manifestSource` is `"cache"` or `"network"`; `checkedAt` is when the server last confirmed it.
  - `network` is `"offline"` when the last request couldn't reach the server. The top bar then says "Offline · showing saved data"; with nothing saved, the calendar's place shows the error and **Try again** (`catalog-error.tsx`).
  - `appStale` is true when the server publishes a newer data format than this tab reads; the page reloads the next time it becomes visible.
  - Archived terms never poll. Active ones poll the manifest every 60 s while the page is visible, and right away when it becomes visible or comes back online; seats are refetched only when their hash changes.

User actions that should be counted go through `actions.ts`, which records the analytics event (`docs/ANALYTICS.md`):
- plans: `createEmptyPlan`, `copyPlan`, `renamePlan`, `deletePlan`, `openPlan`, and `createPlanFrom(termId, courses, { source: "generate", name })` for Generate;
- sections: `switchSection(courseCode, sectionCode, via)` puts a course in a section (switches, places a saved course, or adds a new one), undoable, with `via` = `"list"` from course details;
- `setCourseColor(courseCode, color)` and `addBlock({ label, days, start, end }, via)` (`via` = `"form"` from a block's form, which `openBlock(id | null)` in `~/features/blocks/actions` opens);
- `openTab`, `switchTerm`, `undo`, `redo`.
- `startGenerate()` opens the Generate tab with its course field focused: the first visit's **Generate plans** button calls it (`+` → Generate plans… does too).

An empty plan's first visit (`~/features/courses/first-visit.tsx`) is drawn on the calendar's canvas, centered over the faint week (`WeekFrame`'s `center`), not in the panel: "Plan A is empty", **Search for a course** filled and **Generate plans** outlined, or, when the four-year plan has this term's courses, **Add** them filled and Search outlined. The panel says only "No courses yet". It steps aside while Generate's form, a course or a block is open in the panel (on a phone, once the drawer's raised). A phone has no Day/Week switch until a class is on the week (which one it opens on: `usePhoneView`, `~/features/calendar/phone-view`), and its drawer rests at peek; a plan of bookmarks alone raises it to half once, so they show. Signed out, on a first visit or where the schedule was last left empty (`FrameSnapshot.empty`), the Worker draws the same card at the same place (`~/features/site/first-visit`), its buttons off until the code is in: change its size or place in `EmptySchedule` and `CanvasCenter`, which both use.

## Courses, problems and seat alerts

Open a course the one way: `openCourse(code)` from `~/features/courses/actions` (a `course` drill). The same file has `removeCourse(code, via)` and `bookmarkInstead(code, via)` (take a placed course off the calendar and keep it bookmarked; `via` = `"details"` from course details), each one undoable commit with its toast and event, and `editablePlan()` (the open plan, or null in a shared view). `~/features/problems/actions` has `applyFix(problem, fix)` and `openSubject(subject)`; `LinkedMessage` (`~/features/problems/linked-message`) renders a core `Message` with its courses and blocks as links.

Seat alerts (`~/features/alerts/seat-alerts`, backed by the `useSeatAlerts` store in `~/state/seat-alerts` and Dexie `seatAlerts`):

| Export | For |
|---|---|
| `useSeatAlert(termId, sectionKey)` | The bell's state: `unavailable` (hide the bell), `none`, `pending` (show "Check your email"), `watching`. |
| `subscribeSeatAlert(email, termId, sectionKey)` | Watch: returns an outcome (never throws) and writes a pending row. `subscribeMessage(outcome)` words it, including "You're already watching this." from the local list. |
| `useLastSeatAlertEmail()` | The address used last in this browser, to prefill the field. |
| `useSeatAlertsAvailable()` | False once the server says seat alerts are off. |
| `useSeatAlertList(termId?)`, `stopSeatAlert(termId, sectionKey)` | Register's list and its Stop watching (after the inline confirmation). |

`SeatMeter` (`~/features/courses/seat-meter`) draws seats as a meter plus words for any section key.

## Search and course details

Each is behind a small hook, so where the work happens can change without touching the components:

| Export | For |
|---|---|
| `useCourseResults(termId, query, filters)` (`~/features/search/use-course-search`) | `idle`, `loading` or `ready` with courses. Runs core search on the main thread over the term's index, which `~/state/search-engine` builds once, a few milliseconds at a time, as soon as the term is in (`loading` until then); Generate's field shares it. `findCourses` is the pure part. |
| `useTermSearch(termId)`, `useSearchStore` (`~/features/search/search-store`) | The query and filters, remembered per term for the session. |
| `instructorFor(data, name)` (`~/features/course-details/planetterp`) | The PlanetTerp instructor for a Testudo name, from `useInstructors(dept)`'s file. |
| `useReviewSummary(slug, course)` (`~/features/course-details/use-review-summary`) | The LLM summary: `loading`, `shown` or `hidden` (every "unavailable" and every failure hides it; "busy" is asked once more after 4 s). One request per instructor per visit. |
| `SeatBell` (`~/features/course-details/seat-bell`) | The bell for a low or full section, over `useSeatAlert`/`subscribeSeatAlert`. |

Course details is one page (UX review §3.4, option A): header facts, then sections shaped by `sectionCountSize` (one / few / many, `~/core/catalog`), grouped by professor when there's more than one (`groupSectionsByInstructor`), every row showing all of its meetings and one icon button (add, switch, or take it back out), then one course-wide Grades section. A drill's `tab` means "take me there": `grades` scrolls to Grades, `about` opens "More about this course", `instructors` opens the first instructor's Reviews.

## Travel and the route map

`src/features/travel` owns Problems' Walks (`walks.tsx`), and the `connection` (connection details) and `walk-settings` drills. Open a connection with `openConnection(connection)` (or `openDrill({ kind: "connection", connectionId })`); settings change through `setPace`, `setAccessible` and `setExtraMinutes` in `~/features/travel/actions` (each records `travel_settings_changed`).

The route map draws UMD's path for the pair and mode (`geo/route/<from>-<to>-<mode>.json`), never a straight line; with no geometry it's hidden, with one quiet line. Live data draws it with MapLibre GL on `geo/tiles.pmtiles` (HTTP range reads through `/data`), in its own lazily loaded chunk, restyled from the theme tokens (`map-style.ts`). Mock mode has no tiles, so it draws the same path as an SVG on a plain themed background; so does a browser without WebGL.

## The calendar's store fields

Features talk to the calendar through three `useUi` fields. None is persisted.

| Field | Set by | The calendar |
|---|---|---|
| `hoverCourse` (`setHoverCourse(code \| null)`) | Search, on a result's pointer enter/leave | Shows that course's sections as ghosts, not clickable ("Open it to pick one."). |
| `previewSection` (`setPreviewSection(key \| null)`) | Course details, on a section row's pointer enter/leave; the calendar itself for ghost hover and `↑`/`↓` | Draws that section of the open course solid. `↵` switches to it. Cleared when the open course changes. |
| `previewPlan` (`setPreviewPlan({ plan, label } \| null)`) | Generate, while a result is previewed | Draws that plan instead of the open one, read-only, outlining the sections that differ (none when most do), under "Previewing <label>." An open result (`/schedule/result/$resultId`) is drawn from the address instead (`open-option.ts`), in the render that opens it: its details come with a drill-in's chunk, and the week waited for them. |

Ghosts for the course open in the sidebar come from the URL itself (`useOpenCourse()`): opening course details anywhere shows them, and `Esc` hides them. A hovered course's ghosts win.

For the color dot, use `CourseColorPicker` from `~/features/courses/color-picker` (`courseCode`, `color`, `readOnly`); for dots and tints elsewhere, `dotStyle(color)` and `tintStyle(color)` from `~/features/calendar/tint`. Render core `Message`s with `MessageText` (`~/components/message-text`).

## Sidebar width

On desktop the sidebar's right edge drags between 320 and 480px (`SidebarResizeHandle` in `~/components/workbench/sidebar-resize.tsx`):
- Arrow keys move it 16px, Home and End jump to the limits, and a double-click resets it to 360px.
- The width is `useUi`'s `sidebarWidth`, saved in `UiPrefs` once per drag, and applied as `--sidebar-width` on the document root. `w-sidebar` reads it.
- It's one width for every workbench: Plan reads and writes the same `UiPrefs` field without the scheduler's stores (`src/state/sidebar-width-pref.ts`).
- A localStorage mirror and a head script (`~/lib/sidebar-width.ts`) set it before first paint, like the theme.
- Panels shouldn't assume 360px: truncate by content, not by a fixed width.

## URL state

Where you are is the URL, so reload, Back and Forward, and a copied link all land on the same view. Each rail tab is a route (`/schedule/search`), and so is each drill-in, with the tab it's over as `?tab=` (`/schedule/course/CMSC351?tab=search`, `/schedule/connection/<id>`, `/schedule/block/<id>`, `/schedule/walk-settings`, `/schedule/result/<id>`). `/schedule` itself carries the params every view keeps (`term`, `planId`, `plan`, `demo`), validated by its route's `validateSearch` (`ScheduleSearchSchema` in `~/core/schema/schedule-url`; listed in `DATA.md` §8.1). Back and Forward are the router's history; there's no store mirroring the URL.

- **Read** the view with `useScheduleView()` (`{ tab, drill }`), and the open course with `useOpenCourse()` (`schedule-view.ts`). They follow the history as soon as it moves, before the route's chunk arrives, so a click answers in the same frame. On a phone, a move that animates (a push, pop or tab: CONTEXT.md) answers a frame later, inside the view transition it starts (`historyFollower` in `~/lib/view-transition`; none where the drawer moves instead, `movesDrawer`), so the old view is captured before the new one renders; the router's own transition skips that navigation. Outside React, `currentView()` (`schedule-nav.ts`).
- **Move** with `schedule-nav.ts`: `openDrill(entry)` (`openCourse` in `~/features/courses/actions` wraps it), `closeDrill()` and `closeToTab()` (close views: a new place, so they push), `goBack()` (the person's Back), `goTo(view, { replace?, shared? })` for anything else, and `preloadView(view)` on intent. Tabs go through `openTab`/`clickRailTab` in `actions.ts`, for their analytics.
- **Push** when someone went somewhere: a tab, a drill-in, a plan tab, a term, a filter chip, a Generate filter or its Prefer, Generate's results or its form. The same URL is never pushed twice (the router's rule).
- **Replace** for everything else: typing in Search, and whatever the app corrects on its own (a plan that was deleted or undone, a term that loaded, a result that's gone after a reload).
- **Back is one thing.** The sidebar's Back, `Esc`, the phone's back gesture and the browser's Back all go to the previous entry (`goBack()` calls the router's `history.back()` when that entry is the app's). Each entry the app pushes stores, in its history state, the short name of the view before it, which labels Back: "‹ Search", "‹ CMSC351", or just "‹ Back" when it's the same view in another plan. One course's details opened from another's take its place (`openDrill`; a connection's from a connection's too), so Back goes to what the first was opened over, however many you looked through.
- **The first entry is a base view.** A link straight to a drill-in (a seat-alert email's `/schedule/course/CMSC216?term=`, a new tab) gets its tab's own view put under it, so Back from the course stays in the app. Only a page's first entry: a drill-in reached from elsewhere in the app (Schedule's tab returning to it, the landing's links) is one entry, and Back goes where you came from (docs/decisions.md, "A product's tab returns to where you were"). Both entries, and the saved view a plain `/schedule` opens, are marked as the arrival's (`arrival` in history state): the phone drawer doesn't count them as moves, so it stays at peek however deep they go. A `#grades`, `#about` or `#instructors` on that first entry is where to land in the course (the hash `/courses/$code?view=` adds): it becomes the entry's jump, held in history state like an in-app one, and the hash goes.
- **Old-style URLs** (`/schedule?tab=search&q=`, `?term=&course=`, `?connection=`, `?result=`) redirect to their route, replacing the entry (`canonicalScheduleLocation` in `~/core/routing`, run by `schedule.index.tsx`).
- **A plain `/schedule`** opens what was saved (the tab and course, SPEC §3.13) once local state has loaded; a view the person opened meanwhile wins.
- **Two things the stores keep too.** The term and the open plan are saved app state (the open plan per term is part of the workspace, with undo): a move through history puts the stores where the URL says, and an edit that moves them replaces the URL (`useTermAndPlanInUrl`). Search's text and chips are the search box's own state per term (typing never waits on the router): `search-url.ts` writes them to the URL and follows it back on Back, Forward and arrival. Generate's filters and Prefer are its draft's, per term, and `generate-url.ts` does the same for them (arriving on a URL that names none leaves the draft's). Generate remembers whether it last showed its results, for when the tab opens again.
- Views going back stay mounted (scroll, text): Back finds its level in the stack; Forward stacks it again (`drill-stack.ts`). At most `MOUNTED_DRILLS` levels stay mounted.

Every piece of scheduler UI state, and where it lives:

| State | In the URL | History | Why |
|---|---|---|---|
| Term on screen | `term` | push | Switching terms is going somewhere. |
| Open plan tab | `planId` | push; replace when an edit moves it (new, copied, deleted, undo) | A tab is a place; edits are undone with ⌘Z, not Back. |
| Rail tab | the path (`/schedule/<tab>`) | push | |
| Course details | the path (`/schedule/course/<code>?tab=`) | push; replace over another course's (opening the open course again: none) | The owner's "back to where I came from". |
| Connection details | the path (`/schedule/connection/<id>?tab=`) | push; replace over another connection's | |
| A block's form | the path (`/schedule/block/<id>?tab=`, `new` to add one) | push; saving, adding or removing goes Back | Dropped (replace) when the block is gone. |
| Walk settings | the path (`/schedule/walk-settings?tab=`) | push | Back returns to Problems, or to the connection it was opened from. |
| A generated plan's details | the path (`/schedule/result/<id>?tab=generate`) | push | Reload reruns the saved inputs and finds the same section keys by id. If absent, Generate explains why the form replaced it. |
| Generate's results vs its form | `view=results` on `/schedule/generate` | push | A run (from its start, while it counts), and Edit, are places. Stop replaces it: Back doesn't return to a stopped run. |
| Generate's filters and Prefer | `prefer` (one factor), `start`, `end`, `off`, `seats`, `walk`, `blocks`, `minCredits`, `maxCredits` on `/schedule/generate`, each absent at its default | push | Each is a choice Back undoes; the results re-rank to match. An old `prefer` list reads as its heaviest factor. |
| Search's text | `q` on `/schedule/search` | replace | Back skips every keystroke. |
| Search's filter chips (a menu's picks are one step: the first pushes, the rest replace it, a visit that ends where it began takes its entry back, and on a phone Back with the sheet open closes the sheet and keeps them) | `gened`, `credits`, `level`, `openSeats`, `fits` on `/schedule/search` | push | Back undoes a chip. |
| Closing a view (the open course's block clicked again, the rail's tab while drilled in, Add as or Add to a plan, a travel fix) | the view under it | push | Back reopens it. |
| Shared plan | `plan` | as opened; ✕ and Save a copy replace it away | DATA.md §8. |
| Demo switch (`pnpm dev:mock`) | `demo` | kept on every entry | |
| A section's details | not yet a view | push, as `section`, once it is one | So Back closes it like any other. |
| Course details' sub-tab jump (`grades`, `about`, `instructors`) | history state (`detailsTab`) | replace | A scroll target on arrival, not a place. |
| The Sections action's jump to the section list | UI store (`sectionsRequest`), cleared once there | none | A press, not a place: it works again on the next press, and Back or a reload never repeats it. |
| Sidebar collapsed, its width, theme, collapsed instructor groups | no | | Layout preferences, saved in `UiPrefs`. |
| Drawer height (phones) | no | | Layout, and the drawer raises itself for a drill-in. |
| Hover ghosts (Search's rows, Generate's course rows), ↑/↓ section preview, Generate's plan preview (hover or ↑/↓) | no | | Transient: the previewed result's `result` is the place. |
| Menus, popovers, tooltips, dialogs, the color picker, the new-block popup | no | | |
| Drag to block time | no | | |
| Toasts (Undo) | no | | Undo is ⌘Z, never Back. |
| Disclosures inside a view ("More about this course", reviews, "Only fits", "Show" section numbers) | no | | Kept while the view is mounted. |
| Generate's courses | no | | A draft being filled in: saved per term (`generate` settings row), with its chips. |
| Ticked results ("Save 3 plans") | no | | |
| Register's Registered marks | no (the plan's `registered`, with undo) | | Part of the plan: synced and counted by Problems. |
| The Share popover | no | | |
| Focus | no | | Follows drill-ins (`useDrillFocus`). |

## Speed

A cold load reads before it draws: `/schedule`'s loader reads this browser's plans and the term list while the page's code runs, and waits up to 400ms for them (`ahead.ts`). Drawn first and filled in after, the shell drew three times over on a slow phone before it showed anything but the empty week. `useBootstrap` takes what was read; coming from another product, it reads its own.

A click answers in the same frame: a rail tab within 50ms, a course or Back within 100ms, on a laptop, with no task over 50ms; 150ms and 250ms on a phone (a laptop slowed four times). Measured on a preview of `beaeebc0`, in December 2026: a tab 16 to 37ms (slowed, 53 to 129), a course 46 (177 to 190), Back 48 (122 to 147), coming back to Schedule from Chat 67 to 72 (236 to 266). What keeps it there is what doesn't render. `speed.test.tsx` counts renders (it times nothing) and fails when one of these does:

- **A tool switch renders the rail and the tool, never a class on the week, the bar or another tool's rows.** The week's frame draws once, without its classes, going to or from Search with something typed: its results have a hint there. `AppShell` reads no view: `FollowsTheView` does the URL's side of a move and draws nothing. The rail, the sidebar, each tool's panel and the week are memoized, so a new prop on one has to keep its identity.
- **Ask the view for the one fact you draw.** `useInView(select)` for the view, `useEntryState(select)` for the history entry. `useScheduleView()` renders on every move, so only what draws the whole view takes it (the sidebar's stack). Never `useLocation()` or a bare `useRouterState()`.
- **A letter in Search renders its results, never the week, the rail or the bar.** The box's text is its own; the results follow in a deferred render (`useDeferredValue`), and `CourseSearchField`'s `pending` makes Enter wait for them.
- **A move of a phone's drawer renders the drawer, never a class on the week, the tools' strip or a tool's rows.** The drawer moves by its transform. `MobileDrawer` keeps its strip and panel elements while the view stands, and what follows the snap on the week is in leaves of its own (`ScrollToGhosts` for an open course, `ScrollToOption` for an open option), so the memoized grid never reads it. What the week does change with the snap is the frame's room under the drawer.
- **A course draws its title, its facts and its first few sections, then its ghosts on the week, then the rest** (`useRowsDrawn`), with Grades in the last batch. What comes later only goes under what's there, and nothing moves once it's drawn. The ghosts are an ordinary update (`useOpenCourseOnWeek`), not a deferred one: a deferred render starts over each time something loads for the course, so on a slow phone they landed well after the drawer had settled.

And what's worked out once, not once per component:

- `useCurrentPlan()`, the campus map and the plan's problems are one object each for everyone who asks, because the next cache down is keyed by it. A hook that builds a new object on every call empties those caches.
- Coming back from another product keeps the catalog that's connected, and reading the saved plans again keeps every object that says the same (`hydrate`).
- A tool not opened yet is drawn ahead, hidden, when the browser is idle (`<Activity mode="hidden">`, whose effects wait until it opens), so a first tap is as fast as a second. One that's been opened stays mounted and invisible (`Layer`): shutting it in an `Activity` again would lose its scroll. Where the browser saves data (`savesData()`), nothing is loaded or drawn ahead.
- A closed menu or popover measures nothing. `underBar()` reads the page's layout, so it's only called in a positioner, which is there while its popup is.
- Plan's semesters follow the courses' data in a deferred render (`useCanvasModel`), because it arrives a file at a time and each would draw all eight again.
- In CSS, a group's state is read with the variants in `styles.css` (`row-focus-visible`, `group-pressed`), never Tailwind's `group-has-*` or `group-active:`: those made every element added to the page, or every press, restyle all of it (`design-tokens.test.ts` holds it). A press marks the finger's target and everything around it (`~/lib/press-state`), so a rule that reads the mark must end in the part it styles.
- Base UI marks a drawer or sheet `data-swiping` from the finger's touch-down, so it's read the same way: a rule on the part that changes (`[[data-workbench-drawer][data-swiping]_&]:`), never `group-data-swiping`, and no inherited property switches with it. `select-none` did, and restyled everything in the drawer at each touch; `~/lib/press-state` cancels a text selection that starts in a swipe instead.
- A rule under `:root:has(…)` ends in something named, never a bare tag: `[data-sonner-toast] button` restyled every button on the page each time the drawer moved.
- A custom property set on `<html>` is inherited by every element, so changing one restyles the whole page. One that only the root reads is registered `inherits: false` (`--panel-footer-height`).
- On a phone, opening a course and Back slide (docs/decisions.md, "Motion through view transitions"), and the browser captures the old page before it draws the new one. That's most of a slow phone's wait, and none of it is ours to render less of. Where opening or Back moves the drawer, that move is the whole motion: the details are drawn first, then the drawer goes, so its first frame comes later (about 480ms from a full drawer, slowed four times, against 180 when an old page slid) and nothing follows it. The week is on the course's sections before that frame paints (`ScrollToGhosts`), as it is on an open option's classes (`ScrollToOption`), and never scrolls after it.

## Keyboard

`~/lib/shortcuts.ts` has `useShortcut(chords, handler)`. Handlers return `true` when they act; that key then stops there. Shortcuts never fire while typing in a field (except chords marked `whileTyping`). Effects run child-first, so a feature's handler gets a key before the shell's.

| Key | Does | Where |
|---|---|---|
| `/` | Search, and focus its field | shell |
| `⌘K` / `Ctrl+K` | The same, even from a field: each product's search key (`useSearchKey`, docs/PRODUCT-MODEL.md §2.4) | shell |
| `1`–`5` | Rail tabs | shell |
| `Esc` | Back (the same as the browser's, see "URL state"); in a field, leave the field. In Search's field, empty: back to what had focus, in the view it was in, when `/`, `⌘K` or `2` opened Search; with nowhere to go back to, Search's rail tab (`search-return.ts`) | sidebar |
| `⌘Z` / `Ctrl+Z`, `⇧⌘Z` / `Ctrl+Y` | Undo, redo | shell |
| `↑` `↓` `↵` | Preview the open course's sections on the calendar, and switch to the preview (focus anywhere but the calendar) | calendar |
| `←` `→` `↑` `↓` `Home` `End` | With focus on the calendar: move between its classes, blocks, ghosts and pills (a roving tabindex, `keyboard.ts`); focusing a ghost previews it | calendar |

Every interactive element gets a tooltip through `WithTooltip` (`~/ui/tooltip`), with its shortcut if it has one.

Accessibility (what's supported, how it's tested, a manual screen-reader script) is in `docs/ACCESSIBILITY.md`. Two rules for new UI:
- A button in a list says which item it's for: `aria-label="Add 0101"` on a button that shows "Add", starting with the visible words.
- Anything drawn with a fill or a box-shadow to show state needs a forced-colors fallback (`styles.css`, "Forced colors"): `forced-fill` for meters and bars; selected states are outlined through `aria-pressed`, `aria-current` or `data-state`.

## The calendar

`~/features/calendar/week-frame.tsx` draws the frame: day headers, the hour gutter and lines, and an hour height that fills the space (never under 36px per hour; then it scrolls). Pass `days`, `startMinute`, `endMinute`, and render contents through `children(layout)`, positioning with `layout.yOf(minute)` and `layout.hourHeight`. `calendar-region.tsx` puts `src/features/calendar` in it: the model is built by the pure `buildCalendarModel` in `layout.ts` (tested and benchmarked there), and drawn by `calendar.tsx`.

Over the foot of the grid, a floating card (`CanvasHint`, `~/components/workbench/canvas-hint.tsx`) holds the hint of the moment (`strips.tsx`), only while there is one: a course open, a plan previewed, or the Search or Generate tab. It's hidden while a toast is up (`useToastUp`), whose place is the same, unless focus is on its button or in what that opened: then it stays and the toast is above it. On a phone only the one-time hints float there, with the drawer at rest: the rest is the drawer's one line (`drawer-note.ts`). It never takes the grid's room, and scrolling a course's sections into view keeps them clear of it. On a phone the week is on them as they appear, and Back puts it back where it was unless someone scrolled it since or changed the section. Share is an icon in the family bar (`~/features/share/schedule-share`, in `top-bar.tsx`). On a phone, the term and the plan are one control in the bar (`plans-menu.tsx`), opening the plans sheet: the term's plans, New plan, Generate, Rename, Duplicate, Make main plan, Delete, and the terms. While a course's details are open, a click or tap on empty time closes them (`closeToTab`, as the open course's block does) and no drag starts a block; blocks are drawn only outside that mode.

In `pnpm dev:mock`, `/schedule?demo=1` loads the fixtures' demo plans (a returning student's Plan A and B, blocks and colors) for e2e and screenshots. Real first visits stay empty, and production builds drop the switch.
