# Mobile testing on real engines

`e2e/` checks the phone layout in headless desktop Chromium with emulated touch and a faked keyboard. That can't show what a phone's own browser does: its on-screen keyboard panning the page, its toolbar collapsing, pull-to-refresh, Safari's zoom on focus. The **mobile lab** (`scripts/mobile-lab/`) runs a scripted set of phone scenarios against a deployed Terpsicle on real mobile browser engines, and records what happened at every step.

| Engine | What it is | Touch and keyboard | Where it runs | Time |
|---|---|---|---|---|
| `webkit` | Playwright WebKit with an iPhone 15's viewport, touch and user agent | Emulated taps; drags are mouse drags and scrolls are script scrolls (Playwright can't send WebKit a touch drag), so `grabber-drag` is skipped; no on-screen keyboard or toolbar | Ubuntu runner | ~13 min |
| `android` | Chrome on an Android 17 emulator (Pixel 7 profile, Google APIs image, which ships Chrome 145) | Real: `adb shell input` taps, swipes and typing through the IME, so Android's pull-to-refresh, keyboard and dynamic toolbar are the real ones | Ubuntu runner with KVM | ~15 min |
| `ios` | Safari on an iPhone 17 with iOS 26.2 in the iOS Simulator | Real: XCUITest touches and taps on the software keyboard (the Simulator's hardware keyboard is disconnected), so Safari's panning, zoom on focus, rubber-banding and toolbars are the real ones | macOS runner, Appium's XCUITest driver (prebuilt WebDriverAgent) | ~45 min; ~55 with `video` |
| `chromium` | Playwright Chromium with the same phone viewport and CDP touch | Emulated | Local only (agent sandboxes have Chromium and no WebKit) | ~7 min |

Times are a whole CI job with every scenario, setup included.

A job that runs out of time still uploads what it has and fails; it never ends cancelled with results inside. Its `RESULT` says `Incomplete (n of m scenarios)` until every scenario has run. The Android job first waits up to 90 seconds for the emulator to finish starting (booted, SystemUI up, and no top inset on a blank page, which a missing status bar gives), and fails saying so rather than run scenarios on a half-started one (`scripts/mobile-lab/devices/system-ui.ts`). On iOS, an attempt the Simulator loses (Safari's remote debugger silent for 120 s, or no app shell after asking twice) runs once more: the lost one stays in the report as `<id>-lab-error`, counted as a lab error apart from the app's failed checks, and doesn't fail the run (`simulatorLoss` in `scripts/mobile-lab/checks.ts`); lost twice, the scenario fails.

**The images matter.** A browser years behind draws a page no student sees. Until 2026-12-21 the emulator was Android 14 with Chrome 113 (early 2023), where the empty schedule's card had no surface and the tab bar's resting marks were in full colour. The cause: Chrome 117 and older (119 is fine) drops a whole declaration that reads `var(--x,)`, an empty fallback, when `--x` is registered by `@property` with no initial value, and Tailwind 4 builds every `ring`, `shadow` and `filter` utility that way. To test an older phone on purpose, name its image in `android_image` or `ios_version`.

Page scripts (the probe) go over each browser's debugging protocol; every touch goes through the platform's own input on `android` and `ios`. Both map page coordinates to the screen with a calibration tap at the start of each scenario, after a rotation, and whenever `innerHeight` says a toolbar slid away, because the page's origin moves with the toolbars. The scheduler's scenarios show the Week first: a phone opens on Day while a term's classes are on. Both also start each scenario by clearing the site's storage, caches and service worker (from `/robots.txt`, a page with no app on it), so every scenario is a first visit. If Safari is still on `/robots.txt` a minute after being sent to the scenario's page (twice in some 60 scenarios on 2026-12-21), it's sent once more, and the action log says so. A piece the browser never answers about gets three seconds and a line in the job's log ("clearing storage: done but for …").

## Running it

**In CI** (`.github/workflows/mobile-lab.yml`):

- **Any URL, any engines:** Actions → *Mobile lab* → *Run workflow*. Inputs: `url` (default production), `engines` (default `webkit`; add `android,ios` when needed), `scenarios` (ids, comma-separated; empty for all), `repeat` (each scenario this many times, for an intermittent failure; repeats are `<id>-2`, `<id>-3`, …), `video` (off by default; enable when motion is useful evidence), `android_image` (the emulator's system image, whose Chrome is the one tested; default `37.0`), `ios_version` (default `26.2`, on an iPhone 17; an 18.x runs on an iPhone 16).
- **Not while `main` is deploying.** The new version's "Update ready" message takes the drawer's resting row, and lies over the foot of the pages with no drawer, for 20 seconds.
- **Signed-in scenarios** (`chat-room`, `todo-drawer`) need the test accounts that only test copies have: give a PR preview's URL. On production they're skipped, and say so. `chat-room` is worth more in a room with a screenful of messages: send a few on the preview first, as a test user. No scenario sends a message, a review or feedback anywhere.
- **Explicit investigations:** choose the PR preview URL when investigating a change. There are no automatic nightly or PR-label device runs. The required CI gate includes small phone Chromium/WebKit smoke checks; **Browser diagnostics** supplies desktop/phone page grids and the full regression suite (docs/TESTING.md).

A run fails when a `fail` check fails (below); results are published either way.

**Locally:**

```sh
pnpm tsx scripts/mobile-lab/run.ts --engine chromium --url https://terpsicle.com
pnpm tsx scripts/mobile-lab/run.ts --engine webkit --url http://localhost:3000 --only keyboard-at-half,rotate
```

`--url` names the deployment; the lab opens its scheduler at `/schedule` (a URL with its own path is used as is), and a scenario about another product opens that product's page there. `--repeat <n>` runs each scenario n times. `--out <dir>` picks the results folder (default `mobile-lab-results/<time>-<engine>`, git-ignored); `--no-video` skips recordings. `android` needs `adb` with one emulator or phone attached (with USB debugging, Chrome installed, and for an emulator a Google APIs image so Chrome reads its command-line file). `ios` needs a Mac with Xcode, an Appium 3 server with the XCUITest driver (`APPIUM_URL`, default `http://127.0.0.1:4723`) and optionally `IOS_DEVICE`, `IOS_VERSION` or `IOS_UDID`. Don't run `playwright install` in an agent sandbox; use `chromium` there.

## Reading results

Every CI run is uploaded as the workflow run's artifact, `mobile-lab-<engine>` (kept 14 days), with one folder, `<UTC time>-<engine>-<workflow run id>/`. The job summary links the artifact and gives the result. Nothing goes in Git: recordings once grew the repo past 400 MiB, and `pnpm lint` now fails on test output, recordings and files over 2 MiB (`scripts/check-tracked-files.ts`).

- **On GitHub:** open the workflow run, then its summary's link (or **Artifacts** at the bottom), and unzip it. The folder's `README.md` shows each scenario's steps as screenshots next to what the step measured, with failed checks in bold, and links each scenario's recording.
- **From a checkout (agents):** download the artifact through the GitHub API (`GET /repos/zsrobinson/terpsicle/actions/runs/<run id>/artifacts`, then the artifact's `archive_download_url`), unzip it, then read `README.md`, look at the screenshots, and query `summary.json`.

A run folder holds:

- `README.md`: the report.
- `summary.json`: everything. Per scenario, per step: the actions since the last step (with the points touched), the checks, and the **probe**:
  - `innerWidth`/`innerHeight`, `visualViewport` (`height`, `offsetTop`, `scale`), `scrollX`/`scrollY`, the document's scroll size;
  - the drawer's `data-snap`, its rect and the height of its inside, and at peek what a tap on its row would reach (`rowHit`) and the message in the row's place, if there is one (`message`);
  - the tab bar: its rect, whether it's hidden, and the tabs marked as current; the page's `h1`; text fields drawn under 16px;
  - `activeElement`, its rect and what's on top of it (`hit: "self"` when nothing covers it);
  - the open panel's heading and scroll positions, the search results' and the calendar's;
  - `events` since the last step: `resize`, `vv-resize`/`vv-scroll`, window `scroll`, `focusin`/`focusout`, `visibility`, `pagehide`, `beforeunload`, `pointercancel`, `touchstart`/`touchend` (with the point the page felt), `vt` (one of the app's view transitions starting, with its type, and `null` once it's over), errors;
  - `frames`: a per-animation-frame trace of whatever moved, as `[ms, drawerTop, snap, innerHeight, vvHeight, vvOffsetTop, vvScale, scrollY, focusedTop, watchedTop, vvPan]`. `watchedTop` is the tab bar's top, or that of whatever the scenario watches (`lab.watch`: the marketing page's sample screen, a Chat room's composer). `vvPan` is how far the visible band is panned inside the page's layout viewport (`pageTop - scrollY`): iOS 26 adds the page's own scroll to `offsetTop`, so don't read a place on the screen from that. This is how a drawer that jumps or a field that slides out of view mid-animation shows up, even between screenshots.
- `<scenario>/NN-<step>.jpg`: the whole screen, browser toolbar and keyboard included on `android` and `ios`.
- `<scenario>/video.mp4` (`.webm` on `webkit`): the scenario's screen recording.
- `RESULT`: three lines for the job summary.
- `browser-log.txt` (`webkit`): WebKit's own output (`DEBUG=pw:browser`).
- `kernel-log.txt` (`webkit`): the runner's kernel lines about segfaults and OOM kills, and `free -m`: how a crashed page process died.
- `webcontent-log.txt` (`ios`): the Simulator's log lines from Safari's page process about crashes, memory pressure and jetsam.

Each step also records `memory`: the resident size of the engine's page processes, read with `ps` on the runner (WebKit's `WebKitWebProcess`, Chromium's renderers, the Simulator's `com.apple.WebKit.WebContent`; not on Android). It counts every such process on the machine, so it's only meaningful on a CI runner, not a shared sandbox.

`jq` gets the numbers fast, e.g. every failed check:

```sh
jq -r '.scenarios[] | .id as $s | .steps[] | .name as $n | .checks[] | select(.ok|not) | "\($s) / \($n): \(.severity) \(.id): \(.detail)"' summary.json
```

## Checks

Every step checks (`scripts/mobile-lab/checks.ts`):

| Check | Severity | Fails when |
|---|---|---|
| `no-reload` | fail | The page reloaded or navigated (the recorder the scenario installed in the page is gone): pull-to-refresh, a history swipe, a crash. |
| `no-page-errors` | fail | An uncaught error or rejection. |
| `no-update-on-a-first-visit` | fail | "Update ready" is on the page. Every scenario starts from a cleared browser, so its service worker is a first install; only a deploy landing mid-scenario would make a real one. |
| `focused-field-visible` | fail | A focused text field isn't wholly inside the visible band (the visual viewport, by `vvPan` above), or something covers it: the keyboard, or a pan that moved it out of view. |
| `drawer-on-screen` | fail | The drawer's top is off the screen. |
| `page-process-alive` | fail | The page's process crashed (Playwright's "Target crashed"), with the last actions and page-process memory as evidence. |
| `rail-tabs-reachable` | fail | In the desktop layout (a phone on its side is over 768px wide), a rail tab is past the bottom of the screen and the rail doesn't scroll. |
| `page-not-scrolled` | warn | The window scrolled: the page itself moved. On a page that does scroll (Reviews, the marketing page), only sideways counts. |
| `not-zoomed` | fail | The visual viewport's scale isn't 1 (Safari zooms into small text fields). |
| `never-zoomed` | fail | In any frame, it wasn't 1. |
| `fields-16px` | fail | A text field on the page, tapped or not, has text under 16px, which Safari zooms into. |
| `no-horizontal-overflow` | warn | The document is wider than the screen. |
| `drawer-rests-at-snap` | fail | At rest, the drawer's top isn't where its snap puts it, so its content is laid out for one height and shown at another. The heights are restated in `expectedDrawerTop` (peek 56px on the tab bar, or as tall as a message in it; half 50%, full to 48px from the top): change them with `src/lib/drawer-heights.ts`. |
| `resting-row-clear` | warn | At peek, a tap on the middle of the drawer's row would reach something else. |
| `drawer-moves-one-way` | warn | Within one step the drawer reversed direction more than once (a flash or jump). |
| `focused-field-never-above-view` | fail | In any frame the focused field was above the visible band. |

Scenarios add their own (`results-visible`, `list-bottom-on-screen`, `drawer-follows-finger`, `tab-bar-shows`, `composer-sits-on-the-keyboard`, `sticky-screen-holds`, …). A `fail` fails the run; a `warn` shows in the report.

## Scenarios

In order. Each starts with a fresh load.

**Schedule** (`scripts/mobile-lab/scenarios.ts`):

| Id | What it does |
|---|---|
| `first-load` | The first screen, then after it settles: the drawer at rest on the tab bar and, on `ios`, the status bar the page's own colour (`status-bar-on-paper`, fail; read from the screenshot's corner). |
| `empty-schedule` | The empty schedule's card with the drawer at peek, at half, and with the phone on its side. The card must stay clear of the day names (`empty-card-clear-of-the-days`, warn) and its buttons whole and on top (`empty-card-buttons-whole`, fail). |
| `first-search` | The card's "Search for a course": the drawer comes up and the box takes typing. |
| `keyboard-at-half`, `keyboard-at-full`, `keyboard-at-peek` | Search at that snap (at peek, by way of the resting row); tap the search box and watch the next two seconds (steps at +150, +500, +1000 and +2000 ms); type "cmsc" on the keyboard; scroll the results; put the keyboard away; open a result. |
| `tabs` | Tap the resting row, then each tool in the drawer's strip, then the open one again: a tool is a tab, so the drawer stays at half. |
| `grabber-drag` | Drag the grabber peek → half → full → peek; the frame trace shows whether the drawer followed the finger. |
| `pull-lists` | Pull down on the search results at their top at full, half and peek, then on Courses at half. On Android this is where pull-to-refresh would fire. The tab bar must be back below full, with the keyboard put away. |
| `come-back` | Open a course, leave, and open `/schedule` again: the drawer must rest at peek, as on every arrival. |
| `message-at-rest` | From a link to a course (the drawer must arrive at peek), tap a section on the week: the resting row becomes the message. A tap on it, then a swipe from it, raise the drawer; its Undo undoes and leaves the drawer at rest. |
| `back-restores-the-drawer` | Open a result from full (the drawer comes down to half), then Back, the phone's and the drawer's own: it's at full again. Lowered by hand in between, it stays there. |
| `generate-option` | Generate's course field with the keyboard up: the tap must focus it (`field-takes-the-tap`), though the drawer rises under the finger. Then generate, open Option 1, and swipe sideways across it to Option 2 (not on `webkit`, which gets no touch drag). On `ios`, a swipe in from the screen's edge over the option must be Safari's Back, never a step. |
| `scroll-list-back` | Scroll the search results down, then drag them back up: the list scrolls and the drawer stays at full. |
| `calendar-pull` | Scroll the calendar, then pull down twice at its top. |
| `rotate` | Landscape (where half is full) and back. |
| `url-bar` | Scroll the calendar and a list up and down, logging whether the browser's toolbar hides (`innerHeight` and the page's origin change). |
| `long-course` | Search "engl101", open ENGL101 (90+ sections), raise the drawer and scroll to the bottom; the list's end must be on screen. |
| `open-results` | Six times: back in the search box, scroll the results, put the keyboard away, tap a result. Each must open on the first tap. |
| `add-sections` | Open CMSC131, tap Add on a section, then Switch three times. Each tap must take effect the first time. |
| `swipe-back` | Open CMSC131, then go Back: on `ios` Safari's own swipe in from the screen's left edge, elsewhere `history.back()`. The swipe is W3C touch actions that move from the instant they land: sent as XCUITest's drag (a press, then the move), Safari took it as Back in 1 of 4 runs. It still hands one to the page now and then, so a swipe the page felt is made again, up to four times. The page must move once: Safari's animation (`hasUAVisualTransition`), our pop view transition, or, where Back moves the drawer, the drawer's slide (no view transition starts then); never Safari's and a view transition both (`moved-once-not-twice`, fail; `moved-once`, warn). After Safari's own slide the drawer lands at once where it showed it, never slides after it (`drawer-moves-with-back`, fail: the drawer's top passed through places between, in a per-frame record of it). |

