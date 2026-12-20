// On its own, not in ./list-row: the loading rows (./skeleton) are on pages
// that load tooltips only on use, and a list row brings them with it.

/**
 * The space under every row: 4px, so a selected row and a hovered neighbour
 * read as two. A bottom margin only, so the pitch is the same inside a
 * list, across lists and in a flex column.
 */
export const ROW_GAP = "mb-1";

/** `ROW_GAP` in pixels, for a list that places its rows itself (a windowed one). */
export const ROW_GAP_PX = 4;
