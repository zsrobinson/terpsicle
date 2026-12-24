# Design rules

How Terpsicle looks and behaves, in one page. This file wins over every other doc where they differ. It is short on purpose: a rule earns a line here only if it decides many screens. A fix for one screen belongs in that screen's code, not here.

Rewritten 2026-12-18 (owner: "extremely solid design fundamentals, both a UI and product POV, so that i don't have to nit pick the app"). It replaces the earlier rule-per-incident list and the copy of shadcn's Rhea classes: Terpsicle keeps Rhea's softness and Flexoki's color, but its shapes and sizes are its own, set below.

## 1. Principles

1. **Yours first.** The thing a person came for (their week, their plan, their list) is the biggest, calmest thing on screen. Chrome, labels and controls are quieter than content.
2. **One way.** Each job has one component and one look everywhere: one button, one row, one chip, one section label, one empty state. If two screens solve the same problem two ways, one of them is wrong.
3. **Three levels of text, no more.** On any surface a reader can tell primary from secondary from meta at a glance. Hierarchy comes from size first, then weight, then color; never a fourth level.
4. **Color means something.** Ink and warm gray carry the interface. Hue is for a course, a product's one primary action, and a state (warning, error, success). Nothing is colored for decoration.
5. **Nothing moves unless you moved it.** No layout shift on load, hover, selection or arrival of data. Overlay what's transient; never reserve dead space for it and never let it push.
6. **Calm by default, clear on demand.** Secondary actions appear on hover or in a menu; they are always reachable by keyboard and touch. Don't show every control at once.

## 2. The frame

- **Chrome and sheet.** From 768px up, every page is a *sheet* (paper, 1px hairline, 12px corners) inset 8px from the window's edges, on the *chrome* (`bg-chrome`). The top bar and a workbench's rail sit on the chrome and have no borders of their own. Phones have no chrome: the page is the screen.
- **Top bar**: 48px. Left to right: wordmark (Home), the five products, a divider, the product's context (which thing of yours, at which time), then at the far right status, Share and the account cluster. The same structure on every page; only the context and status change.
- **A page says its own name once**: in its title while that's on screen, and in the bar once it has scrolled out of sight. A page of words' bar stays at the top at every width, and nothing in it moves as the name joins. A Settings section's bar starts with "Settings ›", always there: its one way back, so there's no Back over the title.
- **Workbench** (Schedule, Plan, Todo, Chat): rail (only where there is more than one tool), panel (360px default, resizable), canvas. The panel and canvas share one sheet, divided by a hairline.
- **Panel anatomy**: a 48px header, one scroll area, an optional pinned footer holding the panel's one primary action. Panel content is inset 16px. The header is one line, the same in every product: Back if there is one, the title, its status after it, and the actions, all level. Words after a title are cut before it. Of its counts, the first is never cut: the later ones go first, each whole, then the title shortens to its floor, with a tooltip. No room is kept for a status that isn't there, so a title never moves as you switch tools or products.
- **Reading pages** (Home, Settings, Reviews, legal, AI agents, sign-in): one centered column in the sheet, at the kit's widths (560, 720, 1120), the same from the first paint: a page's loading skeleton and its error stand in its own column.

## 3. Shape

A 4px ladder; a corner is chosen by role (`src/components/ui/radius.ts`), never by eye.

| Corner | Role |
| --- | --- |
| 4px | marks: swatches, meters, chart bars, `kbd` |
| 6px | calendar blocks, tags and badges (20px tall and under) |
| 8px | controls (buttons, inputs, selects, chips, tabs) and rows (list rows, menu items) |
| 12px | containers: cards, popovers, menus, toasts, the sheet |
| 16px | dialogs, and a phone's bottom sheet (top corners) |
| round | only what is round by nature: avatars, dots, switches, counters, drawer handles, and the phone tab bar's current-tab capsule |

- **Concentric.** A container's corner is its rows' corner plus its padding: 8px rows inside 4px of padding give the 12px container. Never a larger corner inside a smaller one.
- No pill-shaped buttons, inputs, selects or chips. No arbitrary radius outside the kit.

## 4. Type

Geist for everything; Geist Mono only for codes a person might copy or scan in a column (course, section, room, GenEd). Sizes are rem.

