import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, type Page, type Request, test } from "@playwright/test";
import { frameHydrated } from "../account";
import { axeViolations } from "../axe";
import { newTestUserId } from "../test-user";
import {
  ACROSS_PRODUCTS_PROPS,
  type CaptureRecord,
  cursors,
  type Finding,
  FRAME,
  FRAME_REGIONS,
  figureRepeats,
  focusRings,
  frameBoxes,
  frameChanges,
  frameSame,
  inspectBrandFill,
  inspectPage,
  layoutShifts,
  measureFrame,
  oneH1,
  panelAnatomy,
  recordFirstFrame,
  recordLayoutShifts,
  settledFrame,
  smallFields,
} from "./checks";
import {
  addressOf,
  captureName,
  captureSlug,
  type KnownFailure,
  knownFailure,
  SCREENS,
  type Theme,
  type Viewport,
} from "./registry";

// The quality gate (docs/QUALITY-GATE.md): every state of every screen in
// ./registry.ts, at the project's size (playwright.screens.config.ts), in
// light and dark. Each capture is saved under test-results/screens/ and
// checked for covered or clipped text, more than one filled button per
// view, sideways scroll, axe, layout shift in the frame or over 0.02, the
// frame the same at first paint and settled, one <h1>, a phone panel's
// anatomy (one 48px header row, one scroll area), a phone's fields at 16px
// or more, and Google's button on its own fill (`brand-fill`). A loading state holds its requests and is
// captured with its skeletons. Then the frame
// across the products, signed out and in (`frame-same`). A finding fails
// the capture unless the registry lists it as a known failure with its
// reason.

/** Where captures and their findings go (never committed). */
const OUT = path.resolve("test-results/screens");

const THEMES: readonly Theme[] = ["light", "dark"];

/**
 * Signs a fresh test-mode person in on this device, and comes back as
 * signing in does (its `?signed-in` return), so this browser knows it's
 * signed in before the state's page loads (~/lib/boot-hints).
 */
async function signIn(page: Page): Promise<void> {
  await page.goto("/privacy");
  const userId = newTestUserId();
  const result = await page.evaluate(async (userId) => {
    const response = await fetch("/api/auth/test-sign-in", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId, return: "/privacy" }),
    });
    const body: { return?: string } = await response.json().catch(() => ({}));
    return { status: response.status, back: body.return };
  }, userId);
  expect(result.status, "test sign-in").toBe(200);
  if (result.back) await page.goto(result.back);
  // The account's answer is what this browser keeps for the next page
  // (its flags, as Seat alerts' row in Settings reads them): moving on
  // before it raced it, and the state's page then drew that row late.
  await barHydrated(page);
}

/** The first line of an error, for a finding. */
const firstLine = (error: unknown) =>
  (error instanceof Error ? error.message : String(error))
    .split("\n")
    .find((line) => line.trim())
    ?.trim()
    .slice(0, 300) ?? "";

/** Waits for half a second with no request under way, as `networkidle` does. */
type Idle = (timeout: number) => Promise<void>;

/**
 * Never answers what matches `hold`, for a loading state. Playwright's
 * `networkidle` counts those requests too and would always time out, so this
 * gives the wait that leaves them out.
 */
async function holdRequests(page: Page, hold: string): Promise<Idle> {
  const underWay = new Set<Request>();
  let changed = Date.now();
  const note = (change: () => void) => {
    change();
    changed = Date.now();
  };
  page.on("request", (r) => note(() => underWay.add(r)));
  page.on("requestfinished", (r) => note(() => underWay.delete(r)));
  page.on("requestfailed", (r) => note(() => underWay.delete(r)));
  await page.route(hold, (route) => {
    note(() => underWay.delete(route.request()));
    return new Promise(() => {});
  });
  return (timeout) =>
    expect
      .poll(() => underWay.size === 0 && Date.now() - changed >= 500, {
        intervals: [100],
        timeout,
      })
      .toBe(true);
}

/**
 * Waits until the page has stopped changing: data loaded, the app
 * hydrated, skeletons gone, fonts in, and entry animations finished.
 * What doesn't settle is a finding, and the checks still run.
 */
