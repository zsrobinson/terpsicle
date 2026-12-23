import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import base, { E2E_BUILT } from "./playwright.config";

// The quality gate (docs/QUALITY-GATE.md): every state of every screen in
// e2e/screens/registry.ts, at a desktop's and a phone's size, in light and
// dark, on `pnpm dev:mock`. Its own CI job ("Screens"), sharded; never
// tagged @critical. Pictures and findings go to test-results/screens/.
const servers = Array.isArray(base.webServer) ? base.webServer : [];

// The states' clocks are College Park's (`clock` in the registry), and Home
// reads today on the person's own clock (review round 10):
// on CI's UTC, Monday 9am was 2pm and Home's day of classes was over.
const CAMPUS_TIME = "America/New_York";

export default defineConfig({
  ...base,
  // An empty test-results/screens/ before each run, so its pictures and
  // findings are this run's alone (./e2e/screens/global-setup.ts).
  // Absolute, so a config that spreads this one from elsewhere finds it.
  globalSetup: fileURLToPath(
    new URL("./e2e/screens/global-setup.ts", import.meta.url),
  ),
  testIgnore: ["live/**", "build/**"],
  // A finding is the page's, not flake: a second run would only double a
  // red run's time. A state that doesn't come up is a finding too.
  retries: 0,
  // CI's runners have four cores: one is the server's, and with a browser on
  // each, what a page does within a second took longer. Locally, machines
  // are shared.
  workers: process.env.CI ? 3 : 2,
  // Only the app: the seat-alert harness is for e2e/seat-watches.spec.ts.
  webServer: servers.slice(0, 1),
  projects: [
    {
      name: "warm-up",
      testMatch: E2E_BUILT ? [] : "warm-up.setup.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "screens-desktop",
      testMatch: "screens/**/*.spec.ts",
      dependencies: ["warm-up"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
        timezoneId: CAMPUS_TIME,
      },
    },
    {
      name: "screens-phone",
      testMatch: "screens/**/*.spec.ts",
      dependencies: ["warm-up"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        timezoneId: CAMPUS_TIME,
      },
    },
  ],
});
