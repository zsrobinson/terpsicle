import { Share2, X } from "lucide-react";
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
  return (
    // The actions keep their size. On a phone the label is its icon (its
    // words for a screen reader): the drawer's header says "Shared plan"
    // right under it, and "Shar…" read as broken.
    <div className="flex min-w-0 items-center gap-1.5">
      <span className="flex h-7 min-w-0 shrink-0 items-center gap-1.5 bg-shared-soft px-2 font-medium text-sm text-shared">
        <Share2 size={13} aria-hidden="true" className="shrink-0" />
        <span className="max-md:sr-only">Shared schedule</span>
      </span>
      <WithTooltip label="Add this schedule to your own">
        <Button
          size="sm"
          variant="outline"
          onClick={onSave}
          disabled={saving}
          className="shrink-0"
        >
          {/* "Save" on a phone, where the bar's problem count and Share sit
              beside it and the full words pushed the ✕ under them. Its name
              stays "Save a copy". */}
          Save<span className="max-md:sr-only"> a copy</span>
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
