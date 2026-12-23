# The hybrid: Rhea's shape, Flexoki's color, phone first

The owner approved this direction on 2026-12-05, after the Rhea mockup review:

> "everything i saw in the report looked amazing i want you to go ahead and implement all of it. amazing work. only thing id say is that while it does look cleaner on mobile i just want to make sure that we're able to pack in the same functionality that you'd expect. but really great work, see through the implementation of that new design direction completely."

and earlier:

> "accessibility should be considered within all the design work we're doing, i view them as pretty linked together. data accuracy is very important, i want people to get exactly what they would if they were viewing things officially through the schedule of classes, and want them to be able to actually trust terpsicle since it's always accurate"

This file is the plan for building it, and the rules every step follows. It replaces the Ink brand's shape (square corners, hard offsets, Bricolage) and the phone's navigation. `docs/COHESION.md`'s goal, one product from one kit, is unchanged; this is the kit's new look and the phone's new frame. `phone-parity.md`, beside this file, is the owner's condition as a checklist.

The source is the mockup app and its report (the Rhea mockup critique, 2026-12-05: nine phone screens built from `zsrobinson/shell`'s base-rhea components, a critique log, and an accessibility audit with contrast numbers). Its sample data was invented and is never shipped (§5).

## 1. The direction

**Shape: Rhea.** The shell's base-rhea components (Base UI, shadcn's Rhea preset): rounded corners on a 10px base radius (`--radius: 0.625rem`, cards up to 24px, controls `rounded-2xl` or pills), soft shadows and 1px rings instead of hard offsets and ink keylines, and compact controls. Press states move a pixel, not into an offset.

**Type: Geist**, with **Geist Mono** for codes (course, section, building, GenEd), as today. Sizes are in rem, so text follows the person's size setting.

**Color: Flexoki stays.** Paper and warm grays, black ink, and the five product colors. What changes is where product color goes:
- Each product has a **hue**: Schedule red, Reviews purple, Chat blue, Plan green, Todo yellow. A product's pages color their primary action, the current day, the Now line and selected controls with it; Home and Settings stay ink. Light uses the 600 step, except green, cyan and yellow at 700 (600 fails as text and under paper text). Dark uses 400, except red at 300 (400 is 4.42:1 on black). Yellow is never text.
- **Course colors are soft tints**: the fill is the course's Flexoki hue at one OKLCH lightness for all ten (light `oklch(0.905 0.06 h)`, dark `oklch(0.28 0.06 h)`), a ring of the same hue louder than the grid's hairlines, a readable 900 ink (dark: 100) for the code and words, and a 500 bar (dark: 400) beside it (DESIGN.md §7, changed in review round 7). A course's color always sits next to its code in text, so no meaning rests on hue alone.

**Marks: the owner's 9×9 pixel marks stay**, on softly rounded tiles (radius 1.6 of 9) without the offset. They are the tab bar's icons, a section's link to another product, and the inactive tab's mark is the same mark at 60% gray.

