import { cn } from "cn";
import { CalendarSync } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Todo's ELMS sync slot's look: a ghost button, 28px, muted until hovered
 * or open. ELMS's sync is a feed you set up, not where your changes are
 * (that's the save dot), so it keeps its glyph and word.
 */
export const SYNC_SLOT_CLASS =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-muted text-sm transition-colors hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg";

/**
 * What the slot shows: a 15px glyph, then its word from 1280px. Narrower,
 * the word is for screen readers and the tooltip says it.
 */
export function SyncSlotFace({
  icon,
  word,
}: {
  icon: ReactNode;
  word: string;
}) {
  return (
    <>
      {icon}
      <span className="whitespace-nowrap max-xl:sr-only">{word}</span>
    </>
  );
}

/** The slot's name and word, and its popover's name. */
export const SYNC_NAME = "Sync";

/**
 * The slot's place while the account answers, where this browser was last
 * signed in (the head script's mark, ~/lib/boot-hints): unseen, the slot's
 * own glyph and word, so nothing beside it moves when it arrives.
 */
export function SyncPlace() {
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
 * The save dot's place, its own 28px (~/features/sync/save-dot), where this
 * browser was last signed in: the bar's end doesn't move left when the dot
 * arrives with the account.
 */
export function SavePlace() {
  return (
    <span
      aria-hidden="true"
      data-testid="todo-save-placeholder"
      className="hidden size-7 shrink-0 [:root[data-boot-account=in]_&]:block"
    />
  );
}
