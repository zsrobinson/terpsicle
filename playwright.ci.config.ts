import { defineConfig, devices } from "@playwright/test";
import base, { E2E_BUILT } from "./playwright.config";

// The required journeys. The complete suite stays available through
// playwright.config.ts and the Browser diagnostics workflow.
export default defineConfig({
  ...base,
  // CI's runners have four cores: one is the server's, and with a browser on
  // each, what a page does within a second took longer. Locally, machines
  // are shared.
  workers: process.env.CI ? 3 : 2,
  projects: [
    {
      name: "warm-up",
      testMatch: E2E_BUILT ? [] : "warm-up.setup.ts",
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "desktop",
      testMatch: "**/*.spec.ts",
      grep: /@critical/,
      dependencies: ["warm-up"],
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile",
      testMatch: "**/*.spec.ts",
      grep: /@phone/,
      dependencies: ["warm-up"],
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "webkit",
      testMatch: "**/*.spec.ts",
      grep: /@phone/,
      dependencies: ["warm-up"],
      use: {
        ...devices["iPhone 15"],
        // A local Chromium executable is never a WebKit executable.
        launchOptions: {},
      },
    },
  ],
});