**The other products and what they share** (`scripts/mobile-lab/product-scenarios.ts`):

| Id | What it does |
|---|---|
| `tab-bar` | Through every tab, then Back through them: the right page, only its tab marked, the bar whole on the screen's foot and never drifting, and on `ios` each product's status bar on paper (`status-bar-on-paper`). |
| `tab-bar-scroll` | Leave Reviews scrolled down, come Back to the same place, and tap the tab you're on for the top. |
| `reviews-search` | Reviews' search with the keyboard up, its list above the keyboard, then the keyboard away. |
| `reviews-demo` | Open the sample course from a scrolled page, read to its end, and come Back to the same place. Real courses open on PlanetTerp. |
| `chat-signed-out`, `todo-signed-out` | The way in is on the first screen; the page reads to its end over the tab bar. |
| `plan-drawer` | Start a plan signed out, then Plan's drawer at each snap and its search with the keyboard up. |
| `marketing` | Down the marketing page through every product's stage, with a sideways push first: nothing scrolls sideways, and the stuck sample screen holds still, toolbar or no toolbar. Then "View schedule". |
| `marketing-chat` | A tap on Chat in the steps, which must take the first time (`step-taken-on-the-first-tap`), then the sample room's field with the keyboard up. |
| `chat-room` | On a test copy: open a class's room (the account's own, or the first course Chat's finder has for "CMSC"), write with the keyboard up (the header stays, the composer sits on the keyboard, the last message shows), put it away, go Back. The draft is never sent. Chat is on one term, and its rooms stop taking messages 10 days after its last day of classes, days before Chat moves on (14 days after): then every room is read-only and the scenario fails with "the room is read-only". |
| `todo-drawer` | On a test copy: Todo's drawer at rest, + for a new task with the keyboard up, then each snap. The task is never saved. |

