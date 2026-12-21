# Design history and taste

How the design in `SPEC.md` was reached, in the product owner's own words. `SPEC.md` says **what**; this document says **why**, and what the owner likes and dislikes. Read it before making any UI decision the spec doesn't cover.

The clickable reference is `reference/prototype/built/final.html` (open it in a browser, or `cd reference/prototype && npm i && npm run dev:final`). Screenshots are in `reference/prototype/screenshots/`. Its known gaps against the spec are listed in `reference/prototype/README.md`.

---

## 1. Where this came from

Terpsicle started as a Bitcamp hackathon project ([`terpsicle-bitcamp`](https://github.com/zsrobinson/terpsicle-bitcamp)). It was meant to be "a really excellent scheduler", but became a CS degree-planning tool. The original brainstorm (an Excalidraw board, summarized in `PLAN.md` appendix A) wanted:
- Venus-style course recommendations;
- a great sidebar-with-tools UX;
- "an integrated experience, not having a million tabs open";
- walking-time conflicts between buildings;
- blocks for time you can't take classes;
- share links;
- seat-fill notifications;
- review summaries (removed 2026-09-29, by the owner);
- right-click menus and keyboard shortcuts.

The owner's framing for v2:

> "i just want an insanely good scheduling tool with the things i had laid out there, and more."
>
> "when it comes to UIs, i fuck with the design of things like vercel or linear apps. not like it has to be just like that, but shadcn sort of stuff i've found is really nice."

**Hard constraints from the start:**
- No degree audit (UMD already has one) and nothing CS-specific.
- Local-first, free tiers where possible, one language (TypeScript), avoid unnecessary complexity.
- No Jupiterp data; PlanetTerp is fine.
- No accounts at launch; "maybe some very very light auth stuff for those reminder things".

---

## 2. Round 1: four whole-app layouts

The four layouts were:
- **A · Workbench:** three panes (rail + panel, calendar, a right-hand inspector).
- **B · Canvas:** the calendar fills the screen and everything floats over it.
- **C · Catalog:** a dense course list first, with a pinned week.
- **D · Generate:** a natural-language box plus ranked results.

**Verdict: A**, with this feedback (quoted in full because nearly every line became a rule):

> "i definitely prefer the direction of A. the right-hand sidebar always being there is a bit overwhelming for the user, imo, and it replicates some of the data that's already meant for the left sidebar. i'd be curious if we could get away with *only* having a left sidebar, or if that wouldn't be good, then maybe only having an extra right thing when we need to … generally your prototype was very impressive with its features, but i'd say it leant toward being confusing for the user not immediately understanding the one place they should go to look for specific pieces of information."

> "for positive notes, i really liked the ability to visually see all the different sections for a course and click on them to switch them out. that's insanely good, and the only thing that approaches it is in jupiterp moving your mouse down the list of sections and seeing the hover previews in sequence. i like the idea behind the top navbar, though we'll need things to let you duplicate, delete, rename plans and all of that. calling them plans was also neat. blocks, export tabs both great."

> "i know the transit app lets you set a walking speed, maybe some transparency around the time estimates would be good and letting the user adjust that on the walking tab. any ideas for a more accessible-friendly term for this feature than walking? … not a fan of the walking total thing in the top navbar thing, i don't see that as super useful when your actual walking amount depends on a ton of stuff like going to dining halls, where your dorm is, etc."

> "i don't mind the control menu, but i'm not sure exactly how useful it really is, it's not like people are going to become super-users of this, they're just building a schedule once a semester. i'd just focus on making the UX excellent to poke around in, and some light keyboard shortcuts on top. hovering on something should reveal its keyboard shortcut, if applicable."

> "keeping natural language stuff out of this product for now would be good, just keeping AI stuff to generating on the backend rather than in response to user input. also... we likely don't need to create summaries on every professor all at once, maybe that can be more on-demand?"

> "for data visualizations just make sure it's clear and we're not overcomplicating things. make sure the user gets the info they need and are very easily able to glean these things."

**What came out of round 1:**
- One home per kind of information, and one way to open things.
- "Plans" as the top-level concept.
- "Travel time" instead of "walking".
- No ⌘K palette and no natural-language input.
- Model use lazy and on the backend.
- Words before charts.

---

## 3. Round 2: where details open

All four variants used the Workbench layout. They differed only in where course and connection details open: drill in (left sidebar only), side by side, a right panel on demand, or a popover.

**Verdict: drill in** (details replace the sidebar list, with a way back). In the owner's words: "the first prototype is starting to approach the level of excellence i was looking for."

---

## 4. Round 3: final review

39 questions, each with live options. All answers, with the owner's notes verbatim, are in `docs/review-answers.json`. The notes carry the most signal:

| Question | Pick | Owner's note (verbatim) |
|---|---|---|
| Where plans live | Tabs in the top bar | |
| "+ new plan" | Ask: empty or copy | (Later: also "Generate plans…", see Generate.) |
| Comparing plans | None | "note this as a future feature, but i don't feel like it's necessary rn and the UX is a bit tricky." |
| First tab name | **Courses** | |
| Rail | Icon + label | "i definitely prefer this but it kind of reminds me of slack, which isn't good. for some reason apps that have this icon and rail thing with the grounded thing around it alaways seem to suck. maybe ours won't. i think this is *fine* for now. the text labels are very necessary i think, since most users are coming in blind." |
| Drill-in header | ~~Breadcrumb~~ **One Back** (2026-09-26) | "idk if i love the breadcrumbs because you have to think about pressing 'courses' instead of just 'back' which i'd prefer." |
| Collapsible sidebar | Yes | "even simplier then an extra collapse button at the bottom, just allow the user to click the same icon again to hide it." |
| Block content | Code, time, room | |
| Colors | Soft tints | "should also allow for the user to change the color of the course just for fun, maybe just as simple as clicking on the color circle icon in the courses views and it having a little tooltip to select from a good amount of predefined colors." |
| Other sections | **Dashed ghosts** | "i'm partial to dashed outlines; though some courses have a *ton* of sections and i'm a bit worried about how this will display." |
| Travel on calendar | Every connection | |
| Hours | Fit to classes | |
| Overlaps | Side by side | "no red outline necessary … say i have two socy 4xx classes at the same time i'm deciding between now … i just want to see that i could do both and not be yelled at. sure, it's a problem to be highlighted, but it's sort of well understood." |
| Finals | **Neither (dropped)** | "final exams can be rescheduled if you have overlapping ones … that's one extra data source to worry about, and final exam times aren't even usually released until a few weeks into a semester. let's not do that." |
| Section list | **Grouped by instructor** | "let's allow the user to collapse these instructor groups, too. i'd want to mostly preserve the number order of the sections though when we group." |
| Sections that don't fit | Label only | "maybe someone prefers to see something overlapping so then they go and pick something else … maybe a little note next to the sections label like "0 fit" or "2 fit"" |
| Instructor info | **Cards** | "there's usually not more than a handful of professors for the class, so it's useful to see all that extra information right at the top" |
| Grades | Bars | "consider that we use +/- grades too. planet terp does combined bars for those with different segments for A-, A, and A+ within the same A bar. i like that. they also have A, B, C, D, F, W, and other." |
| Seats | Words + meter | |
| Search results | Courses (see hover) | Wanted a way to compare sections within a course *and* across courses; then: "ignore that, don't show sections in the main thing. but this hovering is awesome. and fills the need for comparing across upper levels." |
| Filters | **One line of chips** | "i like the UX of something that has one line under the search bar with a chip/dropdown thing for the different things you could filter by. for example, "gen-eds" "credits" "fits my plan" etc. once it's set it changes color to show it's actively applying." |
| Search hover | **On** | (see above) |
| Problems | Tab + count | "don't yell at the user with that extra box. again, problems might show up when the user is still figuring out their schedule. that's okay." |
| Problem order | Most serious first | |
| Travel settings | Walk settings, from Problems' Walks (the Travel tab until December 2026) | |
| Explaining estimates | One line + "How?" | |
| Connection details | **Map of the route** | "YES to the map omg that'd look so cool. i'd prefer only doing this if we're able to display the actual route … not a straight line because that makes it seem like our calculation is a straight line … please call it the accessible option, or accessible whatever, and not "step-free"." |
| Adding blocks | Drag + form | "we don't need location, etc. … i just think the blocks would be nice mostly as a thing to see extra stuff you'd have and to restrict the searching." |
| Generate | **First-class** | "generating them would mostly be separate from being inside of any specific plan. maybe it could be another option when you select the plus button for a new plan? it could allow you to add multiple plans. and on a fresh session (i don't want a marketing page or anything; just throw people in), it could just show two options to start from scratch or to generate. make this feature as excellent as the rest of this schedule builder, please. and i'm not sure i wanna use the sparkles anywhere for this since it's just using algorithms and whatnot. sparkles for actual LLM stuff only please." |
| Seat freshness | Above section lists | |
| Seat alerts | Email link | "i'm not sure if this needs to be a day one feature … consider that we might need to check if someone's already signed up for this alert, etc. and undoing the alert should require confirmation." |
| Registration help | Checklist | |
| Shared link | Read-only | "we're not doing overlays, so just a save a copy button. and we won't have names … what if we actually have it replace the list of our own plans at the top? of course with an X to go back and save a copy. i kind of like the current copy, icon, even the light red you're using here, maybe just put that up there in a little rounded sort of thing." |
| Accent | **Black/white** | (UMD red only for the logo.) |
| Density | Compact | "lots of info here, dense is better." |
| First visit | Numbered guide | "i actually really fuck with this numbered overview of how the app works as a good introduction … maybe adding in a callout to the generate thing as an alternate thing" |
| Mobile | Week grid | "i don't want us to have to worry about a specific mobile implementation for every new feature … shadcn [apps] have their sidebar turn into a sort of drawer thing from the bottom that's able to be at halfway or expand up … it sort of just requires working on the shell of the sidebar" |
| Quick calls | Yes: Saturday column only when needed, show full sections, show restricted sections, remember state, stable course colors, undo instead of dialogs, show TBA. **No:** credit-limit warning, hide-a-course, save as image | "on the saturday point, usually this is actually a thing more often for async classes, which can have that same treatment. the registration limit is dependent on your major, so that's not necessary. people just screenshot things rather than save with image, that's not necessary." |

---

## 4b. Late notes (after the review)

> "let's make sure that the calendar stretches to fill the user's screen, and not have that tip at the bottom … the generator thing should be more prominent on startup, consider that starting from scratch and starting from generating are equally valid paths."

> "let's make sure that all of this supports new terms as they come up and are doing things in a way that's generally pretty dynamic, like how i designed the original schedule building thing (sourcing the valid semesters from the SOC). we shouldn't have to babysit this as new semesters come up."

---

## 5. Taste, distilled

Use these when the spec is silent:
- **Clarity over cleverness.** "One place they should go to look for specific pieces of information." If a thing could live in two places, it lives in one.
- **Don't yell.** Problems are information, not alarms. No banners, no red outlines on choices a person is still weighing, no confirmation dialogs (use undo; a big delete asks in place, on a second press: decisions.md, "Press twice for big deletes"). Stopping a seat watch is no exception: it has Undo like everything else (V2.md §6.5).
- **People arrive cold, a few times a semester.** Text labels on navigation, a numbered first-visit guide, tooltips everywhere, and shortcuts as a bonus rather than a requirement.
- **Dense and precise, like Linear or Vercel.** Compact type, hairline rules inside panels, Rhea's rounded shapes, and each product's hue on its primary actions. Motion is quick and quiet. A left rail with a boxed active state risks looking "like Slack", so keep it restrained. The brand (§7) dresses this density; it never loosens it.
- **One system, not per-panel taste.** Six type sizes (`text-2xs`…`text-xl`), a 4px spacing rhythm, color tokens only, one hierarchy in two languages (§7.8: bands on workbench pages, type on reading pages), and the shared panel pieces in `src/components/panel.tsx` (`docs/UX-REVIEW.md` §2). `src/components/design-tokens.test.ts` holds the line.
- **Design for 1, a few, and many sections.** Upper-level courses often have one section; intro courses have dozens. Every section-bearing surface (course details, search results, calendar ghosts, generate results) must be great at both extremes. In the owner's words: "my socy4xx classes all are just one section, but the intro CS and math courses have like a billion sections. our UI should be great in both scenarios."
- **Don't prefill or over-model.** Blocks are just labeled time. Don't add fields people didn't ask for.
- **Honest numbers.** Show the math behind estimates. Never draw something that implies a simpler calculation than the one we did (a straight route line, for example).
- **Sparkles icon only for LLM output.** Generation is algorithms and gets no sparkles.
- **No AI in Reviews** (owner, 2026-09-29: "let's remove all AI features for reviews. we can add it back later, but i'm making that decision now."). Review summaries were the only AI students saw, so the "Show AI summaries" switch (owner, 2026-09-27: "some users really don't like AI") went with them; a visible AI feature that returns brings it back. `src/components/sparkles-guard.test.ts` keeps the sparkles to the owner's admin tools.
- **Returning people land straight in the app.** A marketing page at `/` greets first visits only; anyone with saved plans or a session goes to `/schedule` (`docs/V2.md` §2).
- **Nothing to babysit.** Terms, buildings and routes are discovered from the data. A new semester needs no code change.
- **Make each feature excellent rather than adding more.** The owner cut finals, compare, image export and NL input to keep what remains excellent. (Image export came back as Share's picture: docs/decisions.md, "Share: link, picture or calendar".)
- **Paper, quietly.** The brand (§7) is Flexoki's paper and ink in Rhea's shapes. Soft shadows and rings mark what floats above the page; rows, lists and headers stay hairline-quiet. A product's hue marks its primary action and what's current, never an alarm. Where `docs/V2.md` differs from this list, V2.md wins.

---

## 6. Infrastructure decisions (owner's)
- Cloudflare, "relying on the more tried-and-true Cloudflare Workers things", on the **Workers Paid** plan: Workers, static assets, Cron Triggers, R2, D1, and **Workers AI** for moderation ("we can use cloudflare ai stuff for that ai stuff … no extra tokens needed"; it wrote review summaries until the owner removed them on 2026-09-29).
- The data pipeline runs as Worker **cron triggers**, not GitHub Actions. GitHub Actions is for CI and deploys only.
- TanStack Start, chosen for typed server functions and end-to-end type safety.
- One package at the repo root with unified TypeScript tooling (no monorepo).
- New repo, MIT license, at `terpsicle.com`; the old app stays at `bitcamp.terpsicle.com`.
- Build autonomously with an orchestrator agent managing subagents, rather than a big issue map.

---

## 7. The brand: the hybrid (owner, 2026-12-05), from Ink (2026-09-26)

**`docs/RULES.md` wins over this section** (2026-12-18). The palette, the marks and the grain below still hold; the corners, shadows, type roles, frame, product menu and section looks here are history wherever RULES.md says otherwise.

**Now: the hybrid.** The owner approved the Rhea mockup's direction on 2026-12-05 ("everything i saw in the report looked amazing i want you to go ahead and implement all of it"): `zsrobinson/shell`'s base-rhea shapes (rounded corners, soft shadows, 1px rings, compact controls with 44px hit areas) and Geist, in Flexoki's color, with a hue per product and soft course tints. The pixel marks stay. `docs/design/hybrid.md` is the plan and its rules; the sections below say what the system is. Ink's history follows, since its palette and marks carry on.

The v2 brand came from a prototype track: a "Bulletin" paper round, then six variations of a risograph ("Riso") direction, then an icons-only round. The owner chose the first Riso variation, **Ink**, with paper grain, and the **Pixel star** icons: "after we lock this in, we can implement the design." On buttons: "i really like the effect we have going in the design guide for buttons." The tokens live in `src/styles.css`; `src/components/design-tokens.test.ts` checks their contrast and spacing.

### 7.1 Palette

[Flexoki](https://stephango.com/flexoki) (MIT, Steph Ango): paper, black ink and warm grays.

| Token | Light | Dark |
|---|---|---|
| `bg`, `raised` | paper `#FFFCF0` | black `#100F0F`; raised base-950 |
| `panel` | base-50 | base-950 |
| `hover` | base-100 | base-900 |
| `hairline` / `hairline-strong` | base-200 / base-300 | base-850 / base-700 |
| `keyline` (a card's or menu's ring) | base-150 | base-850 |
| `control-line` (a checkbox's outline, 3:1) | base-600 | base-500 |
| `fg` | black | paper |
| `muted` | base-700 | base-300 |
| `faint` | `#605F5C`, between base-600 and 700 (Ink's base-600 is 4.0:1 on `hover`) | base-400 |
| `accent` | black | paper |
| `accent-soft` (the selected row) | `#E0DED3`, between base-100 and 150 | `#2E2D2B`, between base-900 and 850 |
| `ok` / `warn` / `error` | green-700 / yellow-800 / red-600, on their 50 steps | green-300 / yellow-300 / red-300, on their 900 steps |
| `status-complete` / `status-in-progress` / `status-planned` | green, blue, purple: the degree audit's hues, 3:1 on `bg` and `hover` | the same, lighter |

- **Each product's hue** (`primary`, set by `data-product` on `<html>` from the route, `src/core/routing/product.ts`): Schedule red, Reviews purple, Chat blue, Plan green, Todo yellow fill that product's primary actions and current things (the current day, the Now line, a selected control), with `primary-fg` on them. Light uses the 600 step, but green and yellow take 700, since their 600s fail under paper text; dark uses 400 with black on it, but red and blue take 300 (red-400 is 4.42:1 on black, blue-400 4.37:1 on a card). Words in a hue are the product's `-text` token, never yellow. Home, Settings and pages outside a product are ink. The design-tokens test checks every pair.
- **Product colors, in color order:** Terpsicle (the scheduler) red, Reviews purple, Chat blue, Plan green, Todo yellow. `bg-product-<id>` is the 600 step in both themes, `text-product-<id>-fg` white on it, and `bg-product-<id>-soft` the 50 step (dark: 900). Since the owner's marks (2026-09-28), Plan's and Todo's tiles are their 600 steps too, with white glyphs (§7.5).
- **Where product color goes:** the marks, the tab bar, the marketing page, and through `primary`, a product's primary actions and current things. It is never a heading, an error or a border that means something.
- **The marketing page** (`/`, `src/features/marketing`, §8) is the brand at full volume, so it goes further than the app: the story's section takes on the current step's soft fill (with the grain), product-colored words are `-text` (in `src/styles.css`, held to the same contrast test), and the headings carry a Riso misprint that settles into register.
- **The selected row is neutral,** a half-step past `hover`, so the current item reads stronger than a hovered one. Ink tinted it with the scheduler's soft red, which is also the error fill, and selection must never read as an error.
- **Course colors are soft tints** with a readable ink and a bar, all on Flexoki's hues, six of them: orange, amber, green, blue, violet and pink. The fill is each color's hue (its 500 bar's) at one OKLCH lightness for all six, `oklch(0.895 0.085 h)` (dark `oklch(0.295 0.09 h)`), sRGB-clipped, so a block stands at least 1.25:1 off the page; a placed block's ring is the same hue at `oklch(0.81 0.095 h)` (dark `oklch(0.43 0.1 h)`), louder than the grid's hairlines; its code and words 900 (dark 100), and the bar beside it, a ghost's dashed edge and the list dot 500 (dark 400). Two courses must never be mistakable at a glance, so every two fills sit deltaEOK 0.06 apart, rings 0.07 and bars and dots 0.10: from review round 9's side-by-side pairs at the calendar's size, fills 0.04 to 0.05 apart still read as one color's two shades in dark, and from 0.06 as two colors in both themes; a 1px ring and an 8px dot show less of their color, so they need more. sRGB holds no more than six tints that far apart at this lightness (it has little chroma round blue, violet, pink and orange), so six it is, not ten (2026-12-10, `docs/decisions.md`, "Course colors: six clearly different hues"); `src/features/calendar/tint-palette.test.ts` holds both themes to these numbers. Red means an error here, so four of the six are oklab mixes nudged to even out the gaps: amber (yellow + green, 75/25), green (green + cyan, 60/40), blue (cyan + blue, 45/55) and violet (purple + blue, 90/10). The ten-color palette's other ids stay valid in stored prefs and paint as their nearest kept color: cyan and teal as blue, lime as green, indigo (Plum) as violet (`paintedColor`); the first load after review round 10 stored, once, what round 9 painted each saved course with (`freezeCourseColors`), so a saved cyan beside a blue keeps the hue it showed. Ink on tint is 10:1 or better, and muted and faint words on a tint clear 4.5:1. A course gets its hue once, when it's added, and keeps it (review round 10: adding, removing or recoloring a course never moves another's): the least-used of the six on its schedule, so the first six courses get all six, then among ties not the hue of a course meeting beside it (overlapping or back to back on a shared day), then one at least a quarter turn from the course added before it (`nextCourseColor`); its dot and ghosts show that hue before it's added (`colorForNewCourse`), and a four-year plan's departments take the same picker; every line of block text clears 4.5:1, placed, ghosted or dimmed. A course's color always sits beside its code in words, so nothing rests on hue alone, and a seventh course repeats a color.

### 7.2 Type

- **Geist** for everything but codes, self-hosted (`@fontsource-variable/geist`), as the shell's Rhea components set it. (Ink used Bricolage Grotesque until 2026-12-05.)
- **Geist Mono** for codes (course, section, building, gen-ed), as before (UX-REVIEW §2.7).
- The scale is Rhea's own (docs/decisions.md, "Rhea's own type scale"), **in rem** (14px is `0.875rem`), so text follows the person's own size setting; layouts hold at 200% text. Weights: 400 body, 500 labels, 600 titles, codes and buttons. 700 only in the marketing page's display headings, which have their own sizes (`marketing.css`, not the app's scale).
- **The wordmark:** lowercase "terpsicle", Geist 600, 17px, tracking -0.02em (the `wordmark` utility).

### 7.3 Shape and elevation

- **Rhea's corners:** one base radius, 10px (`--radius: 0.625rem`), with steps around it (`rounded-sm` 6px … `rounded-4xl` 26px). Controls are `rounded-2xl` or pills, cards `rounded-[min(var(--radius-4xl),24px)]`, chips `rounded-md`.
- **Soft shadows and rings:** what floats casts a small blurred shadow (`shadow-offset` for cards and buttons, `shadow-pop` for menus, popovers and toasts, `shadow-drawer` for a sheet's top edge) and has a 1px ring (`keyline`, a soft base-150; dark base-850). The ring draws an edge, not a meaning. A control whose outline is the control (a checkbox, a radio) uses `control-line`, held to 3:1 on every surface. Panels, rows and headers keep hairlines.
- **The kit's shapes:** cards `rounded-2xl` with a ring; fields and selects `rounded-xl`; menus, popovers and the toast `rounded-2xl`, their rows `rounded-xl`; dialogs `rounded-3xl`; sheets and the phone drawer `rounded-t-3xl` on the card's surface; chips and tags are pills; a segmented control is a soft gray track with the current segment lifted onto paper.
- **Hit areas:** controls look compact, and the `hit` utility gives each a 44×44 hit area (an invisible box centered on it), so a finger lands on it (docs/ACCESSIBILITY.md, "Touch targets").
- **Buttons** (`src/components/ui/button.tsx`): Rhea's `rounded-2xl`, medium weight. Filled is the product's hue (`primary`; ink on Home and Settings), outline is paper with a `hairline-strong` edge; both carry the soft shadow. Hover changes the fill only. Pressing moves the button down a pixel. Focus is a 2px ink ring, 2px out, following the corners. Disabled buttons lose the shadow and fade. Ghost and link buttons stay flat, so a row of icon buttons isn't a row of boxes. Whatever hovers to the soft gray (ghost buttons, rows, tabs) also presses to it, at once, on every device, and fades out over 150ms when the finger lifts: a phone can't hover, so the press is its only sign (`src/styles.css`, "Press states").
- **The phone drawer** has a hairline top edge and a soft shadow above it (`shadow-drawer`).

### 7.4 Grain

Since the hybrid, the app's pages are clean paper, as the shell's are; the grain stays on the marketing page alone (`marketing.css`). Ink's "subtle" paper grain: a 220px fractal-noise tile, dark specks at 28% on paper, light specks at 20% on ink. It sits on a fixed layer behind the shell's content: it shows on the page's paper and never under text, and anything with its own fill (panels, menus, blocks) stays clean. It's off under `prefers-reduced-transparency`, `prefers-contrast: more`, forced colors and print. On a phone (390×844, 4× CPU throttle) it adds no paint or raster work while scrolling, and the median frame time is unchanged.

### 7.5 Marks

Six pixel marks, drawn by the owner (2026-09-28), each a 9×9 tile (`src/lib/brand/marks.ts`): the **umbrella** (Terpsicle, the family), **Schedule**, **Reviews**, **Chat**, **Plan** and **Todo**.
- **The drawings.** The umbrella is a canopy with its rim and handle. Schedule is two courses side by side, the second later in the day. Reviews is a quill, writing. Chat is a speech bubble with two lines of text and a tail. Plan is stacked semesters, one on top and two below. Todo is a checklist of three rows, each with its box.
- **Two tones.** Each glyph is white at 100% and white at 50% over its tile, exactly as the owner's export has them. No anti-aliasing: every edge is on the grid (`shape-rendering: crispEdges`).
- **Tiles.** The umbrella's tile is black in both themes, with a white glyph. A product's tile is its Flexoki 600 step in both themes (Plan and Todo included), with a white glyph. White, not paper: it's the export's, and it holds Plan's green at 4.5:1. A glyph is a graphic, so its bar is 3:1 (WCAG 1.4.11); Todo's white on yellow-600 is the lowest, at 3.5:1. Every tile clears 3:1 on paper, so none needs a keyline in light.
- **Tile and keyline.** Since the hybrid, a page's tile is softly rounded (a 1.6-unit corner on the 9-unit tile) with no offset, centered in a box 10 units across, so the glyph stays crisp at 20, 30 and 40px (the bar and its tabs use 20, the product menu 30, empty states 40); only the tile's corners are drawn smooth. A tile under 3:1 on the page takes a 1px base-600 keyline (3.7:1) in that theme: in dark, the umbrella's black tile and Schedule's, Reviews' and Chat's 600s (2.99, 2.46 and 2.93:1 on black). Plan's and Todo's clear it alone. (Ink set each mark on a 1-unit offset.)
- **App icons.** The favicon (SVG and a 32px PNG), the 180px home-screen icon, the 192 and 512 app icons and the maskable 512 are the umbrella's tile alone, with no offset and no keyline, the same in both themes. The glyph lands on whole pixels: the grid is scaled by a whole number and centered, and the tile fills what's left. The maskable icon shows 11 units across, which puts the umbrella inside Android's 80% safe circle. The notification badge is the umbrella's silhouette, solid white on clear.
- **The drawings are data.** The owner may redraw one: change its rows in `PIXELS` (`.` tile, `#` white, `+` white at 50%), then run `pnpm tsx scripts/build-icons.ts`, which redraws every file in `public/icons/` (and `pnpm tsx scripts/build-og-image.ts`, the link preview). A test fails when those files are stale.

### 7.6 The product menu

Every page has the family bar (docs/COHESION.md §4): from 1100px, the five products are labeled tabs beside the wordmark. Narrower, the umbrella and the product you're in open the product menu (`src/components/product-menu.tsx`, docs/V2.md §1.1): Home, then each product, with its mark and a one-line description. Below `md` the phone's tab bar takes its place (`src/components/tab-bar.tsx`): Home, Schedule, Chat, Plan and Todo, labeled; the current tab's mark in color and its name in ink and bold, the others' marks resting in gray. Reviews leads from Home and a course's details there (docs/design/hybrid.md §2).
- The product you're in wears its soft color and a check. There are no paths, counts or badges: nothing here pulls you into another product.
- Links between products say what you'll see: "View schedule", "View reviews", "View chat".

### 7.7 Credits

- Colors: [Flexoki](https://stephango.com/flexoki) by Steph Ango, MIT License.
- Type: Bricolage Grotesque (The Bricolage Grotesque Project Authors) and Geist Mono (Vercel), both SIL Open Font License 1.1, self-hosted from Fontsource.
- iPhone haptics: the native-switch trick from [`@haptics/core`](https://github.com/howdoiusekeyboard/haptics), Copyright (c) 2026 Howdoiusekeyboard, MIT License, rewritten in `src/components/ui/haptic.tsx`.

### 7.8 Hierarchy: two design languages (owner, 2026-09-29)

> "i kept thinking about why so many things in the UI just felt off and hard to grok, and realized it was because we have no consistent color scheme for visual hierarchy, like on one tab it might be sections in light and content dark and the other way around on another tab and then all the same on another. we should have darker and bolder communicate more importance, and use the same system throughout the entire app."
>
> "i think the fix i was looking for was a little simpler than a giant 7-step design system thing, it was more about standardizing how we do these types of sections in the sidebar. consider also that we sort of have two design languages, one for the dashboard sort of pages with the sidebar, and another for more public pages or things like the dashboard or settings where the hierarchy comes more from larger text and whatnot rather than darker backgrounds."

**More important is darker and bolder, and a heading is never lighter than what it heads.** In dark mode "darker" means more contrast, which is brighter. How a page shows that depends on which of the two languages it speaks.

**Workbench pages (Schedule, Chat, Plan, Todo): labels and space carry the hierarchy (owner, 2026-12-07, "just do everything").** This replaces the gray bands and row rules of 2026-09-29: the Rhea foundations in the "Terpsicle, rethought" report. Every sidebar section uses one pattern.
- **A section** is `SectionHeader`, or `GroupHeader` where the group is the section (Chat's courses, Plan's GenEd groups). It gets the kit's label (`SECTION_BAND` in `src/components/ui/list-row.tsx`):
  - small medium-weight words at 70% ink, on the panel's own surface: no tint and no hairlines;
  - `px-4`, 30px tall (44px on phones, `--band-height`), so a sticky label still covers the rows under it;
  - its count muted beside it.
- **A group inside a section** (the instructors under a course's Sections, "Your section") is `GroupHeader nested`: the same label, with one faint hairline above it once rows sit over it.
- **Rows** are inset (`mx-2 px-2`, `rounded-xl`) and draw no rules between them; hover and selection are a soft fill (`bg-hover`, `bg-accent-soft`), never inverted. A row that sits inside a card or a reading page's section passes `mx-0 px-0`. Nothing in a row is darker or bolder than the label over it: a row's name is at most 600 (a code that names a row, like CMSC351, is 600 in `ident`), and its supporting lines are muted.
- **A card** is the Rhea surface (`CARD_SURFACE` in `src/components/ui/card.tsx`): 24px corners at most, `bg-raised`, a small shadow and a 5% ring (10% in dark), not a hairline border.
- **A settings-style field** (Generate's filters, a panel's options) is a row: the label on the left, the control on the right, 40px tall, with no box around the group.

**Pages of words (Home, Reviews, Settings, Privacy, Terms of use, AI agents): larger type carries the hierarchy.** There are no bands. Each stands in one centred column (560, 720 or 1120) on the one ladder, 12/14/16/18/20: a 20px title, 18px section titles over 16px rows with 14px facts, four steps that read as four; long-form words (Privacy, Terms, the review policy, AI agents, a review's body) at 16px under the same 18px section titles (`PAGE_TITLE`, `PAGE_SECTION_TITLE` and `PAGE_PROSE` in the kit, which `src/components/design-tokens.test.ts` checks). Nothing is set larger: the display sizes are gone (changed 2026-12-18). A section is a `PageSection`, set apart by space alone, never a box. A raised, keylined box is a `Card`, for one thing you press or that floats.

**The levels, in both languages:** the kit's own slots (`PageHeader`, `PageSection`, `SectionHeader`, `GroupHeader`, `ListRow`, `EmptyState`, `PanelNote`) set ink and weight. Where a feature has no slot, it uses one of five utilities in `src/styles.css`. These set ink and weight; the size stays the caller's, except Meta.

| Level | Utility | Ink, weight | For |
|---|---|---|---|
| Title | `emph-title` | `fg`, 600, tight | A page's or a drill-in's name, a dialog's title |
| Heading | `emph-heading` | `fg`, 600 | A section or group the kit's slots don't draw |
| Label | `emph-label` | `fg`, 500 | A field's label or legend, the plan or room you're in |
| Secondary | `emph-secondary` | `muted`, 400 | A supporting line, an empty list's note, a property's name (`dt`) |
| Meta | `emph-meta` | `muted`, 400, 12px, tabular | Counts, times and freshness |

- **Never bold and muted together** on words that aren't a control, because that's a heading lighter than its content. A control's resting state (a tab, a segmented option, a quiet link) is the exception, since it darkens as you use it.
- **A calendar's day names head their columns,** so they're Label, and today is Heading. The hours are an axis and stay faint.
- **The top bar follows the ladder.**
  - The product and the thing you're in (the plan, the room) are Label.
  - A switcher to their parent (the term) is Secondary.
  - A name the bar holds as a title (a phone's product name) is Heading.
  - A phone's bar always leads with one of these, at rest (`PhoneTitle`): its context, the product's mark and name, or off the products the wordmark ("Settings ›" on a Settings section). Where the page has its name as a title, the name joins the bar only once the title has scrolled under it (docs/RULES.md §2).
  - Its end is the same on every phone bar: status, Share, then the avatar, with the bell and Feedback in the account menu.
- **The check.** `src/components/design-tokens.test.ts` fails on an `<h2>`–`<h6>` or `<legend>` off the ladder, and on a bold-but-muted label.

### 7.9 Integration icons (owner, 2026-09-29)

> "really throughout terpsicle, i'd like us to include the component icon for something if there's an integration there, just to make it obvious. make that a key design decision along with our others, like the hierarchy."

**Wherever one product shows up in another, its mark does too.** A link into another product, a control that opens a piece of it, or a section that shows its data wears that product's mark, so you always know which product you're reaching into. It's a principle like the hierarchy (§7.8): it holds on every page, in both design languages.
- **One component.** `IntegrationLabel` (`src/components/brand/integration-label.tsx`) draws the mark and the words together, and nothing else draws a product's mark beside words. With no words given, it writes the product's "View …" words ("View schedule", "View four-year plan"), which are written nowhere else.
- **One size, one place.** The mark is 20px, the family bar's tab size and the smallest size at which a mark stays crisp (§7.5). It comes first, 6px before the words, centered on them, in buttons, links, menu items and headings alike. An icon-only control (Todo's chat link per course) is the mark alone, at the same size, with its own accessible name.
- **The host keeps its look.** The label doesn't change a link's color or underline, or a button's variant; it only adds the mark. A filled button with a mark drops its line icon: one picture per control.
- **Where:**
  - Schedule's course details: an instructor's Reviews preview and its "View reviews", and "Join CMSC351 chat".
  - Schedule's Courses tab and Generate: "View four-year plan" and "Generate from four-year plan".
  - Plan: each semester's "View schedule" and "View todos", and a course's "View reviews".
  - Todo: "View schedule" and each course's chat link.
  - Chat: "Rooms from Plan A, your main plan" (Schedule's), and "View schedule" on its empty pages.
  - Reviews: a course's or an instructor's "View schedule", "You took it" and your classes (from Schedule, or from Plan's transcript), and "Import your transcript in Plan".
  - Home: each section's title and each callout. Home's "View …" links are the exception: the title beside them already wears the mark.
  - The bell's rows and Settings' notification groups.
- **Not integrations:** the family bar, the product menu and the tab bar (they're the navigation), a product's own empty states and first visits (their 40px mark is its own), and the marketing page (§8).
- **The check.** `src/components/brand/integration-label.test.tsx` fails on a label without its mark, on "View …" words written outside it, on a feature drawing a product's mark at any size but its 40px hero, and on a link that counts a cross-product click (`crossLinkClicked`) from a file that doesn't use the label.

## 8. The marketing page (owner, 2026-09-28)

After four prototype rounds the owner picked round 4's version B, "Guide", with its copy, and asked for the real page: "i definitely like the mockups of the scrolling schedule getting more things on top of it. i don't like the atom idea even one bit. i think we can have the above the fold thing just showing the plain schedule, and the "schedule" section "advertisting" that component shows the problems tab. i think it'd be nice if these thinks were at least a little interactive." The atom and the older tangle are gone (docs/decisions.md).

**Structure** (`src/features/marketing`):
- **The story** (`story/story.tsx`): the hero's words, then one step per product in color order, beside **the screen** (`story/screen.tsx`), a sample of Schedule with Plan A: the family bar's plan tabs, credits and problems, the rail, and the week drawn the way the calendar draws it (`story/week.tsx`). On a desktop the screen is `position: sticky` in the right column; on a phone it sticks to the top and the steps scroll under it. The page scrolls at the browser's own speed: sticky, never pinned.
- **Stages:** 0 is the hero, the plain week. Each step's words reaching the middle of the window (on a phone, the middle of what the screen leaves uncovered) stage its product: the Problems tab slides out of the rail (a tab: it closes when you move on), then a rating card, the section's room, a semester of Plan and a few of Todo's cards land and stay. On a phone only the current piece shows. The steps above the screen, the problems chip and Tab (focus inside a step) reach every stage without scrolling.
- **The section's fill** eases to the current product's soft color, with the grain. A step's own color (its heading, mark, checks and link) comes up with it, on the same curve and time, and goes as the page moves on: until then the step is in ink, so no product's color sits on another's. Both read the one stage in `story.tsx`.
- **After the story:** "Good to know": what it costs, what needs an account, where the data comes from and that the code is public, then View schedule once more and the footer.
- **Words** (owner, 2026-12-05): headings are plain and informative, never slogans. The headline says what Terpsicle is ("Free planning tools for UMD students"); each step is headed by its product's name, with one sentence under it saying what it does.

**The demos** (`story/pieces.tsx`, `story/plan-a.ts`) are small, obviously samples (the caption says so), keyboard-first, and local: nothing is saved or sent. Each change says what happened in the app's own toast, with Undo.
- Problems: "Switch STAT400 to 0201" fixes the walking conflict (the pill leaves the week and the block moves), "Switch ENGL393 to 0205" the overlap, and "Watch for a seat" turns into "Watching" with the filled bell, on the calendar too. "Start over" puts Plan A back.
- Reviews: the rating's tooltip shows where the number comes from. Chat: send a message; a classmate answers. Todo: check a due date off.
- Plan A is the mock app's demo plan, with the mock catalog's sections, rooms and instructors (a test holds them together). Two things differ on purpose: CMSC351 0301 is full, so there's a seat to watch, and ENGL393's fix is 0205, which lands inside the hours on screen.

**Signed in**, nothing asks for a sign-in again: the header offers "Open Terpsicle" and the account, the hero drops "Sign in with UMD" and says the plans sync, and "Good to know" says what's on. Until `/api/me` answers, the sign-in link holds its place unseen.

**Speed and search:** everything but the demos is server-rendered at its final size, so nothing shifts; the pieces only move with transforms and their code loads in its own chunk once the steps come near. The headline's font and the week's mono face are preloaded. The head carries the title, description, canonical URL, Open Graph and Twitter cards, and JSON-LD (WebSite, Organization, WebApplication: free, runs in a browser, no rating). `public/og.png` is drawn from Plan A's week by `scripts/build-og-image.ts`.

**Motion:** transform and opacity, 0.3–0.5s on a spring; the misprint settles once. Reduced motion gets every stage's final frame with no transition. A link into the app grows the screen into it (docs/decisions.md, "The sample grows into the app").
