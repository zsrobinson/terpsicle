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
  // The dev server sends a page's 800 or so modules one by one, which takes
  // 5 to 6 s on a busy runner: a wait for a page's first words needs more
  // than Playwright's 5 s. A promise about speed sets its own limit.
  expect: { timeout: 15_000 },
  reporter: isCI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    ...(executablePath ? { launchOptions: { executablePath } } : {}),
  },
  projects: [
    {
      // Compiles the app on a fresh dev server before any test waits on it
      // (e2e/warm-up.setup.ts). Each CI shard runs it once.
      name: "warm-up",
      testMatch: "warm-up.setup.ts",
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
      // Fixtures only: e2e never touches the network. `dev:mock` applies the
      // local D1 migrations first.
      command: `pnpm dev:mock --port ${PORT} --strictPort`,
      url: `http://localhost:${PORT}${MARKER}`,
      reuseExistingServer: !isCI,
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
