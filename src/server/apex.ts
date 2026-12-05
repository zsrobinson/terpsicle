import { SITE_ORIGIN } from "~/core/seo/origin";

/** Production's host. www 301s here; email links point here. */
export const APEX_HOST = new URL(SITE_ORIGIN).hostname;
