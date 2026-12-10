import { cn } from "cn";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { problemCountWords } from "~/core/problems/count-words";
import type { Severity } from "~/core/schema/problems";
import { TONE_FILL } from "~/lib/emphasis";
import { Badge } from "~/ui/badge";
import { RADIUS } from "~/ui/radius";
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
  "flex h-7 shrink-0 items-center gap-1.5 rounded-2xl px-2.5 text-muted text-xs transition-colors hover:bg-hover hover:text-fg aria-expanded:bg-hover aria-expanded:text-fg";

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
 * Where a slot of the scheduler's bar stands (`ProblemsSlot`,
 * `CreditsSlot`): its count on the way (`loading`), shown, or with nothing
 * to show (`none`).
 */
export type SlotFill = "loading" | "shown" | "none";

/**
 * The problem count's place in the bar, kept from the first paint, so
 * nothing beside it moves as the count arrives (docs/PRODUCT-MODEL.md
 * §2.2). A fixed width: room for "2 problems · 1 note" where the count has
 * words, a longer count truncating with its whole words in its name; its
 * glyph and a number where it doesn't (`compact`). Its count starts at the
 * slot's start. `wordsFrom` is the width where the words start (the
 * scheduler's bar folds them to the glyph and number below 1536px, as it
 * hides its credits there).
 *
 * The scheduler's (`fill`) holds no hole (docs/RULES.md, L6): where the
 * frame snapshot kept what it last showed (~/lib/boot-hints,
 * `data-boot-problems`), it paints at that width while the count loads,
 * then fits the count, and with nothing to show takes no room at all; on a
 * first visit, the fixed width, kept for the visit.
 */
export function ProblemsSlot({
  compact,
  wordsFrom,
  fill,
  ref,
  children,
}: {
  compact: boolean;
  wordsFrom?: "2xl";
  fill?: SlotFill;
  ref?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-problems-slot=""
      className={cn(
        "flex min-w-0 shrink-0 justify-start",
        compact ? "w-14" : wordsFrom ? "w-14 2xl:w-40" : "w-40",
        fill && SNAPSHOT_FILL.problems[fill],
      )}
    >
      {children}
    </div>
  );
}

/** A snapshot slot's width for each `SlotFill`, read from <html> by CSS. */
const SNAPSHOT_FILL = {
  problems: {
    loading:
      "[:root[data-boot-problems=w]_&]:w-(--boot-w-problems) [:root[data-boot-problems=none]_&]:hidden",
    shown: "[:root[data-boot-problems]_&]:w-auto",
    none: "[:root[data-boot-problems]_&]:hidden",
  },
  credits: {
    loading:
      "[:root[data-boot-credits=w]_&]:w-(--boot-w-credits) [:root[data-boot-credits=none]_&]:hidden",
    shown: "[:root[data-boot-credits]_&]:w-auto",
    none: "[:root[data-boot-credits]_&]:hidden",
  },
} as const satisfies Record<string, Record<SlotFill, string>>;

/**
 * The credits' place in the bar, from the first paint: a fixed width (the
 * caller's) that "104 of 120 credits" fits, so the save dot beside it never
 * moves as the plan loads. The count starts at the slot's start, so its own
 * words hold still as the number grows. With `fill`, the frame snapshot's
 * width, then the count's own, as `ProblemsSlot`'s.
 */
export function CreditsSlot({
  className,
  fill,
  ref,
  children,
}: {
  className?: string;
  fill?: SlotFill;
  ref?: Ref<HTMLDivElement>;
  children?: ReactNode;
}) {
  return (
    <div
      ref={ref}
      data-credits-slot=""
      className={cn(
        "flex min-w-0 shrink-0 justify-start",
        className,
        fill && SNAPSHOT_FILL.credits[fill],
      )}
    >
      {children}
    </div>
  );
}

/** "16 credits", "62 of 120 credits": the number in ink, the rest muted. */
export function CreditsStatus({ label }: { label: string | null }) {
  if (!label) return null;
  const [number, ...rest] = label.split(" ");
  return (
    <span className="tnum truncate text-sm text-muted">
      <span className="font-medium text-fg">{number}</span> {rest.join(" ")}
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
  wordsFrom,
  shortcut,
  onOpen,
}: {
  counts: Record<Severity, number>;
  checking?: boolean;
  compact: boolean;
  /**
   * Its words only from this width, its glyph and number below it: by CSS,
   * so the first paint already has the count it keeps (ProblemsSlot).
   */
  wordsFrom?: "2xl";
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
          className="flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-2xl px-2.5 hover:bg-hover"
        >
          <Skeleton
            data-testid="problems-checking"
            className={cn("size-3.5 shrink-0", RADIUS.dot)}
          />
          {compact ? null : (
            <Skeleton
              className={cn("h-3 w-19", wordsFrom && "max-2xl:hidden")}
            />
          )}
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
          "flex h-7 min-w-0 max-w-full items-center gap-1.5 rounded-2xl px-2.5 text-sm transition-colors",
          // With no snapshot yet (a browser's first visit) the slot keeps its
          // fixed width all visit: the count fills it, its words centred, so
          // there's no empty room before Share (review round 8, L6).
          "[:root:not([data-boot-problems])_&]:w-full [:root:not([data-boot-problems])_&]:justify-center",
          TONE_CLASS[tone],
          tone === "none" && "text-muted hover:bg-hover hover:text-fg",
        )}
      >
        <Icon size={14} aria-hidden="true" className="shrink-0" />
        {compact ? (
          <span className={cn("tnum", n === 0 && "sr-only")}>
            {n > 0 ? n : words}
          </span>
        ) : (
          <>
            {wordsFrom && n > 0 ? (
              <span className="tnum 2xl:hidden">{n}</span>
            ) : null}
            <span
              className={cn(
                "tnum min-w-0 truncate",
                wordsFrom && "max-2xl:hidden",
              )}
            >
              {words}
            </span>
          </>
        )}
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
  // The kit's badge: the pill the header's count is, never a square box.
  return (
    <Badge className={cn(TONE_CLASS[tone], tone === "none" && "text-muted")}>
      <Icon aria-hidden="true" />
      <span className="tnum">{problemCountWords(counts)}</span>
    </Badge>
  );
}
