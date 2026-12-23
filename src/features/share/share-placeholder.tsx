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
 * Gone below `lg` while a shared link is open: there's no room for "Save"
 * and Close beside them, which they drew over (on a phone, a tap on Close
 * opened Problems). The Problems tool has the same count, and a shared
 * schedule has nothing of yours to save.
 * By the head script's mark, and on their empty places before the scheduler's
 * code arrives too, so the first paint is the last.
 */
export const SHARED_FOLD = "contents max-lg:[:root[data-boot-shared]_&]:hidden";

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
