import { defineConfig, devices } from "@playwright/test";
import base from "./playwright.config";

// The quality gate (docs/QUALITY-GATE.md): every state of every screen in
// e2e/screens/registry.ts, at a desktop's and a phone's size, in light and
// dark, on `pnpm dev:mock`. Its own CI job ("Screens"), sharded; never
// tagged @critical. Pictures and findings go to test-results/screens/.
const isCI = Boolean(process.env.CI);
const servers = Array.isArray(base.webServer) ? base.webServer : [];

export default defineConfig({
  ...base,
  testIgnore: ["live/**", "build/**"],
  // A finding is the page's, not flake: a second run would only double a
  // red run's time. A state that doesn't come up is a finding too.
  retries: 0,
  workers: 2,
  reporter: isCI ? [["github"], ["list"], ["html", { open: "never" }]] : "list",
  // Only the app: the seat-alert harness is for e2e/seat-watches.spec.ts.
  webServer: servers.slice(0, 1),
  projects: [
    {
      name: "warm-up",
      testMatch: "warm-up.setup.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "screens-desktop",
      testMatch: "screens/**/*.spec.ts",
      dependencies: ["warm-up"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 1440, height: 900 },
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
      },
    },
  ],
});