**Hit areas.** Controls look compact (Rhea's 32–40px), and every one gets a 44×44 hit area through the `hit` utility (an invisible `::after`), so a finger lands on it.

## 2. The phone frame

One tab bar, **Home, Schedule, Chat, Plan, Todo**, in color order (the mockup's order). It replaces today's three systems on a phone: the six-tab bar, the product menu and the workbench drawers' rails. Reviews leaves the bar: in production our Reviews pages are off and its tab already links out to PlanetTerp, and a course's reviews now live in the course itself. (Since 2026-12-22 it's back, six tabs: `/reviews` is the app's own page again; docs/decisions.md, "Phones get a tab bar".)

- **Headers** are the page's title and context (the term and plan, a room), with at most two controls at the end. On Home the end is the account; elsewhere the account sheet is one tap further, in ⋯.
- **Pushed pages** (a course, a chat room or thread, a Schedule or Plan tool, a Plan course) hide the tab bar and lead with Back.
- **Sheets** for choosing (plans, courses, menus), **pages** for working (Search, Generate, Import), **segmented controls** for views (Day | Week), **⋯ menus** for the rest. Nothing is dropped: every desktop function has a place, listed in `phone-parity.md`.
- From `md` up, the **top bar** takes the tab bar's place: the umbrella (Home), the five products (Reviews included) as marks whose names slide open on hover, where you are, and the bell and the account at its end. (Changed 2026-12-07 from a Rhea sidebar: docs/decisions.md "One top bar on every page".) The pages themselves keep today's desktop density, restyled.

### Each product on a phone
- **Home**: the date and a greeting; Today (the next class as a card with its room and building, then the rest of the day); Due soon with check boxes; rows for Chat, Plan, Reviews and next term's Schedule. Signed out, a first screen that says what each product does, with one action each.
- **Schedule**: Day by default (since 2026-12-21, only while the term's classes are on, else Week: docs/decisions.md): a day picker (with class-count dots), then the day's classes in order, with "~8 min walk · 15 min between" between them. A labelled **Day | Week** control; Week is today's grid, restyled, and at large text sizes Week shows Day. A courses tray ("5 courses · 18 cr") opens the **courses sheet** (today's Courses tab). The rail's tools are their routes, pushed over the schedule and listed in ⋯. A course's page carries Testudo's card (verbatim), its sections, and a labelled PlanetTerp row.
- **Plan**: a credits card (earned, in progress, planned: solid, hatched and outline, with words), then **stacked term cards** instead of the sideways strip. GenEds, Problems, Search, Samples and Import are real pages.
- **Todo**: the composer, the week's controls, then the week as day sections with Today and Tomorrow named; the drawer's summary becomes a card.
- **Chat**: the room list is the page, each room showing its scope ("All sections", "Kauffman's sections"); a room pushes in.

## 3. Accessibility, in every change

The owner treats accessibility and design as one job. Every PR in §6 holds to:
- **WCAG AA in light and dark.** Text 4.5:1 on every surface it sits on, UI and graphics 3:1. The design-token test computes it from `src/styles.css`; a new surface or token joins its pairs. From the mockup's audit: text at 700 in light and 300 in dark, never yellow as text, a checkbox's outline at 3:1.
- **44px hit areas** on every control, and a name on every icon-only control.
- **Never color alone**: a waitlist, a tight walk, a status or a plan segment always has words or a shape too.
- **Visible focus** in both themes, and a focus order that follows the screen.
- **Reduced motion** respected (the rule at the end of `styles.css`).
- **rem sizes**, and layouts that hold at 200% text (rows wrap, strips scroll, labels truncate with their full text kept for screen readers). The week grid gives way to the day agenda at large text sizes.
- Screen-reader names that say what the screen shows ("CMSC216 Lecture, 11:00 AM to 12:15 PM, ESJ 0202").

## 4. Data accuracy

Terpsicle shows exactly what the Schedule of Classes shows.
- **Testudo's fields and values, verbatim**: seats as Testudo gives them ("Seats 36 · Open 0 · Waitlist 3"), never rounded into words like "Full". The data-accuracy work (PRs #314, #316 and #317) owns the data side; the design builds on what it lands and never duplicates it.
- **A source and freshness stamp only where the app truly knows the fetch time** ("Seats as of 2:14 PM"). Never an invented "2 min ago".
- **Labels on everything that isn't Testudo's**: "From PlanetTerp, not UMD" on ratings and grades, "Terpsicle estimate" on offering patterns, and "about" on walk times.
- **Registration status** (Registered, Waitlist #2) appears only where the app has it. Today the app knows what a person marked as registered in Register; it doesn't know waitlist positions, so it shows none.

## 5. What the mockup invented

The mockup's sample values are never shipped: seat totals, registration statuses and waitlist positions, ratings and review counts, building names, classmates and messages, alternative sections, the "2 min ago" stamps, and the reconciled four-year plan. Every screen draws from the app's real data, or the fixtures in `src/fixtures` in tests and `pnpm dev:mock`.

## 6. The order of work

One focused PR per step, each from the latest `main` (stacked on the one before while it waits). Before touching a file, check open PRs for it; if another agent has one open, do the next thing and come back.

1. **This plan and the parity checklist** (docs only).
2. **Tokens**: radius, soft shadows, Geist, rem sizes, the Flexoki contrast fixes, the per-product hue, soft course tints, the `hit` utility, and the design-token test's new contrast checks; DESIGN.md §7 and COHESION.md say what the system is now.
3. **The kit** (`src/components/ui`) restyled to Rhea, with hit areas.
4. **The frame and navigation**: the five-tab bar, Reviews through Home, the marks without offsets, and the bars at 200% text. Pushed pages for the tools come with each product's phone layout, and the Rhea sidebar from `md` is a PR of its own after them, since it reshapes every desktop page.
5. **Each product on a phone**, Home first, then Schedule, Plan, Todo and Chat, each once its polish agent has no open PR on those files. The parity checklist is ticked as each is checked at 390px and 360px.

Every UI step is looked at, not just tested: 390×844, 360×780 and 1440 wide, light and dark, plus 200% text on a phone, signed out or on public sample data only.
