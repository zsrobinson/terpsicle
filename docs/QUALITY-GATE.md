# The quality gate

Small UI slips (a label half under a card, a second filled button, Google's
mark on a product's fill, a bar that jumps as the page loads) are easy to
miss in review and obvious once shipped. The gate makes them mechanical: on
every code PR, CI captures every state of every screen and fails on any of
the checks below. It's the **Screens** job in `.github/workflows/ci.yml`;
the aggregate **Check, build, e2e** waits for it.

## What's checked

Every **screen state** in `e2e/screens/registry.ts` is captured at a phone's
size (390×844, touch) and a desktop's (1440×900), in light and dark, on
the mock data. Each capture is a fresh browser that already has the text
face; signed-in states sign in a fresh test-mode person. On each capture, after the page has settled (data
loaded, hydrated, skeletons gone, fonts in, entry animations finished):

| Check | Fails when |
| --- | --- |
| `covered` | A visible text's box is 30% or more under another painted element. Ignored: tooltips, an open popup or dialog over the page, and the fixed frame or a sheet over content that scrolls under it, and a line scrolled nearly out of its list (under a third of it showing at the edge). The finding says what of the words shows and where the cover starts. |
| `clipped` | A text runs past an ancestor that hides overflow by more than a few pixels, without the kit's truncation (`truncate`, `line-clamp-*`). Scroll containers don't count: you can scroll to the rest. |
| `primary` | More than one filled button (the kit's `Button` with its default look, `data-variant="default"`) in one view: the page, or one open dialog, menu or popup. |
| `hscroll` | The page scrolls sideways once loaded, or a phone zoomed out while it loaded (fixed bars jump); the finding names what sticks out. |
| `axe` | Any violation of `e2e/axe.ts`'s rules (WCAG 2.2 AA and best practices, color contrast included), in that theme. |
| `frame-shift` | The top bar or the phone's tab bar moved at all after it was painted, other than within a second of a press (the state's own steps: starting a plan brings its controls into the bar). |
| `frame-same` | The bar, its start (the wordmark and product tabs) or its account cluster isn't where and as wide as it was at the first paint, give or take a pixel (`docs/PRODUCT-MODEL.md` §2.2). Two more runs per size hold it across the products: a page of each product, Home and Settings, signed out and signed in, where only the start's width (the current product's pill) may differ. |
| `cls` | Layout shift without recent input, from navigation to settled, totals over 0.02. |
| `h1` | The page doesn't have exactly one level-1 heading. |
| `brand-fill` | Google's sign-in button's fill isn't Google's (`--google-fill`), or something inside it (a chip, a ring, a background or a shadow) is painted behind the G (`docs/PRODUCT-MODEL.md` §4.4 rule 12). It reads the page's styles, not pixels: in test mode the G isn't drawn. `/signin` captures the button at rest, hovered, focused and pressed. |
| `panel-anatomy` | A workbench panel (Schedule's or Plan's, `data-workbench-panel`) has more than one header row, a header (`data-panel-header`) that isn't 48px give or take a pixel, more than one area that scrolls, or the tool strip showing over a drill-in's Back bar (`docs/PRODUCT-MODEL.md` §4 rule 17). Search's header is its field, in the same band; a panel the drawer holds at peek isn't read. In every product's panel headers, the title's centre is more than a pixel off its actions': a panel's header is one line. |
| `repeat` | The same figure of the student's shows twice in one capture: two visible elements, outside an open popup, menu or sheet, with the same `data-figure` label (`docs/PRODUCT-MODEL.md` §4.2 rule 5, one number, one home). A figure's one home marks itself (`data-figure="Credits"`, `"GPA"`, `"GenEds"`, `"Credits by kind"`); two that agree are still a repeat. |
| `field-size` | On a phone, a visible text field's words are under 16px: focusing it makes iOS Safari zoom the page in, and it doesn't zoom back. |
| `cursor` | Something you can press (a control by its tag or role, or anything with a click handler of its own) doesn't show the pointer, or something disabled doesn't show not-allowed (`docs/RULES.md` §7). A menu and the calendar's grid only hear the clicks of what's in them, so they aren't checked. A cursor picked on purpose passes: a drag's grab, a resize edge's arrows, the calendar's crosshair. |
| `focus` | Tabbing through the page (its first 70 stops, in both themes), a stop draws no ring, isn't drawn at all or is off an edge of the window, is a list row's one control with the ring anywhere but on the row, or has a ring under 3:1 against what it's on (`docs/RULES.md` §8). A ring is an outline or a box shadow's spread that's there with focus and gone without it, so a fill alone doesn't count; a border that changes with it is part of it. |
| `load` | The state didn't come up: its content, hydration or data. The other checks still run. |

The design-system test (`src/components/design-tokens.test.ts`) holds the
static half: Google's G drawn only in `src/components/ui/google-button.tsx`
(which takes no variant or className), Google's colors as tokens with its
words readable on its fill, no color written into an arbitrary value, no
spacing value of its own in brackets, no filled button made outside the
kit's `Button` (which would dodge the `primary` count), and Google's button
reached on a signed-out page only through `SignedOutPage` or `/signin`.

## Add a screen or a state

Add an entry to `SCREENS` in `e2e/screens/registry.ts`:

- `route` as in `src/routes`, a `state` name unique to it, and its `kind`
  (filled, empty, loading, signed out, signed in, error, offline, long
  names).
- `path`: the address captured. Its page load is the one measured.
- `signedIn`, `clock` (a fixed date), `setup` (seed data through the app or
  its API first; it may navigate), `fail` (requests to fail, for an error
  state), `hold` (requests that never answer, for a loading state: the
  capture doesn't wait for skeletons to go), `ready` (wait for the state's
  own content), `only` (one size).

Every route declares the six states of `docs/PRODUCT-MODEL.md` §4.4 rule
10: empty, loading, error, signed out, offline and full (the `long names`
kind), each by a state of that kind. A state that can't occur on a route
(Schedule and Plan work fully signed out; the front page loads no data) goes
in `STATE_WAIVERS` with why; one that can but isn't captured yet is missing,
not waived. For every product's front door (`SIX_STATES_REQUIRED`: `/`,
`/signin`, `/schedule`, `/plan`, `/todo`, `/chat`) the rule is hard:
`scripts/screens-states.test.ts` fails on any state missing there. For every
other route the run's summary lists what it still lacks. Signed in and
filled come on top where they differ. Fixtures and test mode only, never
real data.

## Known failures

A finding the PR doesn't fix goes in `KNOWN_FAILURES`, in the same file,
with the capture it's for, the check, a piece of the element, and the reason
it waits. Only for something tracked on purpose (an owner's answer, a later
PR), never to quiet a check, and never by loosening a check for everyone.
The run's summary lists any known failure no capture showed any more:
delete it then.

The gate started (2026-12-07) with these waiting: the empty Schedule's two
filled buttons (its redesign, product model Q4); Plan's two equal paths and
the landing page's repeated "View schedule" (the owner's calls); faded
sample semesters under 4.5:1; a phone's week blocks narrower than a course
code; and layout shift from content that arrives after the first paint, in
the scheduler's bar and workbench, Plan's sidebar and bar, and a few pages
(Home, Reviews, Settings › Notifications, Todo). The frame's own
first-visit shifts, the second `<h1>`, a course page's heading order and the
example card's covered label were fixed when it started. A course page's
shift went with the page (2026-12-07, product model PR 3): `/courses/$code`
only redirects now, and a course opens in Schedule's or Plan's drill-in,
whose captures share their workbench's known shifts. The frame painting
once (product model PR 4: the frame snapshot, fixed status and context
slots, the save dot) took the scheduler's and Plan's bars off the list.
Empty and signed-out states, one way (product model PR 6) took off the first
three: an empty plan's canvas, Plan's first visit and the landing page's
closing link each have one filled button and the other path outlined.
The four-year grid (product model PR 9, part 1) took Plan's credits out of
the bar into the summary line on the canvas, and turned the `repeat` check
on.

## Read a run

- **Summary:** the run's page, under **Screens findings**: every new
  finding as capture, check, element and what's wrong; the known failures
  seen; and known failures no longer seen. The same Markdown is in that
  job's log, and each shard prints its own part in its log ("This shard's
  findings"), for when the artifacts can't be downloaded.
- **Pictures:** the `screens-<n>` artifacts (one per shard).
  Each has `phone/` and `desktop/` PNGs named
  `<route>--<state>--<size>--<theme>.png`, and `findings/` with the same
  name in JSON. A `frame-shift` there also has `frames`: the moved
  element's HTML, and the bar part by part at its first frame, the frame it
  left and the frame that moved, marked where the bar was a loading
  state's.
- **A failed test** names the route, state, size and theme, and each
  finding as `[check] element: what`.

Locally, with a browser: `pnpm test:screens --workers=1 -g "/todo"` (the
load rule: one worker, the states you're changing), then
`pnpm tsx scripts/screens-summary.ts`.
