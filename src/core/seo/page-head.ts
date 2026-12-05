import type { JsonLd } from "./json-ld";
import { type OgImage, siteUrl } from "./origin";

// Each public page's <head>: title, description, canonical URL, link previews
// (Open Graph, Twitter) and JSON-LD, in the shape a TanStack route's `head()`
// returns. Pure, so the words are tested once and the server and the browser
// agree.

export type HeadMeta =
  | { title: string }
  | { name: string; content: string }
  | { property: string; content: string }
  | { "script:ld+json": JsonLd };

export interface PageHead {
  meta: HeadMeta[];
  links: { rel: string; href: string }[];
}

/** Search engines cut descriptions at about this many characters. */
export const DESCRIPTION_MAX = 160;

/** The sentences that fit in `max` characters, in order; the first always. */
export function clipSentences(
  sentences: readonly (string | null)[],
  max = DESCRIPTION_MAX,
): string {
  let out = "";
  for (const s of sentences) {
    if (!s) continue;
    const next = out ? `${out} ${s}` : s;
    if (out && next.length > max) continue;
    out = next;
  }
  return out;
}

export interface HeadInput {
  title: string;
  description: string;
  /** The canonical path: what this page is, without view-only params. */
  path: string;
  jsonLd?: readonly JsonLd[];
  /** Pages only one person can see: search engines leave them out. */
  noindex?: boolean;
  /** A large link-preview picture (Open Graph, Twitter). */
  image?: OgImage;
}

export function pageHead(input: HeadInput): PageHead {
  const url = siteUrl(input.path);
  return {
    meta: [
      { title: input.title },
      { name: "description", content: input.description },
      ...(input.noindex ? [{ name: "robots", content: "noindex" }] : []),
      { property: "og:title", content: input.title },
      { property: "og:description", content: input.description },
      { property: "og:url", content: url },
      { name: "twitter:title", content: input.title },
      { name: "twitter:description", content: input.description },
      ...(input.image ? imageMeta(input.image) : []),
      ...(input.jsonLd ?? []).map((json) => ({ "script:ld+json": json })),
    ],
    links: input.noindex ? [] : [{ rel: "canonical", href: url }],
  };
}

function imageMeta(image: OgImage): HeadMeta[] {
  const url = siteUrl(image.path);
  return [
    { property: "og:image", content: url },
    { property: "og:image:width", content: String(image.width) },
    { property: "og:image:height", content: String(image.height) },
    { property: "og:image:alt", content: image.alt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: url },
  ];
}
