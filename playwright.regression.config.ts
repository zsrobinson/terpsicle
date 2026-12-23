import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// The complete suite as Browser diagnostics runs it, in shards. Everything
// but the wait and the reports is playwright.config.ts's; the gate on every
// PR (playwright.ci.config.ts) keeps Playwright's own 5 s.
export default defineConfig({
  ...base,
  workers: 2,
  // The dev server sends a page's 800 or so modules one by one, which takes
  // 5 to 6 s on a busy runner: a wait for a page's first words needs more
  // than that. A promise about speed sets its own limit.
  expect: { timeout: 15_000 },
  // `list` writes each result as it comes, so a shard that's cut short still
  // says what it got through.
  reporter: [["list"], ["github"], ["html", { open: "never" }]],
});
