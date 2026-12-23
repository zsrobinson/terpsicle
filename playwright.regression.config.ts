import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The complete suite as Browser diagnostics runs it, in shards. Everything
// but the wait and the reports is playwright.config.ts's; the gate on every
// PR (playwright.ci.config.ts) keeps Playwright's own 5 s.
export default defineConfig({
  ...base,
  // CI's runners have four cores: one is the server's, and with a browser on
  // each, what a page does within a second took longer. Locally, machines
  // are shared.
  workers: process.env.CI ? 3 : 2,
  // On a busy runner a page's first words can take more than 5 s.
  // A promise about speed sets its own limit.
  expect: { timeout: 15_000 },
  // `list` writes each result as it comes, so a shard that's cut short still
  // says what it got through.
  reporter: [["list"], ["github"], ["html", { open: "never" }]],
});
