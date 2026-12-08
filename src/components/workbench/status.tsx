import { cn } from "cn";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { problemCountWords } from "~/core/problems/count-words";
import type { Severity } from "~/core/schema/problems";
import { TONE_FILL } from "~/lib/emphasis";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";

// A workbench's status in the family bar, the same in every product: where
// its changes are (the save dot, ~/features/sync/save-dot), then its
// credits, then its problems, which open the Problems view (docs/COHESION.md
// §4, the bar's order). Each holds its place from the first paint
// (docs/PRODUCT-MODEL.md §2.2), so nothing beside it moves as data comes.

/**
 * Todo's ELMS sync slot's look: a ghost button, 28px, muted until hovered
 * or open. ELMS's sync is a feed you set up, not where your changes are
 * (that's the save dot), so it keeps its glyph and word.
 */
export const SYNC_SLOT_CLASS =
  "flex h-7 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-muted text-xs transition-colors hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg";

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

/**
 * The problem count's place in the bar, kept from the first paint and while
 * the plan is empty: a fixed width, so nothing beside it moves whatever the
 * count turns out to be (docs/PRODUCT-MODEL.md §2.2). Room for "2 problems
 * · 1 note" where the count has words, a longer count truncating with its
 * whole words in its name; its glyph and a number where it doesn't
 * (`compact`). Its count sits at its end, beside Share. `wordsFrom` is the
 * width where the words start (the scheduler's bar folds them to the glyph
 * below 1024px).
 */
export function ProblemsSlot({
  compact,
  wordsFrom,
  children,
}: {
  compact: boolean;
  wordsFrom?: "lg";
  children?: ReactNode;
}) {
  return (
    <div
      data-problems-slot=""
      className={cn(
        "flex min-w-0 shrink-0 justify-end",
        compact ? "w-14" : wordsFrom ? "w-14 lg:w-40" : "w-40",
      )}
    >
      {children}
    </div>
  );
}

/**
 * The credits' place in the bar, from the first paint: a fixed width (the
 * caller's) that "104 of 120 credits" fits, so the save dot beside it never
 * moves as the plan loads.
 */
export function CreditsSlot({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <div
      data-credits-slot=""
      className={cn("flex min-w-0 shrink-0 justify-end", className)}
    >
      {children}
    </div>
  );
}

/** "16 credits", "62 of 120 credits": the number in ink, the rest muted. */
export function CreditsStatus({
  label,
  widest,
}: {
  label: string | null;
  /** The longest this label gets: its width is kept from the first paint,
   * so the bar doesn't shift as the count grows ("8 of 120" → "112 of 120"). */
  widest?: string;
}) {
  if (!label) return null;
  const [number, ...rest] = label.split(" ");
  const shown = (
    <span
      className={cn(
        "tnum col-start-1 row-start-1 truncate text-sm text-muted",
        // Filling the room the widest takes, so its box holds still too.
        widest && "text-right",
      )}
    >
      <span className="font-medium text-fg">{number}</span> {rest.join(" ")}
    </span>
  );
  if (!widest) return shown;
  return (
    <span className="grid min-w-0">
      <span
        aria-hidden="true"
        className="tnum invisible col-start-1 row-start-1 truncate font-medium text-sm"
      >
        {widest}
      </span>
      {shown}
    </span>
  );
}

/**
 * Calm by default (DESIGN §5): red only when there's an error, amber for
 * warnings alone, and quiet when there's nothing to fix. While the problems
 * are still being worked out, a neutral placeholder: "No problems" would be
 * a guess.
 */
export function ProblemsStatus({
  counts,
  checking = false,
  compact,
  shortcut,
  onOpen,
}: {
  counts: Record<Severity, number>;
  checking?: boolean;
  compact: boolean;
  /** The Problems view's shortcut, for the tooltip. */
  shortcut?: string;
  onOpen: () => void;
}) {
  if (checking)
    return (
      <WithTooltip label="Open Problems" shortcut={shortcut}>
        <button
          type="button"
          onClick={onOpen}
          aria-label="Checking for problems"
          // The count's own box: its glyph's place, then (with words) the
          // place of "No problems", so the answer lands where this was.
          className="flex h-7 items-center gap-1.5 rounded-md px-2 hover:bg-hover"
        >
          <Skeleton
            data-testid="problems-checking"
            className="size-3.5 shrink-0 rounded-full"
          />
          {compact ? null : <Skeleton className="h-3 w-19" />}
        </button>
      </WithTooltip>
    );
  const n = counts.error + counts.warning;
  const { tone, Icon } = problemsLook(counts);
  // The same words as the Problems view: "2 problems · 1 note".
  const words = problemCountWords(counts);
  return (
    <WithTooltip
      label={n === 0 ? "Open Problems" : "See what needs attention"}
      shortcut={shortcut}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={words}
        className={cn(
          // Within its slot's fixed width: a long count truncates.
          "flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-md px-2 text-sm transition-colors",
          TONE_CLASS[tone],
          tone === "none" && "text-muted hover:bg-hover hover:text-fg",
        )}
      >
        <Icon size={14} aria-hidden="true" className="shrink-0" />
        <span
          className={cn(
            "tnum min-w-0 truncate",
            compact && n === 0 && "sr-only",
          )}
        >
          {compact && n > 0 ? n : words}
        </span>
      </button>
    </WithTooltip>
  );
}

const TONE_CLASS = {
  error: TONE_FILL.error,
  warning: TONE_FILL.warn,
  none: "",
} as const;

/** A count's tone and glyph, the same in the bar and wherever it's quoted. */
function problemsLook(counts: Record<Severity, number>) {
  const tone =
    counts.error > 0 ? "error" : counts.warning > 0 ? "warning" : "none";
  const Icon =
    tone === "error"
      ? CircleAlert
      : tone === "warning"
        ? TriangleAlert
        : counts.info > 0
          ? Info
          : CircleCheck;
  return { tone, Icon } as const;
}

/**
 * A plan's problems quoted outside its workbench (Home's next term): the
 * bar's chip as words, not a button, since the row it sits in is the link.
 */
export function ProblemsCount({
  counts,
}: {
  counts: Record<Severity, number>;
}) {
  const { tone, Icon } = problemsLook(counts);
  return (
    <span
      className={cn(
        "inline-flex h-6 items-center gap-1.5 px-1.5 text-xs",
        TONE_CLASS[tone],
        tone === "none" && "text-muted",
      )}
    >
      <Icon size={13} aria-hidden="true" />
      <span className="tnum">{problemCountWords(counts)}</span>
    </span>
  );
}