/**
 * The bar is React's and the account has answered. Not `pageHydrated`: the
 * sign-in page's bar has no account button to wait for.
 */
async function barHydrated(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const bar = document.querySelector('[data-slot="app-bar"]');
      return (
        bar !== null && Object.keys(bar).some((k) => k.startsWith("__react"))
      );
    },
    null,
    { timeout: 20_000 },
  );
  await frameHydrated(page);
  await expect(page.getByTestId("account-placeholder")).toHaveCount(0, {
    timeout: 20_000,
  });
}

async function settle(
  page: Page,
  { loading = false, idle }: { loading?: boolean; idle?: Idle } = {},
): Promise<Finding[]> {
  const findings: Finding[] = [];
  await page.waitForLoadState("load");
  // Seat polling and Chat's socket keep a page busy forever; a short wait
  // is enough for the first data.
  await (
    idle?.(5_000) ?? page.waitForLoadState("networkidle", { timeout: 5_000 })
  ).catch(() => {});
  if ((await page.locator('[data-slot="app-bar"]').count()) > 0)
    await barHydrated(page).catch((error: unknown) =>
      findings.push({
        check: "load",
        element: '[data-slot="app-bar"]',
        detail: `the page never hydrated: ${firstLine(error)}`,
      }),
    );
  // A loading state's skeletons are what it's captured for.
  if (!loading) {
    const shimmer = page.locator(
      '[data-testid="panel-skeleton"]:visible, [data-slot="skeleton"]:visible',
    );
    await expect(shimmer)
      .toHaveCount(0, { timeout: 20_000 })
      .catch(async () =>
        findings.push({
          check: "load",
          element: "skeletons",
          detail: `still loading after 20 s: ${await shimmer
            .evaluateAll((els) =>
              // Each by where it sits: its nearest named or marked ancestor.
              els.slice(0, 3).map((el) => {
                const name = (a: Element | null | undefined) => {
                  if (!a) return "?";
                  const slot = a.getAttribute("data-slot");
                  const id = a.getAttribute("data-testid");
                  const label = a.getAttribute("aria-label");
                  return `${a.tagName.toLowerCase()}${slot ? `[data-slot=${slot}]` : ""}${id ? `[data-testid=${id}]` : ""}${label ? ` "${label}"` : ""}`;
                };
                const near = el.parentElement?.closest(
                  "[aria-label], [data-slot], [data-testid], header, nav, main, aside, section",
                );
                return `${name(el)} in ${name(near)}`;
              }),
            )
            .then((where) => where.join("; "))
            .catch(() => "?")}`,
        }),
      );
  }
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  // Entry animations (drill-ins, popups, toasts): a moment for ones about
  // to start, then every one that ends (a spinner's never does).
  await page.waitForTimeout(300);
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter(
          (a) =>
            a.playState === "running" &&
            Number.isFinite(a.effect?.getComputedTiming().endTime ?? Infinity),
        )
        .map((a) => a.finished.catch(() => {})),
    ),
  );
  return findings;
}

/** The text face's address, from the first page asked. */
let faceHref: string | undefined;

/**
 * Puts the text face in the browser's cache, as every visit after the first
 * has it. It's `font-display: optional` (src/styles/fonts.css), so a new
 * browser draws a page in the stand-in where the face loses the race to the
 * first paint, and a capture would show either one by chance.
 * e2e/header-first-paint.spec.ts covers a first visit.
 */
async function haveTextFace(page: Page): Promise<void> {
  if (!faceHref) {
    const html = await (await page.request.get("/privacy")).text();
    const link = /<link[^>]*rel="preload"[^>]*as="font"[^>]*>/.exec(html)?.[0];
    faceHref = link && /href="([^"]+)"/.exec(link)?.[1];
    if (!faceHref) throw new Error("/privacy preloads no font");
  }
  await page.goto("/robots.txt");
  // As a font, not a fetch: the browser saves the two apart.
  await page.evaluate(async (href) => {
    await new FontFace("Geist", `url("${href}")`).load();
  }, faceHref);
}

