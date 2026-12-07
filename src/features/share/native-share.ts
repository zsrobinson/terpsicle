// Share through the system's share sheet (Messages, AirDrop, Mail…) where
// a phone or tablet has one. Share's popover always opens first, so the
// person sees what they're sending; on these devices its buttons say "Share
// link" and "Share picture" and hand off to the sheet instead of copying. A
// desktop keeps copying: its share menus (macOS, Windows) are a detour from
// pasting a link.

/** A finger, not a mouse: phones and tablets. */
const TOUCH_QUERY = "(hover: none) and (pointer: coarse)";

function touchShareSheet(): boolean {
  if (typeof navigator === "undefined" || !navigator.share) return false;
  return window.matchMedia(TOUCH_QUERY).matches;
}

/** Whether `url` should go to the system's share sheet here. */
export function prefersShareSheet(url: string): boolean {
  if (!touchShareSheet()) return false;
  return navigator.canShare ? navigator.canShare({ url }) : true;
}

/** Whether a PNG can go to the system's share sheet here. */
export function prefersPictureShareSheet(): boolean {
  // Without canShare there's no asking whether files go: copy instead.
  if (!touchShareSheet() || !navigator.canShare) return false;
  try {
    return navigator.canShare({
      files: [new File([], "week.png", { type: "image/png" })],
    });
  } catch {
    return false;
  }
}

export type ShareSheetResult = "shared" | "dismissed" | "failed";

/**
 * Opens the share sheet. Must run in the press's own event (the browser
 * allows it only there). "dismissed": the person closed the sheet; "failed":
 * the browser refused, so the caller copies or saves instead.
 */
export async function openShareSheet(
  data: ShareData,
): Promise<ShareSheetResult> {
  try {
    await navigator.share(data);
    return "shared";
  } catch (error) {
    return error instanceof DOMException && error.name === "AbortError"
      ? "dismissed"
      : "failed";
  }
}
