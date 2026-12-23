import { execFileSync } from "node:child_process";
import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import react from "@vitejs/plugin-react";
import {
  defineConfig,
  type Plugin,
  type PreviewServer,
  type Rolldown,
  type ViteDevServer,
} from "vite";
import { bundleGraph } from "./scripts/bundle-graph";
import { CHECKOUT_MARKER_PATH, checkoutId } from "./scripts/e2e-checkout";
import { emojiFields } from "./scripts/emoji-fields";
import { importMap } from "./scripts/import-map";
import { inlineScripts } from "./scripts/inline-scripts";
import { onlyUsedExports } from "./scripts/only-used-exports";
import { pureSchemas } from "./scripts/pure-schemas";
import { pwaManifest } from "./scripts/pwa-manifest";
import { pwaPrecache } from "./scripts/pwa-precache";
import { unusedLibraryCode } from "./scripts/unused-library-code";

/**
 * Answers `GET /__checkout/<id>` with 200 only for this checkout's id, so
 * Playwright reuses a running server only when it's serving this code
 * (scripts/e2e-checkout.ts). Dev and preview servers only.
 */
function checkoutMarker(): Plugin {
  const id = checkoutId(import.meta.dirname);
  const answer = (server: ViteDevServer | PreviewServer) => {
    server.middlewares.use(CHECKOUT_MARKER_PATH, (req, res) => {
      res.statusCode = req.url === `/${id}` ? 200 : 404;
      res.setHeader("content-type", "text/plain");
      res.end(res.statusCode === 200 ? id : "another checkout");
    });
  };
  return {
    name: "terpsicle:checkout-marker",
    apply: "serve",
    configureServer: answer,
    configurePreviewServer: answer,
  };
}

/**
 * The build's version for feedback (`__APP_VERSION__`): CI's commit,
 * else the checkout's, else "dev".
 */
function appVersion(): string {
  const sha = process.env.GITHUB_SHA;
  if (sha) return sha.slice(0, 7);
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "dev";
  }
}

/**
 * Our modules do nothing on import but define things, so one whose exports go
 * unused is left out, and a barrel (`~/core/schema`) brings only what's used
 * from it. Code that must run on import lives in a module whose exports are
 * used (docs/decisions.md, "Our modules have no side effects on import"); a
 * Web Worker's entry is one that runs. The Worker's build is left as it was.
 */
const browserTreeshake: Rolldown.TreeshakingOptions = {
  moduleSideEffects: [
    {
      test: /^(?!.*\/node_modules\/)(?!.*\.worker\.ts$).*\/src\/.*\.tsx?$/,
      sideEffects: false,
    },
  ],
};

// Modes: `pnpm dev` = development (live data), `pnpm dev:mock` = mock
// (fixtures, no network), `pnpm build:mock` = the same, built as production is
// (what e2e runs in CI), `pnpm build` = production.
export default defineConfig(({ command, mode }) => ({
  // Client env files live in env/, not the root: wrangler and the Cloudflare
  // plugin would load a root .env into the Worker's env and its types.
  envDir: "env",
  define: { __APP_VERSION__: JSON.stringify(appVersion()) },
  resolve: { tsconfigPaths: true },
  environments: {
    client: {
      build: {
        // A change renames only the files it's in (scripts/import-map.ts).
        chunkImportMap: true,
        rolldownOptions: { treeshake: browserTreeshake },
      },
    },
  },
  // Vite bundles Web Workers apart from the page, with none of its settings.
  worker: {
    plugins: () => [pureSchemas(), unusedLibraryCode()],
    rolldownOptions: { treeshake: browserTreeshake },
  },
  plugins: [
    // First, so the Worker never sees the marker path.
    checkoutMarker(),
    // Before the Worker too: the manifest is a file, built from the tokens
    // (scripts/pwa-manifest.ts).
    pwaManifest(import.meta.dirname),
    // The head scripts' text and their CSP hashes, from one build of their
    // source (scripts/inline-scripts.ts).
    inlineScripts(import.meta.dirname),
    cloudflare({
      viteEnvironment: { name: "ssr" },
      // Remote bindings (Workers AI) need a Cloudflare login and the
      // network; mock mode must work offline and in CI without credentials.
      remoteBindings: mode !== "mock",
      // Server telemetry is production-only (see src/server/analytics.ts).
      config:
        command === "serve" || mode === "mock"
          ? (worker) => {
              // Mutated rather than returned: returned config is deep-merged.
              delete worker.vars?.POSTHOG_TOKEN;
              // Mock mode (and so e2e) signs in with the fake Google, which
              // the Worker only honors on localhost (docs/AUTH.md), and has
              // Reviews on, pages and all.
              if (mode === "mock") {
                // `wrangler deploy` takes whatever was built last: a mock
                // build has no way to terpsicle.com, or to its Worker, and
                // runs no jobs on its data.
                if (command === "build") {
                  worker.name = "terpsicle-mock";
                  delete worker.routes;
                  worker.triggers = { crons: [] };
                }
                worker.vars ??= {};
                worker.vars.AUTH_TEST_MODE = "true";
                worker.vars.REVIEWS_ENABLED = "on";
                // Our Reviews pages stay on here, so their code keeps
                // running in e2e while production links out to PlanetTerp.
                worker.vars.REVIEWS_PAGES_ENABLED = "true";
                // Todo in test mode: the fixed key and the fixture feed.
                worker.vars.TODO_ENABLED = "on";
                // Web push in test mode: the fixed VAPID pair, and e2e's
                // stand-in push service on this machine.
                worker.vars.PUSH_ENABLED = "true";
                // Chat runs against the mock catalog (scripts/seed-mock-data.ts
                // puts it in local R2), screened by offline stand-in models.
                worker.vars.CHAT_ENABLED = "on";
                worker.vars.MODERATION_OFFLINE = "true";
              }
            }
          : undefined,
    }),
    tailwindcss(),
    tanstackStart(),
    react(),
    // What the browser never uses stays out of its download.
    pureSchemas(),
    unusedLibraryCode(),
    onlyUsedExports(),
    emojiFields(),
    // dist/bundle-graph.json for scripts/check-bundle.ts.
    bundleGraph(import.meta.dirname),
    // The service worker's precache list, from the client build (scripts/pwa-precache.ts).
    pwaPrecache(import.meta.dirname),
    // Which file each built module's name means, for the page.
    importMap(),
  ],
}));
