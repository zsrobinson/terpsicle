import { INLINE_SCRIPTS } from "virtual:terpsicle/inline-scripts";
import geistMono from "@fontsource-variable/geist-mono/files/geist-mono-latin-wght-normal.woff2?url";
import { createFileRoute } from "@tanstack/react-router";
import marketingCss from "~/features/marketing/marketing.css?url";
import { MarketingPage } from "~/features/marketing/marketing-page";
import {
  JSON_LD,
  MARKETING_DESCRIPTION,
  MARKETING_TITLE,
  OG_IMAGE,
  SITE_ORIGIN,
} from "~/features/marketing/meta";

// The marketing page, server-rendered so it shows without the app's code.
// Returning visitors skip it (docs/V2.md §2): a session cookie at the Worker
// (src/server/routing.ts); the returning flag or something of their own in
// the head script on a full load. `/?stay` always shows it, and so do Back
// and Forward, which is all that brings the router here
// (~/features/marketing/returning), so the route has no redirect. The head script's text is the build's
// (src/lib/inline-scripts.ts), so the CSP's hash matches it.
//
// The head also carries what search engines and link previews read: the
// title, description, canonical URL, Open Graph and Twitter cards, and the
// JSON-LD (a data block, which the CSP doesn't govern). The headline is the
// page's largest paint, its font preloaded as every page's is (__root.tsx),
// and so is the mono face the sample week's course codes are set in,
// beside it above the fold.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: MARKETING_TITLE },
      { name: "description", content: MARKETING_DESCRIPTION },
      { property: "og:title", content: MARKETING_TITLE },
      { property: "og:description", content: MARKETING_DESCRIPTION },
      { property: "og:url", content: `${SITE_ORIGIN}/` },
      { property: "og:image", content: `${SITE_ORIGIN}${OG_IMAGE.path}` },
      { property: "og:image:width", content: String(OG_IMAGE.width) },
      { property: "og:image:height", content: String(OG_IMAGE.height) },
      { property: "og:image:alt", content: OG_IMAGE.alt },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: MARKETING_TITLE },
      { name: "twitter:description", content: MARKETING_DESCRIPTION },
      { name: "twitter:image", content: `${SITE_ORIGIN}${OG_IMAGE.path}` },
    ],
    links: [
      { rel: "canonical", href: `${SITE_ORIGIN}/` },
      {
        rel: "preload",
        href: geistMono,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
      },
      { rel: "stylesheet", href: marketingCss },
    ],
    scripts: [
      { children: INLINE_SCRIPTS.returningCheck },
      { type: "application/ld+json", children: JSON.stringify(JSON_LD) },
    ],
  }),
  component: MarketingPage,
});
