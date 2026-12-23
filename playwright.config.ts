import { defineConfig, devices } from "@playwright/test";
import {
  alertsHarnessPort,
  CHECKOUT_MARKER_PATH,
  checkoutId,
  e2ePort,
} from "./scripts/e2e-checkout";
import { chromiumExecutable } from "./scripts/lib/chromium";

// Each checkout gets its own pair of ports (E2E_PORT overrides them), and
// Playwright waits on a marker URL that only this checkout's servers answer
// with 200. Locally a running server on those ports is reused only if it's
// ours; another checkout's makes the run fail at startup instead of silently
// testing its code. README.md, "End-to-end tests".
const ROOT = import.meta.dirname;
const PORT = e2ePort(ROOT);
/** The seat-alert e2e's local API (e2e/alerts-harness). */
const ALERTS_PORT = alertsHarnessPort(ROOT);
const MARKER = `${CHECKOUT_MARKER_PATH}/${checkoutId(ROOT)}`;
const isCI = Boolean(process.env.CI);
/**
 * Whether the app under test is a mock-mode production build, not the dev
 * server. A page is then a few dozen files, not 800 modules, and the code is
 * bundled as it ships. CI always; `E2E_BUILT=1` here, where the dev server
 * is the default so an edit needs no build.
 */
export const E2E_BUILT = isCI || process.env.E2E_BUILT === "1";

const executablePath = chromiumExecutable();

export default defineConfig({
  testDir: "e2e",
  // Real data, against a deployment: playwright.live.config.ts. Against the
  // production build: playwright.build.config.ts. Every screen in every
  // state (the quality gate): playwright.screens.config.ts.
  testIgnore: ["live/**", "build/**", "screens/**"],
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  // The list, too, on CI: it's what says which tests are slow.
  reporter: isCI ? [["github"], ["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Recording every test took a quarter of a CI run's time: there, only a
    // failed test's second try is. A capture (playwright.screens.config.ts)
    // has no second try, and keeps its picture and findings instead.
    trace: isCI ? "on-first-retry" : "retain-on-failure",
    // A student in College Park: elsewhere every time says "ET"
    // (docs/RULES.md §7), which the specs that mean it set for themselves.
    timezoneId: "America/New_York",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    {
      // Compiles the app on a fresh dev server before any test waits on it
      // (e2e/warm-up.setup.ts). A built app has nothing to compile.
      name: "warm-up",
      testMatch: E2E_BUILT ? [] : "warm-up.setup.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      dependencies: ["warm-up"],
    },
    {
      // SPEC.md §2: the same shell on phones, sidebar as a bottom drawer.
      name: "mobile",
      dependencies: ["warm-up"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: [
    {
      // Fixtures only: e2e never touches the network. Both apply the local D1
      // migrations and seed the mock data first.
      command: E2E_BUILT
        ? `pnpm preview:mock --port ${PORT} --strictPort`
        : `pnpm dev:mock --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}${MARKER}`,
      // A running built server has the last build's files, or none of them.
      reuseExistingServer: !E2E_BUILT,
      timeout: 120_000,
    },
    {
      // The real /api router and seat-alert code over local D1 and R2, with a
      // capturing EMAIL binding (e2e/seat-watches.spec.ts).
      command: `pnpm tsx scripts/e2e-alerts-harness.ts ${ALERTS_PORT}`,
      url: `http://localhost:${ALERTS_PORT}${MARKER}`,
      reuseExistingServer: !isCI,
      timeout: 120_000,
    },
  ],
});
