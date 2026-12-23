import { CourseCodeSchema } from "~/core/schema/primitives";

/**
 * Whether an address under a browser-only page is a 404 by its spelling
 * alone. The server draws such a page as loading and never runs the routes
 * below it, so one that throws `notFound()` there is found out only as the
 * browser hydrates: React throws the server's page away, and froze the tab if
 * the 404's code was still on its way. Said here, the Worker draws the 404
 * itself. A new `notFound()` under an `ssr: false` route belongs here too.
 */
export function isMissingAddress(pathname: string): boolean {
  const code = /^\/plan\/course\/([^/]+)\/?$/.exec(pathname)?.[1];
  return code !== undefined && !isCourseCode(code);
}

function isCourseCode(segment: string): boolean {
  try {
    return CourseCodeSchema.safeParse(decodeURIComponent(segment).toUpperCase())
      .success;
  } catch {
    // A `%` that spells nothing.
    return false;
  }
}
