# Decisions

Choices that shape future work, each small enough to read in ten seconds. How to add one: the `record-a-decision` skill.

**Why not ADRs.** ADRs tend to turn a one-off choice into a founding principle of how the app is made. Here, every entry says who decided it and how far it reaches:

- **owner, app-wide:** a principle. Only the owner changes it.
- **owner, one feature:** the owner's call for that feature. It doesn't bind anything else.
- **agent:** a default someone picked to keep moving. Anyone may change it in a PR that says why.

An entry is worth writing only when the choice is hard to reverse, would surprise someone reading the code, and came from a real trade-off (Matt Pocock's ADR test, from [mattpocock/skills](https://github.com/mattpocock/skills)). The owner's decisions always get one. When a decision changes, edit its entry and add "(changed <date>: why)"; don't pile up superseded entries.

Each entry: a title, then `date · by · scope`, the decision in one to three lines, and "Revisit if".

## App-wide

### The server's code isn't minified
2026-12-23 · owner · app-wide
"if it's code running on the server and not the client then minifying it wouldn't make a ton of sense." It would take the Worker from about 2,300 KB to 1,300 KB gzipped, but nobody downloads it, and errors in production would need source maps to read.
Revisit if: the Worker nears Cloudflare's size limit, or its size measurably slows its start.

### Count visits without cookies through PostHog's managed proxy
2026-12-21 · owner (cookieless tracking and proxy host), agent (scope and safeguards) · app-wide
"would like us to switch to cookieless tracking, but just setup an ingest proxy with rabbit.zsrobinson.com"
The agent’s reading is to count every page, rage and dead clicks, exceptions and web vitals, with release, viewport group, theme, sign-in and installation status. No GeoIP. PostHog sees IP addresses in transit. The daily ID rules out returning-visitor counts.
Revisit if: the proxy stops supporting cookieless counting or PostHog starts retaining the IP address.

### The design system is one page
2026-12-18 · owner (the goal), agent (the rules) · app-wide
"what's most important: having extremely solid design fundamentals, both a UI and product POV, so that i don't have to nit pick the app." `docs/RULES.md` is the design law: principles, the frame, corners by role on a 4px ladder, three levels of text, color that means something, space, controls, rows, states and motion, with a checklist (§12) for calling a screen done. It replaces the rule added per incident (R1, C3, L6 and the rest) and the copy of shadcn's Rhea classes: the sheet now sits on the chrome, controls have 8px corners ("generally, the border radii are way too big"), fields are bordered, cards have no shadow and course blocks have no edge. Older entries and docs that differ give way to it. Tests hold its rules and behavior, never one screen's pixels.
Revisit if: the same note comes up on a third screen and no rule covers it; then a rule changes, and the page stays one page.

### The top bar has one form per width
2026-12-18 · owner (the hover names), agent (the rest) · app-wide
"i really liked the old thing we had with all the icons and it depending on which you hovered what was shown next to it." From 768px every page's bar is the wordmark, the five products' marks (the current one with its name; another's name opens over what's beside it on hover or focus, so nothing shifts; while one is open the divider and the context under it fade out, so words never lie over words), a divider, the product's context, then status, Share and the account cluster. Its form is CSS's alone: words from 1280px (the term's whole name from 1360px, so two schedules keep their tabs at 1280px), short forms from 1024px, one schedules menu below that. Only the schedule tabs are fitted by measuring, the open schedule always named, the rest in "N more". A chevron is only on a picker; options are a ⋯. This replaces the fold levels, the product menu on desktop, the "/" trail, the credits and the Early access chip in the bar. It also replaces six entries, removed here: "Crowded bars give their context the room below 1536px", "One wording for the bar's start", "The scheduler's bar: a function of width, schedules and the open one", "What the scheduler's bar folds, and what it never does", "A resized bar decides its level at once; nothing folded is guessed" and "The bar's start holds its place, not its form, across products": they described a fold order measured in JS and written across review rounds, where the owner's own messages ask for the simpler bar with names on hover. (changed 2026-12-23, agent: the bar is mounted once, by a layout route over every page but `/`, instead of drawn by each page, so a product's name doesn't jump from under the pointer and focus stays as you move; a page puts its context and actions in with `PageBar`.)
Revisit if: a sixth product, or a context that can't fit at 768px.

### Rhea's own type scale
2026-12-07 · owner · app-wide
"It should excellently follow this new design language … completely auditing the entire app for this and making it feel way better is very important." Text uses Rhea's sizes, which are Tailwind's defaults: 12px meta (`text-xs`), 14px body, rows and controls (`text-sm`), 16px section titles, 18px page titles, 20px first-visit headlines. The custom 11/12/13/15/18 scale is gone; `text-2xs` (10px) stays for calendar blocks and badges, and the display sizes stay for Reviews. (changed 2026-12-11, review round 10: 10px is the floor, nothing is set smaller, "the text is already too small"; a calendar lane too narrow for its course number at 10px shows no words, the block keeping its colour, its label and tooltip naming it.) (changed 2026-12-18, on the owner's "all the text is so tiny": in Chat, a message's words, its sender's name, the composer and the edit box are 16px on 24px leading; everything else in Chat keeps its size. Which text to raise, and to what, is an agent's reading of that note, and the owner's to reverse; RULES §4.) Every class moved down one name in one pass (`xl→lg, lg→base, base→sm, sm→xs`), so a page keeps its hierarchy one size larger. This replaces the "compact, 13px base" line in SPEC.md §3.13. (changed 2026-12-18, the owner: "all the text is so tiny". On a page of words (Home, Settings, Reviews, the legal pages, sign-in) a row is 16px over 14px facts, a section's title 18px and the page's title 20px, on the one ladder 12/14/16/18/20 (docs/RULES.md §4); the display sizes are gone from Reviews too, so nothing in the app is set larger than 20px. A workbench keeps 14px rows over 12px.) (changed 2026-12-18, agent: a course code on the calendar keeps to one line ("STAT400", not "STAT" over "400"). A narrow lane gives up its side padding, then goes to 10px; in one still too narrow, the classes fold into a "+N" block, or beside the sections being compared the code goes on two lines. The owner asked for the opposite of small: "the text is already too small" and "all the text is so tiny". Trading 12px on two rows for 10px on one, in lanes of about 49 to 57px, is an agent's reading, not the owner's, and the owner's to reverse. So is the "+N" block's look: a neutral surface with a dot in each class's color, since one course's fill would claim the time for that course alone.)
Revisit if: dense lists (the scheduler's sections, Plan's grid) stop fitting at 1280px.

### Click first, right-click as a shortcut
2026-12-07 · owner · app-wide
"make sure both clicking and seeing quick actions makes sense in the context of also having a right click menu, follow best conventions for UI/UX design for what to do. and what should go where. people are likely not used to custom right click menus on the web, so that's more of an extra thing for people." So a right-click menu (a long press on a phone) never holds the only way to do something: each of its actions is also on something visible, a ⋯, a tool strip, a toolbar or the item's own page, by the same names in the same order, and the right-click menu may hold a few more. Where each action goes: docs/COHESION.md, "Click first, right-click as a shortcut"; `src/components/ui/menus.test.ts` keeps every right-click menu paired with its visible twin.
Revisit if: a right-click menu needs an action that has no sensible visible home.

### Exactly what Testudo shows, checked by a reader of its own
2026-12-05 · owner (the goal), agent (how it's checked) · app-wide
"I want people to get exactly what they would if they were viewing things officially through the schedule of classes." Catalog fields are Testudo's words, not our rewording, and where Terpsicle can lag it says so. Accuracy is checked by a Testudo reader that shares no code with ingest (`scripts/lib/drift`, happy-dom), so a parser bug shows as a disagreement; `scripts/drift-check.ts` runs it on a rotating sample (docs/ACCURACY.md).
Revisit if: never on its own (the goal); the reader, if Testudo offers an official feed to compare against.

### Kept out of search until it's ready
2026-12-05 · owner · app-wide
Every response carries `X-Robots-Tag: noindex` (`SEARCH_INDEXING` in `src/core/seo/origin.ts`), because Terpsicle isn't polished for the public yet. Page titles, canonicals and the sitemap stay in place for when it is. Don't submit it to Search Console meanwhile.
Revisit if: the owner says it's ready to advertise.

### The name is plain "Terpsicle"
2026-12-06 · owner · app-wide
The site is Terpsicle, and its products go by their plain names: Schedule, Reviews, Chat, Plan and Todo, not "Terpsicle Reviews" and so on. Tab titles read "<page> · Terpsicle". Older docs still say "Terpsicle Reviews" in places; they mean Reviews.
Revisit if: the owner names a product differently.

### Academic planning tools, nothing else
2026-09-26 · owner · app-wide
Terpsicle is really good academic planning tools. Earshot and Orgs are dropped, not shelved, and degree audit is out of scope (UMD has one).
Revisit if: the owner sets a new direction.

### A public MCP server over what /data serves
2026-11-05 · owner (the server), agent (SDK, prefix, limit) · app-wide
`/mcp` gives agents the public data (catalog, seats, history and offering patterns, PlanetTerp ratings and grades) and the scheduler's checker and generator, with no sign-in and nothing anyone wrote or saved. Agent defaults inside it: the official MCP SDK, stateless; `umd_`-prefixed tools; 600 calls a minute per address (docs/MCP.md).
Revisit if: agents need someone's own plans or Todo, which needs sign-in for agents (OAuth) first. (Changed 2026-12-07: they do; see the next entry. Changed 2026-12-25: it needs a sign-in; see "Sign in to use the MCP server".)

### A signed-in MCP server, with Terpsicle as the OAuth server
2026-12-07 · owner (the design), agent (library, storage, lifetimes) · app-wide
"Go through with the changes that would allow for signing in in order to access your own account stuff." `/mcp/account` serves one person's plans, four-year plan (grades stripped), settings, Todo and seat watches to an app they allowed, behind the same UMD-only Google sign-in; public `/mcp` is unchanged. Four coarse scopes (`read`, `plans:write`, `todo:write`, `alerts`); every tool works on the token's account only, and no tool takes an account id. Excluded, each written in the parity ledger (`src/server/mcp/account/ledger.ts`): grades, Chat, reviews, reports, account delete and export, the ELMS feed, push devices, sign-out and admin. Agent defaults: `@cloudflare/workers-oauth-provider` (no nodejs_compat; Web Crypto and KV `OAUTH_KV`, tokens hashed); D1 `agent_grants` checked on every call, so Disconnect and account deletion stop an app at once; access tokens an hour, refresh tokens rotating, 30 days idle and 180 at most; Disconnect has no undo, since the tokens are gone; deleting the account revokes every app at its start, and Undo doesn't bring them back; a new Allow for an app replaces its earlier grant; a scope is offered only once its tools exist; PKCE is required of every client.
Revisit if: an app needs Chat or notification settings, people want a grace period on Disconnect, or KV's consistency makes the library's revocation lag matter (D1 already cuts calls off). (Changed 2026-12-09: the account tools moved to `/mcp`; see the next entry.)

### One MCP address
2026-12-09 · owner (one address), agent (how sign-in is asked for) · app-wide
"all the account stuff should just be under the regular /mcp url, we don't need something separate like terpsicle.com/mcp/account. it's okay to break the old stuff, nobody actually uses this besides me." `/mcp` is the only address and its resource; `/mcp/account` answers 410 and its grants were deleted. Auth is optional: with no token the public tools answer as before; an account tool with no token gets `401` with a challenge naming `/.well-known/oauth-protected-resource/mcp` and the scopes it needs (Claude's documented "lazy authentication"); ChatGPT, which opens sign-in only from a tool's error answer, gets that instead, with `_meta["mcp/www_authenticate"]` (recognised by its `openai-mcp` client name, unconfirmed live). `tools/list` shows the account tools to everyone, each saying it needs sign-in and carrying ChatGPT's `securitySchemes`, because a client offers sign-in only when the model calls one, and none is known to list again after signing in. A bad or ended token is a `401` even for a public tool. Limits: per address without a token, per app with one.
Codex and Grok Build look like they need sign-in up front once they find the metadata; that's accepted, since the owner targets personal AI apps, not CLIs (next entry).
Revisit if: a client lists tools again after sign-in and anonymous lists confuse people, or ChatGPT's client name changes or its mixed mode starts working from a plain 401. (Changed 2026-12-25: still one address, but every call needs a token; see the next entry.)

### Sign in to use the MCP server
2026-12-25 · owner (sign-in required), agent (every scope at once) · app-wide
"i don't hate making users sign in so that they have all the features from the get-go", then "Require sign-in". Claude's add-connector dialog took the open `/mcp` for "No sign-in", and choosing OAuth there warned against it. Every call to `/mcp` now needs a token, course data included: with none, the first request gets a `401` naming every scope, so an app signs in as it's added and one Allow covers every tool. The consent page starts with what the app asked for ticked (all of it, for an app that names none of our scopes), and any but `read` can be unticked. The cost, taken knowingly: people without a UMD account (prospective students, parents) and anonymous scripts can't use it. No second, open address.
Revisit if: people without a UMD account ask for the course tools; an open address for those alone is the way back.

### Three apps on /agents, their own help pages
2026-12-10 · owner · one feature (/agents)
"in terms of instructions, this will really just be used in personal ai things not cli's. so like claude, chatgpt and gemini basically, just those 3. and then just linking out to the support pages that all of them have for adding it so that we don't need to update with them (since they likely update a lot)". `/agents` lists Claude, ChatGPT and Gemini only, each with the address and one link to its own help page, and at most one line of ours. CLIs and IDEs keep a short generic note in docs/MCP.md. (changed 2026-12-18, agent, for the owner's "make everything feel very cohesive": the three apps are rows of one divided list, and the address is a read-only field, selected on focus, with a Copy button beside it saying "Copied" once it has; no tooltip repeats it.)
Revisit if: people ask for another app, or one of the three drops custom connectors.

### Five products in color order
2026-09-26 · owner · app-wide
Schedule (red), Reviews (purple), Chat (blue), Plan (green), Todo (yellow), in that order in the product menu, marketing and docs, "unless it looks really bad".
Revisit if: a product is added or dropped.

### One origin, one PWA
2026-09-26 · owner · app-wide
Everything is a path on terpsicle.com, with one manifest, one service worker at root scope, one push subscription per device and one session cookie.
Revisit if: a product needs its own domain.

### Home is the first tab on phones and the wordmark on desktop
2026-09-28 · owner · app-wide
The manifest's `start_url` is `/home`. Home is Terpsicle's first place: the first tab of the phone tab bar, and where the Terpsicle mark and wordmark in the family bar go on a desktop. It pulls the facts from each product that matter now (today's classes, this week's todos across classes, credit counts) and suggests setting up a product you don't use yet. The owner's layout idea: two-thirds for now, one-third for what's next. It stays `noindex`. (changed 2026-09-28: it was reachable only from the installed app; the owner: "just so you don't lose that page after clicking away from it".)
Revisit if: people land on Home and look for Schedule.

### Home settles its shape before it paints
2026-12-08 · agent · one feature
Home (docs/PRODUCT-MODEL.md §3, "/home") draws nothing under the date until the device's plans are read, then lays out from what this browser already knows: the plans, the account's last answer and Home's snapshot (`terpsicle:home`: each part's row count and the callout chosen last visit). A part that loads later fills the rows held for it, and one that fails says so on one row in that same space. On a first visit on a device, when no visit has remembered a part's row count, what's under that part waits until it settles (3 seconds at most), so it appears rather than being pushed down. The one setup callout is chosen once everything it hangs on is known and shown from the next visit, at the end of Next and beyond; signed out, the sign-in callout stands where the account's parts would be, in Now. With no plan anywhere, the empty state takes Today's place and no setup callout shows, so its button is the only filled one. To review is always there, holding Reviews' way in on a phone, which had no Reviews tab (it has one again since 2026-12-22, "Phones get a tab bar"). (changed 2026-12-18, agent, in review of the reading pages: the one callout is now every setup row, in a "Set up" group at the end of Next and beyond, signing in first, then what's known at the first paint, Todo's and Chat's last; with no plan, signed in, Today is one row that starts your schedule. The columns are chosen at the first paint, the title's, from the columns the last visit settled on once every part had answered (Home's snapshot), or on a first visit from what the device knows then, and kept for the visit; a count is remembered only once every row it could have is known; and what's under a part remembered as having no rows waits for it too, as under one never remembered. To review shows even with nobody left, as one quiet line, and under the empty state on a device with no plans. A part that fails to load shows, saying so, whatever the last visit had. `homeShape` in `src/core/home` decides all of it.) (changed 2026-12-22, agent: on a first visit This week waits with what's under it instead of drawing its placeholder, which would leave if Todo isn't connected and let Unread chat land in the space it left.) (changed 2026-12-23, agent, in Home's redesign: the page is always two columns, so nothing about them is remembered. To review is there only with somebody in it; the phone's tab bar has Reviews again. There's no separate empty state: with no plan, signed in or out, the term to build leads, its "Build your schedule" the page's one filled button, and Set up stays beside it.)
Revisit if: people miss a callout that only shows on their next visit, or Home's first paint waits noticeably on IndexedDB.

### Today names one term and opens it
2026-12-22 · agent's reading of the second phone audit (finding 3), for the owner to confirm · one feature
Home's Today said there was no Fall 2026 schedule and to add classes, while its "View schedule" opened Spring 2027's: someone could add a class to the wrong term. Today's words and its link now come from one rule, `todayTerm` (src/core/catalog/term-tag.ts): the term in session until its finals are over, read as the day its chat rooms turn read-only (ten days after the last day of classes), and only while Testudo lists it, since Schedule opens only a listed term. Between terms Today is about the next term to start, as Chat's term is: the first with a plan on this device, else the next fall or spring. The line under the date is about the same term, so the page never names two: "Week 15 of Fall 2026" in session, and between terms "Spring 2027 starts Wednesday, January 27", which Today doesn't repeat ("No classes today."). Now and Next and This week still count the term in session through its grades. So Today never changes terms after it paints, it's worked out from Testudo's list and the terms' calendars, never from the seasons alone: a return visit has the last visit's (Home's snapshot) and paints at once, as before; a first visit on a device waits for them before drawing under the date, 3 seconds at most, as it waits for the plans. (changed 2026-12-23, agent, in Home's redesign: Home leads with the nearest thing on your schedule, `homeDay` in `src/core/home/lead.ts`, over the same `todayTerm`. A day with no classes left isn't a part saying so: the line under the date says it, and the next day with classes takes the place, looked for two weeks ahead so a break has its way back. Between terms the next term's plan leads with its first day's classes, under its own name rather than "Today". Once classes end, This week and Unread chat go above it. A summer or winter with no plan is passed over for the fall or spring after it.) (changed 2026-12-24, agent: 190 of Spring 2027's sections with set times have dates of their own that start before the term's or end after them, and Home hid those classes. A section's own dates now decide its days (`meetingSpan`), so a term stays Today's while your plan for it has classes on, and once its own classes are over, a term still to start whose plan has begun takes its place without waiting for finals. Home still shows one term at a time: a Winter class that also meets during Fall's or Spring's classes isn't on it then.)
Revisit if: people want Today to keep the finished term through its grades week, or between terms to show a winter or summer term they haven't planned.

### Phones get a tab bar: Home and the five products
2026-09-28 · owner · app-wide
Below `md`, a bottom tab bar replaces the product menu: six labeled tabs, Home (the Terpsicle mark) first, then the products in color order, edge to edge, marks always in color. A sheet or drawer pulled all the way up hides it; at every other height it stays. The top bar keeps only the product's context. Mockups: the iPhone plan (https://claude.ai/artifact/2n51EifS1pjTzmBP8U8g7a). (changed 2026-09-29, `v3/shell-tab-bar`: it also steps aside while a text field has the keyboard up on a touch screen, and in an open Chat room, whose composer takes the bottom edge, as the approved mockups show.) (amended 2026-12-22 by an agent, as its reading of the line above, the owner's to reverse: Reviews is back in the bar, six tabs again. The hybrid (`docs/design/hybrid.md` §2) left it out while its tab linked away to PlanetTerp, but `/reviews` has been a page in the app since 2026-12-17, and the owner kept "the branding we have with the 'five tabs'" in the phone's bar on the link-out day. Its tab is current on every `/reviews` page, the sample's too. Under 360 points the tabs at rest are 36px wide, keeping 44px of height, so Schedule's name fits at 320 and no two targets overlap.)
Revisit if: a seventh place arrives.

### One top bar on every page
2026-12-07 · owner · app-wide
The owner, after living with the desktop sidebar: "i think i'd want the top bar back instead of the sidebar… cleaned up… more consistent", and of the top-bar drawings, "all defaults besides doing 9B". So from `md` every page has one top bar and no app sidebar. From its start: the umbrella and wordmark (Home), then each product as its mark, whose name slides open on hover or keyboard focus, one at a time, with its tooltip (6B; clipped, never hidden, so the name is still the link's). The product you're on keeps its name open in its tab; the owner, the same day, of a label after the tabs: "maybe not the biggest fan of the text saying "schedule" or "plan" after the indicator, that's why i liked when the label showed for whatever the current thing is." So after a divider comes only the product's context (the term and plan, the room), the same on every product, or off the products the page's trail ("Settings › Notifications", "Home"), whose last part, the page's own name, shows once its title has scrolled out of sight (changed 2026-12-18: an agent's reading of "said once"; the owner's to reverse. The bar stays at the top of every page of words for it, docs/RULES.md §2); below 1100px the product menu names the product. At its end only the bell and the account (7B): Feedback, Support, the theme, Settings and "Use with AI agents" are the account menu's at every width. The frame chunk now holds only the phone's tab bar (`src/components/lazy-frame.tsx`); the bar is the root's and draws in its final shape from the first paint (the bell's place from `src/lib/boot-hints.ts`). Phones keep the tab bar.
(changed 2026-12-07, the product model's §2.2 and §2.5, `v3/frame-paints-once`: the bar's end is the account cluster, the same on every page at a size: Feedback, the bell (signed in), Support, then the account; on a phone, the account alone, with the others as rows of its menu. Signed out, the account is an outline "Sign in" (under 431px its icon alone, with no outline) that goes to `/signin` and back to the page, beside ⋯ with the menu's shared rows; signed in, the initials open who you are, where your changes are, Settings, the theme in one row, Install, About and Sign out. The early-access note is the phone menu's alone; a desktop has the chip. The frame paints once: a frame snapshot in localStorage (the initials, the scheduler's term, whether its sidebar was closed) is read by the head script before the first paint (`src/lib/boot-hints.ts`), and the bar's status and context slots keep fixed widths, so nothing in the bar moves as data arrives; the gate's `frame-same` holds it, from first paint to settled and across the products.)
Revisit if: a product's bar can't fit its context beside the marks at 1024px.
(Supersedes "From md, a sidebar holds the products and the account", below.)

### From md, a sidebar holds the products and the account
(superseded 2026-12-07 by "One top bar on every page")
2026-12-06 · owner (the hybrid's sidebar), agent (its parts) · app-wide
The owner approved the hybrid, which puts "a Rhea sidebar" in the tab bar's place from `md` (docs/design/hybrid.md §2). On every page that has the phone's tab bar, a sidebar at the left holds the umbrella and wordmark (Home), the "Early access" chip, Home and the five products with their marks and names (Reviews out to PlanetTerp while our pages are off), and at its foot what the family bar's end held: Feedback, the bell, Support and the account. It folds to a 48px rail of marks, by its own toggle; folded or open is the person's, and unset it's folded below 1452px and open from it: the first width where Todo's week keeps its seven columns beside the open sidebar (7 × 124px a day, plus Todo's 360px panel and the sidebar's 224px; at 1440px, open, Todo fell back to its list), and the rail is as narrow as keeps those seven columns at 1280px. Open, its foot is one row: Feedback, the bell, Support, the account at the end. The frame (sidebar and tab bar) is its own chunk, one Suspense boundary, never with `/`, and it's drawn afresh rather than hydrated if the page changed before it arrived (`src/components/lazy-frame.tsx`). The bar keeps the product's context, status and Share; from md, a page with none of them (Home, Reviews' front page, Chat's front door) draws no bar beside the sidebar, only the safe area. It sits beside each product's own rail and panel rather than taking their tools in (the agent's call: the workbench rails already hold them, a second list would repeat them). Pages without the tab bar (sign-in, admin, `/privacy`, `/`) keep the family bar's tabs. The frame draws in its final shape from the first paint: what's on (Plan), whether this browser was signed in, and the sidebar's state are marked on `<html>` by a head script from the last visit (`src/lib/boot-hints.ts`), so neither the tab bar nor the sidebar redraws as the account answers.
Revisit if: the sidebar's rail and a workbench's rail read as two of the same thing.

### One bar at the top
2026-09-28 · owner · app-wide
"i'm not a big fan of having two different bars at the top." Share is an icon in the family bar beside the others, not a second bar over the canvas, and switching semesters or plans happens in a sheet, so the bar isn't cramped.
Revisit if: a product needs more than one action there.

### Darker and bolder means more important, everywhere
2026-09-29 · owner · app-wide
"we should have darker and bolder communicate more importance, and use the same system throughout the entire app." A heading is never lighter than what it heads, in every product (docs/DESIGN.md §7.8). The kit's slots set it, with five `emph-*` utilities (Title, Heading, Label, Secondary, Meta) for words they don't draw. `src/components/design-tokens.test.ts` fails on a heading off the ladder or a bold-but-muted label.
Revisit if: never on its own.

### Two design languages: bands on workbench pages, type on reading pages
2026-09-29 · owner · app-wide
"the fix i was looking for was a little simpler than a giant 7-step design system thing, it was more about standardizing how we do these types of sections in the sidebar. consider also that we sort of have two design languages, one for the dashboard sort of pages with the sidebar, and another for more public pages or things like the dashboard or settings where the hierarchy comes more from larger text and whatnot rather than darker backgrounds." Schedule, Chat, Plan and Todo are workbench pages. On them, section bands and borders carry the hierarchy, in one pattern: a section's band (`SectionHeader`, or `GroupHeader`), then a lighter band for a group inside it (`GroupHeader nested`), then rows on the page, with a hairline above every band. Chat's room list is the reference. Home, Reviews and Settings are reading pages, where larger type carries the hierarchy and there are no bands (docs/DESIGN.md §7.8).
Revisit if: a page is both, or a new product doesn't fit either.

### Integration icons: a product inside another wears its mark
2026-09-29 · owner · app-wide
"really throughout terpsicle, i'd like us to include the component icon for something if there's an integration there, just to make it obvious. make that a key design decision along with our others, like the hierarchy." Wherever one product shows a piece of another or links into it (Reviews in Schedule's course details, "Join CMSC351 chat", Plan's and Todo's "View schedule", Chat's rooms from your plan, a bell row), the control or section wears that product's mark at 20px, before its words, as the family bar's tabs do. It's one shared component, `IntegrationLabel` (`src/components/brand/integration-label.tsx`), which also writes every "View …" link's words, and tests fail on a link into another product without it (docs/DESIGN.md §7.9). Home's "View …" links are the one exception: each section's title already wears its mark. (This grew from the owner's earlier note on "View …" links, the same day: "remember my note about wanting to have the icon of the page you're switching to".)
Revisit if: never on its own.

### Base UI for every primitive, styled in Ink
2026-09-28 · owner · app-wide
Every kit primitive (menus, popovers, dialogs, selects, tooltips, switches, sheets and drawers) is built on Base UI (`@base-ui/react`). Radix, vaul and the shadcn CLI go away. Our look stays: Ink's soft gray highlights and our padding ("i do prefer our soft gray instead of the inverted color"). For a component we don't have yet, the styling on Base UI's docs site is the default to start from. (changed 2026-12-22, agent: `patches/@base-ui__react@1.8.0.patch` lets a drawer opt out of the close watcher Base UI gives every open drawer on Android, with `data-no-close-watcher`. The workbench drawer is always open and refuses to close, so its watcher ate the first Back after a page loaded. Base UI 1.10 has no option for it; drop the patch when it does.)
Revisit if: Base UI lacks a primitive we need; wrap it in the kit and say why.

### One chip, selected in the soft gray
2026-10-05 · owner · app-wide
Every small toggle chip (Search's filters, Generate's filters, preferences and "Includes", course details' "Only fits", Blocks' presets and days, Plan's GenEd toggles) is the kit's chip (`~/ui/chip`): square corners, 24px, and selected in Ink's soft gray (`accent-soft` with a strong hairline), as the owner prefers ("i do prefer our soft gray instead of the inverted color"). Nothing selected is inverted any more. Filters and preferences stay told apart by what they say: a filter has its funnel and how many plans it took out, a preference doubles with an ink outline and "2×". Generate's preferences are square chips, not pills: "yeah square like everything, i meant pills in a general sense."
Under a finger (a coarse pointer) a chip is 32px to see and 44px to hit, the rest an invisible margin above and below (`CHIP_TOUCH`), and lines of chips sit 12px apart so two margins meet without overlapping (`CHIP_ROWS`); a mouse keeps the 24px chip. The owner left it to us ("do whatever makes sense"): a 44px chip would double every line of chips, and 32px plus the margin takes the same room per line as 24px would with a 44px margin, but reads better. Plan's GenEd toggles were already 44px on phones.
Revisit if: people take a preference for a filter, the owner wants the pills back, or phone taps land on the wrong chip.

### A chip's card: more on hover
2026-10-05 · owner · one feature
"hovering should display more information, like that histogram thing i've seen in your previous mockups." Hovering or focusing a Generate chip opens a card under its words (the kit's tooltip with a `card`, `WithTooltip`); on a phone, pressing and holding the chip opens it, and the hold doesn't toggle the chip. A preference's card is a small histogram of the plans on screen on what it ranks by (gaps a week, days on campus, average start, rating, GPA, open seats in the tightest section), the top plan's bar marked and the end it ranks higher named. A filter that's on shows what it took out on one bar ("Kept 52 · Took out 568"); one that's off charts what it would look at (first or last class of the week, days on campus, open seats, credits), and Time to walk and Not in my blocks, which look at nothing a plan's stats have, keep a plain tooltip. The bars are drawn as the course page's grade bars: ink at a few strengths, no hue. It's a tooltip rather than a Base UI preview card or a hover-opening popover because the chip already has a tooltip (two hover layers would stack), Base UI's tooltip already opens on hover and keyboard focus and closes on a press, and a preview card's trigger is a link; nothing in the card is interactive. The numbers come from the results in memory (`planSpread`, `filterRemoval` in `src/core/generate/spread.ts`).
Revisit if: the cards get in the way of clicking through the chips, or people want to act from them.

### Menus are ActionMenus
2026-10-04 · agent · app-wide
Following the iPhone plan the owner approved: feature code builds every menu from the kit's `ActionMenu` (a button's menu) or `ActionContextMenu` (a row's right click, a long press on a phone), a menu from 768px up and a sheet below; a submenu takes the sheet's list's place. A guard test (`src/components/ui/menus.test.ts`) fails on a raw dropdown or context menu outside the kit. Reviews keeps its `DropdownMenu` while its move to PlanetTerp is decided.
Revisit if: a menu needs to stay a popup on a phone (say so in the guard), or Reviews' future is settled.

### Haptics live in the kit
2026-09-28 · owner · app-wide
On iPhone, kit controls (tabs, segments, switches, menu and sheet items, a sheet grabber's tap, Undo) tick through a native switch under the finger, the trick `@haptics/react` uses, copied into `src/components/ui` with credit (MIT) rather than taken as a dependency. Feature code never mentions haptics. iOS 26.5+ ticks only on a real tap, so drags, long presses and results can't tick.
Revisit if: Safari ships a web haptics API.

### Haptic overlays sit inside their control
2026-09-28 · agent · app-wide
`HapticTap` (`src/components/ui/haptic.tsx`) puts its switch inside the button, radio or switch it ticks for, as `@haptics/core` does: the finger has to land on a real switch, and only the control can hold one under it. axe's `nested-interactive` rule flags that. The overlay is `aria-hidden`, out of the tab order and rendered on iPhones only, so `haptic.test.tsx` pins the finding to the overlays rather than hiding it.
Revisit if: a transparent `<label>` for a hidden switch proves to tick on iOS 26.5+ (it would clear the rule), or Safari ships a haptics API.

### The segmented control stays a radio group
2026-09-28 · agent · app-wide
On Base UI, `SegmentedControl` is `RadioGroup` and `Radio`, not `ToggleGroup` as the iPhone plan sketched: on Radix it was already a `radiogroup` of `radio`s, and it stays one for screen readers and tests. Arrow keys now choose as they move, as radios do (before, they only moved focus).
Revisit if: a choice is too costly to make on every arrow press; that one gets its own control.

### Motion through view transitions
2026-09-28 · owner · app-wide
The owner "would totally love to have great support for view transitions and all those animation improvements". The goal: navigations move, with one set of motion tokens (durations and curves), direction for Back and Forward, shared elements where something grows into its page, and Reduce Motion honored everywhere.
Revisit if: a transition slows a navigation people repeat often.

### Navigation is instant; only a phone's push and pop move
2026-12-07 · owner · app-wide
"i'm not a fan of the view transitions with the fade. it'd just prefer instant. animations are okay in the app, i just want them to be good. hover animation between items is nice." So no navigation cross-fades: another product, another tab of one, every navigation on a desktop, and everything under Reduce Motion start no view transition, and the new page is simply there. A phone keeps its push and pop (the page slides in from the right and back, a course row growing into its header), which move in space rather than fade. (changed 2026-12-21, agent: opening a course is one movement. The course row no longer grows into its header, and nothing slides in the drawer while the drawer itself moves: a course opened from a full or a resting drawer is the drawer's own drop or rise with the details already in it, and its Back is the reverse. Three things moving at once read as a pile-up: the page, the title and the drawer, then the week scrolling after them. The push and pop themselves stand.) Animation inside a page (the hover highlight, sheets, the drawer, the scheduler's own panel slide) stays where it helps. This narrows "Motion through view transitions" above. (changed 2026-12-18, agent: "the scheduler's own panel slide", in the list just above, is gone on a desktop: course details and the other drill-ins are simply there. It slid 8px and faded for `--dur-base`, so it was the one navigation left that faded. This is the agent's reading of "not a fan of the view transitions with the fade"; the owner didn't name this one, and it's theirs to reverse: give `Layer` in `src/features/schedule/sidebar.tsx` its slide back.)
Revisit if: the owner wants a phone's push and pop instant too (return null for them in `~/core/routing/view-transition`).

### The sample grows into the app
2026-12-21 · owner (the ask), agent (how it moves and when) · one feature
"what if clicking on view schedule is a clean animation/into the terpsicle 'app' itself so it doesn't feel like you're entering something separate from the marketing page?" So a link from `/` into a product grows the page's sample of the app until it's the app: the one exception to the entry above. (agent: everything else here, and anyone may change it in a PR that says why. It runs for `--dur-push` on `--ease-sheet`, at any width, while the words around the sample fade. The app is under the sample's picture from the first frame, live, so nothing swaps at the end. It's only on the way in, never on the way back, and with no sample on screen, under Reduce Motion or in a browser without typed transitions the page is simply there. It never costs a wait: the scheduler's code loads once the page is idle and each other product's as its step comes up, code only; reaching for a link loads the page itself, with its data; and a click that beats them is a plain page load, where the server draws the app's loading screen in one round trip (`src/features/marketing/app-link.tsx`). Left to the router, that click showed nothing for up to four seconds on a slow phone.)
Revisit if: people press a link before its code has come often enough that few see it, or the sample stops looking like the scheduler.

### No accent bars down a block's left edge
2026-12-07 · owner · app-wide
"not a fan of these left edges it reminds me of early early ai slop." A colored stripe down a card's or calendar block's left side is out: a course's color sits in its tint, its dot and its border all the way round, and a quoted or summary panel gets a plain rounded hairline. Opening a course doesn't move the week either: the calendar keeps one line's room for its status line while there's nothing to say. And no text is readable only on hover: a clamped course description opens in place on a click.
Revisit if: a block needs a second color channel its tint and border can't carry.

### Course colors: six clearly different hues
2026-12-10 · owner (PR 429, review round 9) · app-wide
Two courses on one schedule must never be mistakable at a glance, so the course palette is six hues, orange, amber, green, blue, violet and pink, not ten: at a tint's lightness sRGB can't hold more than six 0.06 apart (deltaEOK), which is where side-by-side blocks stop reading as one color's two shades (measured in both themes; the ten were 0.026 apart, and cyan beside blue read as one). Fills stay 0.06 apart, rings 0.07, bars and dots 0.10 (`src/features/calendar/tint-palette.test.ts`). The four retired ids stay valid, since prefs and share links hold them, and paint as their nearest kept color (cyan and teal as blue, lime as green, indigo as violet: `RETIRED_COURSE_COLORS`), unless that color is already on the same schedule: then, per schedule at paint time (`resolveCourseColors`), the nearest color it isn't showing, taken in course-code order after the stored kept colors, so a saved cyan beside a blue never paints a second blue; the same goes for a four-year plan's departments. Pickers and new courses use only the six, and a schedule's first six courses get all six. A seventh or later repeats a color, chosen so that neither of its neighbours in the list wears it, then so that the course it shares with meets on the fewest of the same days; every placed block keeps its code, so a repeat is never the only cue. (changed 2026-12-11, review round 10, owner: "Course colours must be stable." Working colors out per schedule on every paint moved them: a seventh course recolored three others, and changing one recolored another. Now a course gets its hue once, when it's added, and that's stored (`nextCourseColor`): the least-used of the six on that schedule, then among ties not the hue of a course that meets overlapping or back to back on a shared day, then a quarter turn from the last course's, then palette order. Paints read the stored hue (a retired id as its stand-in, `paintedColor`), so adding or removing a course moves no other, a color change touches only its course, and a course's dot and ghosts ask the same picker its add does (`colorForNewCourse`), with the meetings of all its sections. Colors stay per course, not per schedule: a course already colored keeps its hue on every schedule, which can repeat a hue on a second schedule before six. The first load after this stores what round 9 painted for every saved course with no color or a retired one (`freezeCourseColors`, once per device, marked by the `colorsFrozen` settings row), so no saved schedule changes color; where two schedules painted a course differently, the one changed most recently wins. A four-year plan's departments, never stored, take the same picker in their biggest-first order.) (changed 2026-12-11, review round 12, owner: "a new course takes an unused hue while one exists; once all are used, never a hue that touches it on the grid. Preview hue = assigned hue and existing courses never change." Colors per course alone couldn't meet that: in a new schedule after the demo, CMSC131, CMSC351 and ECON200 kept the demo's hues, blue three times with amber unused and ECON200 blue beside CMSC131's blue. Now the picker ranks unused first, then clear of the placed section's neighbours, then least used (`nextCourseColor`), and a course keeps its global color on a schedule only where that passes the first two; otherwise the schedule holds its own hue for it in the plan doc (`Plan.colors`, synced with the plan, read before the global one by `planCourseColors`), so its other schedules don't change. A course with no color yet still gets a global one, unless another schedule holds it without one: then this schedule holds its own, so writing a hue never repaints a course on any other schedule (owner's condition). The field is optional and additive: rows from before it parse with none, a build that doesn't know it drops it rather than refusing the row (zod strips unknown keys), and sync's push validation (`PlanDocSchema`) and D1 keep it. Picking a color changes the schedule's own hue where it holds one, else the global one. "Save a copy" of a shared link stores every course in the hue the shared view showed, as global where the reader has none and the plan's own where theirs differs. Todo and Home read a main plan's own hues over the global ones. Agent's call: a plan-scoped map rather than a color per `PlanCourse`, so switching a section, which rebuilds the course's entry, can't drop it.) (changed 2026-12-18, agent: the light theme's fills are softer and no longer one lightness, pink a step deeper than the rest, since sRGB can't hold six 0.06 apart at one lightness that soft. The distances, and 1.25:1 off the page, are unchanged.)
Revisit if: people with seven or more courses can't tell their repeats apart, which would want a second channel (a pattern), not a closer hue.

### Features teach themselves where they're rare
2026-12-07 · owner · app-wide
"i want people to learn these extra features through the app experience. alerts will likely not be a frequent user action, separated by semesters, so more context for the user the better." So a term's first seat watch opens a short explainer before it starts: what it does, the address it emails (and notifications where they're on, per Settings), and where to change that; later watches that term are one click with Undo, as before. And the public MCP server has a page, `/agents`, linked from every menu's About items and the reading pages' footer: "making info about the MCP stuff could be nicer, somwhere in the UI".
Revisit if: explainers start stacking on everyday actions, or the MCP server gets write tools (the page's "What it can't do" changes with them).

### The scheduler's sidebar starts its own view transitions
2026-09-29 · agent · Schedule
How "Motion through view transitions" (above) is built: TanStack Router's `defaultViewTransition` animates every navigation (`src/lib/view-transition.ts`), but the scheduler's sidebar follows the history itself so a click answers before the route's chunk arrives; by the time the router starts its transition the sidebar has already moved, and both snapshots would be the new view. So a move inside the scheduler starts its transition from the history listener (`historyFollower`), renders the new view in the transition's update, and the router leaves every move inside the scheduler to it. A move that lands while an earlier one is still waiting to render skips that one, so a quick Back never plays a push of the old view over itself; leaving for another product, the sidebar holds its place until the next product renders. (changed 2026-12-21: where the push or Back moves the drawer, no transition starts at all: `holdTransitions`, asked through `movesDrawer`, `src/components/workbench/drawer-return.ts`.) This is phones only: while a transition plays, Chromium hit-tests every point to `<html>` whatever `pointer-events` says, so on a desktop, where the calendar is clicked block after block, the scheduler runs none and keeps its own panel slide (`--dur-base`). Everything else is the router's. A replace (the app correcting its place) never animates. Browsers without transition types (Safari before 18.2) get no transitions, rather than the router's untyped cross-fade on every navigation, search typing included. (changed 2026-12-07: Reduce Motion starts no transition at all, per "Navigation is instant; only a phone's push and pop move" below.) (changed 2026-12-18: the desktop's panel slide is gone too, so a drill-in there is instant. That's the agent's reading of the owner's "not a fan of the view transitions with the fade", and the owner's to reverse. The desktop still starts no view transition, for the reason above.)
Revisit if: the sidebar renders from the router's matches (then the router's transition covers it too), or TanStack Router starts view transitions at history-change time.

### The page behind a sheet scales back from the root
2026-09-28 · agent · app-wide
Every route renders inside `SheetIndent` (Base UI's Drawer provider and indent, in `src/routes/__root.tsx`), so any kit sheet scales the page back on phones; toasts stay outside it. While it's scaled the page is a containing block, so a fixed element inside it is placed against the page: full-screen shells don't notice, a scrolling page's fixed bar would move. A sheet with detents dims the page at medium and large alike, where Base UI's default leaves medium undimmed (Maps).
Revisit if: a scrolling page gets a fixed bar that must hold still under a sheet (render it outside the indent), or a sheet wants an undimmed detent.

### The status bar stays default
2026-09-28 · agent · app-wide
The installed iPhone app keeps `apple-mobile-web-app-status-bar-style` at `default`, not the `black-translucent` the iPhone plan named: black-translucent always draws the status bar's words in white, which vanish on light paper. With `default` the app starts below the status bar, which iOS 26 paints in the app's theme-color, and that color now follows the picked theme. The page is still `viewport-fit=cover`, and the bars pad by the safe areas, so switching later is one tag.
Revisit if: iOS lets a translucent status bar's words follow the page's theme, or the owner wants the bar under the status bar in dark only.

### Use the platform first
2026-09-26 · owner · app-wide
Lean on TanStack Start and Router, Cloudflare and our libraries before building infrastructure ourselves ("i shouldn't have to worry about the page load things"). The scheduler's panel registry, `lazyPanel` and URL sync move to real nested routes in `v2/schedule-routes`.
Revisit if: the framework can't do something; say what in the PR.

### TanStack Query for server data and its caching
2026-09-28 · owner · app-wide
"we should *absolutely* be relying on tanstack query as its the standard thing for all of this… tanstack is our friend." Every copy of server data (published `/data` files, `/api` answers) goes through a `queryOptions` factory and the one `QueryClient` in router context: its stale times, refetch on focus, polling (`refetchInterval`), retries, optimistic mutations and persister, not hand-rolled ones. Local-first data (plans, four-year docs, synced prefs in Dexie, and the sync engine), URL state and UI state stay out. Areas move over one PR at a time, review numbers first. (changed 2026-10-04: every area has moved, the admin pages and pins last; what stays out on purpose is that local-first data and the sync engine's pull timer, Chat's live socket (which writes into the cache), the calendar feed's secret link, writes with nothing cached to read, URL and UI state, and Reviews' own reads while Reviews is on hold.)
Revisit if: never on its own.

### The query cache persists published data only, per query
2026-09-28 · agent · app-wide
The disk copy is TanStack's per-query persister (`experimental_createQueryPersister`) over its own IndexedDB database, `terpsicle-query`, one row per query, busted per schema family. Only published-file factories opt in; nothing per person is written (Todo never is). The whole-client persister would rewrite about a megabyte of catalog on every change.
Revisit if: the persister's API leaves `experimental_`, or something per person needs to work offline.

### The catalog crawl runs every two hours
2026-12-05 · agent · app-wide
New courses, dropped courses and course text (title, credits, prerequisites) change only on the catalog crawl, so it runs every 2 hours instead of 6: a course Testudo adds shows within about 2 hours. That's about 650 more Testudo requests an hour, under the seats job's own; sections, meetings and seats stay on the 5-minute seats job. The 2026-12-05 audit (docs/ACCURACY.md) saw 11 departments' course text change in one 6-hour window.
Revisit if: Testudo slows down or limits us, or the drift check shows course-level changes are rare enough for longer.

### One tab polls seats for the browser
2026-09-29 · agent · app-wide
The seat poll is the manifest query's `refetchInterval`, paused while the page is hidden. Visible tabs queue for a Web Lock per term and catalog format (`terpsicle:seat-poll:<kind>:catalog@<version>:<term>`); only the holder polls, and it posts each manifest on the `terpsicle:catalog` BroadcastChannel, which the other tabs put in their own cache (newer only). A hidden, closed or out-of-date tab gives the lock up, and so does one whose last three polls failed. Without Web Locks every visible tab polls. Two visible windows would otherwise ask twice a minute, and switching tabs would refetch in each.
Revisit if: another poll (the bell) needs the same, or TanStack ships cross-tab dedupe.

### Our modules have no side effects on import, in the browser's build
2026-09-29 · agent · app-wide
The client build tells Rolldown that every module under `src/` has no side effects when imported (`vite.config.ts`, `treeshake.moduleSideEffects`), so a module none of whose exports is used is left out: a barrel like `~/core/schema` no longer brings every schema along. It cut every page, `/` by about 9 KB. Code that must run on import (a registration, a listener) lives in a module whose exports are used, as `activity-log-boot.tsx` does; never in one imported only for its effect. `scripts/check-imports.ts` flags a bare `import "~/…"` or relative one outside tests and stylesheets, since dev (which doesn't tree-shake) would still run it.
Revisit if: something needs a bare `import "~/…"` for its effect.

### Back and Forward undo navigation
2026-09-26 · owner · app-wide
Whatever a person expects Back to undo (the open course, the tab, a filter, a chat room, a settings page) lives in the path or search params and pushes a history entry. Transient UI never pushes, and typing in search replaces. The browser's Back and the in-app Back are one thing.
Revisit if: a view needs state that can't fit in a URL.

### Words: contractions, and "View" links
2026-09-26 · owner · app-wide
Copy uses contractions everywhere ("It's supposed to feel a little personal"). Links between products read "View schedule", "View reviews", "View chat", never "Open in Reviews".
Revisit if: never on its own.

### Relative times read "3 hours ago", from one helper
2026-09-28 · owner · app-wide
"stick with '3 hours ago'. we should likely have shared helpers for things like this across all the tabs." Every relative time comes from `relativeWords` ("just now", "3 minutes ago", "3 hours ago", "yesterday", "3 days ago", then the date), and every span of time from `spanWords` ("3 hours"), both in `~/core/words`. No "3 hr", "3 h" or "2m", the bell's meta line included.
Revisit if: a place truly can't fit the words; add a named compact variant beside them, never a private copy.

### No backward compatibility yet
2026-09-26 · owner · app-wide
The app isn't public, so old share links and routes can simply change.
Revisit if: Terpsicle launches publicly.

### The brand is Ink
2026-09-26 · owner · app-wide
The Ink variation with grain, Flexoki colors and Bricolage Grotesque, square corners with small offset shadows; a black box never gets a black offset. The marks are the owner's pixel drawings (below), kept as swappable data. Tokens are in `docs/DESIGN.md` §7.
Revisit if: the owner refines the brand.
(changed 2026-12-05, owner: the hybrid direction, `docs/design/hybrid.md`. Rhea's radius scale and soft shadows replace square corners and offsets, Geist replaces Bricolage, and the app drops its grain; Flexoki colors and the marks stay (#324, #329).)

### The owner's pixel marks, on Flexoki 600 tiles
2026-09-28 · owner · app-wide
Six 9×9 pixel marks, "exactly" as the owner drew them: a black umbrella tile for Terpsicle, and each product's glyph in white at 100% and 50% on its Flexoki 600 tile (Plan's green and Todo's yellow moved to 600 too). The 1-unit offset is optional: the bar and menus keep it, and the app icons and favicon are the umbrella's tile alone, no offset. In dark, the umbrella's black tile takes a base-600 keyline (the page is black too). Glyphs are graphics, held to 3:1 (Todo's white on yellow-600 is 3.5:1).
Revisit if: the owner redraws a mark; change its rows in `src/lib/brand/marks.ts` and run `pnpm tsx scripts/build-icons.ts`.

### Beta, and a coffee link
2026-09-28 · owner · app-wide
The account menu's About group says "Beta: Terpsicle's still in active development, so things may change." (changed 2026-12-21, owner: "want to call it \"beta\" instead of \"early access\"? this feels like we've graduated out of alpha". The marketing page's chip says "Beta" too.) (changed 2026-12-18, agent: it was a chip beside the wordmark, one more thing in a bar that should be calm.) A coffee button beside Feedback opens a short note and links to https://buymeacoffee.com/zsrobinson ("figured it couldn't help"). It never opens by itself and never asks twice. (changed 2026-09-30, owner: "let's also rework the text of the support thing to be a little less focused on 'the developer' and more about just supporting terpsicle, remove 'me'." It's "Support Terpsicle", its note reads "Does Terpsicle help you out? A coffee helps keep it running and growing." and its link "Buy Terpsicle a coffee".)
Revisit if: Terpsicle leaves beta, or the owner drops the coffee link.

### Free, with no billing
2026-10-04 · owner · app-wide
Terpsicle is free: no paid plans, no billing and nothing held back for paying. The coffee link ("Beta, and a coffee link") is the only money it asks for.
Revisit if: hosting costs outgrow what tips cover.

### One sync slot in the bar, and a glyph per kind of sync
2026-10-05 · agent · one feature
Schedule, Plan and Todo show where their data is in one place, the bar's sync slot (`SyncSlot`, first in the bar's status): a glyph, then a word from 1280px, with the whole sentence in its tooltip. A cloud means your plans with your account ("Saved", "Saving…"); a monitor means Plan's four-year plan in this browser ("Saved in this browser"); a calendar means Todo's sync, whose state is the ELMS feed's ("Sync", which opens it). The calendar and "Sync" replace Todo's cloud, so the same glyph never means two things. On a phone's bar, Schedule's and Plan's slot is words for screen readers only (the account menu has the line); Todo's stays, as an icon, since it's the only way into its sync.
(changed 2026-12-07, the product model's §6.1, `v3/frame-paints-once`: Schedule's, Four-year's and Todo's slot is the **save dot**, an 8px dot in a 24px slot kept from the first paint, in three shapes: saved (filled), saving (a pulsing ring) and not saved to your account yet (a hollow ring: offline, a failed save, a full account). Its sentence is its tooltip and the account menu's line; a click opens a popover with what to do (Google's button signed out, "Try again" after a failed save). On a phone it shows when you're signed in, from the first paint, where it can go hollow (offline, a failed save) in place; signed out, your changes are always saved in this browser, so it takes no room unless something isn't saved (reviews rounds 9 and 10: neither an empty slot nor a bar that moves when the connection drops). Screen readers hear it either way. Nothing else in the bar says offline. Todo keeps its calendar and "Sync" for ELMS beside it.)
Revisit if: a fourth kind of sync arrives, or the bars run out of room at 1280px.

### Sign in with Google, UMD only
2026-09-26 · owner · app-wide
Google only, with `hd` exactly `terpmail.umd.edu` or `umd.edu` and a verified email; no magic link. Real names come from Google at every sign-in and aren't editable here; pictures aren't collected at all ("No profile pictures", below). People are keyed on their directory ID.
Revisit if: UMD changes its Google domains. (changed 2026-09-28: no pictures)

### No profile pictures
2026-09-28 · owner · app-wide
"it doesn't seem like profile pictures sync from google at all, but i actually think that's a good thing and we actually shouldn't do that. because of that, we can just remove any need to support or store them at all." Terpsicle doesn't fetch, store or show Google's picture; everyone is an ink monogram of their initials. Migration 0021_no_pictures nulls `users.picture_url` and `picture_key`, and 0022_drop_unused_columns drops them once no older build reads them, and the daily job empties R2's `avatars/`. `CHAT_PROTOCOL_VERSION` went to 2, since message authors lost `picture`.
Revisit if: never on its own.

### Sync is on whenever you're signed in, grades included
2026-10-04 · owner · app-wide
Signed in, everything you make syncs to your account: plans, settings, four-year plans with their grades, and Todo's tasks. There's no switch to sync less. Signed out, it all stays in the browser ("Schedule works signed out"). This closes the flagged "plain server-side storage" call (V2.md §5.1) and V3.md §2.5's "Confirm grades sync"; how it's stored is the next entry.
Revisit if: never on its own.

### Synced data is encrypted on the server, with a key per account
2026-10-04 · owner · app-wide
Each account gets its own data key, kept wrapped by a Worker secret, and every synced body and Todo task's text is sealed with it (AES-256-GCM through `src/server/security/seal.ts`, bound to its row). Deleting an account destroys its key, so nothing it sealed can be opened afterward, even from a backup of the database: the keys live in R2, apart from what they seal ("Account keys live in R2, apart from what they seal"). Keys made before 2026-10-05 lived in D1, so for them this holds only from 2026-11-04, when D1's 30-day Time Travel window has passed; until then the privacy page promises nothing about backups. The server can still decrypt, which is what lets Chat find your rooms from your main plan and the calendar feed read it, so we never call it "end-to-end", in copy, docs or code (CLAUDE.md, "Accounts and privacy"). Built in `v2/sync-encryption`. (changed 2026-10-05: it said D1's Time Travel could restore a deleted account's key for 30 days; the owner moved the keys to R2.)
Revisit if: a feature needs the server to read synced data in bulk, or the owner wants end-to-end encryption and gives up server-side reads.

### Your data comes out as one file and goes back in without replacing anything
2026-10-05 · owner · app-wide
"we should make sure we have options in settings to export, import, and delete your data/account." Settings' "Your data" downloads everything you own as one versioned JSON file (DATA.md §5.6), your class chats and the messages you wrote included, and never anyone else's. Adding a file is the first sign-in's union: what's here stays, what's new is added, a plan that differs comes in as a copy, settings keep your values; a preview shows what it adds first, and Undo takes it out. Seat watches, notification settings, Chat and reviews are in the file to keep, not to add back (agent's call: they're tied to a term, a device or other people).
Revisit if: people want to move seat watches or notification settings between accounts, or the file format needs a version 2.

### Privacy and terms: plain words, nothing to accept
2026-10-04 · owner · app-wide
`/privacy` says what we collect, why, where it lives, who else touches it, how long we keep it and how to delete it, written from the code. `/terms` is a short "how Terpsicle works": not run by UMD, as is with no warranty, where the data comes from, Chat's rules and its automatic filter, deleting your data, and how to reach us. Nothing asks anyone to accept either: no checkbox, no click-through and no "By signing in, you agree" line; the footers and menus link them, and that's enough. The owner held off on terms because they "felt like a big step forward... actually having 'terms' we establish with our 'users'", but wanted them "good". Both stay short, and "it's open source" is how people check what they claim.
Revisit if: a lawyer or UMD's Student Legal Aid Office asks for different wording, or Terpsicle starts holding content beyond Chat. (changed 2026-12-05, owner: no acceptance step anywhere, and `/terms` reads as how it works rather than rules.)

### Schedule works signed out
2026-09-26 · owner · app-wide
Sign-in is invited, never required, for the scheduler: "Sign in to join your class chats. Your plans sync too."
Revisit if: never on its own.

### A deleted account leaves nothing that names the person
2026-09-26 · agent · app-wide
After the week, the daily purge removes every row with the person's directory ID or addresses and their chat messages in every course object (there are no pictures to remove). Reviews and feedback stay with no author, and reports with a random stand-in reporter, since moderation counts them. `PURGE_LEDGER` must list every table.
Revisit if: moderation needs to tell that two reports came from one deleted person, or the owner wants a deleted account's held reviews dropped.

### LLMs only in moderation
2026-09-26 · owner · app-wide
Moderation (and grouping the owner's feedback in admin). No LLM feature anyone else sees. (changed 2026-09-29: the owner removed review summaries and their chips; see "No AI features in Reviews".)
Revisit if: the owner asks for one.

### AI features can be turned off
2026-09-27 · owner · app-wide
"some users really don't like AI. they should be able to disable our visible AI features like the reviews summarizer thing (which i really like, but again some prefer not to have it). there should likely be a little settings/dots thing on the box where it generates that allows you to disable them. then it should also appear in your account preferences." One pref, "Show AI summaries", on by default and following the account: in Settings, and as "Hide AI summaries" (with Undo) in every AI box's ⋯ menu. Off, no model is asked and nothing is left in the box's place. Every sparkles feature goes through `useAiFeatures()`. (changed 2026-09-29: Reviews' summaries were the only AI feature anyone saw, and the owner removed them, so the pref, Settings' "Show AI summaries" and `useAiFeatures()` went with them. A new visible AI feature brings the switch back with it.)
Revisit if: a visible AI feature returns.

### Moderation is model-first
2026-09-26 · owner · app-wide
Workers AI with Meta models screens reviews and chat; clean items publish on their own and only unclear ones reach the owner. Answers to graded work are held in reviews. Keep the human queue small.
Revisit if: the held share stays over 10% for a week.
(changed 2026-09-27: chat no longer holds answers, by the owner; see "Chat moderation is light, invisible and hard to spam".)
(changed 2026-12-05: nothing in chat reaches the owner, by the owner; see "Nobody reviews chat". The queue is Reviews' alone.)

### Notifications stay few
2026-09-26 · owner · app-wide
Web push and email, managed at `/settings/notifications`: chat mentions and replies (plus an optional digest), seat watches (push and email by default) and Todo's "Due tomorrow". Don't add more types.
Revisit if: the owner asks for one.

### Notifications arrive better, not more
2026-09-27 · owner · app-wide
The same types, delivered through an inbox (a bell in the family bar), grouped pushes with counts, one badge number (unread in the inbox), a private calendar feed for dates, quiet hours 11pm–8am on by default with seat openings let through, message text shown by default, and no caps on delivery (the owner: "we should deliver all notifs if we say we have notifs so that it doesn't feel broken"; grouping keeps a busy chat calm). On iPhone the sender's name goes in the title: the avatar style is native-only. The owner, on the design: "that design doc looks incredible for the notifications". Spec: V2 §6.7.
Revisit if: people turn quiet hours or the inbox off in large numbers, or iOS opens communication notifications to web apps.

### Calendar feed links are derived, never stored
2026-09-27 · agent · one feature
The feed's token is an HMAC of the person's id and a random nonce under the R2 key (`keyedHash`); D1 keeps the nonce and the token's SHA-256. Settings can show the link again without storing it, and "Make a new link" is a new nonce. Chosen over a stored random token (a copy of D1 would hold every link), sealing it with Todo's key (ties the feed to Todo's secret) and a new link on every ask (would break calendars already subscribed). V2 §6.7 "As built".
Revisit if: the R2 key is ever rotated (every link changes with it), or a Worker secret for links is added.

### The badge counts unread groups, not events
2026-09-27 · agent · notifications
A group's unread rows (a room's mentions, the replies to one message, a term's seat openings) are one inbox item, and the bell and the app badge count items: "3 mentions in CMSC351" is 1, like the one notification it is on the phone. Rows read together stay one item. Spec: V2 §6.7 "As built".
Revisit if: people say the number feels too low for a busy room, or the owner wants events counted.

### Owner alerts come through quiet hours, within 5 minutes
2026-09-28 · agent · notifications
Urgent moderation items (the spam guard, a serious safety category, a reported threat) push and email each admin whatever the hour: they have no settings, and some can't wait for 8am. The every-5-minutes cron sends them rather than each place that queues an item, so one alert an hour groups what came in between ("Held for you: spam in 3 courses") and an item decided before it goes never alerts. Spec: V2 §6.7 "As built".
Revisit if: the owner wants to sleep through them, or 5 minutes is too slow for a credible threat.
(changed 2026-12-05: chat queues nothing, so only Reviews can alert; see "Nobody reviews chat".)

### No session recording
2026-09-26 · owner · app-wide
No session recording anywhere ("creepy"): replay is off in code and in PostHog, and `/privacy` says so.
Revisit if: never on its own.

### Contact address is never plain text
2026-09-26 · owner · app-wide
Show "admin [at] terpsicle.com" and build the mailto link on click, in JS. Same rule everywhere the address appears.
Revisit if: spam stops mattering.

### The owner is the only admin
2026-09-26 · owner · app-wide
One admin and moderator, with a light `/admin`.
Revisit if: someone else moderates.

### Admins are a git-tracked file
2026-09-26 · agent · app-wide
`config/admins.txt`, one directory ID per line, instead of an env var, so changing admins is a reviewed commit.
Revisit if: admins change often.

### Previews sign in with test mode
2026-09-26 · agent · app-wide
PR previews and localhost use fixture people instead of Google (no wildcard redirect URIs, and previews run unreviewed code). Never on terpsicle.com.
Revisit if: Google allows preview redirect URIs safely.

### The JSON API is plain Worker routes
2026-09-25 · agent · app-wide
`/api/*` is a route table run by `src/server/api/router.ts`, not `createServerFn`: it runs in the worker test pool against real bindings, sees the raw request for rate limits, and keeps Worker types out of the app.
Revisit if: server functions gain those, or the table gets in the way. (changed 2026-09-28: the table is split by area, next entry)

### Each area owns its API routes
2026-09-28 · owner · app-wide
Each `src/server/<area>` writes its JSON routes in its own `api-routes.ts` table, and `src/server/api/router.ts` composes them, so products stop editing one shared file ("sure, if that would help reduce conflicts definitely"). A test holds each name to one area and snapshots every route's auth and limits.
Revisit if: areas start sharing routes, or the tables drift into different shapes.

### Folders follow TanStack Start's conventions
2026-09-28 · owner · app-wide
Shared views go in `src/components` (the kit stays `src/components/ui`), shared hooks in `src/hooks`, non-view code every product uses in `src/lib`, and the scheduler's shell is Schedule's feature, `src/features/schedule`; `src/app` is gone ("we should just be conforming to whatever best practices for tanstack router/start projects"; "if something isn't really a view, it'd make sense to pull it out"). Biome keeps the shared layer and the other products out of the shell.
Revisit if: TanStack's own layout changes, or `src/lib` grows big enough to want a folder per service.

### Page size is informational
2026-09-26 · owner · app-wide
Bundle totals are reported, not enforced; the never-eager rules (modules that must stay lazy) still fail CI.
Revisit if: first loads get noticeably slow.

### Public pages are cached at the edge, with hashed scripts
2026-09-26 · agent · app-wide
Pages whose HTML is the same for everyone (the public Reviews pages today) go out `s-maxage=600, stale-while-revalidate=86400` and Workers Cache keeps them, keyed by Worker version; signed-in requests are never stored. A cached page can't share a CSP nonce, so its policy lists its inline scripts' hashes instead.
Revisit if: a public page starts to depend on who's asking.

### Static pages don't pull in the app
2026-09-26 · agent · app-wide
`/`, `/privacy` and similar pages link to `/signin` rather than rendering the account button, and import auth modules directly, never through the `~/features/auth` barrel.
Revisit if: `v2/schedule-routes` makes route splitting handle it.

### Tooltips on controls, not on menu options
2026-09-27 · agent · app-wide
Every icon-only control on a page has a tooltip through `WithTooltip`, and one with visible words has none unless it adds a shortcut (changed 2026-12-18, agent: this said every control, which RULES §7 had already overruled and the inbox, Share and Feedback still followed); `e2e/tooltips.spec.ts` fails on an icon without one. The items of an open menu or listbox don't need one: their text is their whole label, the trigger that opened them has the tooltip, and one per option would cover the next. An item whose label doesn't say enough says the rest in its `note`, a muted line under the label that a finger can read too (changed 2026-12-18, agent: only a tooltip did); a tooltip (side `left`) is for what's worth knowing but not needed to choose.
Revisit if: people hover menu items looking for more, or the owner wants tooltips on every option.

### Hold ⌘ to see the keys, and ? for all of them
2026-12-07 · owner · app-wide
The owner picked 13C: holding ⌘ (Ctrl off Apple) alone for half a second shows a key badge on every control on screen that has a shortcut; letting go, any other key or press, or the window losing focus takes them away at once, and a hold in a text field never shows them. `?` (not while typing) opens Keyboard shortcuts, every shortcut grouped by product, closed with Esc. Tooltips keep their keys. A control's badge comes from its tooltip's `shortcut`, so the two never disagree; the list reads one registry (`src/features/keys/shortcut-list.ts`), which takes the scheduler's tabs and Plan's views from their own lists. Badges are a visual aid, hidden from assistive tech; the list is the accessible way in.
Revisit if: a held ⌘ shows badges people didn't ask for (⌘-heavy work in the app), or nobody opens either (`keys_shown`).

### Every kit control is 44px on phones
2026-09-27 · agent · app-wide
Below `md`, `Button` (every size), `SelectTrigger` and menu and select items are 44px, like `Input` and `SegmentedControl` already were. Pages don't add `max-md:h-11`. Chat, Todo and Plan had each hand-rolled this, and Schedule and Settings had 28–32px targets, so one product felt roomy and the next cramped. The cost is taller rows on phones (Problems' Switch, Generate's fields).
Revisit if: a phone screen can't fit its content at 44px, or the calendar's own controls need the same rule.

### One main plan per term, read everywhere
2026-09-28 · owner · app-wide
Each term has one **main plan**, synced, which Chat, Plan, Todo and the calendar feed read; other plans are drafts that only Schedule shows. The first plan of a term is main; Make main plan (tab menu, a draft's Courses panel, Chat's "Rooms from") has Undo; deleting the main plan passes main to the next tab; with one plan there's no mark. It replaces the chat plan and the linked plan. The owner, after watching a first-timer: "both him and i were a little confused … this just goes down to implementing your research into 'main plans'". Design: the main-plan canvas (V2.md §5.5).
Revisit if: people want different plans for different products in the same term.

### Now and Next on every term
2026-09-28 · owner · app-wide
Wherever a term is named, the term in session is tagged Now (ink border) and the next fall or spring Next (hairline); other terms get nothing. Both come from the academic calendar Plan uses, so every product agrees. Schedule is usually on Next and Chat and Todo on Now, and the tags make that switch visible.
Revisit if: the tags confuse more than they help in a first-time round.

### The settings doc writes `chatPlans` beside `mainPlans`
2026-09-28 · agent · one feature
The main plan map is the old chat plan map renamed. Builds from before it can't read a settings doc without `chatPlans`, so every push writes both, and a body with only `chatPlans` is read as `mainPlans`. No D1 migration.
Revisit if: no build older than 2026-09-28 is still in use; then stop writing `chatPlans`.

### Settings is a list of sections
2026-12-07 · owner (15B) · one feature
Settings is a list of sections, each its own page: Account, Notifications, Seat alerts, Travel times, Connected apps and Your data, at `/settings/<section>`. The bar's crumb reads Settings › the section: "Settings ›" always, the one way back to the list (no Back over the title), and the section's name once its title has scrolled out of sight (changed 2026-12-18: an agent's reading of "said once"; the owner's to reverse); on a phone the list comes first, and products link straight to their section (the account menu to Seat alerts, the legal pages to Your data). No two-column layout at any width: the list is a page and each section is a page, in the note-width frame. One list (`src/features/settings/sections.ts`) names them for the rows and the pages' titles. `/settings#watching`, in older seat-alert emails, replaces itself with `/settings/seat-alerts`. (changed 2026-12-18, agent, for the owner's "make everything feel very cohesive": the list and each section stand in the pages of words' 720px column, centred, under a visible "Settings" title, which replaces the hidden one; its rows are grouped under section headings, "Account and data", "Reminders and alerts" and "Schedule", none named for its only row.)
Revisit if: Settings grows past about ten sections, or a section needs another's controls beside it.

### A product's tab returns to where you were
2026-12-22 · agent's reading of the second audit's findings 6 and 7, for the owner to confirm · Frame
Schedule's tab reopened the course you'd left, and every other tab opened its product's own page: Plan and Reviews forgot where you were. Now each product's tab, phone and desktop, opens the last place you were in that product during this visit: its page, its search params that are state (Reviews' filter, Todo's course) and its scroll. Tapping the tab of the product you're on goes to its own page, and tapping again there goes to the top (Schedule's own page is the rail tab you're on, with the term and plan kept; Plan's is the view you're on, Progress, Search, Problems or Import, with no course or credit open over it and its filters kept). One mechanism for all five: the router records each product's last location (`~/lib/last-places`), and the tab links to it with the history entry's scroll key in its state, so the router's own scroll restoration brings the scroll back (`scrollKeyOf` in `~/core/routing`). The scheduler restores its own panels' scroll, as before. Places last for the visit. With none yet (a new visit, or a product not opened in it), a tab opens what a plain link to its product does: Schedule's, the rail tab and drill-in it saved (SPEC §3.13), as one history entry; Plan's, `/plan` at its top; Reviews', `/reviews`; Chat's, `/chat`; Todo's, `/todo`, every course's week. Schedule's tab tapped a second time opens its rail tab, which is then what it saves, so the next visit opens that rather than the course. Coming back to a drill-in is one history entry: only a page's first entry (a link from outside, or a new tab) gets its rail tab's view put under it, so Back from a course reached by the tab goes where the tab was tapped.
Revisit if: people expect a product's tab to start it over, or want places to outlive the visit.

## Schedule

### Schedule has five tools
2026-12-09 · owner · one feature
"Give Schedule five tools, not seven.": Courses, Search, Generate, Problems and Register, `1` to `5`. A tool earns its place on the rail when the canvas changes while you use it and you come back to it (docs/PRODUCT-MODEL.md §2.1, "The rail test"). Blocks is Courses' last group, since a block is a thing in the schedule like a course; Travel is Problems' second group, Walks, since it's the same check read the same way. A block's form and Walk settings are drill-ins. `/schedule/blocks`, `/schedule/travel` and saved prefs that name either go to the tool each moved into. Problems' count is still its problems, never its walks.
Revisit if: people can't find their blocks or walks once they aren't tools, or a sixth tool passes the rail test.

### Inside Schedule they're called schedules
2026-12-10 · owner · one feature
Zach: call them schedules. Schedule's copy says "schedule" for a term's named set of sections: its tabs ("New schedule", "1 more schedule", "Make main schedule"), the main schedule and drafts, Generate's results, and where Chat, Todo and Home name the main schedule. New ones are "Schedule A", "Schedule B", "Copy of …"; names saved earlier ("Plan A") stay. Plan, the four-year product, keeps "plan". Code identifiers (`Plan`, `plans`, `plan/*`) don't change: copy only.
Revisit if: the owner renames the product or the four-year plan.

### Scheduler views are routes, kept mounted by the sidebar
2026-09-27 · agent · one feature
Each rail tab and drill-in is a route (`/schedule/search`, `/schedule/course/CMSC351?tab=search`) that the router splits, preloads and keeps in history. The sidebar renders their components itself instead of an `<Outlet />`, so panels and drill-in levels stay mounted (scroll, typed text, focus to return to). The term, open plan and Search's text stay in stores too (saved state, undo, a box that never waits on the router), written to the URL and following it on Back.
Revisit if: the router can keep an outlet's past matches mounted (React's `<Activity>` through it), or a view needs no memory across Back.

### Back, not breadcrumbs
2026-09-26 · owner · one feature
Drill-ins get one "Back" to where you came from; drilling course to course doesn't stack crumbs.
Revisit if: people get lost in deep drill-ins. (changed 2026-12-17, the owner's Dec 9 note, "clicking around to multiple just to check details out means you have like a million things in the history to click back through": one course's details for another, in Schedule and Plan, replaces its history entry, so Back and the browser's Back go to the tool you came from, not through every course you looked at. A deeper move, a course's connection, still pushes.)

### One section list, grouped by professor
2026-09-26 · owner · one feature
Every course, one section or ninety, shows the same section rows, grouped only by professor (no header with one), sorted by section code, and every row shows all its meetings. No lecture layer.
Revisit if: a course shape makes this unreadable.

### Add sections, bookmark courses
2026-09-26 · owner · one feature
You add a section (plus button on its row), never a course. Considering a course is "Bookmark". Full sections can be added; the plan's "full" problem offers "Watch for a seat".
Revisit if: never on its own.

### Seat watch is signed in
2026-09-26 · owner · one feature
Called "Seat watch" ("Watch for a seat", "Watching"), signed in, by push and email; signing in is part of the fix when signed out.
Revisit if: signed-out people ask for it.

### Seat alerts are decided once, then delivered from an outbox
2026-12-07 · owner (the goal), agent (how) · one feature
"now that agents could just do that work on behalf of a user, having alerts be really solid and dependable would be nice." A run records each alert as a `pending` row before sending, then delivers; failed emails are tried again 5, 10, 20 and 40 minutes later and then kept as `dead`; a retry first checks the watch still stands and the seats are still open (DATA.md §7.1 Delivery). At least once: a run that dies after sending but before recording can send a second email, which beats none. Push stays best-effort.
Revisit if: people get duplicate seat emails, or the Email Service offers its own idempotency key.

### Wildcards, one matcher
2026-09-26 · owner · one feature
Generate and Plan take `CMSC4XX`-style patterns and GenEd wildcards ("any DSHS"), through one shared matcher in core. (changed 2026-09-28: every course search box reads patterns through it too, and a short one is a prefix, so "cmsc4x" is CMSC4XX; owner: "x's should be treated like wildcards".)
Revisit if: a third product needs them differently.

### One course search in every product
2026-09-28 · owner · app-wide
"Course search bars should be unified somehow … so that familiarity carries over." Schedule's Search, Plan's Search and Generate's course field share one engine, box, chip line, result row and set of keys; each matches on the data it has loaded and says nothing about what it lacks. A new course search starts from `CourseSearchField` and `CourseResultRow`.
Revisit if: a product needs a search people use differently (Reviews and Chat's finders are next to move onto it).

### Search knows students' names for courses, and puts regular ones first
2026-12-23 · agent · app-wide
"cs 216", "orgo" and "compsci" found nothing, and "psych", "physics" and "marketing" opened with topics courses and graduate seminars. Search now reads a short, hand-kept list of nicknames, only ones Testudo's own words can't match, and weighs text matches by course number: 100 and 200 level up, graduate and numbers ending in 8 or 9 down. An exact code or number still comes first, and nothing is hidden.
Revisit if: graduate students find their courses buried, or the list grows past what a person can keep.

### Filter tokens need no prefix, and only name chips
2026-09-28 · agent · one feature
A GenEd, a level ("400s") or credits ("3cr") typed in a course search becomes its chip on space or Enter, with no `is:` or `#` to learn (the owner asked for "DSNS" as typed). So only words that can't be a title's are tokens: GenEd codes that aren't departments, and numbers with their unit. "open" and "online" stay text, since titles use them.
Revisit if: people type a token by accident, or ask for Open seats and Fits my plan by typing.

### Sorting uses only what's loaded
2026-09-28 · agent · one feature
Search sorts by instructor rating and open seats with the seats file and whichever departments' PlanetTerp files are already loaded, never a fetch per row or per department (owner: "not extra network calls"). The rating option says how many departments it knows, and unrated courses go last.
Revisit if: people sort by rating often and find it thin; a small all-departments ratings file would fix it.

### Generate starts with the open plan's courses
2026-09-27 · agent · one feature
An untouched Generate form shows the open plan's courses (placed required, bookmarked optional), derived and never stored, so a list someone has changed or emptied always wins. It bends DESIGN §5's "don't prefill" because these are the person's own courses, not guesses: an empty form with a disabled button read as broken to someone who already had a plan (QA round 1, S16).
(changed 2026-12-21, agent: `+` › Empty schedule starts Generate fresh, its draft and results gone with the schedule they were for; they came along to the new one and offered the old one's plans. Undo brings the draft back.)
Revisit if: people mostly clear the prefilled list before generating.

### A course in Generate's list opens its details
2026-12-23 · owner · Generate
"both sound sensible, you can see through them being shipped." A course's row under Courses to fit lit up under the pointer and did nothing when it was pressed. It opens the course now, as a course's row does in Courses and Search, and Back is the form as it was. A row with nothing to open (a level like CMSC4XX, a gen-ed, a course the term doesn't offer) doesn't light up (`ListRow`'s `still`); the arrow keys still stop on it.
Revisit if: people press a level or a gen-ed expecting the courses it can pick.

### Generate's chips: filters take out, preferences rank
2026-09-28 · owner · one feature
"click on a chip to enable or disable that given factor … and maybe a double click for a 2x mattering for it, then cycling back to none. … the filters should also carry over some similar UI … but should be clear that they completely filter, not sort." The must-haves are filter chips (Search's square look, a funnel, "No…"/"Only…" words and how many plans each took out); the ranking is preference pills that cycle off → on → 2× → off. The same chips sit over the results, which re-rank live. A single click cycles all three (an agent's call on "double click"): it works on touch and with Enter or Space, and a click never waits to see whether a second one follows.
Revisit if: people miss the 2× state, or ask for finer weights.
(changed 2026-12-08, agent, per docs/PRODUCT-MODEL.md §8 row 8: the chips are gone. Filters are settings rows, three showing and the rest behind More filters, and the preferences are one Prefer select; see "Generate ranks by one preference". Filters still only take plans out and Prefer only ranks, and both still re-run the results in place.)

### Add one generated plan at a time
2026-09-28 · owner · one feature
"i don't like the multiselect to add things. scrap that, instead should have an icon button as an arrow to see more detail about the plan … and at the bottom allow to 'Add as Plan A' or whatever the next default schedule name is." Results have no checkboxes; each row's arrow opens its details (every course and section, with ratings, grades, times, seats and walks), whose one action is "Add as Plan C". It opens the new plan, with Undo.
(changed 2026-12-23, owner, shown both side by side: "Fill the empty schedule". While the open schedule is empty, with no course on it placed or bookmarked, the action is "Add to Schedule A" and fills it; blocks don't count, being the term's. A first Generate used to make Schedule B beside the empty Schedule A the app had made, and A stayed the main schedule, so Home, Chat, Todo and Plan went on saying there were no classes. Nothing is compared with an empty schedule. Undo empties it again, with the results still there.)
Revisit if: people want several results at once again (the owner's "Generate from four-year plan" comes separately).

### Returning people skip marketing
2026-09-26 · owner · one feature
First visits to `/` see the marketing page; anyone with saved plans or a session goes to `/schedule`, and the installed app starts there.
Revisit if: the marketing page gets something returning people need. (amended 2026-12-21 by an agent, as its reading of the line above, not a change to it: the empty "Schedule A" the app makes when Schedule first opens isn't a saved plan, so only something of someone's own counts, `docs/V2.md` §2.) (changed 2026-12-22, an agent's change for the owner to confirm: Back or Forward to `/` shows the page instead of sending a returning person to `/schedule`. Opening Schedule once had marked everyone returning, so a first visitor who looked at the app could never get back to what they were reading. That's the browser's half: with a session cookie and the page not kept in the browser's back-forward cache, the Worker still sends `/` to `/schedule`, since it can't tell a history load from a typed one.)

### The marketing page: a week that gathers the products
2026-09-28 · owner · one feature
`/` is the round-4 "Guide" (version B): the hero shows the plain week, then one step per product beside one sticky screen of the scheduler, where each step's piece lands on the week as it scrolls by. Schedule's step shows the Problems tab. The demos are small and local: fix a problem by switching sections (the walking conflict first), watch a full section for a seat, send a message into a sample room, check off a due date. Words and structure: docs/DESIGN.md §8. (changed 2026-12-05, owner: plain, informative headings instead of the Guide's slogans; each step is headed by its product's name, and "Good to know" replaces the hand-offs and the closing line.)
Revisit if: the owner asks for another round, or a product's own UI moves far from its piece.

### No atom, no tangle on the marketing page
2026-09-28 · owner · one feature
The electron-orbit "atom" is rejected ("i don't like the atom idea even one bit"), and the detangle hero it followed is gone with its inline script. The strands concept stays out of the page's motion; motion is the screen gathering the products.
Revisit if: the owner brings the strands back.

### The marketing page loads its tooltips on first use
2026-09-29 · agent · one feature
`/` shows no popup but tooltips, so its controls get the kit's tooltip once a mouse moves, a key is pressed or something takes focus (`components/lazy-tooltip.tsx`); a finger never opens one. Each control is made anew inside its tooltip when the code arrives, after any press ends, keeping focus. About 30 KB of the first load (docs/BUILD.md §5).
Revisit if: the kit's tooltip gets small enough to carry, or someone notices the swap.

### Install prompt after key moments
2026-09-26 · owner · one feature
A dismissible dialog after the first sign-in, joining a chat or turning on a watch; remembered, with a long cooldown, never a banner, never when installed.
Revisit if: it annoys people.

### Share is a button, not a tab row
2026-09-28 · owner · one feature
Sharing moves out of the Export tab to an outlined "Share" button at the top left of the calendar (Plan's semesters too), opening a popover with the link, Copy link and a note that the link is a copy held in the URL. The owner: "[icon Share] … opens a popover thing right below it". It opens from the family bar as an icon (see "One bar at the top"). (changed 2026-09-28: it was in a canvas bar of its own; the owner wanted one bar.)
Revisit if: people don't find it.

### Share: link, picture or calendar
2026-12-07 · owner (Round 5, 20B) · one feature
Schedule's Share popover keeps the link, Copy link and the note, and adds the week under them: a small preview, "Copy picture" (a PNG of the week in the theme on screen, plan name and term on top, drawn on a canvas from `weekPictureLayout` in core) and "Add to calendar" (the Register tab's .ics, disabled with a tooltip until the term's dates are published and the plan has a class) (changed 2026-12-18, agent: the reason is a line under the buttons; RULES §7, a worded control has no tooltip. The owner's to reverse.). The popover now opens on phones too, instead of the share sheet straight away: there "Share link" and "Share picture" hand off to the sheet. Agent defaults: the picture is drawn as the popover opens, so a phone's sheet gets the file within the press; Copy hands the clipboard a promise of the PNG (Safari takes nothing else); where the clipboard can't take a picture, or refuses it, the PNG downloads. Plan's four-year share gets the phone behavior only. This brings back the image export SPEC §1 once left out.
Revisit if: people still want the sheet on the first tap, or ask for blocks or rooms in the picture.

### Export is now Register
2026-09-28 · agent · one feature
With Share gone, the tab is registration day's checklist (the owner: "the registration/alerts checklist"), so it's "Register", `/schedule/register`, id `register`. Saved prefs and old links saying `export` read as `register`, and `/schedule/export` redirects. The .ics stays, as its second part.
Revisit if: the tab grows past registration.

### Registered is part of the plan
2026-09-28 · owner · one feature
A section marked Registered isn't a problem for being full, nearly full or restricted (the owner: "we report it as a problem for a section being full, even though we're actually registered for it"), and a fix never switches it away. It's the plan's `registered`, synced and undoable, not a per-browser note (agent: the old checklist ticks move in with Dexie v5). A plan doc differing only in it is different work in a conflict, so a copy is made rather than a mark lost.
Revisit if: people want Registered per term rather than per plan.

### Removing a course drops its Registered mark
2026-12-23 · agent · one feature
A course added again later came back marked Registered, with its seat and restriction problems quietly hidden. Now the mark goes with the course, and Undo brings both back. Switching its section or bookmarking it keeps the mark, since you may be trying things out on a schedule you're registered for.
Revisit if: people remove and add a course to rearrange, and miss the mark.

### A blank click ends browsing sections
2026-09-28 · owner · one feature
While a course's sections show on the calendar, a click or tap on empty time closes the course, as Esc does, and doesn't start a block ("clicking on a blank part of the schedule should exit the view instead of trying to draw a block"). Blocks are drawn only with no course open.
Revisit if: people want to block time while comparing sections.

### Plan's credits: the bar says the number, the sidebar's foot the rest
2026-10-05 · owner · one feature
The owner left it to us ("do whatever makes sense"). From 1024px the family bar's status says Plan's credits ("104 of 120 credits"), so the sidebar's foot drops that headline there and keeps what only it has: the progress bar and "52 earned · 12 in progress · 40 planned", over the degree-audit line. From 769 to 1023px the bar has no room for the credits, so the foot says the headline too. Dropping the whole foot at 1024px would have lost the breakdown, which nothing else on the page shows; keeping it whole said the same number twice on one screen.
Revisit if: the bar's credits move or get a breakdown of their own. (changed 2026-12-08: the product model, `docs/PRODUCT-MODEL.md` §3 and §4.2 rule 5, moves the credits out of the bar to the summary line on the canvas, their one home, at every width; the sidebar's foot keeps only "52 earned · 12 in progress · 40 planned" and the degree-audit line.) (changed 2026-12-23 by an agent, for the owner to confirm: the canvas's summary line is gone too. The credits' one home is the head of Overview: "Plan's two tools: Overview and Search".)

### Four-year plans share by link, versioned
2026-09-28 · owner · one feature
Plan gets the same Share, for advisors: the plan is in the URL (the owner: "continue storing the data in the URL … think about versioning"), opening read-only at `/plan/shared` without an account, with Save a copy. Grades never go in a link. The version is a prefix outside the compressed JSON, with a wire schema and decoder per version kept for good (agent), so a newer link is recognized unread and an old one always opens. Compression is fflate's raw deflate, as the scheduler's links use, since it's synchronous and runs in core's tests (CompressionStream would make the codec async for no gain).
Revisit if: links get too long for email or chat, or the server needs to read a plan.

### Plan sync saves whole docs
2026-09-26 · agent · one feature
One JSON doc per plan with a rev and compare-and-swap. A conflict never merges: the server's copy stays and the local one becomes "<name> (copy)". (changed 2026-10-04: it said "plain server-side storage"; the owner chose encryption with a key per account, "Synced data is encrypted on the server, with a key per account".) (changed 2026-12-23, agent: a device keeps the bodies it sent and got no answer for, up to ten, in `syncDocs.sent`. A server copy that exactly matches one was this device's own save, not a conflict. Any other difference still makes a copy.)
Revisit if: people hit conflicts often.

### Four-year plans sync through the scheduler's engine
2026-09-27 · agent · one feature
One engine, one pull cursor and one set of flags for plans, settings and four-year plans. It runs on whichever page is open (the scheduler, or Plan at `/plan`) with that page's store, and keeps the other product's docs in IndexedDB, so neither page can skip a kind and lose it. (changed 2026-09-27: Settings, Reviews and Chat run it too while signed in, with no store, for the synced prefs.)
Revisit if: a third product needs sync, or loading the whole engine on Plan costs too much.

### Other products' prefs ride the settings doc
2026-09-27 · agent · one feature
Prefs that aren't Schedule's (AI features, Chat's room rules seen) are one `prefs` object in the settings doc and one `prefs` row on the device. It's loose, so every build carries keys it doesn't know, and a conflict settles it per product key, like a course's color. Schedule never edits it but always pushes it whole. Every page reads a localStorage copy (Reviews loads no IndexedDB up front), which whatever writes the row keeps current.
Revisit if: a pref needs merging inside its own key, or a pref must be read on the server.

### Account keys live in R2, apart from what they seal
2026-10-05 · owner · one feature
Each account's data key, sealed under the Worker secret `USER_DATA_KEY`, is one object, `keys/<userId>`, in the private R2 bucket `terpsicle-user-keys` (binding `USER_KEYS`; DATA.md §7.7). D1's Time Travel can put the whole database back as it was at any minute of the last 30 days, but R2 keeps no earlier version of an object, so once the purge deletes the key, the rows it sealed stay unreadable even if a restore brings them back. The cost is one R2 read per request that opens synced data. "if that makes sense, go for it, it'd be good for privacy." (changed 2026-10-05, owner: the keys were `user_keys` rows in D1, which a Time Travel restore would bring back with the data for 30 days.)
Revisit if: R2 gains versioning or point-in-time restore that we'd turn on, or the read on each request shows up in latency.

### Logs keep no addresses
2026-12-05 · owner · app-wide
From the owner's privacy review ("go ahead with phase 1 and 2"): Workers Logs keep only what Terpsicle logs itself. Invocation logs, one entry per request with its full URL, are off, and `redact_query_string` drops the query from any URL that still reaches a log, since an address can hold a share link's plan, a calendar feed's token (`/cal/<token>.ics`) or an email-off key. Tracing stays off as before (`scripts/no-request-tracing.test.ts` checks all three). The privacy page says Cloudflare keeps error logs, not addresses.
Revisit if: debugging needs per-request logs; turn them on for a preview, never production.

### Seal what's left with each account's key
2026-12-05 · owner · app-wide
After a privacy review, the owner approved sealing the rest of what each account stores with its own key, "go ahead with phase 1 and 2", on one condition: "sync is still very important here i don't want any of this to impact the user experience", and no passkeys or extra steps at sign-in. Where a row must still be found or kept unique by a sealed value, it keeps a blind index instead: an HMAC under a key derived from the account's key (`indexForAccount`), so the same value matches for one account and never across two. A push endpoint, a long random URL, is kept unique across accounts by its plain SHA-256. Only what a cron must select or sort by stays plain (terms, dates, counts). Rows from before are read as they are until the daily job seals them in place, so nothing is lost. Push devices and seat watches came first (`0027`), then the notification inbox's words, then ELMS deadlines and imported items (`0028`), then own tasks' courses and times (no migration: the columns hold sealed text in place). The server still opens everything, so this is never "end-to-end".

Chat membership is kept only for people who open Chat (`0029`); the review's cost, "Chat would track only people who open it", was part of what was approved. Rooms list, count, offer for mentions and show joining only people who've opened a room; everyone else's own unread counts are worked out from their plans when asked and stored nowhere. Keyed hashes for the rows that remain were left out: the room's other members see those people by name anyway, so hashing them would hide little, and every room query would have to hash its sections first.
Revisit if: a feature needs to match one person's sealed value against another's, which a per-account index can't do.

### A fix says what it changes, and is offered once
2026-12-21 · agent · one feature
"Switch to 0201" gave no way to judge the switch without making it. A line under the button says the meetings that move and the seats, "TuTh 3:30pm, F 10am · Open 12" (`switchChange`, src/core/problems), and only what moves, since the rest of the week is on screen beside it. When one switch solves several problems, the first has the button and the others say "Switching to STAT400 0201 fixes this too." Seats are Testudo's own word, "Open 12". Undo is as before.
Revisit if: a switch often moves so much that its line wraps past two.

### Generate ranks by one preference
2026-12-08 · agent (docs/PRODUCT-MODEL.md §8 row 8) · one feature
Prefer is one select of six (Compact days to start), stored as the generator's preset, and nothing counts double: the six chips that cycled off → on → 2× and the "click again to count double" trick are gone, because the model found nobody reading the 2× state and a mix of weights hard to predict. Mixed weights from an old link (`prefer=compact,best-rated*2`) or a saved draft rank as their heaviest factor (ties to the earlier in the list), never as a mix; the generator, the MCP server and `RankBy`'s `custom` weights are unchanged, so a mix could come back without a migration.
Revisit if: people ask to weigh two things at once, such as "compact but best-rated".
(changed 2026-12-23, agent: each full section also takes a little off the score, `FULL_SECTION_COST`, whatever Prefer says. It's as much as 12 more minutes of gaps a week, so it only settles near-ties. Full sections stay a choice, but on Spring 2027's real seats the first schedules had 3 or 4 of them where others as good had none.)

### One thing floats over the week: the hint waits while a toast is up
2026-12-21 · agent, under the owner's "don't yell at the user" (DESIGN.md §5) · Schedule
The two share the foot of the week, and stacked they were two cards over the classes at once. While a toast is up the canvas hint isn't there; it comes back when the last toast has gone (`useToastUp`, src/components/ui/toast.tsx). A hint in use stays, with the toast above it: a color picked from its dot raises a toast, and hidden then, the dot lost its focus to the page. A toast has one place on a computer, the hint's own, centered on the canvas, and is as wide as its sentence needs, up to the canvas. On a phone neither floats over the days while sections are being picked: the hint of the moment is the drawer's note (the next entry), and a toast sits just over the tab bar, on the drawer, above a panel's pinned footer. A resting drawer is one 56px row, so a phone's toast is made to fit two lines in it (its button is 36px to see, 44px to hit), and a longer one comes down over the tab bar, never up over the week. At half it's over the panel's foot, where it can cover a row's button for the Undo window: the list scrolls out from under it, and the days can't. It never slides sideways: when the canvas's center moves, because the sidebar opened or shut or another product's page came, it's at the new center at once, and while a sidebar's edge is dragged it keeps its place until the edge is let go. This replaces "A toast sits above the canvas hint" (2026-12-18), which kept both on screen.
Revisit if: people lose a hint they were reading to a toast. (changed 2026-12-21 by an agent, on its own earlier "or a toast over the drawer covers what they tap next", which it did: a resting drawer is its one row, so for Undo's ten seconds the toast took every tap and swipe that would have raised it. Over a resting drawer the message is now the row itself: its words in place of the tool's, its Undo where Day | Week is, the grabber still over it, and a tap or a swipe from anywhere on it raises the drawer; a longer message makes the row taller, never over the tab bar. Raised, the toast is where it was, and the row it's about scrolls clear of it, with room at the list's end so the last rows can too. Schedule, Plan and Todo have it from the same `WorkbenchDrawer`. An agent's reading, the owner's to reverse. Revisit if: people don't notice what changed now that nothing floats up to say it.)

### On a phone, the drawer says what the week is showing
2026-12-21 · agent · Schedule
The canvas hint covered the sections it taught people to tap, in the little of the week a phone shows over a raised drawer. All of it moved to one line of the drawer, beside its grabber when it's up and on its row at rest (`useDrawerNote`, src/features/schedule/drawer-note.ts): "Tap a section to add it", "No set times" where there's nothing to tap, "Outlined classes are changes from Schedule A." over a previewed schedule, and "Tap a schedule to see it above" in Generate's results. The line beside the grabber was empty then, and beside Back a course's scrolled title took its place. The one-time hints still float on a phone, with the drawer at rest.
Revisit if: people open a course on a phone and don't find that its sections can be tapped, or don't know what a preview's outlines are. (changed 2026-12-21 by an agent: the line beside the grabber cost the panel a row of its own at half. It's now at the end of the Back row, where a course that has scrolled shows its code alone beside it, and the first line of Generate's results; a preview's says "Outlined classes are changes" without the schedule's name, which the bar has. A narrow window with a mouse no longer has Search's "Hover a result" there. An agent's reading, the owner's to reverse.)

### One hint at a time
2026-12-07 · owner (Round 5, 21B) · Schedule
"just do everything", taking Round 5's 21B: after the first visit's card, Schedule shows at most one hint, the first time something worth knowing comes up, in the canvas hint's place, with "Got it". Four, most pressing first: an overlap (Problems says which), a walk pill (it opens the route), a class on the week (a click gives its tools), and a plan of three or more courses with nothing registered (Register). Never a tour, never beside the first visit's card, and never over what the canvas is already saying (a course's sections, a previewed plan, Search or Generate). A hint is gone for good after "Got it" or once you do what it says, kept with the synced prefs (`hints`), so it's gone on every device once you're signed in. The choice is `chooseHint` in `src/core/hints`.
Revisit if: people miss a hint because another took its place for weeks, or a fifth hint is wanted (more than that starts to read as a tour).

### Schedule on a phone opens on the week, or the day while classes are on
2026-12-21 · agent · Schedule on phones
A phone opened on the day for every term (docs/design/hybrid.md §2: the day's list reads whole at 390px, where the week's blocks are 60px wide). That's right for "where am I next", and wrong for planning: in December the calendar said "Nothing on Monday" of a term that starts in January, and a class added on Tuesday changed nothing on screen. So a term whose classes aren't on opens on Week, and one between its first and last day of classes (`classesUnderWay`; not its exams) opens on Day. Whichever someone picks wins in every term, and this device keeps it (`UiPrefs.calendarView`), so opening a course or going Back never flips the view. A course's sections used to bring the week up by themselves; now that's the person's switch, and only a previewed schedule does. A phone narrower than 360px, or with large text, has the day alone, but for a course's sections.
The browser remembers which one it last showed, so the loading frame draws that one's skeleton (`data-boot-phone-view`). This is an agent's reading, and the owner's to reverse.
Revisit if: people in a running term keep pressing Week, or planners press Day.

### Schedule's week keeps its own place, not the router's
2026-12-21 · agent · Schedule
Opening a course moves a phone's week to its sections, and Back puts it back, unless someone scrolled it meanwhile or changed the section. The router's `scrollRestoration` records and restores anything scrolled in an entry, so it put the week back over the person's own scroll. It now leaves moves between the scheduler's own views alone (`src/lib/scroll-restoration.ts`): its panels stay mounted and keep their places anyway. Every other page is the router's.
Revisit if: the router can leave one element out.

### A phone's Day | Week switch is in the drawer
2026-12-18 · agent · one feature
On a phone, Schedule's Day | Week switch is in the drawer's corner: at the end of its resting row, and beside the grabber at half (not at full, which covers the calendar). It was at the top of each view, where the week's header row held nothing but the toggle, a row of a small screen spent on one control, and it sat somewhere else in the day's view, so pressing it twice took two aims. Now it's one place for both views and every tool. It's offered only when there's a week to switch to: a plan with no timed class (none yet, or only online sections with no set time) doesn't offer Week from Day, since its grid would be empty hours; a course's sections and a previewed plan show on the week's own grid. "No set time" moved from above the day's list to its end, as it already sits at the grid's foot. This is an agent's reading of the feel review, and the owner's to reverse.
Revisit if: people don't find Week, or the drawer's resting row needs its end for something else. (changed 2026-12-21 by an agent: raised, the switch is at the end of the drawer's first row, the tool strip or a drill-in's Back row, so the grabber's row is 20px and half a drawer shows 214px of panel at 390x664 where it showed 138. It's the same distance from the right edge as at rest. It's there at full too, where choosing a view lowers the drawer to half to show it. The menu that was at the strip's end, Undo and Redo, is the first two rows of the schedule's ⋯. While a message is up at rest, its Undo has the switch's place for those seconds. An agent's reading, the owner's to reverse.)

## Reviews

### Reviews as the place to look a class up
2026-12-23 · owner (the ask), agent (the design) · one feature
The owner asked for Reviews as it would be if "we were the new canonical thing" (the whole quote is under "A demo of Reviews at /reviews/demo"). What that changed, on the flagged pages and the demo alike, is the list below. Its first two items change earlier **owner** decisions, "Course pages work like PlanetTerp's" (the "Who taught it" list by term) and "Reviews pages: two columns from the top, no back link" (the outlined review box): they're the agent's proposal, and the owner's to confirm or turn down.
- **A course's page answers "who should I take it with?" first.** The wide column opens with its instructors side by side: who's teaching it next, then who has, each with their rating, their average GPA in this course and how its grades fell. That drops "Who taught it", the owner's by-term list, which listed a person again under every term they taught, with their GPA over every course.
- **One action under the rating.** "Write a review" is a button beside the page's number, with one line of what your plans know. The outlined box the owner asked for between the rating and the reviews is gone, and so are its placeholder and its signed-out wording.
- **Writing and reporting open over the page**, a dialog on a computer and a sheet on a phone, so what you were reading stays where it was. Edit, Delete and Report are in a review's ⋯ menu.
- **Reviews filter by rating** (`?rating=high|middle|low`), and a course's grades by term where they're known by term (`?term=`). Both are addresses the server renders.
- **An instructor's page lists their courses' grades** under their own, a row each, leading to their page for that course.
Kept from PlanetTerp, on purpose, so it's familiar: every review of a course on its page, never filtered to one instructor by default; the same star scale, average GPA and A to F bars; its slugs in the addresses.
Before the flag could go on: the nightly job would have to publish grades by term (only the demo has them, for CMSC351), and keep every PlanetTerp review again, not each course's newest three per instructor.
Revisit if: people look for who taught a course in one past term, which the list no longer says.

### Reviews link out to PlanetTerp
2026-10-05 · owner · one feature
"let's go with the first verison, linking out." From the day before: "i'd probably prefer that we don't have our own review pages if we're just displaying from planetterp, maybe just those little popover preview things… maybe the actual review pages and whatnot are hidden behind some sort of feature flag for now? i don't want to just delete all of that. and i kind of like the branding we have with the 'five tabs' even if the purple one is now just a link out to planetterp". The purple tab keeps its place among the five and opens planetterp.com in a new tab, with an arrow and the tooltip "Reviews on PlanetTerp. Opens in a new tab." (the phone's tab bar and the product menu too). Schedule keeps the reviews preview, credited to PlanetTerp and linking there. Our `/reviews` pages, writing and moderation stay in the code behind `REVIEWS_PAGES_ENABLED`, off in production and previews; their addresses answer a 302 to PlanetTerp's, and nothing of ours is written while they're off. Mock mode and e2e keep them on, so the code keeps running, plus one spec with them off. The report: "Reviews with PlanetTerp", version A (fb5).
Revisit if: phone users leave from the purple tab and don't come back (then the report's version B, a thin page of our own), or PlanetTerp asks us to stop showing its reviews. (changed 2026-12-17, the owner's Dec 9 pick, "Make Reviews a thin page inside Terpsicle": see "Reviews is a thin page in the frame".)

### No anonymous-reviews change while our pages are off
2026-10-05 · owner · one feature
The privacy plan's "Anonymous reviews" PR (no author on a published review, no editing after) isn't needed: with "Reviews link out to PlanetTerp", nobody writes a review here. Production had no live review of ours (one deleted) when the pages went off. "Anonymous reviews, signed-in writers" still holds for the code behind the flag.
Revisit if: our Reviews pages come back on.

### Anonymous reviews, signed-in writers
2026-09-26 · owner · one feature
Anyone reads; writing needs sign-in. Readers, moderation and the admin never see the author.
Revisit if: never on its own.

### Full reviews live at /reviews
2026-09-26 · owner · one feature
The scheduler's course details keep the numbers, the summary and a link; reading and writing reviews happen at `/reviews`. (changed 2026-09-29, by the owner: "maybe a little popover that's like a mini version/preview of the [reviews] tab, with the option to open the full one up too. that way you can quickly read through recent reviews and whatnot without leaving the schedule tab completely." Each instructor's "Reviews" button opens a preview, a popover (a sheet on phones): the rating, the grades sentence, the three newest reviews and "View reviews".) (changed 2026-10-05, owner: while our pages are off, full reviews live on PlanetTerp; see "Reviews link out to PlanetTerp".)
Revisit if: people don't find reviews from the scheduler.

### No AI features in Reviews
2026-09-29 · owner · one feature
"let's remove all AI features for reviews. we can add it back later, but i'm making that decision now. clean up anything that references it or relies on that." Gone: the review summaries and their theme chips, `review-summary` and `src/server/summaries`, the private copy of PlanetTerp's review text kept for them (`_jobs/planetterp/reviews/`), `SUMMARIES_DAILY_CAP`, their analytics events, and the "Show AI summaries" pref with its Settings row and ⋯ menus. Moderation still uses models; nothing a reader sees does.
Revisit if: the owner brings summaries back.

### Course pages work like PlanetTerp's
2026-09-29 · owner · one feature
"planetterp deprioritizes viewing results per course, not filtered by instructor... their main page for courses just groups by term and shows what professors taught it, their average GPAs (across all their courses). i want users who use our site to already be familiar with it because they've used planetterp before." A course's page shows every review of it, never filtered by default. Its side column, "Who taught it", lists each term newest first with everyone who taught it then, from our instructor history (`history/`, #221), so an instructor appears under every term they taught; whoever teaches it now is under this term, and anyone the history lacks is under the newest term PlanetTerp's grades know. Each has their average GPA across all their courses in the department's file and their rating; each name is the filter, their page for the course. (changed 2026-12-23, an agent's proposal in "Reviews as the place to look a class up", for the owner to confirm: the reviews are still every instructor's; who taught it is one list of people to compare, not a list per term, and each GPA is theirs in this course.)
Revisit if: a course's term list grows too long to scan (then fold the older terms).

### /reviews is Terpsicle Reviews, with PlanetTerp's front-page numbers
2026-09-29 · owner · one feature
"the whole app is free... if you're on that page and not signed in you've already proved that point." The page's title is the product's name, with no "free, no sign-in" line. Like PlanetTerp's front page it has recent reviews (ours and PlanetTerp's, newest first), grades across every course, and a row of counts (courses, professors, reviews, course grades) that counts up from 0 once when it comes into view, and doesn't move with Reduce Motion. The counts are PlanetTerp's data (the index's `totals`).
(changed 2026-10-05, owner: while our pages are off, `/reviews` goes to planetterp.com; see "Reviews link out to PlanetTerp".)
(changed 2026-12-18, agent, by the owner's "The site is Terpsicle, and its products go by their plain names": the page's title is "Reviews", as Home's is the date and Settings' "Settings", not "Terpsicle Reviews".)
Revisit if: our own reviews outnumber PlanetTerp's, so the counts should be ours.

### What Reviews knows you took
2026-09-29 · owner · one feature
Your classes come from the four-year plan's past terms (a transcript import fills them), which know the course but not who taught it, and from Schedule's main plan only for terms the Schedule of Classes still lists, which know the instructor. Where the instructor isn't known, Reviews asks ("Who taught you?", "Did you take CMSC351 with …?") and never claims. No copy tells anyone to build a past term's schedule: Testudo doesn't list old terms.
Revisit if: transcripts start carrying instructors.

### PlanetTerp's reviews fill on a page's first visit
2026-09-29 · agent · one feature
The nightly job stores at most 1,500 instructors' reviews a night, so for a while after a fresh start (and always on a preview, where crons don't run) the most-reviewed could show none. When an instructor's page finds none stored but PlanetTerp counts some, it asks `reviews/page` again with their PlanetTerp name, and the server fetches them from PlanetTerp once and stores them as the job would (`src/server/reviews/planetterp-live.ts`). Found with Magdalene Ngeve's page. (changed 2026-10-05, owner, "Reviews link out to PlanetTerp": gone, so PlanetTerp sees our nightly crawler and never our visitors. The job has been through every instructor since; a preview, where crons don't run, shows no reviews in Schedule's preview. While our pages are off the job keeps only each course's newest three per instructor, what the preview shows.)
Revisit if: PlanetTerp asks us not to call its API from page loads.

### Reviews pages: two columns from the top, no back link
2026-09-29 · owner · one feature
"having the 2/3 1/3 thing extend all the way to the top, with the 1/3 starting with that similar outline box to review them, followed by courses (which could really be selectable chips rather than a long list …), followed by grades." The wide column is the name, the rating box and the reviews; the narrow one is the review box, the courses as chips (each fused with an arrow to the course's own page), then grades (`SplitLayout`'s `top` and `after`; on a phone the grades come after the reviews). The rating box shows the number, the stars and the count, with no PlanetTerp notice or source ("we don't need the notice about planetterp or mention which site the review aggregate is from"); the math stays in its tooltip. No back link on any Reviews page: "the back location switches in ways you wouldn't expect". A course page's "Who taught it" draws a rule after each term's label, and the narrow column's type steps down: section, term, name, meta. (changed 2026-09-30, by the owner: "we should switch the purple review box with the 'took a class with?' box … we don't need that whole section with courses, actually. let's have it as a box to the left of the sorting dropdown, with all courses as the default select option. let's have a similar thing for 'all instructors' for the course page, but clicking on one of the options actually brings you to the instructor page with that course and sorting preselected. let's try to line up the start of the reviews section and the grade section vertically". The wide column is now the name, the review box, then the reviews with a course filter (instructor pages; "All courses") or an instructor filter (course pages; "All instructors", which opens that instructor's page with the course and order) left of the sort; the narrow one is the rating box, then the grades, which start level with the reviews (`SplitLayout`'s `after`), then a course's "Who taught it". The header says "Reviews in CMSC351 42", as the grades say "Grades in CMSC351". "Taught CMSC320, CMSC351 …" links each code, and "and more" opens the course filter. The narrow column's sections have no rules.) (changed 2026-10-04, by the owner: "only last thing i'd say is to not worry about 'grades' and 'reviews' starting at the same y-position since it creates a weird gap under the average review score. let's instead just have those two columns and things flowing naturally within them." Each column starts at the top and flows on its own: the grades sit right under the rating box, wherever the reviews start. On a phone the order stays the name, the review box, the rating, the reviews, then the grades.) (changed 2026-12-23, an agent's proposal in "Reviews as the place to look a class up", for the owner to confirm: the review box is a button under the rating, the grades follow it, and a course's instructors lead the wide column. Still two columns from the top and no back link.)
Revisit if: the narrow column crowds on a laptop screen.

### Account-dependent parts never show the signed-out state first
2026-09-30 · owner · app-wide
"there's a bit of a flash of un-signed in state on the reviews tab." The server's render is anonymous (for search engines and the edge cache), so a part that depends on the account (the review box, what you took, /reviews' narrow column, the bar's account) draws a placeholder of its size until the page knows, never the signed-out words. The account store remembers whether this browser was last signed in (`terpsicle:signed-in`, a yes or no, nothing about who), and a page draws that state at once while /api/me confirms: signed out, the signed-out parts; signed in, the placeholders until your reviews and plans are read.
Revisit if: pages render per person on the server.

### Instructors PlanetTerp doesn't know get a page from the history
2026-09-30 · owner (the page), agent (its address) · one feature
The owner asked that every instructor row be clickable: about 500 names in the instructor history join no PlanetTerp slug. Each gets our own page, the history page: what they taught in the department, term by term, and the review box (the first review mints their id, V2 §7.2). Nothing indexes these names, so the address carries the course it's opened from, `/reviews/<name>?course=CMSC351`, and the page reads that course's department history to find them. It's thin, so it's `noindex`, and it isn't in search or the sitemap.
Revisit if: they should be searchable or have a bare address; the nightly PlanetTerp job, which already reads every history name, can write the unjoined ones into the index.

### Review dates: PlanetTerp's by the day, ours by the month
2026-09-30 · agent · one feature
The owner asked for "the date for reviews, not just month and year". PlanetTerp's reviews show their day ("Sep 14, 2024", `<time datetime>`), as PlanetTerp publishes it. Ours keep the month (V2 §7.5): a review of ours with its day beside it would help someone who saw it go up tell who wrote it, and every reader-facing number and file already rounds to the month for that reason.
Revisit if: the owner wants days on ours too, knowing that trade.

### Reviews sort, and rate in half stars
2026-09-29 · owner · one feature
"reviews should likely be sortable, both by rating highest/lowest and latest/oldest … on the same line as reviews, aligned to the right. the count of reviews can be next to the word reviews itself." `?sort=latest|oldest|highest|lowest` (absent is latest) is a page the server renders; a rating order breaks ties newest first, and PlanetTerp's pages come from D1 in the same order. "users should be able to rate professors by increments of half stars using an intuitive and accessible input method": ratings are 1 to 5 in halves (`ReviewRatingSchema`), set with a slider over five stars (a star's left half is its half; the arrow keys move by a half). D1's `rating INTEGER` keeps 4.5 as a REAL, so there's no migration. Stars show fractions ("so 4.6 actually shows 4.6 stars colored in") in a gold that reads on paper (`--star`, `--star-line`), not the old brown.
Revisit if: people want to sort by course or by expected grade.

### /reviews: grades and the most reviewed in the narrow column
2026-09-29 · owner · one feature
"the 'courses in your plans' section isn't needed. move the UMD global grades to the 1/3. department listing isn't necessary, remove. move the most rated thing to the 1/3, below grades." The wide column is the search, the counts, recent reviews and the most taken; the narrow one is yours, then grades across UMD, then the most reviewed. A department is still browsable from search (`?q=CMSC`). (changed 2026-09-30, by the owner: no sign-in line in the narrow column, "that will show up when they click the instructor they want to review", and "no more separator lines between items but keep visually distinct": each item is a soft band.) (changed 2026-12-23, by the owner's ask in "Reviews as the place to look a class up": your classes there are plain rows, as every list is, not soft bands.)
Revisit if: people miss browsing by department.

### Search markup never borrows PlanetTerp's ratings
2026-09-26 · agent · one feature
JSON-LD `aggregateRating` appears only on course pages and only from Terpsicle's own published reviews: Google forbids ratings aggregated from other sites, and Person isn't a review-snippet type. Instructor pages carry Person and BreadcrumbList markup only, and `?course=` views canonicalize to the instructor's page. No `review` items either: Google requires each one's author, and ours have none on purpose. (Checked again 2026-09-28, when our reviews started rendering on the server, so the rating's reviews are on the page as the guidelines require.)
Revisit if: PlanetTerp agrees to let us use its ratings, or Google's rules change.

### PlanetTerp reviews are shown, marked as theirs
2026-09-28 · owner · one feature
"let's actually display reviews from planetterp; i'm going to say it's okay." Their reviews appear among ours, newest first, each with a "PlanetTerp" chip (tooltip and link), no author. The nightly PlanetTerp job keeps them in D1 and rewrites only the instructors whose reviews changed. (changed 2026-09-28: "PlanetTerp text stays off" said text waited on PlanetTerp's OK.) (changed 2026-10-05, owner: while our pages are off, their reviews show only in Schedule's preview, credited "From PlanetTerp" and linking there; see "Reviews link out to PlanetTerp".)
Revisit if: PlanetTerp asks us to stop.

### Reviews pages live one level under /reviews
2026-09-28 · owner · one feature
`/reviews/kruskal` and `/reviews/cmsc351`, not `/reviews/instructors/…` ("too much to look normal when showing up on google"). A course code's pattern tells the two apart; an instructor's address is PlanetTerp's slug with a hyphen for its underscore (`goldman-aaron`), since search engines read a hyphen as a space. The old addresses move with a 301.
Revisit if: an instructor's slug ever matches a course code, or `/reviews/<word>` is needed for a page of ours.

### Reviews before grades, and Reviews reads as a public site
2026-09-28 · owner · one feature
"reviews are more important to display than grades"; instructors and courses are equals. Reviews' pages use the kit's `display` sizes (bigger type, roomier sections), the product's purple as an accent, and a bar with no rule until the page scrolls. (changed 2026-12-18, the owner's "all the text is so tiny" and "make everything feel very cohesive": Reviews' pages are pages of words, on the one type ladder with Home, Settings and the legal pages, so the `display` sizes are gone, and its bar has its rule from the top, as theirs does. Its purple stays where every product uses its hue: its filled buttons, its mark, and the class you took, as Plan marks the term under way and Todo today.)
Revisit if: the other products want a public page too.

### Reviews in two columns, with the search over the page
2026-09-29 · owner · one feature
"i like that 2/3 1/3 layout we have on the dashboard, and i think we can carry over some of that into this tab." An instructor's or a course's page puts the name, the rating box, the "review them yourself" box and the reviews in the wide column, and the filter (courses by instructor, instructors by course) and the grades in the narrow one; `/reviews` keeps the search and browsing wide and puts your instructors to review, your reviews and your classes narrow. One column below `lg`, the wide one first (a phone keeps an instructor's course switch under the name, since it filters the reviews). Home's grid is the kit's `SplitLayout`. The search's results open over the page as Base UI's Autocomplete, never in its place; "Every result" and a department's link are `/reviews?q=`, a page of its own for search engines. Past the front door the family bar has a smaller search, and a phone a magnifier that opens it in a sheet. The review box says what your plans know: the class you took and haven't reviewed, naming the term; your review, with Edit; or, signed out, the plain question and Sign in. A course's rating box rates the course from every PlanetTerp review of it (`reviews/page`'s `planetTerpCourse`) plus ours.
Revisit if: the narrow column's filter is missed on phones, or people search from the bar more than from `/reviews`.

### The family bar's other products can fold to their marks
2026-09-29 · owner · one feature
"when you're not hovering up there, we could condense it to only show the icons for the components you're not on", Reviews first: `AppBar`'s `collapseTabs`. At rest the product you're on keeps its name and the others show only their marks (with their tooltips and accessible names); hovering or tabbing into the tabs opens every name, and moving between a folded and an unfolded bar animates the change. Reduce Motion drops the movement. (changed 2026-09-30, owner, `v3/family-bar`: every bar folds, Home and Settings to marks only, and only the tab under the pointer or focus opens its name; `collapseTabs` is gone, and `ProductTabs` is the one implementation. See "The family bar".)
Revisit if: people miss the names.

### Published review numbers carry a month, never a time or text
2026-09-26 · agent · one feature
R2's `reviews/` files hold ratings, counts and `latestReviewMonth` (`YYYY-MM`), not V2 §7.6's `latestReviewAt`: an exact publish time beside an instructor would undo the month rounding readers see. `reviews/latest`, /reviews' "Recent reviews", orders ours by month, then id, for the same reason.
Revisit if: readers need finer freshness than a month.

### We keep our own record of who taught what
2026-09-29 · owner, then agent · one feature
The owner: "moving forward we have to be able to do that ourselves too", since Testudo only shows a few terms back. The history job copies each term's instructors out of our catalog into R2's `history/` (a permanent, append-only file per term, an index, and department files to read), and a one-off script backfilled older terms from PlanetTerp's grades as `source: planetterp`. The agent's calls: our record beats PlanetTerp's per course; the same source's newer sighting replaces a course's sections (a dropped section was cancelled) but never sends a name back to TBA; and an unreadable index stops every write, since nothing can rebuild the record (DATA.md §3.5). (changed 2026-12-24, agent: until a term begins, a course of ours its department no longer lists leaves the record. 196 courses withdrawn from Spring 2027, ASTR100 among them, still counted as offered then. From the first day of classes the record only gains courses, as before.)
Revisit if: we find a source for older terms that beats PlanetTerp's grade data, or the files grow too large to patch in a cron.

## Chat

### Real names, pre-made rooms
2026-09-26 · owner · one feature
Real names, no pseudonyms, and no pictures (initials stand in). Rooms come from the catalog (a course room, a room per professor when there's more than one, section rooms, no lecture rooms), your rooms from your synced plan, and nothing's stored until a room's first message.
Revisit if: rooms feel empty or noisy. (changed 2026-09-28: no pictures)

### Only your rooms, in one list that stays put
2026-09-28 · owner · one feature
"i don't think we need to display other sections or instructors in there as locked; if you wanted to see them you would've just added that other section to your schedule." And opening a room "felt like you opened up a whole new sidebar". So the chat list is Chat's one sidebar and only lists your rooms (plus the course whose room is open, last, until you join or leave). There's no course page of every room: a course on its own opens its course room, Join sits in that room's header, and a room opens beside the list (a desktop) or slides in over it (a phone), in its final shape from the first frame.
Revisit if: people ask to browse a course's other sections' rooms. (changed 2026-12-18, agent: Join sits in a bar where the composer goes, not in the room's header; see "You read until you join".)

### You read until you join
2026-12-18 · agent · one feature
In a course room you opened without joining, a bar the composer's height, "You're reading CMSC351 · Everyone" with Join, sits where you'd write, and joining puts the composer there. Before, Join was in the header beside a live composer, and posting didn't join you, so a room you'd just written in left your list as you moved on. It's the page's rule only: a course room is open to anyone signed in, and the server still takes a message from someone who hasn't joined. Rooms your schedules give you (a section's, a professor's) and courses in your main plan have no Join, and posting never joins you.
Revisit if: people leave rooms they came to ask one question in because Join reads as a commitment.

### Chat is for this term only
2026-09-29 · owner · one feature
"let's make chats completely a this-semester sort of thing. you shouldn't be able to join one for a future course, that's confusing. your chat tab should just pull from the current semseter." Chat shows one term, `chatTerm`: of the terms Testudo lists, the one in session, else between terms the next to start. There's no term menu, "Join … chat" in course details shows only for that term's courses, and the server refuses to join any other term's. Earlier follows in a term still to come are kept, hidden until that term is Chat's. (changed 2026-12-22, agent, for the owner to confirm: a winter or summer term is Chat's term only for someone with a class in it, in a synced main plan. For everyone else it's the fall or spring term in session, or the next one to start, so a student with only a Spring schedule has their Spring rooms on December 22, not an empty Winter list until late January, and a Fall-only student isn't held in Summer. A fall or spring in session is everyone's, as before; someone with no plans gets the fall or spring term. The server reads the same synced plans, so `chat/follow` agrees with the list.)
Revisit if: people want a past term's chat while it's still readable, or a future class's before its first day.

### Chat reads like a group chat: names, newest messages, joins and tombstones
2026-09-29 · owner · one feature
"let's refine the names of the chats, so they just display as "Everyone", "[last name]'s Sections", and "Section [section]". no more summary line under it, that should instead display the last message, and we should have some sort of unread message indicator (maybe using the same blue theme of this component). muted chats should have an extra icon showing that they're muted on the right side of the sidebar. we don't need the room info thing, just a button in that top bar (with icon and label). instead of search params, the room code can just be an extra path in the url, which also makes it a little prettier of a link. instead of showing a list of people, let's instead show a small status thing like groupme when someone joins the room, grouped up so it doesn't clog things up. and let's rework the language again on the "what's allowed thing". if someone deletes a message, it should say something like *message deleted by author* to keep that record." And: "make sure that we clean up all the paths that name the rooms." So a room is "Everyone", "Nelson's Sections" or "Section 0101" under its course, its list row shows its newest message and an unread mark in Chat's blue (a dot, or the count) or a muted bell, its header has one Options button (mute, leave, What's allowed) instead of room info, its link is `/chat/<COURSE>/<room>`, joins are grouped lines in its timeline, and a deleted message leaves a tombstone. Every room name and link goes through `src/core/chat/room-paths.ts`.
Revisit if: never on its own. (changed 2026-12-18, agent: the unread mark is always the count, for one message too, not a dot for one and a number for more.)

### A room's newest message comes from its object, not D1
2026-09-29 · agent · one feature
The list's second line needs each room's newest text, and D1 never holds chat text (V2 §6.8). So `chat/latest` asks the course's `CourseChat` object, only for rooms whose `lastSeq` moved since the list last asked, and the open room keeps its own row current from its socket. It wakes an object only when there's something new in it, which it just wrote anyway.
Revisit if: objects wake too often for the list, or a list of many courses is slow to fill.
(changed 2026-09-29: the owner wanted every row live, "in realtime for chats besides the one that's currently selected". Each course in the list keeps its course's socket open, and `chat/latest` is the fallback while a socket is down; see "The list listens per course".)

### The list listens per course, on the rooms' own sockets
2026-09-29 · agent · one feature
Live rows need each room's new messages. The `CourseChat` object already sends a room's messages to every socket that reads it, and hibernates between them, so the list opens one socket per course in it (hello with your rooms there, no history) instead of a new per-user channel. A per-user object would need the course object to write to every member's object on every message (hundreds for a big course room), where this needs nothing new on the server and costs one connection per course, usually four to six.
Revisit if: people follow so many courses that the sockets add up, or a phone's battery says otherwise.

### Chat's list resizes like the workbench sidebars
2026-09-29 · owner · one feature
"the sidebar on the chat and todo pages should be adjustable just like those on the schedule and plan pages even though the sidebar doesn't have tabs." Chat's list takes the workbenches' `SidebarResizeHandle` and their one shared width (`UiPrefs.sidebarWidth`), so it's 360px by default, not its old fixed 320.
Revisit if: never on its own.

### Anonymous chat is held off
2026-09-28 · owner · one feature
The owner asked classmates about anonymous chats, and they liked the idea, but "i was concerned about misuse still, so i think we'll hold off on that." Everything in Chat carries your real name; nothing is built toward anonymous posting.
Revisit if: the owner raises it again, for example with a plan against misuse.

### Chat's words are neutral, not a cop
2026-09-28 · owner · one feature
"the chat rules explanation and "before you post" thing feels very paternalistic and like you're a cop, basically. we can relax a little, but don't try to overly seem casual; just be neutral. for instance, instead of moralistically saying not to share answers, just make it seem like it would obviously be a bad idea since your name is attached to it." So "Posting here", the composer's answers note, held lines and the report form state facts ("Your name is on everything you post here, so posting answers to graded work is a bad idea."), with no please, no lectures and no jokes. (changed 2026-12-23, agent: "Posting here" is one line under the field, leading into What's allowed, until your first post, not a card with "Got it" over it: the card was the loudest thing in a room, more than who's there. Reporting is said in What's allowed.) A message held for review is tinted yellow for its author, with one plain line, so it's clear at a glance.
Revisit if: never on its own.

### One Durable Object per course per term
2026-09-26 · owner · one feature
`CourseChat` holds a course's messages and sockets; it's the one Durable Object class we run.
Revisit if: a course's traffic outgrows one object.

### Chat reads the server's plans, not the device's
2026-09-26 · agent · one feature
`/chat` gets your rooms from your synced plans (`sync/pull`) and the catalog from `/data`, never from the scheduler's stores, because the server grants rooms from synced plans and `/chat` stays light. A plan that hasn't synced yet has no rooms.
Revisit if: people expect rooms before their plan syncs.

### A chat push waits only for someone looking at the room
2026-12-23 · agent · one feature
Someone with a socket on the course's chat used to get no push, but the app keeps one open for every class, in hidden tabs too. Now it's the room on their screen, in a visible tab, heard from in the last 45 seconds. When we can't tell, the push goes: one too many is better than one that never comes.
Revisit if: people get pushes for a room they're reading.

### Mock mode runs Chat with stand-in models
2026-09-26 · agent · one feature
`pnpm dev:mock` seeds local R2 with the mock catalog and screens chat with offline stand-ins for the models (`MODERATION_OFFLINE`, test mode only), so e2e can run two people against the real socket. Only the rules hold anything there.
Revisit if: e2e needs to cover a model's own verdict.

### Chat moderation is light, invisible and hard to spam
2026-09-27 · owner · one feature
"i just don't want any *really* nasty things there. i mostly want to make sure that it's not abused in ways like spamming something in a million different course channels … sending a phone number to coordinate a study group, that should be perfectly fine, or links out to resources … this should mostly be transparent to the user … they should have the option to report other's messages for abuse only. something like sharing answers should be disencouraged but i'm not trying to be a narc." So chat stops only slurs, blocked words, Llama Guard's serious categories, attacks on a person, someone else's private details and clear spam, plus a cross-room spam guard (the same text in 3+ courses in an hour, or 13+ messages across 5+ courses in 10 minutes; one course's rooms count once), held urgent for the owner. The author sees nothing unless a message is really held; reports are abuse-only; answers get a plain line in "Posting here" and a one-time note in the composer (docs/MODERATION.md).
Revisit if: never on its own.
(changed 2026-12-05: what chat stops isn't posted rather than held for the owner, and reports act on their own; see "Nobody reviews chat".)

### Nobody reviews chat
2026-12-05 · owner · one feature
"tbh i don't really care to moderate messages myself. i just wanted the nastiest of things to get filtered out by a lightweight model." So nothing in chat waits on a person: the rules and the small model keep out only slurs, threats, serious harassment of a person, sexual content, someone else's private details, clear spam and the spam guard's repeats and floods, and such a message simply isn't posted, with one plain line to its author ("Not posted: it looks like it isn't allowed in Chat."). No owner queue, no "waiting for review", no alerts for chat. Venting about a class or a professor, swearing at no one and blunt opinions go through; the bar for harassment is "clearly", with a focused second look before it alone keeps a message out. A report hides the message for its reporter at once (with Undo), and 3 different people hide it from the room. The owner stays the only admin, and his own tools (Paste a chat link) still work. How: docs/MODERATION.md.
Revisit if: never on its own.

### Chat goes out on its rules when the models can't read it
2026-12-05 · agent · one feature
When Workers AI errors, takes over 4 s, or the daily cap is spent, a chat message is posted on the rules alone (slurs, the never-posted blocked words, the spam guard and the send limits still act) and the every-5-minutes cron reads it again, twice at most, taking it down if it shouldn't be up. Chosen over holding it (with nobody to release it, an outage or a spent cap would silently stop every room until midnight UTC) and over refusing it (it blames the student for our outage). Reports stay the backstop. Reviews still hold and retry.
Revisit if: abuse shows up in the hours a cap or an outage leaves chat on its rules, or the cap is reached on ordinary days.

### Chat keeps Llama Guard and the 8B policy model, and says when a model stops answering
2026-12-06 · owner (swap only for a listed model as accurate and as fast within the free allowance; a loud check otherwise), agent (the eval's verdict, the check's design) · one feature
Chat's moderation stays Llama Guard plus the 8B policy model. `@cf/meta/llama-3.1-8b-instruct-fp8-fast` left Workers AI's public list but still answers. Six listed models with JSON-schema output ran the chat eval: none was both as accurate and as fast (MODERATION.md §8, "Chat's policy model"; Gemma 4 matched its accuracy at three times its latency, Clef-flash beat its speed but let three people's private details through). A daily probe of Guard and both policy models publishes `/data/status/moderation.json`, and the production monitor fails when one didn't answer, so a retired model turns the monitor red instead of quietly leaving chat on its rules.
Revisit if: the monitor says the 8B stopped answering, or a listed model matches it on the eval and latency (Clef-flash, once its thresholds are set on new held-out cases).

### Talk of self-harm goes through in chat
2026-12-05 · agent · one feature
Llama Guard's self-harm category only flags chat. It isn't on the owner's list, students vent that way ("this exam is going to kill me"), and with nobody to read it, taking down someone's message about how they feel helps nobody. Telling someone else to hurt themselves still isn't posted.
Revisit if: the owner wants something shown to someone who writes it (a quiet line with where to get help, say). (changed 2026-12-05: he does; see "The help line, for the writer alone".)

### The help line, for the writer alone
2026-12-05 · owner (the line, its words, for the writer only, once per stretch, no model call of its own), agent (3 hours, Guard's read only, kept in the page's memory) · one feature
When a chat message touching on self-harm goes up, its writer, and nobody else, sees one quiet line under it: in the US, call or text 988, the Suicide & Crisis Lifeline, or reach out to UMD's Counseling Center. Not a block or a warning: the message is posted as any other. Once per stretch of conversation, so someone who keeps talking about how they feel hears it once. Agent defaults inside it: a stretch ends after 3 hours without another such message; only Llama Guard's self-harm read (S11) earns it, since the rules have no self-harm list and a word list would show it on "this exam is killing me"; the stretch lives in the page's memory per account, so nothing new is stored anywhere. A screen reader hears it once, politely, from the room's status line, and focus never moves (the owner: accessibility goes with the design work).
Revisit if: writers find it intrusive, Guard shows it on ordinary venting often, or the 988 Lifeline or the Counseling Center's address changes.

### You can delete your own message in a read-only room
2026-12-23 · owner, picked from the agent's list · one feature
A room turns read-only when its term ends, and all of Chat can be. The menu still offered Delete there and the server refused it. Your own words are yours to take back for as long as they're kept, so a delete goes through; sending, editing and reacting don't.
Revisit if: never on its own; the owner decides.

### A stop from posting leaves you your own Delete
2026-12-24 · agent · one feature
Someone the owner has stopped from posting in Chat can still delete their own messages. The stop is about writing more, and it's the same reason as in a read-only room: the words are theirs to take back.
Revisit if: someone deletes messages the owner still needs to read.

### Mentions come from the text
2026-09-27 · agent · one feature
The object finds "@Name" in a message's text among the room's members each time it's published, instead of the client sending a list of user ids. Nothing new in the protocol or the message rows, and a mention can only reach someone who can read the room. The digest reads message text from the object, so D1 never holds it.
(changed 2026-12-23, owner's pick: the full name of someone who has left the room notifies nobody. It used to fall back to the first name, and so to a classmate who shares it. Agent, in its build: someone outside the room is matched only as their name is written, capitals and all, so "@Jason do you have it" still reaches Jason when someone else is called Jason Do.)
Revisit if: two members of a room share a full name often enough that mentions go to the wrong person.

### Replies, not threads
2026-12-07 · owner · one feature
"threads not necessary (thinking abt this in terms of discord), but just regular replies would be nice. same sort of ui as discord." So a reply is an ordinary message in the room's stream, in time order, with a one-line quote of the message it answers above it; choosing the quote jumps there (paging back a few pages at most). There's no thread pane, route or reply count. Old replies, whose parent was always their thread's first message, just quote it, and old `?thread=` links show that message in its room. A reply notifies the answered message's author, never yourself. Chat protocol 5.
Revisit if: busy rooms bury answers so that people ask for threads back.

## Plan and Todo

### Major requirements stay out of Plan
2026-09-26 · owner · one feature
Plan and Todo are both approved. Plan never lists, checks or models a major's requirements: they could drift from the official degree audit. It keeps credits, GenEds and prerequisites, and links to UAchieve for the rest. (changed 2026-12-22, the owner: was "Plan and Todo, requirements later", which left them out of the first release only. They're out of scope for good, and `docs/V3.md` §9.1's sketch of reading them from the catalog is dropped.)
Revisit if: never on its own.

### Transcripts stay in the browser
2026-09-28 · owner · one feature
A pasted transcript is read in the browser and held only in memory until the import is done or you leave; it's never stored, sent, logged, put in the URL or in analytics. Only the imported courses are saved (each one's code, transcript title and kind, term, credits, GenEds, and grades if kept). The owner: "i assume we don't save the transcripts themselves for privacy reasons (and should actually be sure of it)".
Revisit if: never on its own.

### Transfer credit says what it counts as, and keeps its own title
2026-09-28 · agent · one feature
Credit Testudo gives as a level ("CHEM 1XX") or an elective ("LTR", "XXX 1XX") stays a `credit` entry with its transcript title, credits and GenEds. "Counts as" adds the UMD course it meets prerequisites and repeats as, rather than turning it into that course, so the check step's mapping does the same, and the GenEds stay what UMD granted. The person's answer (a course, or none) outlives a re-import of the same credit. A code Testudo doesn't list gets "Counts as" through its course info.
Revisit if: people want the course's own GenEds and "or" choices on mapped credit, or a real transcript prints transfer credit differently.

### Offering patterns from the history
2026-10-04 · agent (on the owner's ask of 2026-09-30) · Plan and Schedule
Which courses run every semester, once a year or every other year is read from the instructor history on the client (`offeringSummary`), over the terms on record in the last eight school years: a missing term is unknown, never "not offered". The report's thresholds: a season is "every" at 75% of its terms on record and "never" at 15%; alternate years need 75% of one parity, 20% at most of the other and three of each on record. Confidence is high with 10 terms on record, medium with 6 to 9, and alternate years stay medium while a term of the last two school years is missing. Plan raises `unlikely-term` only at medium or high confidence and only for once-a-year and alternate-year courses (or a listed term without the course). Course details read it from the department files (with cross-listings). (changed 2026-10-05, the owner: "i'd like it to be a thing we always display, even if something is offered every semester" and "if i search for class X on the schedule tab, nothing shows up. we do know this course exists": course details always show "Usually offered", plainly "Not enough history to tell" when it can't, and Schedule's search lists courses the term doesn't have, greyed, after its own. Search needs every course, so the history job now publishes the offered file, `offered/courses.<hash>.json`: raw facts (code, title, credits and a bitmask of the terms it ran in), not verdicts, so the client reads the pattern, last offered and next likely with the same `offeringSummary` course details use and today's term list. It's its own key family, `offered/`, so a build without it never collects it, and it can be written before the code that maintains it deploys.) (changed 2026-12-18, agent: the strip names its first and last terms under its ends, so it reads without a legend, and its marks are the meters' gray.) (changed 2026-12-24, agent: summers or winters, then every fall and spring but only since a recent one, is "Not enough history to tell" unless they already add up to "Fall and spring". The older sources leave out semesters listed without sections, so theses read "Summer only".)
Revisit if: Generate lists courses a term doesn't have, Plan's search sorts by season, or the umd.io backfill changes the backtest.

### Plan is listed once PLAN_ENABLED is on
2026-09-26 · agent · one feature
`/plan` works for anyone who opens it, since it needs no server, but the product menu and the site header list Plan only when `PLAN_ENABLED` is on (or while you're in it). The flag waits, unlike "Ship it"'s screens-land rule, because it also opens four-year sync pushes, which V3 §11 turns on after `v3/four-year-sync`, `v3/e2e` and the owner's trial. The manifest's shortcut and `/`'s returning path to `/plan` wait with it, since both are static.
Revisit if: Plan turns on in production; then list it always and add the shortcut.

### Plan and Schedule share one sidebar width
2026-09-27 · agent · one feature
The workbenches draw one sidebar, so they keep one width (Chat's list and Todo's too, since 2026-09-29: both use `useSidebarWidth`, `src/hooks/use-sidebar-width.ts`, which loads Dexie only after first paint, so neither page carries it up front): Plan reads and writes `UiPrefs.sidebarWidth`, changing only that field in a transaction, without loading the scheduler's stores (`src/state/sidebar-width-pref.ts`). A width of Plan's own would have needed a second CSS variable and head script, and would flash the scheduler's width first. A scheduler open in another tab can put its older width back, which is the worst a race does; Plan's other prefs stay in their own row for that reason.
Revisit if: people want different widths in each product.

### Gradescope, honestly
2026-09-26 · owner · one feature
Todo never stores an ELMS or Gradescope password, never automates a login, and never fetches gradescope.com.
Revisit if: Gradescope offers students an API or feed.

### No Gradescope detection
2026-09-28 · owner · one feature
Todo leaves Gradescope out entirely: no tag on items whose ELMS entry mentions gradescope.com, no note about extensions, and descriptions aren't read at all. The owner: "the gradescope integration doesn't sound like it's anything like i thought we might be able to do (hooking in directly and seeing those in there) so i think we just leave that sort of detection or whatever completely ommitted." Gradescope work linked in ELMS still comes through the feed like any assignment, and dropping a calendar file stays. This replaces "Gradescope through ELMS and files" (2026-09-26). The D1 columns `todo_items.exam` and `gradescope` stayed, unused, until that build was deployed; 0022_drop_unused_columns drops them.
Revisit if: Gradescope offers students an API or feed.

### No exam marking
2026-09-28 · owner · one feature
Todo marks no item as an exam. The owner wasn't sure how exams were marked and asked to keep it only if it's plain from the ELMS feed and the calendar shows it clearly; the feed never says which items are exams (it was a keyword guess on the title that called "Final exam review session" an exam), so it goes.
Revisit if: ELMS's feed starts saying what an item is beyond assignment or event.

### Todo is one week
2026-09-29 · owner · one feature
Todo is one view, the week, Monday to Sunday: the month, the list and "Weeks start on" are gone. The owner: "let's ONLY design around the week view. remove the other two views. let's just make this one excellent" and "starting things on monday makes too much sense to have a toggle for it". The week is edge to edge under the bar, "very similar to the schedule tab with its week": weekends one step of gray, today's day heading two, today's body not filled. (changed 2026-09-29, on the preview: "the tasks background for a day is a darker background than the background for the heading for the day itself"; so a day's heading is always at least a step darker than its body: weekdays one over none, the weekend two over one, today two over none, and hovering to add a task tints at most half a step. On a phone each day heads its rows with the sidebars' band.) (changed 2026-12-18: the shading is gone, weekends, today and the day headings included. Every day is the same paper under a hairline, days gone by have fainter names, and today's date is filled in Todo's color, because docs/RULES.md §5 keeps surfaces to four and has the product's hue mark today; with no day darker than another, no heading can be lighter than its day, which was the complaint. The agent's call, under "The design system is one page".) An account that saved Sunday still loads: `SyncedPrefs` keeps the old `todo` key as an unknown one and nothing reads it. Old `?view=` links open the week.
(changed 2026-12-23, agent: the week and its counts still end on Sunday, but its ends no longer hide work. Home's This week looks into the week ahead on Saturday and Sunday; on Monday, Home and a phone's Todo still have what was missed on Sunday, that day only, since someone who never checks things off would otherwise see a week of old work first. An empty week in Todo says how much is due in the next one, with a link. Todo's seven columns have no place for Sunday's miss.)
Revisit if: people ask to see further ahead than a week at a time.

### Todo's sidebar holds its controls; the bar only moves the week
2026-09-29 · owner · one feature
Todo is a workbench with a sidebar, resizable like Schedule's and Plan's and sharing their width, with no rail. From the top: Add a task, No date (tasks without one), and the week on screen: a bar for the whole week and one per course in its color, "2 of 5 done", each with its chat link and hide toggle. The family bar holds Back, Today and Ahead as one group (the kit's segments, no offset shadow: "we actually don't have any other of those buttons with a box shadow in the topbar"; Today like its neighbors off this week, and on this week filled as the selected segment while disabled, the owner: "flip it around from now"), the week's short dates with "ELMS synced 3 minutes ago" under them, and the app's sync cloud as the bar's status, just before the account cluster, now meaning Todo's sync with both ELMS and our own server; its popover has each one's last sync, Sync now, and ELMS's link (changed 2026-09-29, on the preview: the sidebar's ELMS section moved there). On a phone the sidebar was the workbench drawer, whose strip was the week's bar; since the hybrid (2026-12-06, docs/design/hybrid.md §2) a phone has no drawer, and the page holds the composer, No date and the week's card around the week. The owner: "things like adding a todo and showing the week completion by course should continue to be in that sidebar, they're pretty important"; "the stacked vertical bars within the data viz for each of the courses makes no sense ... i like the overall bar for the week, maybe we could also have one for each course. it feels rewarding to check things off that way." Tasks with no date move into the sidebar and the week's "View schedule" link to This week's band (the agent's calls: nothing but the week is on the canvas). This replaces "Todo's controls are in its bar" (2026-09-29). Since 2026-12-18 the panel is the composer, the week by course, No date, and at its foot ELMS's link and the reminder, every row one line; a course's row narrows the week to it, and its links to Schedule and Chat and Hide are in its ⋯. A phone has the drawer again, with the same panel, and the week alone is the page. (changed 2026-12-23 by an agent: a day clicked on the week opens the form there rather than in the panel, a phone's + opens it in a sheet rather than raising the drawer, and "All courses" is now the week's own count and bar, with "Show all" while it's narrowed.)
Revisit if: the sidebar grows past what one column holds.

### Confetti when a check finishes the week
2026-10-05 · owner · one feature
When a check fills a bar in Todo's sidebar, confetti leaves the bar's leading end and climbs up and out at about 45° from straight up (launched at 35°, since air and gravity lay the climb over), for about a second. The owner: "i want it somewhat shooting out the side that the bar is progressing into, but still vertical, ~45ish degrees." The week's bar (on a phone with the drawer at rest, the drawer's +) sends the most, in each course's color by its share of the week; a course's bar sends a few in its color, unless that check finishes the week too. Only a check fires it: not opening a week that's already done, not moving to one, not hiding the last unfinished course or losing a deadline, and once: an Undo and the same check again send nothing more, whether the drawer is down or up. Under Reduce Motion there's no confetti; the row flashes the hover gray once. The tap that finishes a course's week ticks on iPhone, through the kit's `Checkbox`. The agent's calls: a small canvas in the kit (`~/ui/confetti`, `~/ui/celebrate`) rather than a package, square pieces like the rest of Ink, and no confetti from a bar that's off screen or under the drawer. (changed 2026-12-18: a phone has the drawer again; one set of what's celebrated, so once holds with it down or up.)
Revisit if: it reads as noise once people finish weeks often, or the owner wants it on Home's week too.

### Todo is a calendar
2026-09-28 · owner · one feature
Todo's main view is a calendar, with weeks starting Monday "since so many things are due sunday nights". It takes the workbench's shape with a sidebar (adding a task in plain words, each course's week, ELMS); the by-course view and the list-first page are gone. The owner, after watching a first-time user: "i thought the new todo features didn't ship because it was so hard to notice them." The sidebar has no tabs (the agent's call): its short parts fit one column, and a rail would hide the composer.
Revisit if: the sidebar grows past what one column holds. Changed 2026-09-29: the week is the only view, and the sidebar is back ("Todo is one week", "Todo's sidebar holds its controls; the bar only moves the week").

### Todo reads tasks with its own grammar
2026-09-28 · agent · one feature
The composer's dates, times and courses come from a small parser of our own (`src/core/todo/quick-add.ts`), not chrono-node: students type a few forms, the composer needs each match's place in the text to mark it, courses are ours to match, and New York's clock is tested there rather than the browser's zone. It adds nothing to `/todo`'s bundle. (changed 2026-12-23: what it reads can be picked too, in the same form; a pick takes the place of the words that said it.)
Revisit if: people type forms it misses often enough to show in feedback.

### A past event is over, not overdue
2026-12-23 · owner, picked from the agent's list · one feature
A lecture or exam from the ELMS calendar said "Overdue" once its time had passed, as if there were something left to hand in. Now only deadlines and tasks are overdue. A past event keeps its day and time, sits under its own day on a phone, and on Home is never a class's next thing to do. It isn't checked off by itself, so the week's count still has it until you do.
Revisit if: people leave past events unchecked, so the week's count never fills.

### Own tasks in Todo
2026-09-27 · owner · one feature
Todo takes tasks you type ("Add a task…"), kept in D1 per person and never sent to ELMS, beside the feed's items. This changes V3 §3.1, which left own todos out of the first release. The owner, after Better Canvas and Tasks for Canvas: "i kind of want you to just go off and implement anything that seems like it would be obviously really good for us to have based on that ... we don't want to make an extension ourselves, just have cool stuff that they have."
Revisit if: never on its own; the owner decides.

### Todo's week is a list when seven columns don't fit
2026-12-05 · agent · one feature
The week is seven columns when each gets at least 128px beside the sidebar (a laptop from about 1280px), and otherwise the phone's list of days beside it (a tablet, a half-width window): at 1100px the columns were 105px, cards ran past their edges and titles broke mid-word. As a list, this week opens at today. It's still the week, Monday to Sunday ("Todo is one week"). (changed 2026-12-18: 128px, from 124, with the new card, whose course code and time share one line.)
Revisit if: the sidebar can fold away on a desktop, or people want the grid at any width.

### An all-day ELMS assignment is due at 11:59pm
2026-12-05 · agent · one feature
Canvas writes an assignment due at 23:59 (the time it fills in when an instructor gives only a date) as an all-day date, and only then (`all_day_interpretation` in canvas-lms), so Todo reads an all-day `event-assignment-…` as due at 11:59pm New York: the card, "Due in 3 hours" and "Due tomorrow" say the deadline students actually have. In a real UMD feed, 22 of 30 items were these. All-day calendar events stay all day. An override (a section's date, an extension) is read as its assignment, so a check stays through it.
Revisit if: Canvas changes its all-day rule, or UMD instructors set deadlines in another time zone.

### "Due tomorrow" goes from 6 to 9pm, with or without ELMS
2026-12-05 · agent · one feature
The 6pm reminder catches up missed runs until 9pm, not midnight: from 11pm quiet hours held it until 8am, when "due tomorrow" meant today, and its push expires by midnight (TTL 3 hours). Your own tasks remind too, without ELMS or while its feed is stale (ELMS's items still need a feed fetched in the last 26 hours), so the switch in Settings no longer waits for ELMS. Todo's front door already promised a reminder "the evening before something's due" to people who only type tasks.
Revisit if: the owner wants a later reminder time, or people with own tasks only find it noisy.

### ELMS feeds come from umd.instructure.com
2026-09-27 · agent · one feature
`parseFeedLink` still takes a feed link on `elms.umd.edu`, but moves it to the same path on `umd.instructure.com` before anything fetches or stores it: `elms.umd.edu` is UMD's landing page and answers 404 for every feed. Redirects and item links still pass on either host (`isElmsUrl`). Connecting waits 25 seconds for the first fetch, since the person is watching and Canvas builds a whole feed as it's asked; the cron and refresh keep 10.
Revisit if: UMD moves Canvas to another host, or `elms.umd.edu` starts serving feeds.

### Grades are plan data
2026-12-07 · owner · one feature
"grade data shouldn't necessarily be treated differently than anything else since everything should be encrypted, etc." Grades come in with every import (the "Keep grades" box is gone) and can be typed or changed per course with Undo; they still stay out of share links, analytics, logs and every server computation (V3 §2.5), and keep `data-private` so feedback screenshots black them out.
Revisit if: a feature ever shows one person's plan to someone else with grades in it.

### Plan's GPA counts every attempt, as UMD's does
2026-12-07 · agent (on the owner's ask: "calculating GPA would be nice … double check with UMD policies") · one feature
Plan's GPA follows UMD policy III-6.30(A) and the Registrar's repeat policy: letter grades' quality points over GPA credits, XF as an F, P, S, I, NG and AUD left out of both, "Before UMD" and transfer credit never counted, and every graded attempt at a repeated course counted, unlike credits, where the later attempt replaces the earlier (unless it earned nothing). UMD's exceptions for repeats in a first semester or the first 24 credits need records a plan doesn't have. "Projected" adds grades typed for planned terms. Shown to two places, like Terpsicle's other GPAs (`src/core/four-year/gpa.ts`).
Revisit if: people find Plan's GPA differs from their transcript's, or the import starts reading which repeats UMD excludes.

### Department colors: your picks follow you, the rest are worked out
2026-12-07 · agent (on the owner's ask: "color coding for different departments maybe like my own google sheet has, and ability to change them?") · one feature
Plan's blocks wear their department's color from the course palette. Only the colors you pick are saved, in synced prefs' `plan` key, so CMSC is your color in every four-year plan and on every device; the rest are never stored and come from the plan, the biggest departments first, each the least-used palette color (`departmentColors`). Not in the doc, since a color is how you like to see a department, not part of any one plan, and shared links carry no prefs.
Revisit if: people want different colors per plan, or a shared plan should show its owner's colors. (dropped 2026-12-18: "Plan, recomposed" takes the colors out of Plan; saved picks stay readable in the prefs, unused.)

### Plan: years as rows (layout A)
2026-12-07 · owner (picked layout A of the options) · one feature
The owner on the old board: "feels pretty shitty and information overload. just really doesn't make sense", and it should feel designed by the same person as the rest of the app. Plan's canvas is now a four-year spreadsheet: a summary line (GPA with projected, credits toward 120, GenEds, the departments' colors), "Before UMD" folded to one line once it has credit, then one school year per row across the canvas's whole width, each semester a quiet list of one line per course (department dot, code, title, grade, credits) with "N cr · GPA" in its header. A department's color is a dot or tinted text, never a stripe (the owner). The agent's calls: GenEd chips left the lines for the course's panel; a problem's mark is a small glyph rather than the old left-edge inset, per "No accent bars down a block's left edge"; the phone keeps its stacked semesters, with the summary line in place of the credits card.
Revisit if: a semester's titles are cut too short at common widths, or people miss GenEd chips on the lines. (changed 2026-12-08: "The four-year grid: semester cards" puts a year's semesters two to a row as cards, and moves a semester's GPA into its ⋯ menu.) (changed 2026-12-18 on the owner's word that it "still looks atrocious": "Plan, recomposed".)

### The four-year grid: semester cards
2026-12-08 · agent (docs/PRODUCT-MODEL.md §3 and §8, PR 9) · one feature
A year's semesters are cards of equal height, two to a row wherever the canvas is at least 36rem wide (a container query, so a year with a winter and a summer is two by two), one under another on a phone with the year's label sticky under the bar. Fall and spring always show; a winter or summer only while it holds a course, added from the year's ⋯ menu, which opens Search on it (the card shows while Search adds to it). The agent's calls where §3 leaves room: a semester's own GPA moves from its header to its ⋯ menu, since the header is name, tag, credits and ⋯ and the plan's GPA is the summary line's; a grade shows on a course's line once its semester is done or in progress, so a planned semester's what-if grade counts in the projected GPA but doesn't read as earned; the summary line's GenEds read "9 of 11 planned", with "2 done · 9 planned" in its tooltip from the same `genEdTally`, and the GenEd panel's header no longer repeats a count; the semester foot's View todos shows on the Now card while Todo is on, whether or not Testudo lists the term, since Todo reads ELMS; Before UMD folds even while empty ("Before UMD · No credit yet").
Revisit if: the Progress panel (PR 9, part 2) wants a count in its header. (changed 2026-12-18: "Plan, recomposed" keeps the cards and redraws everything else.) (changed 2026-12-21: a semester's GPA is back beside its credits, and a what-if grade shows on its row, muted: "Grades are set on the row".)

### Plan, recomposed
2026-12-18 · owner (the redraw, small buttons, no samples, Before UMD), agent (the rest) · Plan
The owner, on Plan as built: it "still looks atrocious", "it's like basic principles of design and whitespace weren't followed".
- **Owner:** redraw it. Winter and summer are "small buttons" at a year's heading, not columns (Dec 9). Sample plans go ("i'd rather you scrap it", Dec 9), so the first visit has no example either. Before UMD's layout was wrong: it's now the first group, in the same form as a year. These change "Plan: years as rows (layout A)", the owner's own pick: the years and their order stay, its folded Before UMD, department dots and quiet lists go.
- **Agent:** how it's redrawn. The totals are one line level with the panel's header. Each school year is a group with a quiet heading over cards; an added winter or summer is a card under the fall or spring it follows. A course is one line: code, title, grade, credits, with ⋯ taking the credits' place while you point at it, so nothing shifts. Gone: the departments' dots, colors and legend, the status words Done and Planned (a done semester's grades say it; its heading stays ink), the card's foot of links (now in its ⋯ menu, with one button in the header for the Now and Next terms) and the GenEds' pips (words instead). The projected GPA moved from the totals to Progress, which labels the GenEds by group, with no "GenEds" label over them. In a course's details, "In your plan" comes right under its name, and "Remove from plan" is at the foot. On touch a row has no ⋯ (a column of dots down every card), because a tap opens a place with every one of its actions as controls: the semester, up and down, credits, what it counts as, the grade, Remove. That's the course's details, Search for a placeholder, and the credit's panel; a long press still opens the menu. Dragging opens the gap a course will land in, and a semester that can't take it says why there.
Revisit if: people miss seeing departments at a glance, or can't find a semester's links in its menu. (changed 2026-12-23 by an agent, for the owner to confirm: the totals line over the semesters goes, and Progress becomes Overview: "Plan's two tools: Overview and Search".)

### Grades are set on the row
2026-12-21 · owner (the grid, the dash, a semester's GPA, the slide), agent (the rest) · Plan
"maybe a 3 column grid so each letter grade is on its own thing? … i'd also imagine clicking on the grade in the grid view would let you quickly change it or unset it, and for unset grades it would show like a little grayed out em dash thing so you could set it. and listing GPA per semester would be nice too". A course's grade is a button in its row that opens one picker, which the row's ⋯ and the course's panel open too. The agent's calls: the dash shows only in a semester that's under way or done, so a plan of the future isn't a column of dashes; a what-if grade shows muted on its row, now that the row is where it's changed; on a card too narrow for its credits, GPA and ⋯ together, "credits" is cut to "cr" and the header's link button goes (the ⋯ has it). On the header's ⋯, which replaced the credits in one frame: "should likely fade rather than replacing all that text", then "or better yet, slide!" So the credits slide over by the button's width; a course's row fades them, since its grade is right beside them and a button shouldn't move from under the pointer.
Revisit if: people set grades by accident, or want them on semesters to come without opening the ⋯.

### Plan's credits wear the degree audit's colors
2026-12-21 · owner (the idea), agent (how) · Plan
The audit draws credits green, blue, red and purple: "i wonder if that would be useful to add a bit of color to the plan page? just a thought". The credit meter is complete, in progress and planned in the audit's hues and words (`--status-*`), and each GenEd in Progress has a dot in the same three. Not its red: a course not planned yet isn't a failure, so it's an empty track or an open ring, and "needed" is muted where it was amber. Each color is 3:1 on the page and the track. Three segments and a track can't all be 3:1 from each other, so the page shows between two segments, and words always say the state.
Revisit if: the meter's blue or purple is read as Chat's or Reviews'. (changed 2026-12-23 by an agent, for the owner to confirm: the colors stay on the meter, its key and the GenEds the plan meets; a GenEd still needed says so in words, with no ring.)

### Plan's three tools: Samples previews, Import is a page
2026-12-08 · agent (docs/PRODUCT-MODEL.md §3 and §8, PR 9 part 2) · one feature
The rail is Progress, Search and Problems (`1`–`3`), as Schedule's first three; Samples and Import leave it. The agent's calls where §3 leaves room: Progress holds breakdowns only (credits earned, in progress and planned, and every GenEd row), its GenEds' line from the summary line's `genEdTallyLine`, and it replaces the sidebar's credits foot along with the GenEd view. A sample is picked with `?sample=` (replaced, not pushed), and only "Use this sample" changes the plan; with none picked the footer says what to do rather than show a disabled button, and a sample with nothing to fill offers "Start a new four-year plan from it" there instead. "Empty semesters" stays the first sample while the plan is empty. Search is scoped only by a semester card's "Add a course" (`?semester=`, its chip removes it); the rail, ⌘K and Progress's "Find a course" open it unscoped, where Add goes to the semester its menu names, and choosing one there scopes it. Import stays a child route of `/plan`, so it keeps the plan's model and the paste's memory, but the page draws it in the workbench's place, at the reading width, with Back to the plan; Esc leaves Samples for Progress.
Revisit if: people expect Search from the rail to add to the semester they last added to, or Import needs the grid beside its check step again. (changed 2026-12-23 by an agent, for the owner to confirm: the rail is two tools: "Plan's two tools: Overview and Search". Import is still a page.)

### A course's dot waits for its color
2026-12-18 · agent · Todo
A course wears Schedule's color in Todo on every device. On a browser that has none of your schedules yet, a dot keeps its place but isn't drawn until the account has answered (four seconds at most, and not at all offline), then shows the color, rather than a default that changes a moment later. `/todo` starts plan sync itself to get there: before, it only read what Schedule had left in that browser, so a new device showed a default until Schedule had been opened there. A browser that has your schedules, or has synced with your account before and found none, draws at once, and a color changed on another device settles when sync brings it.
Revisit if: the wait is long enough to notice.

## Feedback

### Feedback without surveillance
2026-09-26 · owner · one feature
One sheet, "Report a bug" or "Suggest a feature", with "Include what I was doing" and a screenshot on by default and a quiet note when off. Never included: secrets, other people's words, transcript grades. GitHub issues carry no person's text.
Revisit if: reports turn out too thin to act on.

### Pinned notes for the owner
2026-09-26 · agent · one feature
The feedback sheet's admin-only "Pin a note" mode stores notes on elements of a deployment, pulled by agents with `scripts/feedback.ts`.
Revisit if: the owner prefers another way to leave notes.

### Feedback reads the session without needing one
2026-09-26 · agent · one feature
`feedback/send` and `feedback/undo` are `auth: "optional"` routes: same-origin like signed-in routes (they write), with the session when there is one (for the reply toggle and the per-person limit), never a 401. The inbox shows whether a reply may go, never to whom.
Revisit if: another route needs the same, or feedback needs sign-in.

### Send feedback on a workbench's phone bar
2026-09-27 · agent · one feature
On phones a workbench's bar (the scheduler's, and Plan's since `v3/plan-workbench`) has no room for another button beside its term and plan control, its problems and Share, so "Send feedback" is an item in its account menu there, as the theme is. Every other product's phone bar shows the icon.
(changed 2026-09-27: Plan moved onto the workbench, and its phone bar is the scheduler's compact one.) (changed 2026-09-29, `v3/shell-tab-bar`: the phone's top bar was redesigned. The tab bar took the product menu's place and Share joined the bar as an icon, so the room it freed went to Share; Feedback stays in the menu there.) (changed 2026-09-29, `v3/visual-hierarchy`, the orchestrator for the owner's "consistency between all aspects of this product": every phone bar keeps the bell, the coffee link and "Send feedback" in the account menu, as the iPhone plan has it, not only a workbench's or a bar with context. The avatar wears the unread dot. Every phone bar is now its title on the left (never empty, at rest: the context, or the product's name), its status and Share, then the avatar.) (changed 2026-12-18: an agent's reading of "said once"; the owner's to reverse. Where the page has its name as a title, the bar leads with the mark, the wordmark or "Settings ›", and the name joins once the title has scrolled out of sight.)
Revisit if: people on phones stop finding Send feedback or their notifications, or a workbench's phone bar loses Share or its problems.

### Feedback groups by Workers AI, issues without words
2026-09-27 · agent · one feature
"Group similar" and the daily job send open feedback's words to Workers AI (the small Llama chat's policy check uses) to group items about the same thing; each run replaces the open items' groups. "Open GitHub issue" carries only where to look (kind, product, route pattern, version, a link back), never the person's words, plan or screenshot. `scripts/feedback.ts` reads production D1 and R2 remotely, and writes only where it's told.
Revisit if: groups turn out wrong often, or feedback grows past what one model call can sort.

### Push on before the device check
2026-09-27 · owner · one feature
Web push is on in production without waiting for the planned iPhone and Android trial; the owner checks real devices live. The VAPID pair was rotated when it went on (no device had subscribed), with the private key piped straight into the Worker secret, never printed.
Revisit if: pushes fail on a real device, or the pair is rotated again (every subscription breaks).

### A device that keeps failing is paused, not removed
2026-12-23 · agent · one feature
After ten failed sends in a row a device gets no more pushes until it next opens Terpsicle signed in, when it's on again. It used to go for good, while its switch still said on. A browser subscription the account doesn't have is dropped on load, never saved, so nobody is turned on without asking.
Revisit if: paused devices pile up, or a push service starts refusing us for sending to them.

## Process

### Ship it, drafts when asked
2026-09-26 · owner · app-wide
Merge every green PR without waiting, and turn a product's flag on in production when its screens land. Anything the owner wants to try first is a draft until the owner says otherwise. Agents never enable auto-merge.
Revisit if: the owner wants to review before merges.

### One product, then more features
2026-09-27 · owner · app-wide
The goal after the in-flight work is cohesion: every product in one frame, built from one shared kit, with the same first-visit, empty, loading, error and undo patterns (`docs/COHESION.md`). The orchestrator builds the frame and the kit itself, and at most two other sessions run at a time, on parts of the code that don't overlap.
Revisit if: the checklist in COHESION.md is done and a full first-time round finds nothing worth fixing.

### Test recordings stay out of Git
2026-09-30 · owner · process
The mobile lab's screenshots, recordings and logs go only to the workflow run's Actions artifacts (kept 14 days), not to a branch. The `mobile-runs` branch it used to publish to made the repo 445 MiB, 94% of it recordings, for every clone; it was deleted along with the merged branches. `pnpm lint` fails on tracked test output, recordings and files over 2 MiB (`scripts/check-tracked-files.ts`).
Revisit if: runs need to outlive 14 days or be browsable without unzipping (then R2, never Git).

### Focused merge checks, rich diagnostics on demand
2026-09-30 · owner · process
Keep correctness tests and a small high-risk desktop/phone browser gate on every code PR; keep full browser regressions, visual renders, timing benchmarks and the mobile lab available explicitly, without automatic device matrices. Deploy the exact validated main commit using its build; preview success is part of the same-repository PR gate. Selection and contribution rules: docs/TESTING.md.
Revisit if: a production escape reveals a missing browser seam, or routine checks again spend most of their time on setup, retries or repeated presentation checks. (changed 2026-12-07: the quality gate, next entry, adds one presentation check to every code PR, at the owner's ask.)

### Every screen, every state, checked on every PR
2026-12-07 · owner (the goal), agent (the checks and their limits) · process
The owner kept catching small UI slips by eye and wants them impossible to ship. A registry lists every route's states (`e2e/screens/registry.ts`); the Screens job captures each at phone and desktop sizes, light and dark, and fails on covered or clipped text, a second filled button per view, sideways scroll, axe, frame layout shift or CLS over 0.02, and anything but one `<h1>` (docs/QUALITY-GATE.md). It's a set of rules, not a comparison with saved pictures, so nothing needs approving. Findings a PR doesn't fix are listed as known failures with their reason, never by loosening a check. Agent defaults: 30% of a text's sample points under a painted element counts as covered; sharded in CI; no retries, since a finding isn't flake.
Revisit if: the job's time or false findings start costing more than the slips it catches, or a design-critic review of the captures is added on top.

### CI's browser tests run a build
2026-12-23 · agent · process
The critical journeys and Screens run on a build of the mock app (`pnpm preview:mock`), not `pnpm dev:mock`. The dev server compiled the app while the tests ran, which took about half of a shard's time and hid what only a build does: a tab bar chunk that failed to load took the page down with it, and nothing caught it. Locally the dev server stays the default, since a change shows at once; `E2E_BUILT=1` runs what CI runs. Only the dev server's React reports a mismatch in an attribute alone, so CI no longer sees those.
Revisit if: the mock build and the dev server start to differ in ways a test has to know about beyond a file's name.

### Local test servers skip the sign-in limits
2026-10-05 · owner · process
"sure, if that makes sense go for it." A full e2e run shares one IP and ran out of test sign-ins (60 an hour). `auth/test-sign-in` and `me` skip their per-IP limit only for a loopback host with a loopback (or no) client; deployed Workers never see that, so production and previews are limited as before (V2.md §12).
Revisit if: a deployed host could ever be loopback, or another route needs the same.

### Chat's push e2e runs with quiet hours off
2026-10-05 · owner · process
"yes, update what you need to for this." `e2e/chat-notify.spec.ts` failed between 11pm and 8am New York, when quiet hours hold the push. Its recipient turns quiet hours off through the settings API; a worker test with a set clock holds that the same mention waits at night.
Revisit if: the server gets a test clock e2e can set.

### "As built" goes in the PR body
2026-09-27 · agent · process
A PR's "as built" notes go in its body. `DATA.md`, `STATUS.md`, `V2.md` and `V3.md` change only when a contract changes (a schema, storage, an API or a flag). Parallel PRs kept colliding in those files.
Revisit if: agents start missing contract changes that the docs used to catch.

### The family bar
2026-09-27 · agent · app-wide (the tabs and the account cluster: owner, 2026-09-30)
Every page has one bar: the five products as tabs from 1100px (the product menu from `md` to 1100px, the phone tab bar below `md`), the product's context, then a workbench's Share (an icon), Feedback and one account menu, which holds the theme. (changed 2026-09-28: phones moved to the tab bar.) This beats a menu-only switcher, because cohesion and cold arrivals are the goal (docs/COHESION.md §4). (changed 2026-09-29, `v3/shell-tab-bar`: Share moved in from the canvas; on phones the bar keeps only the context, and the tab bar also steps aside under the keyboard and in a Chat room, whose composer takes the bottom edge.)
(changed 2026-09-29 and 2026-09-30, owner, `v3/family-bar`. The tabs: "the collapsible nav links are cool. one problem with them all revealing at the same time on hover is that i might be going to click on one thing, but after hovering it is now another thing. having the reveal happen per-component rather than for the whole group would be better. and i'm good with making this the default behavior on all pages. the home/dashboard page would show only icons for everything." So on every bar the product you're on shows its name and the others their marks (Home and Settings: only marks), and only the tab under the pointer or keyboard focus opens its name, growing to its right; a tab to the pointer's left stays open until the pointer leaves the tabs, so the tab under the pointer never changes. The right side: "the UI in the top right of the application is constantly changing around … feedback either has text or doesn't depending on the page … since these are shared between all pages, they can likely just join the overall component for the account switcher; everything to the left of those bits is more page-dependent, but should follow the same order." So the bar ends with one account cluster on every page, Feedback (labeled from 1100px), the bell, Support and the account, with the page's status, tools and Share to its left in that order (docs/COHESION.md §4).)
Revisit if: a sixth product arrives, or the scheduler's bar can't fit its term and plans beside the tabs at 1100–1300px.

### Rhea foundations app-wide
2026-12-07 · owner · app-wide
"just do everything." The foundations in the "Terpsicle, rethought" report ship to every page: workbench sections are quiet labels on the panel's surface instead of gray bands, rows are inset with no rules between them, cards are the Rhea surface (ring and small shadow, not a hairline border), and option groups are settings rows. This undoes the bands and row rules of DESIGN.md §7.8 (2026-09-29); the hierarchy rule itself (darker and bolder is more important) stands. Shared styling and the kit are owned by one session at a time, so page work builds on them rather than restyling them.
Revisit if: a sidebar becomes hard to scan without bands, or the owner asks for them back.

### One page per course
2026-12-07 · owner (Round 5, 19C) · Schedule, Plan, Chat
"just do everything", taking Round 5's 19C: every course gets one page, Courses › CMSC131, at `/courses/CMSC131`, with Add to plan, the facts card, and Sections, Instructors, Grades and About as views with their own URLs. It is built from the scheduler's course details on the same local plans and catalog, so its numbers are the drill-in's, which are Testudo's. It is the canonical course page: Reviews' `/reviews/cmsc351` stays behind `REVIEWS_PAGES_ENABLED` as reviews of a course, not a second course page, and while our Reviews pages are off it answers a redirect to PlanetTerp as before. Schedule keeps its drill-in, where hovering a section draws it on the calendar, and links to the page.
Revisit if: Reviews' pages come back on, which would fold their reviews into this page's Instructors view. (changed 2026-12-07: the product model, `docs/PRODUCT-MODEL.md` §2.6 and §6.6, folds the course page back into the workbenches. A course opens in the panel of the workbench that can act on it, one `CourseDetails` in Schedule and Four-year; `/courses/$code` becomes a redirect to Schedule's drill-in, and "Course details" is the one name. The owner on 19C: "entirely different pages that don't feel like they're in the app".)

### One search from anywhere
2026-12-07 · owner (Round 5, 18B) · every page
"just do everything", taking Round 5's 18B: ⌘K (Ctrl K elsewhere), or the magnifier in the top bar, opens one box over any page, the whole screen on a phone. Results come grouped in one order: Actions (add the named course to the plan the page has loaded, try its sections in Schedule), Courses with the term's open seats, the named course's Sections, Instructors, Chat rooms, To-dos and Pages. Courses go through the one course engine (`src/core/search`) over the course index; seats come from the term's seats file, people from PlanetTerp's index, to-dos only from what the device already has. It reads published data through the shared queries and boots no product, so it works on every page; each product keeps its own search. A course opens its course page.
Revisit if: people want to search instructors who aren't on PlanetTerp, or sections by time, which would need the term's full catalog in the box. (changed 2026-12-07: the product model, `docs/PRODUCT-MODEL.md` §2.4 and §6.5, takes the global box out. ⌘K (Ctrl K) opens or focuses the search of the product you're in: Schedule's and Four-year's Search tabs, Chat's course finder, Reviews' search field, and nothing elsewhere. The magnifier leaves the bar; `src/core/search` and the shared queries stay, since the product searches use them.)

### Press twice for big deletes
2026-12-07 · owner (14B) · app-wide
"just do everything", taking 14B: deleting a whole thing (a schedule plan, a four-year plan, your account) takes two presses on the same spot. The first turns the item a soft red and asks "Delete Main plan?" in place; the second deletes, with Undo as before. It calms down after four seconds or when the menu closes. Still no dialog (DESIGN.md §5). Smaller things (a section, a to-do, a message) stay one press with Undo. In menus it is `ActionMenuItem`'s `confirm`. (changed 2026-12-23, proposed by an agent and approved by the owner: "both sound sensible", after reading Apple's 1992 Human Interface Guidelines, which warn only before loss that can't be undone and keep safe buttons "apart from buttons that could cause data loss": disconnecting an app, which has no Undo, takes two presses too, in an outlined button and not a red one, and every menu's Delete comes last of its actions with a divider over it.)
Revisit if: people report deleting by accident anyway, or find the second press a chore.

### The tab bar's pill
2026-12-07 · owner (17B) · phones
"just do everything", taking 17B: the tab you're on is a 40px pill in its product's soft tint (Home's is ink's), its mark in color and its name in semibold ink at 14px; the other tabs are their marks alone, gray at half strength, with their names kept for screen readers and tooltips. Moving to a tab opens its name from nothing to its width over 280ms (`cubic-bezier(.2,.8,.2,1)`), with no width animation under Reduce Motion. Tap-to-top, Plan's slot, the hide rules and `aria-current` stay. It fits from 320 points. This changes "Phones get a tab bar"'s labeled tabs. (changed 2026-12-11, PR 429 review round 13, owner: the pill is the hover's own fill, `bg-hover-weak`, and its name medium, no product's tint: "Selected has two looks", below.)
Revisit if: people can't find a tab by its mark alone.

### Selected has two looks
2026-12-11 · owner (PR 429, review round 13) · app-wide
"two looks only. Navigation (product tabs, rail, phone bottom nav) = the hover-weak fill + medium weight, no tint and no left bar. Tabs inside a page and segmented controls = Rhea's raised pill. Chips/options keep the check." The bar's product tabs had worn their product's soft tint since review round 5 (Schedule's rgb(255,225,213)), the scheduler's rail a 2px bar at its edge, and the phone's tab bar a pill in each product's tint with its name semibold: three looks for "you are here", beside the plan tabs' raised pill. Now where you are is the hover's own fill and medium words, the mark keeping its color; a tab inside a page (the plan tabs) and a segmented control are Rhea's raised trigger; a chip or a menu option adds its check. The product tints stay as surfaces (Reviews' rating band, Todo's today mark), never a selection, and `src/components/design-tokens.test.ts` fails on a tint fill anywhere else. The product menu's current item drops its tint with it.
(changed 2026-12-18, agent: Reviews' rating band is gone with its display sizes, so a product's soft tint is a surface only on the landing page's story; nowhere in the app.)
Revisit if: people lose track of which product they're in with the tint gone, which would want the mark, not a fill, to say it.

### The phone workbench: arrive at peek, a tool is a tab
2026-12-08 · agent (docs/PRODUCT-MODEL.md §8, PR 5) · phones
Schedule's and Plan's drawers rest at peek on every arrival, a link to a tool or a course included, so the canvas is what you see and nothing moves as the page loads; only a first visit's way in raises them (Schedule's guide until it moves to the canvas, Plan's Samples). Choosing a tool from the tool strip is a tab, not a pushed page: it raises peek to half and otherwise leaves the drawer where it is. Schedule's five tools fit the strip, and the menu after them holds Undo and Redo; the strip still scrolls as a fallback for large text. This replaces the pushed pages of docs/design/hybrid.md §2.
Revisit if: people arriving from a link look for the panel and don't find the peek row, or the rail has more than five tools. (changed 2026-12-09: Travel and Blocks, folded into the strip's More menu until PR 7, left with it: "Schedule has five tools".) (changed 2026-12-21 by an agent: a phone's panel no longer repeats the strip's name in a title row; its counts and its ⋯ are the first line of the list, and scroll with it. Where the strip can't fit the tools and the current one's name it drops that tool's icon, and only at 320px its name. And Back puts the drawer back: what raised it from rest, or lowered it from full, is undone by closing it, unless someone has moved the drawer since. (changed 2026-12-22 by an agent: Back returns each layer at its own height, a drag included; see "Back returns each layer at its own height".)) (changed 2026-12-08, PR 9 part 2: Plan's Import is a reading page with no drawer, and the first visit's Samples raises it to half, not full, so the sample you pick shows on the semesters above it; coming back from Import is an arrival, at peek.) (changed 2026-12-23, an agent, on "people arriving from a link look for the panel": a link that asks Search for something, with words or a chip, arrives at half, at once. Its answer is the results; the calendar had nothing of it, and the AI agents page's own "Open in Schedule" landed on a blank week. A bare /schedule/search still rests at peek.) (changed 2026-12-24, an agent, on the same: Home's plan row with a count of problems opens Problems at half. It landed on the calendar over the word "Problems", with nothing saying what they were, while the bar's count opened the list. The link says so in its history entry; a bare /schedule/problems still rests at peek.)

### Back returns each layer at its own height
2026-12-22 · agent · phones
In a phone's workbench (Schedule's Search, Courses, Generate's results, Problems; Plan's views), each layer of the drawer keeps its own height, as a maps app's cards each keep their detent: Back returns to the layer below at the height it had there, whether or not the drawer was dragged while the layer above was open. A drag decides where the layer it's on sits, and nothing more. Replaces "where a person put it is where it stays" for Back, which left a Search result list lowered to peek after a course was lowered to see the week, so the row someone came back for was under the week.
Revisit if: people lower a course to see the week and expect the list to come back lowered too, or a layer's height on Back hides what it was opened for.

### One chip size; a filter chip names short picks only
2026-12-10 · owner (PR 429, review round 6) · app-wide
Every chip is one size, Rhea's toggle at `sm`: 28px with 14px words ("text is too tiny" at 24px and 12px). Search's filter chips and course details' "Only fits" join the rest. Every pick-many filter chip says its label alone when nothing's picked and its label and a count when something is ("Gen-eds 2", "Credits 1", "Level 1"); the picks are in its accessible name and its menu. It hugs its words: it reserves only its "on" face at a one-digit count (the check, medium words and " 0" in tabular figures), so turning on and one to nine picks never change its size, and it holds no room for a pick it could name. (changed 2026-12-10, round 7: a chip named its pick when every pick was short, "Level 400s", and so reserved its widest pick, 125px for 54px of words; "Credits 3" read as a value beside "Gen-eds 1", a count. One rule now, and no reserved width but the check and the count.) (changed 2026-12-10, round 8: an unselected chip still held blank room for the check and " 0" it didn't show, "Open" 73px for 36px of words, and the five wrapped to three lines with Level alone at 320px. Each filter chip now has its own icon, which the check replaces in the same box, and says its label alone, on or off; the pick counts moved to the search's summary line. "Fits my schedule" shows "Fits" (its name keeps the whole words), so the five take two lines at the 320px sidebar and a 320px phone.) (changed 2026-12-11, round 11, the owner: a picked Level chip that said "Level" told nothing, and the summary line's "Fits my schedule / Open seats / Level: 400s" only repeated the chips. A pick-many chip now says its picks in place of its label, one or two by name and more counted ("400s", "300s, 400s", "3 levels"; "DSNS", "DSNS, DSHU", "3 gen-eds"; "3 credits", "3, 4 credits", "3 credit counts"), and the summary line says only how many courses (and how many aren't offered this term). A picked chip takes its words' width, so picking can rewrap the row of chips; the toggles, and every chip's "on" face, still never change size.) (changed 2026-12-18: Schedule's Search keeps one line of chips at the 320px sidebar, so Open seats, Credits and Level moved into a Filters menu at its end, whose chip counts what's on and can't name it. The summary line names those picks again, "12 courses · Open seats · 400s", and only those: Fits my schedule and Gen-eds still say their own. Plan's Search has room for every chip and is as it was.) Short fixed sets of chips (Blocks' days and presets) sit in equal columns on one row from a 320px sidebar. Neighbours wrap together or none do (RULES R-E): a course's stat labels share one line ("Avg GPA"), and a section's meeting lines all put their rooms under their times, or none do.
Revisit if: a set of chips outgrows two lines at 320, or a chip's picks rewrapping the row under an open menu gets in the way.

### What arrives late takes free room
2026-12-11 · owner (PR 429, review round 10) · the top bar
"When something has to arrive late, it should take space where nothing else moves." The scheduler's problem count waits on the plan's seats and changes, seconds after the first paint, and where nothing says a plan is coming (an account's plans on a new device) there's no width to hold for it without risking an empty slot, which round 9 failed. So it stands first among the bar's end, as its own part before the end's status (`AppBar`'s `arriving`; one glide list with it since review round 12): it comes in at the start's free end, and the credits, save dot, Share and the account keep their x. The bar's end reads problems, credits, save dot, Share, account ("The save dot sits beside Share", below). Where the address brings a plan (the demo, a shared link), the head script still holds a one-digit count's width from the first paint, so it lands in place; the frame snapshot's width wins once there is one.
Revisit if: the start's free room runs out as the count arrives (a narrow bar with many schedule tabs), so the count's arrival changes the bar's crowding.

### A tooltip sits centred on its trigger, or not at all
2026-12-11 · owner (PR 429, review round 10) · app-wide
"Tooltips must never cover the control's neighbours; place them on the side with room, centred on their own target." A sidebar tooltip takes the first of its trigger's four sides, centred on it, that covers no control and no label (a form's `label`, a field's `data-label`); round 9's places slid along a side to a gap are gone (Travel's "+5 min" sat 159px off its segment). Where no side is clear, the words get shorter, or the tooltip goes where K3 never asked for one: a control whose words say what it is ("More filters", an instructor's "Reviews" wherever its word shows, Travel's "+2 min", whose reason is now a line under the field). (changes round 9's slid places, docs/RULES.md K3)
Revisit if: a tooltip people relied on is missed, which would want its words on the page rather than a tooltip slid off its trigger.

### Every row in the Courses tab has its problems line
2026-12-11 · owner (PR 429, review round 10) · one feature
"Course rows must paint at their final height." Every placed row has one line for its problems from the first paint: a skeleton while they're worked out, then whole phrases in one line with "+2 more" for the rest, or "No problems" ("No other problems" when its seats are the only one, which its seat line says). The line no longer wraps (round 9's "whole, wrapping"): wrapped, rows of one list were 104, 120 and 136px and broke a phrase across lines. The full list is in Problems and course details.
Revisit if: people miss the problems behind "+N more", which would want the row to open them, not to grow. (changed 2026-12-11, round 11, the owner: "rows must be uniform at every sidebar width". A course's title is one line too, cut short with an ellipsis where the row runs out and said whole in a tooltip only then (K3), where it wrapped ("…Beginnings to / 1877" made one row 120px beside 104s). Register's rows say their overlaps on the same kind of line, "No overlaps" where there are none, where they listed one a line (68, 84 and 100px).) (changed 2026-12-18: only a row with a problem has the line. "No problems" under every course said nothing, five times, and hid the one that mattered. "Paint at their final height" still holds: the rows wait, as skeletons, until their courses and walks are known, so none grows a line after it's drawn. The titles stay one line. Register's rows follow: "No overlaps" is gone, and only a row that overlaps something says so, so a list's rows can be two heights.)

### The week's hours fit the plan, not its ghosts
2026-12-11 · agent (PR 429, review round 10) · one feature
The calendar's hour height fits the hours of the plan's own classes and blocks; a course's sections (ghosts), which arrive with their department, extend the grid past them and are scrolled to as before, so the hour lines never move as they come in (85px an hour, then 64, on /schedule/course/ENGL101). A course with evening sections now shows them below the fold, scrolled to, rather than the whole week squeezed.
Revisit if: people miss a course's evening sections, which would want the hint to say where they are, not the hours to shrink under the pointer.

### A frame whose code didn't arrive stays as served
2026-12-11 · owner (PR 429, review round 10) · the frame
When the tab bar's code fails to load (offline, a deploy that removed it), the page stands with the frame the server drew, whose tabs are plain links that still go where they say. The frame asks for its code again when the browser comes back online, and on a backoff while it's online (`untilLoaded`, `src/components/lazy-frame.tsx`), and comes alive where the browser fetches it afresh; some browsers keep a failed module fetch for the page's life (Chromium 153 does), and there it stays as served until the next page load. Chosen over reloading the page to force it, which could lose what's being typed. `e2e/top-bar.spec.ts` checks the page stands and its tabs navigate, not that the frame hydrates.
Revisit if: the served frame's plain links turn out to lose state people care about, or a later Chromium drops the failed-fetch cache everywhere we support.

### Opening a schedule tab never resizes it

The owner, review round 12: "the held state is the complaint. Most people click a tab and leave the pointer there, so they'd see their chosen tab as 'Sched… ⋯' with a dead gap." Round 7 had a click hold every tab's width while the pointer stayed on the strip, so the opened tab fitted its … and medium name inside its old box, cutting its name. Now selection is a toggle that never resizes (R-C), the usual way: every tab reserves the width its name takes in medium (an unseen copy drawn by CSS under the name) and the …'s 32px, open or not, and the … shows on the open tab and on a tab under the pointer or with focus, as a browser tab's close button. The weight rule (C3: selected is the fill, medium and the mark) is unchanged. A click changes no width, so nothing is held: the held strip and the … that let the pointer through are gone. The bar's room weighs each tab at its reserved width (`bar-room.ts`). Every tab is a little wider than its regular name needed, which the bar's levels absorb. (changed 2026-12-11, review round 13, owner: the …'s 32px left every tab, the medium name's reserve stays: "One … for the open schedule", below.)

### One … for the open schedule
2026-12-11 · owner (PR 429, review round 13) · the top bar
"no per-tab ⋯ slot. Tabs size to their name at medium weight and nothing else. The schedule actions move to one ⋯ button right after the tab group that acts on the selected schedule (right-click on a tab can open the same menu for that tab). And the problems chip keeps its slot when a schedule has no problems … so switching schedules never moves the tabs at any width." At 1024 "Copy of Sched…" was cut at 108 of 130px beside 32px kept for a hidden …, and the count vanishing for an empty schedule grew the tabs 150 → 172px. Now a tab is its name's padding and its medium name; one … (`[data-schedule-menu]`, "Schedule A options") sits 4px after the tabs, before "N more" and New schedule, with Rename, Duplicate, Make main schedule and Delete; a right click on any tab opens the same items for that tab (the kit's `ActionContextMenu`), and Rename edits that tab in place. The problem count's slot, once the term has a schedule with courses, keeps at least the room of the longest count up to 99 at that width ("⚠ 99", or from 1536px "99 problems · 9 notes", the words `problemCountWords` gives with a one-digit count of notes), drawn unseen in its own type, and the widest it's been this load, the count at its end, an empty schedule's room held empty; it's drawn in one frame, with no fade, its room empty while the count is late.
(changed 2026-12-11, review round 14, owner: "The ⋯ menu's schedule name is a hidden span, and it lacks 'Make main schedule'. Give it a visible header with the schedule's name and the same items as the right-click menu." The …'s menu is headed by the schedule's name, drawn, as the right click's is, and both list Make main schedule whenever the term has drafts, disabled on the main schedule, its tooltip saying it's already the main one. And "the problems slot is never blank": an empty schedule shows the quiet "No problems" check in that room, its check alone below 1536px; a first visit's slot holds that check's room from the first paint.)
Revisit if: people don't find the … away from the tab, a count past 99 or ten notes is common enough to move the tabs, or the reserved words leave a hole people notice beside a short count (then the words could keep to the problems, the notes in the tooltip).

### The save dot sits beside Share
2026-12-11 · owner (PR 429, review round 11) · the top bar
"14 problems ● 25 credits": between the problem count and the credits the save dot read as a bullet separating two words. It moves after the page's status, just before Share, on every workbench's bar (Schedule, Plan, Todo) and the first-paint frame that stands in for them, so it sits between words and an icon at every width and never between two words; and the status before it (the credits, Todo's sync) can change width without moving it. A phone's stays beside the account. The 8px between parts is unchanged.

(changed 2026-12-11, review round 12: "18 problems  25 credits ●" at 1920 still read the dot as the credits' mark, 8px from each. It's Share's neighbour now: one group with Share, 4px from it and 8px from the status before it, in the first-paint frame too. And one rule for the term beside it: its picker's chevron shows at every width, as it did only from 1536px, since it's a menu; its Now or Next tag gives its room back at level 5 without the chevron taking it.)
Revisit if: a bar's status grows a control after the dot's place (a tool beside Share), which would put the dot between words again.

### A meeting's kind has one spelling: "Discussion", "Dis", "Lab"
2026-12-11 · owner (PR 429, review round 12) · app-wide
"Pick one spelling for discussion across landing and app": it was "Dis" on the landing and in course details, "discussion" and "dis" on the calendar's blocks. Every place takes course details' words (`meetingKindWords`), Testudo's own short forms: "Discussion" and "Lab" where they fit, "Dis" where a block is narrow, else none. Capitalised everywhere, as course details' kind column and the phone's day already were. What a screen reader hears ("CMSC330 0101 discussion, …") is a sentence and keeps its lower case.
Revisit if: a kind gets a short form Testudo doesn't use, or the calendar's blocks drop the word for a mark.

### Plan's course details: a 2.5s wait, then late sections wait behind a line
2026-12-12 · owner (PR 429, review round 15) · Plan
"Keep the 2.5s cut-off, and make what happens after it obey L6 instead of listing it as open. After the cut-off, a section that hasn't arrived draws as one fixed-height line in its place ('Who taught it' plus a quiet 'Loading' that becomes 'Couldn't load · Retry' if the source fails). If its data arrives after that, it does not insert itself and push what's below. The line becomes 'Who taught it · Show', and the section opens only on that press (the user's own action may move things; arrival may not). Same pattern for Grades or any other late section in that panel." Course details in Plan waits up to 2.5s for its facts, who taught it and PlanetTerp's grades, then draws once; each part still out (the facts card, Who taught it, Grades) is the section header's line until Show, Retry asking only its own source.
Revisit if: people often find a section waiting behind Show on a working connection, which would say the 2.5s is too short.

### A block says its kind whole, or not at all
2026-12-12 · owner (PR 429, review round 15) · Schedule and the landing
"'Dis': no cut words anywhere, demo or app. A block label shows whole words only. When the course code and kind don't fit on one line, put the kind on its own second line under the course code if the block is tall enough for two lines. If only one line fits, show the course code alone, whole, and let the tooltip and the detail view carry the kind. Never 'Dis', 'Disc' or any fragment." The calendar's blocks and the landing's demo drop the short forms: the whole word beside the code, else on its own line under it (ahead of the time and the place), else the code alone. This narrows the round-12 entry above for blocks; its short forms stay only where course details lists a section's meetings.
Revisit if: a kind's whole word won't fit even a day-wide block's second line, or people miss the kind on one-line blocks.

### The week's hint says fewer words before it takes a second line
2026-12-11 · owner (PR 429, review round 12) · Schedule
"One line, or a shorter text at those widths." Each hint over the week has a short form ("Pills are your walks between classes.", "Every section of CMSC351 · click one to switch"), shown where its whole words don't fit on one line, measured, so the hint is one 34px line at every width and the week holds one line's room again (round 11 held two below 1024px). The short form drops the extras first: the key to press, "18 more with other times", the preview's "Outlined classes are changes from …". A calendar too narrow even for the short form (narrower than a 320px phone) cuts it with "…", the one case left.
Revisit if: people at 768px or on a phone miss what the short forms leave out, which would want the hint to open into its whole words, not to wrap.

### Walks that don't fit their gap show as a mark
2026-12-11 · owner (PR 429, review round 13) · Schedule
"Tight walks as a gap mark. Hiding nearly every pill defeats the feature, since tight walks are exactly the ones in short gaps. Keep the full pill wherever it fits its own gap. Where it doesn't, draw a gap mark." A walk is drawn only in the gap between its two classes, across the lane they share (or between them in different lanes), touching no block and off the window's edge: its whole pill where that fits, else a 2px bar centred in the gap, muted when the walk is fine, the warning colour when tight and the problem colour when it can't be made. The mark is a button the size of the gap, so it never takes a block's click: its tooltip and name say the walk ("8 min walk, ESJ to CSI"), a click opens its details as a pill's does, and a tap shows the words in a card with "See the route". Pills moved aside or shrunk to an icon (round 12) read as the wrong pair and sat at the window's edge; hiding every pill that didn't fit (earlier in round 13) left 4 of 28 walks on an eight-course week at 1280×900 and none of the demo's. A walk with no room even for the bar (back-to-back classes, or one whose mark would lie over another's in the same gap) isn't drawn; it's in Travel and Problems.
Revisit if: people miss what a mark is (the walk hint names pills and marks), or two walks into one gap are common enough to want both marks.

### Walks that don't fit their gap: a badge on the class, or Travel
2026-12-11 · owner (PR 429, review round 14) · Schedule
"Drop the 2px bars; they read as gridlines, and their colours are inconsistent. Plenty-of-time walks get no mark on the calendar; Travel lists them. Tight and not-enough walks get the full pill in their gap where it fits. Where it doesn't, they get a small warning badge in the destination block's top-right corner, as part of the block, with a tooltip, a tap and an accessible name like 'Tight walk: 9 of 10 min from CMSC330, IRB to ESJ'. When several walks go into one block, the badge shows the worst and its name lists them all. Use the same warning and problem tokens as Travel and Problems everywhere, so not-enough is the problem red." A pill's gap is the part of the column both its classes span, so classes in lanes that don't overlap never get one (a pill centred between them sat over a third class); the badge is a 16px button inside the class's corner, the class's code beside it or a row under it; a phone's day list takes the same tones and puts each walk between its own two cards. Replaces the round-13 gap marks above. Then, on the round's report: "plenty-of-time walks get no mark on the calendar at all, not even a pill where one would fit. Only tight and not-enough walks are drawn." A walk with time to spare (or no walk time yet) draws nothing on the grid at any width; Travel lists every walk. A phone's day list still shows a fine walk between its own two cards, as the line between them; one from further up is left to Travel.
Revisit if: people miss the walks with plenty of time on the calendar (the week no longer shows how far apart two fine classes are), or a class with a badge in a narrow lane loses its code to the row under it often enough to matter.

### Signing in keeps the hues a device's schedules wore
2026-12-11 · owner (PR 429, review round 14) · Schedule, sync
"Signing in recolours the device schedule's copy so that touching blocks share a hue. The copy must keep every hue." On a first sign-in the account's course colors win the settings merge (`mergeSettings`), so a schedule brought from the device would repaint in them (CMSC351 turned the account's violet beside MATH240). Every schedule the device brings, as it was, renamed for a clash or as a copy of one the account holds differently, takes its own hue (`Plan.colors`) for each course whose color would change, so it looks exactly as it did signed out; the account's own schedules keep the account's colors.
Revisit if: people expect signing in to bring the device's colors to every schedule instead.

### A department the term has matches as typed
2026-12-11 · owner (PR 429, review round 14) · Search
"Search 'CMSC' with '2 credits' lists VMSC660/699/720." Words of four or more letters allow a typo, and "cmsc" was one, so it matched VMSC's and FMSC's codes a letter off and filled a filtered list with other departments. A query word that is one of the term's departments now matches as typed (codes already did); a four-letter word the term has no department for is still a word, typos allowed ("cmsx" finds CMSC).
Revisit if: people type a department a letter off and expect its neighbour's courses.

### Control labels never wrap; a draft's button says "Make main schedule"
2026-12-12 · owner (PR 429, review round 15) · Schedule
"'Make Engineering heavy option (copy) main' pill wraps to two lines, 42px tall, at sidebar 320. Decision: control labels never wrap; the button reads 'Make main schedule'." The schedule's name is in the heading above it, so the button doesn't repeat it, and its label is one line at the 320px sidebar on Courses and Register.
Revisit if: a draft line ever holds a control whose label can't be short.

### An unread room row is as tall as a read one
2026-12-12 · owner (PR 429, review round 15) · Chat
"The unread 'Section 0101' row stacks its dot under the date, so when it's read the CMSC330 header moves y 284→270. Decision: R-C, row height is the same read or unread; dot inline." The unread mark (a dot, or the count) sits on its time's line.
Revisit if: a row ever needs a third piece of state at its right. (changed 2026-12-18, agent: the mark is always the count, no taller than its line.)

### A tooltip sits off its own trigger, clear of its list's other rows
2026-12-12 · owner (PR 429, review round 15) · Kit
"A tooltip never overlaps its own trigger (6px gap) and takes the side that covers no sibling row in the same list." The kit's tooltip places itself beside what a click on its trigger takes: a row's one control (a chat room's name, whose `::after` covers the row) is placed beside the whole row. In the sidebar it tries the sides that cover neither a control nor another row of its trigger's list (a list item, a grid row, a gliding list's item, or a fact of the facts card's list) first; a side over another row but no control comes next, and covering a control comes last.
Then, on the round's report: "accepted in principle, with one change. In a dense row, first flip the tooltip to another side where it can keep 6px without covering a control. Use a smaller gap only when no side works, and never below 2px, so it never touches or sits on its trigger." Every side is tried at 6px first; 2px only where none works; the touching place is gone. Generate's course rows are 8px above and below (were 6px), so a row's Remove has its tooltip 2px off it rather than touching.
Revisit if: a dense list leaves no side clear of its rows often enough that its tooltips sit far from their rows.

### Popovers and menus never cover the top bar
2026-12-12 · owner (PR 429, review round 15) · Kit
"The reviews popover starts at y=27, over the bar (ends y=48), hiding '/ Plan A'. Decision: popovers and menus never cover the top bar; their collision boundary starts below it." Every popover, menu, context menu and select in the kit takes the family bar's bottom edge as the top of its room (`underBar`, src/components/ui/popup.ts), read as it opens; one too tall for its room scrolls inside it.
Revisit if: a page wants a popup over its bar (none does).

### Signing in says nothing when nothing changed
2026-12-17 · agent, under the owner's standing direction (PR 429, review rounds 21 and 22) · Sync
When the first sign-in on a device only brings the account's schedules or four-year plan down to a device that had none of its own, no toast shows: nothing changed that needs explaining, and what came is on the page. The toast landed mid-canvas on whatever page was open (Chat's empty room in the captures), and rewording it ("is here", then "is on this device now") didn't make it earn its place. A sign-in that uploads this device's work, renames a clash or keeps both versions still says so (`syncToast`, src/features/sync/messages.ts). Follows "Don't yell at the user" (DESIGN.md §5). One more silence: when someone signed in to watch a seat and the watch's own toast is up, "Your 3 schedules are saved to your account" is skipped, since it covered "Watching CMSC351 0101" and its Undo; a rename or a kept copy is news, and still shows. (changed 2026-12-23, agent: the note about the sign-in never covers what the person signed in to do)
Revisit if: people sign in on a new device and can't tell whether their schedules came across.

### A panel's header is one line, in every product
2026-12-18 · agent (the one-line form); 2026-12-17 · agent, under the owner's standing direction (PR 429, review rounds 22 and 23: no subhead) · Kit
A panel header is its title and, at most, a status of facts beside it ("Schedule A  16 credits · 5 courses"), never a descriptive subhead: filling an empty status line with "Credits and GenEds, by kind" and "This week, by course" was blocked in round 23. The title, its status and the header's buttons are level, with no second line and no room kept for one, in Schedule, Plan, Chat and Todo (`PageHeader` at panel size; `e2e/panels.spec.ts`, and the quality gate's `panelAnatomy`). When both don't fit, words are cut before the title, which says which panel this is. Counts have an order: the first is never cut, the later ones go whole, then the title shortens to a floor with its name in a tooltip. Courses' first is its credits, which nothing else on the page says; the schedule's name is in the bar too. Search has no title on screen: its field is the header, in the same band. Rounds 22 and 23 asked for no subhead, not for this form; putting the status on the title's line is the agent's call. (changed 2026-12-18, agent: this was "A panel's title sits on one line, with a status under it or not", where most panels held an empty status line's room and Chat's and Todo's were exceptions. With every status beside its title, that room was a gap under each title that nothing filled, and the exceptions made two header heights; one form has neither. Changed again the same day, agent: a status of counts was cut before the title, and a long schedule name hid the credits.)
Revisit if: people can't tell two schedules apart by their shortened names.

### Reviews is a thin page in the frame
2026-12-17 · owner (Dec 9), built by the agent · Reviews
"the only recommendations out of the six that you should do are Give Schedule five tools, not seven and Make Reviews a thin page inside Terpsicle." While our Reviews pages stay off (`REVIEWS_PAGES_ENABLED`), the purple tab, the product menu and the bar open `/reviews`, a reading page in the frame (PRODUCT-MODEL §3, "/reviews"): "Reviews", a status line crediting PlanetTerp, the search over instructors and courses, Your classes (the classes your plans say you took) and Most reviewed. It hosts no review text and writes nothing, so the owner's 10/5 point stands: every row, and every search result, is a way out to PlanetTerp in a new tab with the arrow. With our pages on, `/reviews` is our own front page as before. No tab leaves the app.
Revisit if: people want reviews read in place, which would mean turning our pages on.
### A demo of Reviews at /reviews/demo
2026-12-21 · owner, built by the agent · one feature
"maybe we should make one demo page just to show what our UI would be like if we replicated all functionality of planetterp so it could retire? maybe just a small link as part of the subtext under the title on the main page? idk i'm just curious. let's make sure that this page is similarly excellent to the rest of everything." It's a demo and changes none of the Reviews decisions: `REVIEWS_PAGES_ENABLED` stays off, Reviews stays the thin page, and PlanetTerp stays where reviews are read and written. `/reviews/demo` is one course, CMSC351, with everything PlanetTerp does for it: grades by instructor and term, who's taught it, reviews, an instructor's view opening beside the course, writing, reporting and "Yours". It's up whether or not our pages are, noindex, in no menu or sitemap, and linked only from the thin page's status line. Its numbers are PlanetTerp's, recorded once into the repo (`scripts/record-reviews-demo.ts`), so the page asks PlanetTerp for nothing. Its reviews are samples, each marked "Sample", about the course and the writer's own work and never about how a real instructor teaches. Nothing on it is sent or saved. It draws with the flagged pages' own components, fixed in place, so they get what it improved.
(changed 2026-12-23, owner: "especially on the demo page of the reviews stuff, it's really not great. feel free to build out how that entire thing would look like, if say we got the go ahead to migrate everything over from planetterp and we were the new canonical thing. it should be an excellent experience, and we actually worked on it before but it won't match our new design language — we did try to replicate how planetterp did a lot of things so that it felt familiar to people." The demo is now the whole product, not one course: the front page and its search, four departments' courses and everyone who's taught them, writing, reporting, "Your reviews" and the policy, each under `/reviews/demo`. It's the flagged pages themselves, over data and an API of its own (`src/features/reviews/site.ts`), so there's one set of components and what's fixed in one is fixed in the other. A review you write shows on its page until you reload, and is never sent. Every sample has a "Sample" badge beside the name or stars it's read by, and none gives a real instructor under 4 stars. The classes it says you took are your own plans', as on the real pages, or none. One line at the top of each page says it's a demo. Still noindex, still linked only from the thin page, and still nothing of PlanetTerp's fetched: the numbers came from files we already publish. What the pages became: "Reviews as the place to look a class up".)
Revisit if: our Reviews pages turn on, which makes the demo redundant, or its numbers grow old enough to mislead.
### Sample plans are gone; Plan starts empty or from a transcript
2026-12-17 · owner (Dec 9), built by the agent (Plan PR) · Plan
"sample plans only has CS, not that it needs more but kind of silly to have a feature for that when there's only one, i'd rather you scrap it." Plan's first visit offers "Start your plan" (filled: empty semesters from the term you pick, and Search open to fill them) and "Import your transcript" (outline). The Samples view, its route's page, the plan menu's "Sample plans" and the board's sample preview are gone; `/plan/samples` redirects to `/plan`. The Computer Science template stays as Plan's demo plan at `/plan?demo=1`, which no page links to, as the scheduler's demo, so demos and tests start from a full plan. Plans that started from a template keep their record of it, so saved and synced plans load as before. This replaces "Plan's three tools: Samples previews, Import is a page" for Samples.
Revisit if: students ask for a starting plan for their major, with more than one major to offer.

### Plan's two tools: Overview and Search
2026-12-23 · agent, for the owner to confirm · Plan
The owner asked why the GPA is at the top, and whether the side's tabs make sense. A student asks a plan two things: where do I stand, and what do I put in. Progress and Problems were both the first, and the line over the semesters said it a third time, so they're one view, Overview: the credits, the GPA, the GenEds still needed, the problems. The line over the semesters is gone, so the semesters start at the top. The GPA is a result, not a plan: it's in Overview's corner, quieter than the credits, and isn't there before a grade is, or while the courses it's weighed by are loading. GenEds sort by what's left, with the met ones folded to a line, and Search opens on the same list instead of a blank pane. Problems are last in Overview, since some arrive late and nothing's under them to move; the bar's count opens there, so the rail needs no badge. `/plan/problems` goes to `/plan`. The other way was no rail: one panel, its header always the search field, with the overview under it until you type. It's one place fewer, but Plan would stop sharing Schedule's rail and keys.
Revisit if: people look for their problems on the rail, or a phone's Overview grows too long to reach them.

### A semester says what its schedule has that it doesn't
2026-12-23 · an agent's design, approved by the owner from before and after pictures · Plan
A student builds next semester in Schedule, and Plan still says it's empty: every credit, GenEd and problem in Plan is wrong until they type the courses again. Now the semester's card ends with one quiet line, "From Schedule A: CMSC330 and MATH240 aren't here. Add them", the Courses panel's line the other way, with one Undo. It's the same row in both places, as docs/PRODUCT-MODEL.md's fifth question proceeds. It names three courses and counts the rest. It counts courses with a section, not bookmarks, which are maybes; it leaves out a course planned for another semester, since adding it would plan it twice; it's only on terms Testudo lists, and never on a semester that's over and has its courses. It isn't a copy that keeps itself up to date: a draft schedule would rewrite the plan, and neither list would be the student's own. The semesters wait for the schedules to be read, a few milliseconds, so the line is there from the first draw and moves nothing.
Revisit if: a term's main schedule and its semester become one list, or people leave the line up because they mean the two to differ.

### The bars stop growing with large text
2026-12-22 · agent's reading, for the owner to confirm (#494) · Frame
At 200% text the family bar had room for nothing but its own words: "Sign in" took 150px of 390, and the schedule's, the plan's and the site's names folded away. On a phone the bars now stop growing at about 115% (their words and spaces, `src/styles.css`), as iOS's and Android's own bars do, and everything under them grows in full and never scrolls sideways. The type scale's steps stay in rem; `src/components/design-tokens.test.ts` allows the cap in the family bar and the tab bar only, and never below 110%. A name that still doesn't fit is cut short, not dropped.
Revisit if: someone who reads at large text finds the bar's words too small, which would mean folding more of the bar into its menus instead.

### A visit to a filter menu is one step back
2026-12-22 · agent's reading of "Back and Forward undo navigation" (2026-09-26), for the owner to confirm (#494) · Search
A phone's Filters sheet asked for toggles that replace the history entry, which would leave a filter nothing for Back to undo. So the first pick in one opening of a menu, a phone's sheet or a desktop's, pushes an entry and the rest of that opening replace it: Back undoes the whole visit's picks at once. A visit whose picks end where they began takes its entry back, so no Back seems to do nothing. Back with the sheet open closes the sheet and keeps the picks. (changed 2026-12-23, owner's pick: on a phone Back closes any menu's sheet, not only Filters: out of a submenu first, then out of the menu.) (changed 2026-12-23, agent, the same for every phone sheet: `Sheet` takes Back itself, so one with unsaved work in it still guards it, and Android's own Back takes the same single step.)
Revisit if: people expect Back to undo one chip at a time.