/** axe's violations as findings: one per rule and element. */
async function axe(page: Page): Promise<Finding[]> {
  const violations = await axeViolations(page);
  return violations.flatMap((v) =>
    v.nodes.map(
      (node): Finding => ({
        check: "axe",
        element: `${node.target} ${node.html}`,
        detail:
          `${v.rule} (${v.impact ?? "?"}): ${v.help}. ${node.summary ?? ""}`.trim(),
      }),
    ),
  );
}

for (const screen of SCREENS)
  for (const theme of THEMES)
    test(`${screen.route} · ${screen.state} · ${theme}`, async ({
      page,
      isMobile,
    }) => {
      test.setTimeout(120_000);
      const viewport: Viewport = isMobile ? "phone" : "desktop";
      test.skip(
        screen.only !== undefined && screen.only !== viewport,
        `only on a ${screen.only}`,
      );
      const name = captureName(screen, viewport, theme);
      const slug = captureSlug(screen, viewport, theme);
      const address = addressOf(screen, viewport, theme);

      await page.emulateMedia({ colorScheme: theme });
      // The saved theme wins over the system's (src/lib/theme.ts): set both.
      await page.addInitScript((t) => {
        try {
          localStorage.setItem("terpsicle:theme", t);
        } catch {}
      }, theme);
      await page.addInitScript(recordLayoutShifts, FRAME);
      await page.addInitScript(recordFirstFrame, FRAME_REGIONS);
      if (screen.clock) await page.clock.setFixedTime(new Date(screen.clock));

      const findings: Finding[] = [];
      // The frame once the page has loaded, before the state's own steps.
      let loaded: Awaited<ReturnType<typeof settledFrame>> | undefined;
      try {
        await haveTextFace(page);
        if (screen.signedIn) await signIn(page);
        if (screen.setup) await screen.setup(page, viewport, theme);
        if (screen.fail)
          await page.route(screen.fail, (route) => route.abort("failed"));
        const idle = screen.hold
          ? await holdRequests(page, screen.hold)
          : undefined;
        const loading = screen.kind === "loading";
        await page.goto(address);
        findings.push(...(await settle(page, { loading, idle })));
        loaded = await settledFrame(page).catch(() => undefined);
        if (screen.ready) {
          await screen.ready(page, viewport);
          // What the state's own content brought in.
          findings.push(...(await settle(page, { loading, idle })));
        }
      } catch (error) {
        findings.push({
          check: "load",
          element: address,
          detail: `the state didn't come up: ${firstLine(error)}`,
        });
      }

      // The capture, whatever happened: it's what the owner reviews.
      const picture = path.join(OUT, viewport, `${slug}.png`);
      mkdirSync(path.dirname(picture), { recursive: true });
      await page.screenshot({ path: picture }).catch(() => {});

      for (const [what, check] of [
        ["page", () => page.evaluate(inspectPage)],
        ["Google's button", () => page.evaluate(inspectBrandFill)],
        ["headings", () => oneH1(page)],
        ["panel", () => panelAnatomy(page)],
        ["figures", () => figureRepeats(page)],
        ["fields", () => smallFields(page, viewport)],
        ["cursors", () => cursors(page)],
        ["layout shifts", () => layoutShifts(page)],
        ["frame", () => frameSame(page, loaded)],
        ["axe", () => axe(page)],
        // Last, since it moves focus.
        ["focus", () => focusRings(page)],
      ] as const)
        try {
          findings.push(...(await check()));
        } catch (error) {
          findings.push({
            check: "load",
            element: what,
            detail: `couldn't check: ${firstLine(error)}`,
          });
        }

      const recorded: CaptureRecord["findings"] = findings.map((f) => {
        const known = knownFailure(screen, viewport, theme, f);
        return known ? { ...f, known: known.reason } : f;
      });
      const knownSeen = findings
        .map((f) => knownFailure(screen, viewport, theme, f))
        .filter((k): k is KnownFailure => k !== undefined)
        .map(({ route, state, check, match }) => ({
          route,
          state,
          check,
          match,
        }));
      const record: CaptureRecord = {
        name,
        route: screen.route,
        state: screen.state,
        kind: screen.kind,
        viewport,
        theme,
        path: address,
        picture: path.relative(OUT, picture),
        findings: recorded,
        knownSeen,
      };
      const file = path.join(OUT, "findings", `${slug}.json`);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(record, null, 2));

      const fresh = recorded.filter((f) => f.known === undefined);
      expect(
        fresh.map((f) => `[${f.check}] ${f.element}: ${f.detail}`),
        `${name}: ${fresh.length} finding(s). Fix them, or list one in KNOWN_FAILURES (e2e/screens/registry.ts) with the reason it waits.`,
      ).toEqual([]);
    });

