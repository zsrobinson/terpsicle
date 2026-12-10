# Design rules

The design law: numbered, testable statements. This file wins over every other doc (DESIGN.md, PRODUCT-MODEL.md, COHESION.md, UX-PRINCIPLES.md) where they differ. Each rule names what enforces it: a lint (`src/components/design-tokens.test.ts`), a test, or "reviewer checks" (the `reviewer` and `design-critic` agents and the owner).

Ground truth for the kit is shadcn's base-rhea source, copied into `reference/shadcn-rhea/` (fetched 2026-12-09). A kit component's sizes, paddings, gaps, icon sizes and radius classes equal the matching Rhea slot; colors translate to our Flexoki tokens (Rhea's `muted`/`accent` surface is our `bg-hover`, `background` is `bg-raised` or `bg-bg`, `input` is `bg-input`, `border` is `hairline`). Deviations are listed in the kit file that makes them.

## Kit

- **K1** Build UI from `src/components/ui`. No hand-rolled header, empty state, list row, toast action, menu, select, chip, tab or form control. *Reviewer checks; R1's lint catches hand-written corners.*
- **K2** A kit component's classes equal `reference/shadcn-rhea`'s for the same slot and size, except where a rule here says otherwise (R2, R3 and the filter chips' `xs` size). *Reviewer checks; kit unit tests pin the key classes (chip, list row, card).*
- **K3** Tooltips only where they add something: an icon-only control, or words cut short. Never one that repeats its control's or its row's visible words (a control with a shortcut keeps one that shows it). *Test: `e2e/tooltips.spec.ts` (an icon without one, a tooltip that repeats).*
- **K4** One badge, the kit's `Badge` (Rhea's: a 20px pill, `text-xs font-medium`): a count or status says the same thing the same way everywhere. *Reviewer checks.*
- **K5** One icon column per menu: either every item has an icon or none does, so every label starts at one x. A product's mark on a link into it (`IntegrationLabel`, the owner's 2026-09-29 rule) is that item's icon and stands in the same column, so a menu with one has an icon on every item. *Test: `e2e/interaction/menus.spec.ts` (the scheduler's menus and Plan's).*

## Radius (R)

Rhea's scale: `--radius: 0.625rem` (the owner's preset `b27GcrRo` has the default radius; `reference/shadcn-rhea/SUMMARY.md` §0); sm 6, md 8, lg 10, xl 14, 2xl 18, 3xl 22, 4xl 26px. Corners are chosen by role, through `RADIUS` in `src/components/ui/radius.ts` or a kit component.

- **R1** Controls (button, input, select trigger, chip/toggle, tab/segment, badge, kbd) use Rhea's own classes and render as pills at their heights (`RADIUS.control`, `rounded-2xl`). Every control is the kit's; plan tabs, product tabs and the term trigger take Rhea's tabs-trigger/toggle shape. *Lint: `radiusByHand`.*
- **R2** Every row of a list and every item of a menu or select, one line or several, is `RADIUS.row`: 10px (`rounded-lg`). List rows keep a 4px gap (`ROW_GAP`), so two filled rows (one hovered, one selected) read as two. One item corner everywhere, so neighbouring lists never show two radii. *Lint: `radiusByHand`; `ListRow`, `MENU_ITEM` and `SelectItem` draw it.*
- **R3** Cards and panels are 14px (`RADIUS.container`, `rounded-xl`) app-wide: cards, popovers, dialogs, menu and select panels. Anything that holds rows is concentric: its radius = its padding + 10 (4px of padding: 14px, `RADIUS.denseContainer`). Menus, selects, popovers and dialogs use Rhea's popover surface: the `popover` color (a step off the page in both themes), Rhea's `ring-1 ring-fg/5` (`/10` in dark) and `shadow-lg`. A phone's bottom sheet keeps Rhea's drawer top corners. *Lint: `radiusByHand`; reviewer checks the padding.*
- **R4** `rounded-full` is only for avatars, status dots, the switch's track and thumb, scroll thumbs, drawer handles and the radio dot. Outside the kit files that draw those, round is `RADIUS.dot`. *Lint: `roundFull` (allow-list of kit files).*
- **R5** No arbitrary radius (`rounded-[…]`) outside `src/components/ui`. *Lint: `radiusArbitrary`.*

## Selected states (C)

