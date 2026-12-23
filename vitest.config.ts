import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";
import { unstable_readConfig } from "wrangler";
import { inlineScripts } from "./scripts/inline-scripts.ts";
import { pwaManifest } from "./scripts/pwa-manifest.ts";
import { pwaPrecache } from "./scripts/pwa-precache.ts";

// Vitest 4.1, not 5: @cloudflare/vitest-plugin supports ^4.1 only.
// Tests live next to the code they test (`foo.ts` → `foo.test.ts`); the folder
// decides the project. `pnpm vitest --project <name>` runs one.
/** Binding name to bucket name, from wrangler.jsonc's r2_buckets. */
function bucketsOf(
  buckets: readonly { binding: string; bucket_name?: string }[],
): Record<string, string> {
  return Object.fromEntries(
    buckets.map((b) => [b.binding, b.bucket_name ?? ""]),
  );
}

export default defineConfig({
  envDir: "env",
  resolve: { tsconfigPaths: true },
  // The same head-script modules the app and Worker build with (vite.config.ts).
  plugins: [inlineScripts(import.meta.dirname)],
  test: {
    // A ceiling for a busy runner, not a budget: a 2.5 s test once hit the
    // 5 s default. Budgets live in "perf". No retries: a flaky test is fixed.
    testTimeout: 15_000,
    hookTimeout: 15_000,
    retry: 0,
    projects: [
      {
        extends: true,
        test: {
          name: "core",
          environment: "node",
          include: ["src/core/**/*.test.ts", "src/fixtures/**/*.test.ts"],
          exclude: ["**/*.perf.test.ts"],
        },
      },
      {
        // Timing budgets (BUILD.md §5). Kept out of "core" so they never run
        // under coverage instrumentation, which slows code several times over.
        // They run after every other project (groupOrder) and one file at a
        // time (fileParallelism), so each budget has the CPU to itself. CPU
        // time still grows when other files share the cores (hyperthreads,
        // caches, memory bandwidth): with the four perf files side by side,
        // `pnpm check` on a 4-core runner measured the 7×20 generator at
        // 199–258 ms, against 75–150 ms in CI's shards on the same code.
        extends: true,
        test: {
          name: "perf",
          environment: "node",
          include: ["src/**/*.perf.test.ts"],
          sequence: { groupOrder: 1 },
          fileParallelism: false,
          // Budgets are medians of several runs (src/fixtures/timing.ts).
          testTimeout: 60_000,
        },
      },
      {
        extends: true,
        test: {
          name: "ingest",
          environment: "node",
          include: ["src/ingest/**/*.test.ts"],
          // Timing budgets run once, in "perf", with its timeout and the CPU
          // to themselves; here they'd run again beside other files.
          exclude: ["**/*.perf.test.ts"],
        },
      },
      {
        // The repo's own lint scripts (scripts/check-*.ts).
        extends: true,
        test: {
          name: "scripts",
          environment: "node",
          include: ["scripts/**/*.test.ts"],
        },
      },
      {
        extends: true,
        // The modules the root route imports, as vite.config.ts makes them.
        plugins: [
          react(),
          pwaManifest(import.meta.dirname),
          pwaPrecache(import.meta.dirname),
        ],
        test: {
          name: "ui",
          environment: "happy-dom",
          // Vitest blanks CSS imports; the design-token test reads the
          // palette from styles.css as text (`?raw`).
          css: { include: [/\.css\?raw/] },
          include: [
            "src/{features,components,hooks,lib,state,routes,worker}/**/*.test.{ts,tsx}",
            // The router's own wiring (its query client): src/router.tsx.
            "src/router.test.tsx",
          ],
          setupFiles: ["src/lib/test-setup.ts"],
          // Rendering whole pages makes short-lived objects faster than V8's
          // 16 MB young generation holds them, so they get copied and
          // promoted instead of dropped: garbage collection is a tenth or
          // more of these tests' time without this.
          execArgv: ["--max-semi-space-size=64"],
        },
      },
      {
        extends: true,
        plugins: [
          cloudflareTest(async () => {
            // Bindings are declared here rather than read from wrangler.jsonc
            // so tests never reach remote resources (AI, email) and never
            // see production vars (POSTHOG_TOKEN).
            const wrangler = unstable_readConfig({ config: "wrangler.jsonc" });
            return {
              // Exports the Durable Object classes (src/server.ts would pull
              // in TanStack Start's build-time modules).
              main: "src/server/test-worker.ts",
              miniflare: {
                compatibilityDate: wrangler.compatibility_date,
                compatibilityFlags: wrangler.compatibility_flags,
                r2Buckets: ["DATA", "USER_CONTENT", "USER_KEYS"],
                d1Databases: ["DB"],
                kvNamespaces: ["OAUTH_KV"],
                durableObjects: {
                  COURSE_CHAT: { className: "CourseChat", useSQLite: true },
                },
                bindings: {
                  // Synced data's wrapping key, as production's secret
                  // would be (32 bytes, base64url): a fixed test value.
                  USER_DATA_KEY: "d29ya2VyLXRlc3QtdXNlci1kYXRhLWtleS1vbmUhISE",
                  USER_DATA_KEY_ID: "k1",
                  // Our Reviews pages on, as mock mode has them; a test
                  // turns them off where it's about that.
                  REVIEWS_PAGES_ENABLED: "true",
                  TEST_CRONS: wrangler.triggers.crons ?? [],
                  // Which vars production and previews set (names only).
                  TEST_VAR_NAMES: {
                    production: Object.keys(wrangler.vars ?? {}),
                    previews: Object.keys(wrangler.previews?.vars ?? {}),
                  },
                  // Each R2 binding's bucket, in production and previews.
                  TEST_R2_BUCKETS: {
                    production: bucketsOf(wrangler.r2_buckets),
                    previews: bucketsOf(wrangler.previews?.r2_buckets ?? []),
                  },
                  TEST_MIGRATIONS: await readD1Migrations("migrations"),
                },
              },
            };
          }),
        ],
        test: {
          name: "worker",
          include: ["src/{jobs,server}/**/*.test.ts", "src/server.test.ts"],
          setupFiles: ["src/server/test-setup.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/core/**/*.ts"],
      exclude: ["src/core/**/*.test.ts"],
      // BUILD.md §5: core keeps ≥ 90% line coverage.
      thresholds: { lines: 90 },
    },
  },
});