| Class | Size | Use |
| --- | --- | --- |
| `text-xs` | 12/16 | meta: counts, timestamps, captions, section labels, tags |
| `text-sm` | 14/20 | the default: a workbench row's primary line, body, controls; a page of words' row facts and fine print |
| `text-base` | 16/24 | a panel's or drill-in's title, a workbench page's section title, and a message's words; on a page of words, a row's primary line and long-form body |
| `text-lg` | 18/24 | a workbench page's title; on a page of words, a section's title (Home's parts, Settings' groups, Reviews' sections, a long-form page's) |
| `text-xl` | 20/28 | a page of words' title, an empty state's headline, a figure that leads its page (an instructor's rating) |
| `text-2xs` | 10/13 | only a rail label, a counter badge, and a calendar block too small for 12px |

A calendar block's words are `text-xs`, and `text-sm` on a big screen: for the whole week, once a day is 240px wide and a 50-minute class still says its code, time and place (`largeWords`). A class sharing its day's width keeps `text-xs`.

- **A row's size is its place's.** In a workbench (a panel, a popup, a bar) a row's primary line is `text-sm` in ink and its secondary lines `text-xs` in muted. On a page of words (Home, Settings, Reviews, the legal pages, sign-in) every row is a step up, `text-base` over `text-sm`: those pages take their hierarchy from larger text (owner, "Two design languages"), and at 14 over 12 they read too small. A popup on a page of words is a workbench again. The kit sets the size by place (`RowSize`); a row never picks its own. If a row needs more than three lines, it is carrying too much: cut or move something.
- **A message's words are the reading size**, `text-base`: Chat's messages, their sender's name, the composer and the edit box, since reading them is what the page is for. Their times, "3 people joined" and the note under the composer stay `text-xs`. Rows that list rooms or preview a message are workbench rows, at `text-sm` and `text-xs`.
- **One ladder.** On a page of words nothing is set larger than `text-xl`, and every size keeps the table's leading: no display sizes, no `text-2xl` and up, no off-ladder leading (`leading-5.5`). A long-form page's words (Privacy, Terms of use, the review policy, AI agents, a review's body) are `text-base`.
- A text field's words are at least 16px on a phone (`src/styles.css` sets them all): under that, iOS zooms the page in.
- Weights: 400 body, 500 for names, labels and controls, 600 for titles and for a message's sender, who heads the message as a title does. Never bold for emphasis inside a sentence.
- Titles are sentence case. Numbers that change or line up use tabular figures.
- A **section label** (the kit's `SectionHeader`) is `text-xs`, medium, muted, sentence case; one style everywhere. It is the only thing that looks like it. Where its title, count and action don't fit one line, the count gives way first, then the title; the action never does.
- A text's size and line height never change between collapsed and expanded. Text truncates only where wrapping would move a neighbour, and then its full words are in a tooltip.
- A line of facts wraps between facts, never inside one or at its "·", and what's said of a fact stays with it: "W 4pm–4:50pm · fits" goes to the next line whole (`PhraseLine`).

## 5. Color

- **Surfaces**: chrome (the frame), paper (the sheet and cards), popover (floating layers), hover (the fill under the pointer and under what's selected). Depth comes from these four and one soft shadow on floating layers; a card on the sheet takes a hairline, not a shadow.
- **Text**: `fg`, `muted`, `faint` are the three levels. All clear WCAG AA on every surface they sit on, in both themes.
- **The product's hue** (`primary`) fills that product's one primary action and marks today or now. It never marks selection.
- **State**: warning, error and success each have a text color and a soft fill. A state always has words or an icon with it, never color alone. State color is for the problem itself, not for neutral facts near it.
- **Status marks**: how far along something is (complete, in progress, planned) may wear the `--status-*` colors, on a mark only (a dot or a meter's segment), always beside its words, and never red. (2026-12-21, agent: a reading of the owner's ask that day to bring the degree audit's colors to Plan.)
- **A course is one color**: the one Schedule gives it, which Todo and Home follow. A course on no schedule takes a default. On a browser that has never heard from the account, Todo's dot waits for the answer rather than show a default first.
- **Course tints**: a soft fill, a ring one step deeper, dark ink of the same hue. No accent bar down an edge, anywhere in the app (owner: left edges "remind me of early early ai slop").
- One hairline color for every divider and edge.

## 6. Space

- 4px grid. Use 4, 8, 12, 16, 24, 32. Related things 4 to 8 apart, a group's rows 4 apart, groups 24 apart.
- A row is at least 32px tall, with 8px of side padding inside its hover fill; its text sits 16px in from the panel's edge. Everything in a panel shares that one left edge: titles, labels, row text, inputs.
- Touch targets are 44px (the `hit` utility) whatever the control's drawn size.

## 7. Controls

- **Heights**: 32px by default; 28px inside panels and bars; 36px for a page's or empty state's main action. One height per row of controls.
- **Buttons**: `default` (filled, the product's hue) for the one primary action in a view; `outline` for other actions; `ghost` for actions inside rows and bars; `destructive` only at the moment of deleting, and `ghost-destructive` for a quiet Delete (a sheet's foot, with Undo). A menu item is `destructive` only when it deletes. Remove, Leave, Hide, Clear and Sign out are never red, and no page writes its own red on a button. At most one filled button in a view or popup.
- **Delete sits apart.** In a menu it comes last of the actions, with a divider over it, so a press meant for its neighbour can't land on it. What has no Undo takes two presses on the same spot instead.
- **Icon buttons** always have a tooltip naming them (and their shortcut). A control with visible words has no tooltip unless it adds the shortcut.
- **Chips** toggle. Off: hairline border, muted words. On: hover fill, ink medium words and a check. A chip never changes width when toggled.
- **Selects and inputs** are fields: a hairline border on paper, never a gray filled pill (which reads as disabled). Focus is the ring.
- **Segmented control** for two to four views of one thing; tabs for places.
- Everything pressable shows the pointer cursor; disabled shows not-allowed.
- **One icon per idea**: an action has the same icon in a row, a menu, a tool strip and a sheet. A bookmark is the bookmark, filled when it's on; a minus takes a course off a schedule; a screen with a cross clears your plans off this device; the bin only deletes; two sheets copy words and the chain copies a link; the small arrow leaves the site.
- **A search shortcut** selects what's in the field, so typing replaces it, and so does a tool's own key when the tool is Search. So does adding a course from Search, or coming back from one opened there: the results stay, and what's typed next is the next search.
- **On a phone**, a row's actions open in the kit's menu sheet (`ActionMenu`, `ActionSheet`), whatever the row is: its name as the title, its facts under it, then the same rows its menu has on a desktop.
- **Search's header is its field**, in the panel header's 48px band, in Schedule and in Plan: the rule under it stays put from tool to tool. The title is there for a screen reader.
- **A toast** is centered on the canvas where there's a sidebar, in the hint's own place; on a reading page and a phone, on the window. One thing floats at a time: the hint waits while a toast is up, unless focus is on its button, and then the toast is above it. On a phone it's the drawer's, never over the week: at rest it is the drawer's row, words and Undo, and a tap or a swipe on it still raises the drawer; raised, it's over the panel's foot, just over the tab bar, and the row it's about scrolls clear of it. It only slides up and down: when the canvas's center moves (the sidebar opens or shuts, another product), it's at the new one at once, and while a sidebar's edge is dragged it stays put until the edge is let go.
- **A section** is written as its codes, "CMSC351 0101", in the mono face in a row and a title. A toast says it in its own sentence, in the toast's face.
- **A time** says "ET" when the reader's clock isn't New York's, on every screen size: once a line, after its last time (`EasternMark`), and once for a whole week, in the corner of its hours. For everyone else nothing says it.

## 8. Lists and rows

- One row component (`ListRow`). A row that opens something is a single click target across its width, its hover fill inset 8px from the panel's edges.
- **Dividers**: rows of two or more lines are separated by a hairline, inset to the text's left edge. Single-line rows (menus, settings, simple lists) have no lines between them. Sections are separated by 24px and a section label; a full-width hairline is only for frame edges (a header's bottom, a footer's top, a panel's edge).
- **Hover** is one soft fill that follows the pointer from row to row; **selected** is the same fill plus medium weight (and a check where it's a choice). Selected never uses a hue.
- **Focus** is one ring: a line and a soft halo on the fill's own box and corners, never a box around a row's words, and the keyboard sees what the pointer sees (the fill, the ⋯, Add). In a list ↑ and ↓ move, Enter opens, and the context-menu key opens the ⋯. Every control takes it from one place (`focus-ring`, styles.css), and the halo never stands alone: it's too faint to see. Inside a menu the fill alone marks the place. Closing anything returns focus to what opened it.
- **Row actions**: at most one always-visible control per row. The rest live in a ⋯ menu that shows on hover or focus (always on touch, unless tapping the row opens the same actions) and in the right-click menu, which holds the same items.
- Rows in a list needn't be one height. Don't pad a row with "No problems" to match its neighbours.

## 9. States every screen has

Empty, loading, error, offline, signed out, full. Each uses the kit's one component (`EmptyState`, skeleton rows in the real rows' geometry, `InlineError`) in the place the content would be, centered in its region. An empty state is one mark, one headline, one sentence, at most one filled and one outline button. Never a banner, and never a blank pane with words in a corner.

**A start page** is a product's whole page before you can use it: its first visit (Plan), signed out (Todo, Chat), or not open yet. It is the kit's `StartPage`, the same in every product:

- It starts at a fixed place, the mark 64px below the sheet's top (32px on a phone), never centered in the height left over, so it holds still from one product to the next and at any window height. Centering is for a region inside a workbench: an empty canvas, a room, a panel.
- In order: the mark at 40px, the title (the page's `<h1>`), one sentence, one small question if every action needs its answer (Plan's "I started at UMD in"), the actions. What's below starts 32px after them: words at the reading width (720px), an example at the page's (1120px). Then the footer. While it loads, the kit's `StartPageSkeleton` stands in the same place.
- **An example** has one look, the kit's `EmptyExample`: the word "Example" over one hairline frame with a container's corner. Nothing in it can be pressed, and all of it, its label too, is hidden from screen readers: the title and the sentence already say what the page is for.

## 10. Motion

Durations and curves come from the motion tokens in `src/styles.css`. Hover fills glide; popups scale in from their trigger; panels slide; route changes are instant. Nothing animates on first paint. Reduce Motion turns all of it off.

## 11. Words

Plain words, sentence case, contractions, specific errors (SPEC §3.13). Say what a thing is, not what the interface is doing. Data from Testudo is quoted as Testudo gives it, with its time where it can go stale; data from elsewhere names its source once per surface.

**A page's tab title** reads "page · where it is · Terpsicle": the most specific thing first, `·` between, the site last ("Problems · Schedule A · Terpsicle", "CMSC351 Algorithms · Schedule · Terpsicle", "Account · Settings · Terpsicle"). It's also what history, a bookmark and a phone's app switcher say, so it has to make sense alone. At most two parts come before the site. It never says more than the page itself shows, and only Chat counts in it. A page search engines read may say what it is in its first part ("Reviews: UMD courses and instructors"), its product's name first. Every route sets one in its `head()`, through `src/core/seo/tab-title.ts`; a name only this browser knows (a schedule's, a plan's) joins through `src/hooks/use-live-title.ts`.

## 12. Before calling a screen done

Look at it at 1440, 1024 and 390 wide, light and dark, and check:

1. Squint. Is the first thing you see the thing the screen is for?
2. One left edge per panel; one baseline per row of controls; equal gaps between equal things.
3. Three text levels at most; nothing under 12px outside §4's exceptions.
4. Every corner is from §3, and nested corners are concentric.
5. One filled button. No two controls that look different but do the same kind of thing.
6. Hover every row and control: the fill appears at once, follows the pointer, and nothing shifts. Tab through: focus is visible and in reading order.
7. Resize the panel to 320 and 480: nothing overflows, clips, or wraps one neighbour without the other.
8. Every state from §9 exists and sits where the content would.
9. Nothing on screen is said twice.

## Enforcement

`src/components/design-tokens.test.ts` lints what can be linted (tokens only, corners by role, no arbitrary values, one filled button variant). The Screens job (`docs/QUALITY-GATE.md`) checks overlap, clipping, contrast, layout shift and frame stability on every state. The rest is the checklist above, applied by whoever builds the screen and by the `design-critic` agent before a UI PR is ready.

Tests exist to hold behavior and these rules, not to pin a screen's pixels. A test that asserts an exact height, x or class for one screen's layout is a snapshot of an old design: when the design changes on purpose, rewrite the test to hold the rule (or delete it if no rule is left), and say so in the PR.
