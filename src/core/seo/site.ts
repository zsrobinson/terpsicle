import { coursePagePath, instructorPagePath } from "../reviews/slugs";
import type { CourseCode, InstructorId } from "../schema";

// Where the site lives, for anything a search engine or a link preview reads:
// canonical URLs, Open Graph, JSON-LD and the sitemap always name the
// production origin (origin.ts), even on a preview or localhost (Cloudflare
// serves workers.dev preview URLs with `X-Robots-Tag: noindex`).

export {
  OG_IMAGE,
  type OgImage,
  SITE_NAME,
  SITE_ORIGIN,
  siteUrl,
} from "./origin";

export const reviewsHomePath = "/reviews";

/** `/reviews/cmsc351` (src/core/reviews/slugs.ts). */
export function coursePath(code: CourseCode): string {
  return coursePagePath(code);
}

/** `/reviews/kruskal`, `/reviews/goldman-aaron` (src/core/reviews/slugs.ts). */
export function instructorPath(id: InstructorId): string {
  return instructorPagePath(id);
}
