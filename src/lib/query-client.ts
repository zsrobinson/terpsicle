import { QueryClient } from "@tanstack/react-query";

// The app's one TanStack Query client (docs/decisions.md, "TanStack Query for
// server data"). `getRouter` makes one per server render and one per page in
// the browser, and hands it to every route as router context;
// `@tanstack/react-router-ssr-query` streams what a server render fetched into
// the page and puts it in `QueryClientProvider`. Stale times, retries and
// persistence live with each kind of data's query factories, not here:
// src/state/query/ for published files and the seat watches, the features' own
// for other `/api` reads.

/** What every route's `beforeLoad` and `loader` get as `context`. */
export interface RouterContext {
  queryClient: QueryClient;
}

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Data a server render sent isn't asked for again the moment the
        // page hydrates; each factory sets its own time on top.
        staleTime: 30_000,
      },
      mutations: {
        // Offline, a change fails at once, so it's put back and says why.
        // Query's default holds it, in this tab's memory only, while the
        // screen says it was done.
        networkMode: "always",
      },
    },
  });
}