To add one, append to `SCENARIOS` or `PRODUCT_SCENARIOS` (what they share is in `steps.ts`): use `lab.tap`, `lab.swipe`, `lab.type`, `lab.hideKeyboard` and `lab.rotate` on `Target`s (a selector, optionally a label), and `lab.step(name, { expect })` after each action.

## WebKit's compositor crash, gone since Playwright 1.66

Measured on 2026-12-23 by repeating `e2e/tab-returns.spec.ts` on CI. On Playwright 1.63 (WebKit 26.6), 29 crashes in 417 tests; on 1.65.0 and 1.66.1 (WebKit 27.2), none in 525. If it comes back:

- **It can look like a frozen page.** On a GitHub runner the kernel hands a crashed process to `systemd-coredump`, which can take over 30 seconds. Until it's done Playwright isn't told, so the test times out: a tab that's never "stable", a `goBack` that never returns, an empty address. `sudo dmesg | grep segfault` tells a crash from a freeze.
- **It says nothing about an iPhone**, for the reasons below.

What was known before the upgrade:

Playwright 1.63's WebKit on Linux (the WPE port, `webkit-2359`, WebKit 26.6, `libWPEWebKit-2.0.so.1.12.0`) sometimes crashes its page process. Playwright reports "Target crashed", usually while taking a screenshot, and the runner's kernel logs a segfault in WPE's compositor thread at the same instruction every time:

