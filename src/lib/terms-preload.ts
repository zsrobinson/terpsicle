import type { JSX } from "react";
import { TERMS_KEY } from "~/core/schema/keys";
import { clientConfig } from "./config";

/**
 * The first published file Schedule and Home read, fetched with the page's
 * code instead of by it: a route's `head` links.
 */
export const TERMS_PRELOAD: JSX.IntrinsicElements["link"][] =
  clientConfig.dataSource === "live"
    ? [
        {
          rel: "preload",
          href: `${clientConfig.dataBaseUrl}/${TERMS_KEY}`,
          as: "fetch",
          crossOrigin: "anonymous",
        },
      ]
    : [];
