// Its own module so the root layout can name the slot without loading the
// skip links themselves (and their tooltips) with every page, `/` included
// (scripts/check-bundle.ts).

/**
 * Where a page's skip links go: the document's first stop, before the
 * desktop sidebar (the root layout), so a keyboard meets "Skip to …" first
 * and a screen reader's landmarks hold everything after it.
 */
export const SKIP_LINKS_SLOT_ID = "skip-links";