/**
 * One page of each product, and Home and Settings off them: the frame is
 * the same on each (docs/PRODUCT-MODEL.md §2.2), so moving between
 * products never moves the bar, its start or its account cluster.
 */
const ACROSS_PRODUCTS = [
  "/schedule/courses?demo=1",
  "/reviews",
  "/chat",
  "/plan",
  "/todo",
  "/home",
  "/settings",
] as const;

for (const signedIn of [false, true])
  test(`frame-same · across products · ${signedIn ? "signed in" : "signed out"}`, async ({
    page,
    isMobile,
  }) => {
    test.setTimeout(180_000);
    const viewport: Viewport = isMobile ? "phone" : "desktop";
    const theme: Theme = "light";
    const screen = {
      route: "frame-same",
      state: `across products, ${signedIn ? "signed in" : "signed out"}`,
    };
    const name = captureName(screen, viewport, theme);
    const slug = captureSlug(screen, viewport, theme);
    await page.emulateMedia({ colorScheme: theme });

    const findings: Finding[] = [];
    let first: { path: string; boxes: ReturnType<typeof frameBoxes> } | null =
      null;
    try {
      await haveTextFace(page);
      if (signedIn) await signIn(page);
      for (const where of ACROSS_PRODUCTS) {
        await page.goto(where);
        findings.push(...(await settle(page)));
        const { boxes } = await page.evaluate(measureFrame, FRAME_REGIONS);
        const here = frameBoxes(boxes);
        if (first === null) first = { path: where, boxes: here };
        else
          findings.push(
            ...frameChanges(
              first.boxes,
              here,
              `${first.path} → ${where}`,
              ACROSS_PRODUCTS_PROPS,
            ),
          );
      }
    } catch (error) {
      findings.push({
        check: "load",
        element: screen.route,
        detail: `the products didn't come up: ${firstLine(error)}`,
      });
    }

    const picture = path.join(OUT, viewport, `${slug}.png`);
    mkdirSync(path.dirname(picture), { recursive: true });
    await page.screenshot({ path: picture }).catch(() => {});

    const recorded: CaptureRecord["findings"] = findings.map((f) => {
      const known = knownFailure(screen, viewport, theme, f);
      return known ? { ...f, known: known.reason } : f;
    });
    const record: CaptureRecord = {
      name,
      route: screen.route,
      state: screen.state,
      kind: signedIn ? "signed in" : "signed out",
      viewport,
      theme,
      path: ACROSS_PRODUCTS.join(" "),
      picture: path.relative(OUT, picture),
      findings: recorded,
      knownSeen: findings
        .map((f) => knownFailure(screen, viewport, theme, f))
        .filter((k): k is KnownFailure => k !== undefined)
        .map(({ route, state, check, match }) => ({
          route,
          state,
          check,
          match,
        })),
    };
    const file = path.join(OUT, "findings", `${slug}.json`);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(record, null, 2));

    const fresh = recorded.filter((f) => f.known === undefined);
    expect(
      fresh.map((f) => `[${f.check}] ${f.element}: ${f.detail}`),
      `${name}: ${fresh.length} finding(s). Fix them, or list one in KNOWN_FAILURES (e2e/screens/registry.ts) with the reason it waits.`,
    ).toEqual([]);
  });
