import { cn } from "cn";
import { Share2 } from "lucide-react";
import { BAR_ICON_BUTTON } from "~/ui/button";

// Share's place in the bar, in a module of its own: the frame draws it on
// every page's behalf (~/features/site/app-frame), without the popover and
// the toasts that Share itself needs.

/**
 * Where the icon is on a phone: gone, but where the head script marked a
 * shared link (the shared schedule's bar keeps it).
 */
export const PHONE_SLOT = "max-md:[:root:not([data-boot-shared])_&]:hidden";

/**
 * Share before what it shares is in (the scheduler's plan, or its code):
 * the icon as the button draws it, where it will be, so the bar is its
 * final shape from the first frame (review round 9: Share came last, into
 * an empty slot). Nothing to press yet.
 */
export function SharePlaceholder() {
  return (
    <span
      aria-hidden="true"
      data-share-slot=""
      className={cn(BAR_ICON_BUTTON, "pointer-events-none", PHONE_SLOT)}
    >
      <Share2 size={16} strokeWidth={1.75} />
    </span>
  );
}
