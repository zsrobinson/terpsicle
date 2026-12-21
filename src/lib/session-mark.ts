import { createIsomorphicFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { SIGNED_IN_HEADER } from "~/core/schema";

/**
 * "in" where the page was asked for with a session, so its first paint
 * holds the account's place rather than offer "Sign in", whatever this
 * browser has saved (./boot-hints takes it from there). The Worker says so
 * (src/server/worker.ts); the cookie itself is only src/server/auth's to
 * read. In the browser it's nothing, so React never touches the mark.
 */
export const sessionMark = createIsomorphicFn()
  .server(() => (getRequestHeader(SIGNED_IN_HEADER) ? "in" : undefined))
  .client((): string | undefined => undefined);
