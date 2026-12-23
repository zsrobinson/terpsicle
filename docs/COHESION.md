# One product: the cohesion plan

The owner, 2026-09-27: the five products "should all *feel* very similar, be built from similar fundamentals, and just generally feel as though they form a cohesive product that's extremely useful for students and yet extremely intuitive to understand through clear design language." They don't all have to link to each other in every way.

This file is the plan, and the checklist agents work from until it's met. It sits on top of `docs/DESIGN.md` (taste and the Ink brand) and `docs/UX-PRINCIPLES.md` (the laws). Where they differ, this file wins for anything about how the products fit together. `docs/RULES.md` wins over this file for how anything looks: the top bar, the frame, shapes, type and states (2026-12-18).

## 1. Principles

1. **One frame, five products.**
   - Every page sits in the same frame, with the same global bar in the same place, doing the same things: moving between products, your account, feedback.
   - Only the product's own content and its context (the term and plan, Todo's view, the chat room) change from page to page.
   - Suites that feel like one product do this: Google Workspace, Microsoft 365 and Atlassian's 2024 navigation. Jakob's law says people expect a place to work like the places they already know, and that includes the rest of our own app.
2. **Same job, same look, same place, same word.**
   - A thing that means the same across products looks the same, sits in the same spot and has the same name: a page title, a view switch, an empty state, a list row, a sheet, an undo toast, a loading state, an error.
   - The words come from `CONTEXT.md`. (Nielsen's heuristic 4, *consistency and standards*; Apple HIG, *consistency*.)
3. **See it, don't remember it.**
   - Product navigation is visible, with text labels where there's room, on every page, the scheduler included.
   - People arrive cold a few times a semester, so nothing important hides behind a menu they'd have to remember. (Nielsen's heuristic 6; DESIGN.md §5, "People arrive cold".)
4. **Every page has the same anatomy.**
   - The frame, then a page header (title, one status line, a view switch, actions), then content in one of a few named layouts.
   - A new page picks a layout; it doesn't invent a width. (GitHub Primer's `PageLayout` and `PageHeader`, Shopify Polaris's `Page`.)
5. **One way to do each job.**
   - Shared components for the frame, page header, sub-navigation, empty and first-visit state, list row, card, loading, error, sheet and toast. Products compose them; they don't restyle them.
   - The line from tokens to components to patterns to pages is the design system. Brad Frost's *interface inventory* is how we find the drift.
6. **First visit, first action.**
   - Each product's first screen says in one sentence what it's for, and offers one primary action (plus at most one secondary).
   - Same template in all five.
7. **Quiet, dense, precise.** Everything in DESIGN.md §5 still holds. Hairlines inside, keylines and offsets only on what you press or what floats. Product color is a tint, never an alarm. No banners, no dialogs, and Undo everywhere.
8. **The platform is the navigation.**
   - Every view someone can land on is a route. Its state is the URL, via `validateSearch`.
   - Navigation uses `Link`, with preloading. Nothing hand-syncs the URL (CLAUDE.md, the `framework-first` skill).
9. **A product inside another wears its mark.**
   - Wherever one product links into another or shows a piece of it, the control or section shows that product's mark: 20px, before its words, through the shared `IntegrationLabel` (`src/components/brand`; the owner, 2026-09-29: "i'd like us to include the component icon for something if there's an integration there, just to make it obvious").
   - It's what tells you which product you're reaching into, the way the family bar's tabs do. The list of places and the exceptions: DESIGN.md §7.9.

## 2. The audit (2026-09-27)

Screenshots of every product, taken while signed in as the test student at desktop and phone widths, are in the orchestrator's scratchpad (`inv/grid-desk.png`, `inv/grid-phone.png`). What they show:

- **Two shells.**
  - The scheduler has its own top bar: the umbrella opens a product menu, then the term and plan, then credits and problems. It adds a left rail of tabs on desktop and a bottom drawer on phones. It has no visible way to reach the other products.
  - Everything else uses `SiteHeader`, which has the logo on the left and the products as flat links on the right.