- **C1** A chip (toggles a filter, preference, preset or day) is the kit's `Chip`: Rhea's toggle at `sm` (`xs` for the search filters). On, a leading lucide `Check` opens inside it (on `--dur-quick`, none under Reduce Motion), its words go medium and ink, and its fill is the hover's own (`bg-hover-weak`); off, it has the hairline border and regular muted words. Every chip keeps its "on" width (R-C). Multi-select chips are `aria-pressed`; a pick-one group (block presets) is `ChipRadioGroup` (`role="radio"`, `aria-checked`). Chips in a row sit 4px apart and wrap onto more lines where they don't fit (Search's filters take two at 360px), never a sideways scroll; since every chip keeps its width, a toggle never rewraps the row. *Tests: `chip.test.tsx`; reviewer checks.*
- **C2** Checkable menu and select items (checkbox, radio, select option) show Rhea's `CheckIcon` at the right: `absolute right-2 size-4`, the item `pr-8` (`MENU_CHECK`, `MENU_CHECK_ROOM`). No other check style. *Reviewer checks; the kit is the only place these items are drawn.*
- **C3** Selected never looks darker than hovered, as in Rhea's sidebar: selected or current uses the same fill as hover (`bg-hover-weak`, the hover surface at 60%) plus `font-medium` on the primary text (regular when not selected), and a choice (an option, a chip, a section you placed: `ListRow choice`) also gets a check; menu radio and checkbox items and select options do this in the kit (`data-checked`/`data-selected`: medium). Hovering a selected row changes nothing: the gliding fill steps aside over it (M1). A navigation row (a chat room, the open course, a rail tab) gets the fill and `font-medium` (the rail adds its edge bar). `bg-accent-soft` and a full `bg-hover` are retired as selection fills. *Tests: `list-row.test.tsx`, `chip.test.tsx`; reviewer checks.*
- **C4** A segmented control (one of N on a track) is Rhea's tabs: equal-width segments (`auto-cols-fr`, `px-3` so the widest word has room), the current one Rhea's raised trigger in both themes (paper and `shadow-sm` in light; a step lighter than the track with the field's edge in dark), its words `font-medium` and ink, the others regular and muted. Tab rows without a track (plan tabs) raise the current tab the same way; the others stay plain. *Reviewer checks.*
- **C5** A hover fill only on what does something. If a whole row shows the fill, the whole row is the click target (its main button's `after:absolute after:inset-0` over the row, other controls `relative z-10` above it) and shows the pointer everywhere; otherwise only the button fills. *Test: `e2e/interaction/cursor.spec.ts`; reviewer checks.*

## Pointer (P)

- **P1** Everything pressable shows the pointer: `button`, `[role=button]`, `a[href]`, `select`, `summary`, `label[for]`, a label around a checkbox or radio, checkbox/radio/range/file/color inputs, and the roles tab, menuitem(checkbox|radio), option, radio, checkbox, switch, link, and any `[data-slot$=trigger]` other than a tooltip's (`src/styles.css`, base layer). A label names its control with `for`, so it presses it and shows the pointer (Generate's "Prefer"). No strip inside a control is dead to the pointer: a tab's own buttons reach its edges. A tooltip alone doesn't make words pressable: they keep the default cursor. *Test: `e2e/interaction/cursor.spec.ts` (CI, `@critical`).*
- **P2** Disabled (`:disabled`, `aria-disabled="true"`, `[data-disabled]`) shows `not-allowed`, and so does a tooltip's wrapper around a disabled control. Text fields keep the text cursor. No `cursor-default` on anything interactive. *Same test.*
- **P3** Nothing pressable is a `div` or `span` with a click handler: make it a button or a link. *Same test (`onclick` attributes); reviewer checks React handlers.*

## Stability (R-A to R-D)

- **R-A** A target never moves while the pointer is over the bar or list it sits in. Nothing that hover opens may change the position or size of another target (the product tabs show every label or none, never one that opens on hover). *Test: `e2e/header-tabs.spec.ts` (a 1-jump and a 24-step sweep at 1440 and the narrowest labelled width: no tab's rect changes).*
- **R-B** A hover fill clears within one frame of `pointerleave`, on every surface that has one (lists, menus, tabs, segmented controls, footers). Empty space inside a list (beside an item, not the gap between two) clears it too. Nothing holds it: an open submenu's trigger draws its own fill. *Tests: `glide.test.tsx`; `e2e/interaction/glide.spec.ts` (every visible glide group, 1-jump and 24-step leaves).*
- **R-C** Toggling a choice never changes any element's size: every `Chip` reserves its "on" face's width (check and medium words) in the component itself, and a filter chip that says its pick ("Level 400", "Level · 2") lays out every face it can show unseen too (`Chip`'s `faces`), so it's as wide as its widest from the start. *Tests: `chip.test.tsx` (every size), `filter-chips.test.tsx`.*
- **R-D** Panels inside the sidebar use one separator rule: a 1px rule between sections (before every section header after the first), never inside a section. The same on Schedule and Plan. `SectionHeader` draws it (`SECTION_RULE`, the pixel above its label, clipped at the top of a `PanelBody`, so the first section never gets one under the panel header); a header below a panel's intro words keeps it, setting the section off from the intro. Panel bodies reserve no scrollbar gutter: their content keeps the full width at rest, and a rule inside a panel reaches the same right edge as the header's. *Tests: the shared panel component's unit test; `e2e/panels.spec.ts`.*

## Separators (S)

- **S1** A line appears only at a frame edge (panel header bottom, panel footer top, sidebar edge, top bar bottom), between groups inside a menu or select (Rhea's `-mx-1 my-1 h-px`), and between rows of a true table (columns aligned across rows). *Reviewer checks.*
- **S2** Everywhere else groups are separated by space: 24px (`gap-6`) between groups, each starting with a group label; 4px (`gap-1`) between rows inside a group. *Reviewer checks.*
- **S3** One group-label style for every group in a panel. *Reviewer checks.*

## Type and color (T)

- **T1** Primary row text and body: `text-sm`, `fg`.
- **T2** Secondary and meta: `text-xs`, muted.
- **T3** Group label: `text-xs`, `emph-label`-strength (the kit's `SectionHeader`: medium weight, ink at 70%); one style everywhere a group starts. A group nested inside it is a step lighter (`emph-secondary`), never heavier or darker than its parent.
- **T4** Panel or page title: `text-base font-semibold`, `fg`.
- **T5** `text-2xs` only for calendar blocks, rail labels and badges.
- **T6** A text's size and line-height never change between collapsed and expanded states.

*T1–T6: reviewer checks; the type-scale lint (`typeScale`) keeps sizes on the scale.*

## Layout (L)

- **L1** No reserved dead space: never reserve a fixed slot for content that may not be there; float transient things (hints, toasts) over the canvas. *Reviewer checks.*
- **L2** No layout shift (the quality gate's CLS check stays), achieved without breaking L1. *Test: the screens gate (docs/QUALITY-GATE.md).*
- **L3** Controls size to their content; no fixed-width slot for a term name. *Reviewer checks.*
- **L4** In a row, when the row is narrow, every part adapts (wraps or moves under the title), not only the title: a row with trailing meta uses a container query to move the meta under the title below a width. *Reviewer checks.*
- **L5** One header height (`PANEL_HEADER_HEIGHT`, 48px) for every sidebar view, drill-ins included, and the scheduler's calendar day row: their rules line up across the window, and moving from a tab to a detail moves nothing. The day row's extra height comes out of the room held for the calendar's hint, so the grid's first hour sits no lower (Todo's week, with no such room, keeps its 34px row). *Test: `e2e/header-tabs.spec.ts`.*

## Motion (M)

- **M1** Hover in a list, menu, select, rail or tab row is one gliding fill (`GlideFill`, `src/components/ui/glide.tsx`), one per visual list (group labels and all). It follows the pointer by geometry: the gap between two items belongs to the nearer one; over what isn't an item (a group's label, a separator, a row of its own like a menu's Theme switch) it waits on the last item until the pointer reaches the next, never fading; it hides only where the pointer leaves the group or past the first or last item. It is the weak hover (C3), takes the corner of the row it's over, stays inside the group's client box (no scrollbar of its own), and slides on four fifths of `--dur-quick` with ease-out: within 1px of its row under 120ms of the pointer's move. The keyboard drives it too: arrow-key focus, and an item highlighted without focus (a menu's or a listbox's active option), take it, and that item draws no fill of its own: one layer only. Over a selected item it steps aside (C3). An item whose submenu is open draws its own fill while the submenu is open; the glide doesn't hold it (R-B). A menu's Theme row is one item: the fill slides onto it like any row, and a segment under the pointer only darkens its words. A select's or menu's highlight moving by arrow key takes it on the first press. Hovering never scrolls a list. *Tests: `src/core/glide/geometry.test.ts`, `glide.test.tsx`.*
- **M2** Motion uses the tokens only (`--dur-*`, `ease-*`) and respects Reduce Motion. *Lint: `motionValue`.*

## Status

The S, T and L rules apply page by page in later PRs; the lints that exist today are R1–R5 (`radiusByHand`, `roundFull`, `radiusArbitrary`), M2 and the cursor spec (P1–P3).
