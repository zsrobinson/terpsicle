import { cn } from "cn";
import { CalendarSync } from "lucide-react";
import {
  SYNC_SLOT_CLASS,
  SyncSlotFace,
} from "~/components/workbench/sync-slot";

// The places Todo keeps in the bar's end for what comes with the account.
// In a module of their own: the frame draws them before Todo's code is here
// (~/features/site/app-frame), then the page while the account answers.

/** The sync slot's name and word, and its popover's name. */
export const SYNC_NAME = "Sync";

/**
 * The sync slot's place while the account answers, where this browser was
 * last signed in (the head script's mark, ~/lib/boot-hints): unseen, the
 * slot's own glyph and word, so nothing beside it moves when it arrives.
 */
export function TodoSyncPlaceholder() {
  return (
    <span
      aria-hidden="true"
      // A phone's 44px, as the button is (styles.css, "Touch targets").
      data-bar-target=""
      data-testid="todo-sync-placeholder"
      className={cn(
        SYNC_SLOT_CLASS,
        "pointer-events-none invisible hidden [:root[data-boot-account=in]_&]:flex",
      )}
    >
      <SyncSlotFace
        icon={<CalendarSync size={15} strokeWidth={1.75} />}
        word={SYNC_NAME}
      />
    </span>
  );
}

/**
 * The save dot's place while the account answers, where this browser was
 * last signed in (the head script's mark, ~/lib/boot-hints): the bar's end
 * doesn't move left when the dot arrives with the account. The dot's own 28px
 * (~/features/sync/save-dot).
 */
export function TodoSaveDotPlaceholder() {
  return (
    <span
      aria-hidden="true"
      data-testid="todo-save-placeholder"
      className="hidden size-7 shrink-0 [:root[data-boot-account=in]_&]:block"
    />
  );
}