- **No shared page anatomy.** Titles differ in size and wording ("Terpsicle Reviews", "Todo", "Plan your four years" under a big mark). Container widths differ (720, 1120, 1600 and full bleed), and so does alignment (centered, and left-aligned for Plan).
- **Sub-navigation.**
  - Schedule uses a rail, Todo a segmented control, and Plan a side panel with tabs.
  - Chat uses a room list, and Settings uses list rows.
  - Reviews has none.
- **Empty and first-visit states.**
  - Plan shows three heavy keylined cards, and Schedule shows "Two ways to start" cards.
  - Chat has a mostly blank pane that says "Pick a room to start talking."
  - Todo's front door is different again.
- **Account and chrome.**
  - The avatar is in some headers and not others.
  - A lone "Privacy" footer appears on some pages only.
  - The feedback button is about to land in all of them.
- **Primitives.** `src/components/ui` has ten shared primitives and no tabs, segmented control, page header, empty state or list row, so each product hand-rolled its own. (The code inventory, with file and line references, is in §6 once it's written up.)

## 3. The plan

Each item is one PR unless it says otherwise. Check items off here in the PR that finishes them.

### Phase 0: land what's in flight
- [x] The feedback sheet and admin inbox (`v2/feedback-ui`, `v2/feedback-admin`).
- [x] `v3/schedule-handoff`, `v3/cross-links` and `v3/e2e`.
- [x] Marketing scroll prototypes (the owner picks; the port waits until Phase 3, so it uses the new frame).

### Phase 1: decide the frame
- [x] Prototype two or three shell directions, plus a page-anatomy kit, in all five products and Settings, at desktop and phone, in both themes. Pick one, and record it in `docs/decisions.md` and §4 below.

### Phase 2: build the system
- [x] `AppBar` (the family bar): products, account, feedback, and a slot for the product's own context. It's mounted once, by the layout route every page but `/` is under (`src/routes/_app.tsx`); a page puts its context and actions in with `PageBar`.
- [x] Page primitives in `src/components/ui`: `PageHeader`, the named `Page` layouts, `SubNav` (one pattern, on routes), `EmptyState`, `ListRow`, `Card`, `Loading` and `ErrorNote`. Each gets tests and a story in a `/admin/kit` page, so they can be reviewed side by side in both themes. (`v3/page-kit`: `PageHeader`, `ProductPage`, `ViewSwitch`, `EmptyState`, `ListRow` and `GroupHeader`, `Card`, `RowSkeleton` and `PageSkeleton`, `InlineError`. The panel's one-line note is now `PanelNote`.)
- [x] Controls the inventory found hand-rolled five times over (§6):
  - [x] `Input` and `SearchField`: one height, one border, one focus rule.
  - [x] `Select`: the kit's (Base UI) everywhere; no native `<select>`. (The marketing page's Plan sample, the last one, is gone with `v3/marketing-live`.)
  - [x] `Switch`.
  - [x] `SegmentedControl`: one selected look.
  - [x] `BackLink`: one back affordance.
  - [x] `Section`: one heading under a page title. (It's `PageSection`: a section is a course's offering.)
- [x] One `undoToast()` helper (`src/components/ui/toast.tsx`): one action button, one icon, one 10-second window (`UNDO_MS`), focus holds it open, and the shortcut sits in its tooltip. It replaces the seven toast-action copies. Failures go through `noteToast()`, which is never red and offers Try again where retrying can help. The scheduler and Plan keep their Undo/Redo pair on the shared `ToastAction`.
- [x] Touch targets come from `Button` sizes, never per-product `h-11 md:h-8` overrides. The sign-in button is the kit's `GoogleButton` (`src/components/ui/google-button.tsx`): Google's own neutral button from its branding guidelines in every product, never a product's fill, 40px on a desktop and 44px on phones. Every kit control is 44px on phones (`v3/touch-targets`, docs/ACCESSIBILITY.md "Touch targets"); the last per-page overrides go as their files' open PRs land.
- [x] Routes get a shared `pendingComponent` and `errorComponent` (`src/features/site/route-states.tsx`; a route sets `staticData.pending`).
- [x] No page says "reload the page". (`v3/behavior`: where only a new version helps, a Reload button sits beside the words; Plan's sample plans have Try again since #144.)
- [x] Guardrails:
  - The design-tokens test fails on raw `max-w-*` page containers and on `<h1>` outside the kit, each with an allowlist of today's pages that must shrink.
  - The `reviewer` agent checks for use of the kit (its check 8).
  - `pnpm tsx scripts/shots.ts` takes the side-by-side grid of every product (desktop and phone, light and dark), so any PR can show the whole family.

### Phase 3: move every product onto it
Easiest to hardest, so the kit is tested before the scheduler takes it on:
- [x] Settings and notifications (`v3/cohesion-settings-todo`).
- [x] Todo (`v3/cohesion-settings-todo`).
- [x] Reviews. (`v3/cohesion-reviews`: `PageHeader` and `ProductPage` on every page, `PageSection`s of `ListRow`s, a `ViewSwitch` of an instructor's courses, `Card`s for the composer, the report form, sign-in and the AI summary, the kit's `Select`, `SearchField` and a new `Textarea`, `InlineError` with Try again, `RowSkeleton`, and `EmptyState` on `/reviews/mine`.)
- [x] Plan. (`v3/plan-workbench`: Plan is on the scheduler's workbench, `src/components/workbench`, with each view a route. `v3/cohesion-plan`: its first visit is the kit's `EmptyState` (since product model PR 6, one filled path and one outlined; the kit has no `equal`), its selects the kit's `Select`, its panels `ListRow`s under `PanelHeader`s, a sample plan a `Card`, loading the kit's skeletons, failures `InlineError` with Try again, codes `ident`, and `Button`, `Input`, `SearchField`, `Textarea` and `SegmentedControl` without per-product sizes. Blocks and semesters stay boxed on the canvas, like the calendar's blocks.)
- [x] Chat.
- [x] Schedule. (#131 and #134: the kit's `EmptyState` first visit, `BackButton`, one selected look, `SearchField` and `Input`; `v3/behavior`: `InlineError` and the kit's skeletons in its panels and catalog.)
- [x] `/`, `/privacy`, sign-in and not-found, then the marketing page's scroll port. (`/privacy`, sign-in and not found are on the kit since `v3/cohesion-settings-todo`; `/` is the round-4 page since `v3/marketing-live`, built from the kit's `Button`, `Input`, `ListRow`, tooltips and undo toasts.)
- [x] Admin onto the frame. (`v3/cohesion-admin`: the family bar with "Admin" in its context slot, `PageHeader` and `ProductPage width="app"` on every admin page, admin's pages and the queue's views as `ViewSwitch`es of links, `ListRow`s and `GroupHeader`s, the kit's `Input`, `Select`, `Textarea` and `SegmentedControl`, `InlineError` with Try again and `RowSkeleton`.)

### Phase 4: shared patterns sweep
- [x] Words: one glossary pass over every string (titles, buttons, empty states, errors, toasts). (`v3/words`, and Plan's in `v3/cohesion-plan`.)
- [x] Behavior:
  - loading and error states everywhere (`v3/behavior`, and Plan's in #144: the kit's skeletons and `InlineError`, and Reload beside every "Reload to …");
  - Undo on every destructive action;
  - tooltips and shortcuts on every control (`v3/behavior-keys`: `e2e/tooltips.spec.ts` checks every page; menu options are the one exception, in `docs/decisions.md`);
  - a held ⌘ (Ctrl) shows each control's key as a badge, read from its tooltip's `shortcut`, and `?` lists every shortcut (`v3/key-badges`; `src/features/keys`): a new control's shortcut goes on its `WithTooltip`, and a new page-wide one in `SHORTCUTS` too;
  - focus order and keyboard (`v3/behavior-keys`: tabbed through every product at 1440; Esc closes the top layer, and a popover no longer needs two).

- [x] Hierarchy (owner, 2026-09-29; `v3/visual-hierarchy`; docs/DESIGN.md §7.8). Darker and bolder means more important, and a heading is never lighter than what it heads. It comes in two languages:
  - **Workbench pages** (Schedule, Chat, Plan, Todo): one sidebar-section pattern, with Chat's room list as the reference. A section's band, then a lighter band for a group inside it, then rows, with a hairline above every band. Every sidebar section in the four products is `SectionHeader` or `GroupHeader` (`SECTION_BAND`); none are hand-rolled.
  - **Reading pages** (Home, Reviews, Settings): larger type, with `PageSection`s and no bands.
  - The kit's slots set ink and weight. Five `emph-*` utilities cover the words they don't draw.
  - The design-tokens test fails on a heading off the ladder or a bold-but-muted label.

### Phase 5: first-time rounds, until happy
- [ ] A scripted first visit to each product, as a new student with no account, then signed in:
  - at phone and desktop widths, in light and dark;
  - with axe.

  Write down everything that confuses, fix it, and repeat. Done means a full round turns up nothing worth fixing, and the orchestrator is genuinely happy with every screen.

### Phase 6: the hybrid (owner, 2026-12-05)
The approved Rhea × Flexoki direction, built in this order (`docs/design/hybrid.md`). Every product's phone layout keeps every desktop function (`docs/design/phone-parity.md`).
- [x] The plan and the phone parity checklist (#324).
- [x] Tokens: Rhea's radius, soft shadows and rings, Geist, rem type sizes, a hue per product (`primary`, `data-product`), soft course tints, the `control-line` outline, the `hit` utility, and the design-token test's contrast checks for each (`v3/hybrid-tokens`).
- [x] The kit restyled to Rhea, with hit areas: buttons in the product's hue, rounded cards, fields, selects, menus, popovers, dialogs, sheets and toasts on soft rings, pill chips and segmented tracks, compact controls with `hit` on phones (`v3/hybrid-kit`).
- [x] The frame: the five-tab bar (Reviews through Home), the marks on rounded tiles without offsets, the scheduler's bar and the drawers' tabs at 200% text (`v3/hybrid-frame`).
- [x] Pushed pages without the tab bar for Schedule's and Plan's tools (Schedule's in #341, Plan's views in `v3/hybrid-plan`).
- [x] ~~The Rhea sidebar from `md`: the wordmark, Home and the five products with their marks, and the account cluster at its foot, folding to a rail of marks; the frame drawn in its final shape from the first paint (Plan's tab and the account's place), so nothing reflows as the account answers (`v3/hybrid-sidebar`).~~ Replaced by one top bar on every page (2026-12-07, `fix/top-bar`): products as marks whose names slide open, where you are, the bell and the account at its end.
- [x] Schedule on a phone: the courses sheet, the Tools menu and tools as pushed pages (#341); the Day agenda by default with Day | Week, class blocks as soft tints with a ring and a bar, Undo and Redo in the Tools menu, and the drawer and tab bar in rem so they grow with text (`v3/hybrid-schedule-day`).
- [x] Plan on a phone: the credits card, every semester stacked as a card, the Views menu with every view but GenEd a pushed page, Undo and Redo in the plan sheet, and semesters as rounded panels with the Now term ringed in Plan's green (`v3/hybrid-plan`).
- [x] Todo on a phone: no drawer; the composer pinned over the week, No date and the week's card (its bar, View schedule, By course), the week as day cards, an item's details in a sheet with every action its menus hold, the week's controls in the page at large text, and toasts under open sheets (`v3/hybrid-todo`). Since 2026-12-18 the panel is in the drawer again, and the week alone is the page (docs/V3.md §3.9).
- [x] Chat on a phone: a card per course on the list, the room's icon Back and Options so its name keeps the header at large text, who's in a room in its Options sheet, React in a message's long press, and a composer and cards that hold at 200% text (`v3/hybrid-chat`).
- [x] Home, Reviews and Settings on a phone: reading pages, so sections stay unboxed (DESIGN.md §7); the next class is a card in its course's tint and its walk says "about"; Notifications' switches and Home's callouts hold at 200% text; every control at 24px or more, 44px for buttons; a rating's math reachable by touch (`v3/hybrid-home`).

## 4. Decisions made here

**The product model** (2026-12-07): `docs/PRODUCT-MODEL.md` is the design source of truth for the next round: one rule (yours on the canvas, the university's beside it), two page kinds, the frame, every page's states, the design rules (§4) and the build plan (§8). Where it revises an entry below or in `docs/decisions.md`, that entry carries a "changed" line. UI PRs in the plan pass the `design-critic` agent's rubric (§9).

**The frame: the family bar** (2026-09-27; prototypes: https://claude.ai/artifact/AbCSuunT8MQBgjmn6Rq3o9).
- **Tabs.** One 48px bar on every page (`AppBar`, `src/components/app-bar.tsx`). From 1100px it holds:
  - the wordmark;
  - the five products as tabs, in color order (`ProductTabs`, `src/components/product-tabs.tsx`). The one you're on is tinted and shows its mark and name; the others show just their marks, and on Home and Settings every tab is a mark. Hovering a tab, or tabbing to it, opens that one tab's name. It grows only to its right, so the tab under the pointer never moves: a tab to the pointer's right closes at once, one to its left only when the pointer leaves the tabs. Names slide open on `--dur-slow` and `--ease-out`, and switching products animates the same way; Reduce Motion makes it instant. Every tab keeps its tooltip, its name for screen readers and `aria-current` (the owner, 2026-09-29: "having the reveal happen per-component rather than for the whole group would be better … make this the default behavior on all pages");
  - a divider, then the product's context (the term and plan, a course, "Settings");
  - then the page's own controls, always in this order: its status (saved or syncing, then counts: credits, problems, "Offline"), its tools (Reviews' search), then Share, as an icon;
  - last, the **account cluster** (`AccountCluster`, `src/components/account-cluster.tsx`), the same on every page: Feedback (its icon and "Feedback" from 1100px, the icon narrower), the bell (signed in), Support (the coffee button) and the account. Pages can't reorder it or drop its label (the owner, 2026-09-30: "since these are shared between all pages, they can likely just join the overall component for the account switcher; everything to the left of those bits is more page-dependent, but should follow the same order").
- **Menu.** Below 1100px the tabs fold into the product menu, whose trigger names the product you're in. Home leads its list, as it leads the tab bar, since the wordmark opens the menu there instead of going Home.
- **Tab bar.** On phones (below `md`) the product menu is a bottom tab bar (`TabBar`, `src/components/tab-bar.tsx`; docs/decisions.md, "Phones get a tab bar"): Home and the five products, six tabs edge to edge from 320 points (Reviews left it with the hybrid, 2026-12-06, while it linked away, and came back on 2026-12-22). The top bar keeps only the product's context: the term and plan in one control that opens the plans sheet (Schedule, Plan), the room (Chat), "Settings", the wordmark on Home, a Reviews course's code, and elsewhere the product's name, at rest: the left side is never empty. The account cluster's bell, Support ("Buy Terpsicle a coffee") and Send feedback are in the account menu on every phone bar. The tab bar steps aside with the workbench drawer at full, under the keyboard and in a Chat room; the drawer's peek, toasts and pages sit above it (`--tab-bar-height`, `--tab-bar-space`). Pages without it (sign-in, admin, `/privacy`) keep the product menu.
- **One bar.** Nothing sits under the family bar on Schedule, Plan or Todo, at any width. Share is an icon in the family bar; the calendar's hint of the moment is a card floating over the grid (`CanvasHint`); Plan's credits are in its bar (from 1024px) and under the plan's name on a phone. Todo's bar holds only Back, Today and Ahead and the week's dates; its week fills the page beside a resizable sidebar (ELMS, Add a task, the week's progress by course; V3 §3.9, `v3/todo-week`), and on a phone the page holds the sidebar's parts around the week, with no drawer (`v3/hybrid-todo`).
- **Account menu.** It's one menu at every size, the kit's `ActionMenu` (a sheet on phones): the account or Sign in, then the theme, then Install. On phones it also holds "Send feedback", About Terpsicle and the Beta note (the product menu's foot). The theme has no other home, except a small toggle where sign-in is off.
- **Rating badges.** A rating's badge ("★ 3.1 (142)") always carries its math: read out in full, and on screen in its tooltip. Where the badge stands on its own (a course's "Teaching in" list) it's a button, and on a phone its tap opens the math in a sheet, since a tooltip never opens to a finger. Inside a row that's already a link or a button (Most reviewed, who taught a course) it stays plain text, never a control nested in another: the row's tap leads to the page whose badge opens (`src/features/reviews/rating.tsx`, `v3/hybrid-home`).
- **Menus are `ActionMenu`s.** Every menu in the products is the kit's ActionMenu (a button's menu) or ActionContextMenu (a row's right-click menu, a long press on a phone): a menu from `md`, a sheet below, where a submenu (`ActionMenuSub`) takes the sheet's list's place. `src/components/ui/menus.test.ts` fails on a raw dropdown or context menu outside the kit; Reviews' "Write a review" keeps its DropdownMenu while Reviews' move to PlanetTerp is decided (docs/decisions.md, "Menus are ActionMenus").
- **Click first, right-click as a shortcut.** A right-click menu is an extra for people who reach for one; most people on the web don't expect one, and a finger has none. So nothing is only there: every action in it is also on something you can see and click, by the same names, in the same order, and the right-click menu may hold a few more, never fewer (the owner, 2026-12-07; docs/decisions.md, "Click first, right-click as a shortcut"). What goes where:
  - **A course** (Courses row, calendar block): the row's ⋯ is its right-click menu, item for item: Sections (or Pick a section), Color, Bookmark instead, Copy section number, Remove. A click on a calendar block pops the tool strip with the same first four less Copy (Sections, Color, Bookmark instead, Remove), and its right-click menu adds Copy section number. The names live once, in `src/features/courses/action-names.ts`. On a phone a block's tap opens the course, whose details have Color, Bookmark instead and Remove as buttons; a long press opens the menu.
  - **A to-do**: the checkbox checks it off and the row's arrow opens it in ELMS. An own task's ⋯ (and its details on the week) is its right-click menu, item for item: Mark done, Open in ELMS, Edit, Move a day earlier, Move a day later, Delete (`TaskMenuItems`, `src/features/todo/task-menu.tsx`). A phone's tap opens the kit's menu sheet, with its facts under its title and the same rows.
  - **A chat message**: the toolbar on hover, focus or tap shows React and Reply, then ⋯ with Copy text, Copy link, Edit and Delete (or Report); its right-click menu is the same list in the same order.
  - **A chat room**: the room's Options (in its top bar) has Mute this room and Leave, and opening it marks it read; the row's right-click menu holds Mark read, Mute this room and Leave, in that order.
  - Every ⋯ is a button you can tab to, with a tooltip; one that waits for a hover also shows under a coarse pointer, or on a tap (a message), since touch has no hover. A row may leave its ⋯ out on touch only when tapping the row opens a place with the same actions, every one, as its own controls: Plan's courses, placeholders and credits do, and so do Todo's items. `src/components/ui/menus.test.ts` fails on a right-click menu with no visible twin, and on a row menu hidden on touch with no test that opens both and compares them.
- **Why the tabs and not the menu alone ("Crumb", the designer's pick).** Cohesion is the goal, and five labeled tabs say "one suite of five tools" at a glance. They also serve people who arrive cold (principle 3) and show the family on every public Reviews page. The menu still does the job wherever the tabs don't fit.
- **The page kit follows the prototype's `kit.html`:**
  - one page header;
  - four page kinds (note 560, reading 720, app 1120, full);
  - one view switch, where each view is a URL;
  - one empty and first-visit template;
  - one list row;
  - card versus section;
  - one inline error with Try again;
  - one sheet (`Sheet`, on Base UI's Drawer) and one menu that becomes a sheet on phones (`ActionMenu`);
  - a footer only on note and reading pages, and on a product's signed-out front door, which is read like one (Chat's, Plan's and Todo's, all at the app width with their words at the reading width, so they share a left edge). Home is an app page: no footer.
- **Plan moves onto the scheduler's workbench** (rail, sidebar, canvas; the same drawer on phones). All three directions shared this. Built in `v3/plan-workbench`: the workbench's pieces are `src/components/workbench`, and Plan's views are routes (`/plan`, `/plan/search`, …).

## 5. How we work on this
- **Cross-cutting work stays with the orchestrator.** The frame, the kit and the scheduler's move onto them are done in the orchestrator's own session, not handed off. At most two other sessions run at once, on parts of the code that don't overlap.
- **"As built" notes go in the PR body.** Shared docs (`DATA.md`, `STATUS.md`, `V2.md`, `V3.md`) change only when a contract changes: a schema, storage, an API or a flag. This keeps parallel PRs from colliding in the same doc files.
- **Every UI PR shows the family, not just itself.** Its screenshots include the grids from `pnpm tsx scripts/shots.ts --url <dev server> [--signed-in]`.

## 6. Interface inventory
The full code audit is `docs/cohesion-inventory.md` (2026-09-27), with file and line references for every pattern. Phase 3 works from it, and a PR that fixes an entry deletes it there.

The most visible items:
1. **Account and theme.** Plan and Todo have no account entry. Chat shows its avatar only when you're signed in. The theme can only be changed inside Schedule. There are four different account entries.
2. **Titles.** Titles follow no pattern:
   - an `h1` at `text-xl` (where the type scale reserves `text-xl` for the first-visit headline);
   - Plan's plan-name dropdown;
   - no `h1` at all in Chat;
   - the product menu as Schedule's `h1`.
3. **First visits.** They look like four different products: three keylined cards, two hairline cards, a 440px column with a mark, a 560px column without one.
4. **Chrome.** SiteHeader's border and the footer appear on some pages only. Marketing has its own header (admin had one until `v3/cohesion-admin`).
5. **Selected states.** Nine selected-state looks across sub-navigation and chips. (Chips: one, the kit's `chipClass`, selected in the soft gray, since `v3/cohesion-status`. The same PR gave Schedule and Plan one problem list, `ProblemList`, and Schedule, Plan and Todo one sync slot in the bar, `SyncSlot`.)
6. **Cards.** Cards are keylined, hairlined or hairline-strong on the same kind of surface.
7. **List rows.** Only Schedule uses `ListRow`. Chat retypes it, Todo and Reviews hand-roll theirs, and Plan boxes every block.
8. **Widths.** Page widths: 440, 560, 720, 1040, 1120, 1600 and full bleed.
9. ~~**Undo toasts.**~~ Fixed: one `undoToast()`, one 10-second window.
10. **Errors.** Error handling differs everywhere: red toasts in Schedule, plain ones in Chat, and "reload the page" with no button in Reviews and Settings. (Every route now shares one loading and one error state: `src/features/site/route-states.tsx`.)
11. **Back.** Six back affordances.
12. ~~**Section headings.** Five section-heading styles.~~ Fixed: one emphasis ladder (DESIGN.md §7.8).
13. **Loading.** Three copies of `ListSkeleton`, one lone spinner, and pulsing in two places only.
14. **Form controls.** No shared form controls:
    - four search boxes and five text inputs;
    - native and Radix selects;
    - two switch knobs;
    - a sign-in button that isn't a `Button`.
15. **Small drift.** Plan uses raw `font-mono` instead of `ident`, and links use two different underline offsets.
