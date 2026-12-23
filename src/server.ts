// Worker entry (wrangler.jsonc `main`). Routing lives in src/server/worker.ts
// so it can be tested without TanStack Start's build-time modules.

import { IMPORT_MAP } from "virtual:terpsicle/import-map";
import { PRECACHE } from "virtual:terpsicle/precache";
import app from "@tanstack/react-start/server-entry";
import type { PageRequestContext } from "~/core/routing";
import { createWorker } from "~/server/worker";

// What the Worker passes each render (src/server/pages/context.ts); the
// app's side of this is in src/router.tsx.
declare module "@tanstack/react-router" {
  interface Register {
    server: { requestContext: PageRequestContext };
  }
}

export default createWorker(app, { precache: PRECACHE, importMap: IMPORT_MAP });
// Chat's Durable Object class (wrangler.jsonc `durable_objects`).
export { CourseChat } from "~/server/chat/course-chat";
