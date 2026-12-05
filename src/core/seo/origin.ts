// The production origin, the one place the site's domain is written down
// for search engines and link previews: canonical URLs, Open Graph, JSON-LD
// and the sitemap name it even on a preview or localhost, and the Worker's
// apex host (src/server/apex.ts) is its hostname. No imports, so `/` can
// read it without pulling anything else into its chunk.

export const SITE_ORIGIN = "https://terpsicle.com";
export const SITE_NAME = "Terpsicle";

/**
 * Whether search engines may list the site. Off while it isn't ready for the
 * public (docs/decisions.md, "Kept out of search until it's ready"): every
 * response then carries `X-Robots-Tag: noindex` (src/server/security/headers.ts).
 * robots.txt still lets crawlers in, since a page they can't fetch can't
 * tell them not to list it.
 */
export const SEARCH_INDEXING = false;

/** `path` on the production origin. */
export function siteUrl(path: string): string {
  return new URL(path, SITE_ORIGIN).href;
}

/**
 * The link-preview image for the site's pages, drawn from `/`'s sample week
 * by scripts/build-og-image.ts and committed under public/.
 */
export const OG_IMAGE = {
  path: "/og.png",
  width: 1200,
  height: 630,
  alt: "A week of UMD classes in Terpsicle's scheduler, beside the marks of its five parts: Schedule, Reviews, Chat, Plan and Todo.",
} as const;

export type OgImage = typeof OG_IMAGE;
