// A view that loads on first use (a route's chunk, the phone drawer) can fail
// to arrive: offline, or a deploy removed the old chunk. What says so is
// ~/components/panel-load-boundary and the router's failure state; the error is
// a module of its own, so the route tree every page loads doesn't carry the
// panel's views too.

/** What a chunk that didn't arrive says, whichever browser it is. */
export const CHUNK_MISSING = "Couldn't load part of Terpsicle";

/** A lazy chunk didn't arrive: offline, or a deploy removed it. */
export class ChunkLoadError extends Error {
  constructor(cause: unknown) {
    super(CHUNK_MISSING, { cause });
    this.name = "ChunkLoadError";
  }
}

/** A failed `import()`, in any browser's words, or our own ChunkLoadError. */
export function isChunkLoadError(error: unknown): boolean {
  if (error instanceof ChunkLoadError) return true;
  const message = (error as { message?: unknown } | null)?.message;
  return (
    typeof message === "string" &&
    // The head script's words for one (./load-recovery), or the browser's.
    (message.startsWith(CHUNK_MISSING) ||
      /^(Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed)/.test(
        message,
      ))
  );
}