```
eadedCompositor[6411]: segfault at 0 ip …0f8a sp … error 4 in libWPEWebKit-2.0.so.1.12.0[60a0f8a,…]
Code: … 49 89 fe <48> 8b 07 ff 50 40 …   (mov rax,[rdi]; call [rax+0x40]: a virtual call through a null object)
```

**How often.** On 2026-09-26, 10 of 663 runs of `tabs` crashed with the kernel logging this segfault, about 1 in 65. Two earlier crashes have no kernel log. It happened mostly on the tap from Search to Problems, also on Blocks, Generate, Export and Travel, and never in the other scenarios' ~200 runs. It happened with recording and screenshots on, with recording off, and with both off. It hit production and two PR previews alike.

Since 2026-09-27 it has also hit `scroll-list-back` (scrolling the drawer's Search list back up), `long-course` and `open-results`, with the same segfault at the same address. The page processes held their usual ~880–950 MB between them (two processes, the largest ~650–720 MB) at every step before the crash, with no growth from step to step, and the runner had ~14.9 GB free. So it isn't a memory blow-up. The Search list renders only the rows in view.

**Why it isn't the page:**
- The page process holds a steady ~570 MB, and the runner has ~14.9 GB free.
- No WebGL is involved: MapLibre mounts only in a connection's details.
- Safari's page process in the iOS Simulator doesn't use this compositor. Ten runs of `tabs` there showed no crash, and its log showed no memory warning or jetsam (Safari holds ~190–220 MB).

**Upstream.**
- A likely match, not confirmed without symbols: [WebKit bug 308242](https://bugs.webkit.org/show_bug.cgi?id=308242), "[GTK][WPE] AcceleratedSurface might segfault when createTarget() fails". Its compositor thread dereferences a null render target when a buffer can't be allocated without a GPU, as on a CI runner. It's open and unassigned.
- Related Playwright reports of random WPE page-process deaths, with different signatures: [microsoft/playwright#42740](https://github.com/microsoft/playwright/issues/42740) (SIGILL) and [#22903](https://github.com/microsoft/playwright/issues/22903) (after screenshots).
- We haven't filed anything upstream.

**What the lab does.** When a WebKit scenario breaks (it throws, or a step's screenshot or probe fails: `attemptBroke` in `checks.ts`) and the kernel log shows this exact segfault (`isWebkitCompositorCrash`):
- The crashed attempt is kept as `<id>-webkit-crash-<n>`, marked `webkit-compositor-crash` (a warning) with the kernel's lines.
- The scenario runs again, up to twice. A scenario that crashes a third time fails.
- So does any crash without this signature, and any crash on Android or iOS, as `page-process-alive`.
- Reading the kernel log needs `sudo dmesg`, which GitHub's runners allow. Without it, every crash fails.
- The lab reads the kernel log after any attempt that broke, not only one where Playwright said "Target crashed". Playwright doesn't always say so. A crash during a step's screenshot is recorded on that step while the scenario carries on (`scroll-list-back`, 2026-09-28). A crash between two calls shows up as "Target page, context or browser has been closed" (`long-course`). Until 2026-09-28, both of those failed the run instead of running the scenario again.

## What it can't tell

- The Simulator and emulator run on a Mac's and a Linux VM's GPU and CPU: frame timing and jank aren't a phone's.
- The Android image's Chrome is the one it shipped with, which trails the Play Store's: newer images carry newer ones. The report's first lines name the version.
- iOS in the Simulator is close to a phone but not the same: no real finger pressure or velocity, and Safari's toolbar-collapse heuristics can differ.
- Gestures are straight lines at a fixed speed; a real flick varies.
- Every scenario is a first visit, but on `android` and `ios` cookies carry over (a sign-in on a test copy) and so does the browser's HTTP cache. `come-back` is the one that opens the app as someone returning.
- The Android emulator's Chrome can be slow enough on a CI runner to answer input late; the device turns off Android's "isn't responding" box so it can't eat taps.
