import { Link2, X } from "lucide-react";
import { useLayoutEffect } from "react";
import { BOOT_ATTRS } from "~/lib/boot-hints";
import { Badge } from "~/ui/badge";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";

/**
 * Stands in for the plan tabs while a shared link is open (SPEC §3.11): the
 * light-red "Shared plan" label says what you're looking at, and the kit's
 * own buttons, neutral like every other action, save it or close it. No
 * names: we don't know who shared it.
 */
export function SharedPill({
  onSave,
  onClose,
  saving = false,
}: {
  onSave: () => void;
  onClose: () => void;
  saving?: boolean;
}) {
  // The bar draws a shared link's own way from its first frame (the head
  // script sets this for a `?plan=` visit, ~/lib/boot-hints): its term
  // read-only, and below 1024px the wordmark's name and the term's tag
  // folded for this pill's room. Opened in the app it's set here, and it
  // goes when the pill does, so the bar after it is your own again.
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute(BOOT_ATTRS.shared, "");
    return () => root.removeAttribute(BOOT_ATTRS.shared);
  }, []);
  return (
    // The actions keep their size. Below 1024px the label is its icon (its
    // words for a screen reader) and "Save a copy" is "Save": the bar has
    // the product menu, the term and its status beside it there (review
    // round 13: at 768px "Save a copy" drew under Share). On a phone the
    // drawer's header says "Shared plan" right under it.
    <div className="flex min-w-0 items-center gap-1.5">
      {/* The kit's badge, a pill like every other tag in the bar (review
          round 13: a 146×28 rectangle with square corners among pills). */}
      <Badge data-shared-tag="" className="min-w-0 bg-shared-soft text-shared">
        {/* A link, for where it came from: Share's own icon sits in the
            same bar (the redesign report: two Share icons on a phone). */}
        <Link2 aria-hidden="true" />
        <span className="max-lg:sr-only">Shared schedule</span>
      </Badge>
      <WithTooltip label="Add this schedule to your own">
        <Button
          size="sm"
          variant="outline"
          onClick={onSave}
          disabled={saving}
          className="shrink-0"
        >
          {/* "Save" below 1024px, where the bar's problem count and Share
              sit beside it and the full words drew under them. Its name
              stays "Save a copy". */}
          Save<span className="max-lg:sr-only"> a copy</span>
        </Button>
      </WithTooltip>
      <WithTooltip label="Back to your schedules">
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Close shared schedule"
          onClick={onClose}
          className="shrink-0"
        >
          <X aria-hidden="true" />
        </Button>
      </WithTooltip>
    </div>
  );
}
