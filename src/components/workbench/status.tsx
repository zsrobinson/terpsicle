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

// A workbench's status in the family bar, the same in every product: its
// problems, which open the Problems view, then where its changes are (the
// save dot, ~/features/sync/save-dot), then its credits (docs/COHESION.md
// §4, the bar's order). The problems come first because they come last:
// they wait on the plan's seats and changes, so they stand where they take
// free room and move nothing (~/components/app-bar, `arriving`). The rest
// hold their place from the first paint (docs/PRODUCT-MODEL.md §2.2).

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
 * §2.2), and never wider than what it holds (docs/RULES.md, L6). Its count
 * starts at the slot's start.
 *
 * The scheduler's (`fill`) is decided before the first paint: where the
 * frame snapshot kept what it last showed (~/lib/boot-hints,
 * `data-boot-problems`), it paints at that width while the count loads,
 * then fits the count; with nothing to show, or on a first visit (whose
 * plan is a new, empty one, with nothing to count), it takes no room at
 * all (review round 9: a first visit's 56px of nothing beside the save
 * dot). Without `fill` (Plan's), it fits what it holds.
 */
export function ProblemsSlot({
  fill,
  ref,
  children,
}: {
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
        // As wide as what it holds, on whole pixels (docs/RULES.md, L6).
        fill ? SNAPSHOT_FILL.problems[fill] : "w-whole",
      )}
    >
      {children}
    </div>
  );
}

/** A snapshot slot's width for each `SlotFill`, read from <html> by CSS. */
const SNAPSHOT_FILL = {
  problems: {
    // A visit that brings a plan (`first`): its `ProblemsSizer`'s width,
    // the checking count in the same grid cell over it. A grid, not
    // `absolute`: the bar's glide positions its controls itself.
    loading:
      "hidden [:root[data-boot-problems=w]_&]:flex [:root[data-boot-problems=w]_&]:w-(--boot-w-problems) [:root[data-boot-problems=first]_&]:grid",
    shown: "w-whole",
    none: "hidden",
  },
  credits: {
    // A first visit's: as wide as the "0 credits" its new plan will show
    // (`CreditsPlaceholder`).
    loading:
      "w-whole [:root[data-boot-credits=w]_&]:w-(--boot-w-credits) [:root[data-boot-credits=none]_&]:hidden",
    shown: "w-whole",
    none: "hidden",
  },
} as const satisfies Record<string, Record<SlotFill, string>>;

/**
 * The problem count's slot's content while it loads on a visit that brings
 * a plan with no width kept for it yet (`data-boot-problems="first"`,
 * ~/lib/boot-hints): unseen, a one-digit count in `ProblemsStatus`'s own
 * shape ("⚠ 5", or "⚠ 5 problems" where it has its words), so the slot is
 * that wide from the first paint and a count of 1 to 9 lands in place.
 * Elsewhere, nothing.
 */
export function ProblemsSizer({
  compact,
  wordsFrom,
}: {
  compact: boolean;
  wordsFrom?: "2xl";
}) {
  return (
    <span
      aria-hidden="true"
      className="invisible hidden h-7 items-center gap-1.5 px-2.5 text-sm [grid-area:1/1] [:root[data-boot-problems=first]_&]:flex"
    >
      <span className="size-3.5 shrink-0" />
      {compact ? (
        <span className="tnum">5</span>
      ) : (
        <>
          <span className={cn("tnum", wordsFrom && "2xl:hidden")}>5</span>
          <span className={cn("tnum", wordsFrom ? "max-2xl:hidden" : "hidden")}>
            5 problems
          </span>
        </>
      )}
    </span>
  );
}

/**
 * The credits' place in the bar, from the first paint: without `fill`, a
 * fixed width (the caller's) that "104 of 120 credits" fits. With `fill`,
 * the frame snapshot's width while the plan loads, or on a first visit the
 * width of what a new plan shows (`CreditsPlaceholder`), then the count's
 * own, as `ProblemsSlot`'s: so the save dot beside it never moves, and it's
 * never wider than what it holds.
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

/**
 * The credits' slot's content while a first visit's plan loads: unseen,
 * the "0 credits" its new, empty plan will show, so the slot is that wide
 * from the first paint. Where the snapshot kept a width, nothing.
 */
export function CreditsPlaceholder() {
  return (
    <span
      aria-hidden="true"
      className="tnum invisible w-whole max-w-full truncate text-sm [:root[data-boot-credits]_&]:hidden"
    >
      <span className="font-medium">0</span> credits
    </span>
  );
}

/** "16 credits", "62 of 120 credits": the number in ink, the rest muted. */
export function CreditsStatus({ label }: { label: string | null }) {
  if (!label) return null;
  const [number, ...rest] = label.split(" ");
  return (
    // On whole pixels, so the 8px after it is 8 (docs/RULES.md, L6).
    <span className="tnum w-whole max-w-full truncate text-sm text-muted">
      <span className="font-medium text-fg">{number}</span> {rest.join(" ")}
    </span>
  );
}

/**
 * The problem count's look while the scheduler's code loads (the router's
 * loading bar, ~/features/site/route-states): the checking count's, as
 * wide as its slot, which holds the width the count last had. Nothing to
 * press yet, so not a button.
 */
export function ProblemsPlaceholder() {
  return (
    <span
      aria-hidden="true"
      className="flex h-7 w-full min-w-0 items-center gap-1.5 px-2.5 [grid-area:1/1]"
    >
      <Skeleton className={cn("size-3.5 shrink-0", RADIUS.dot)} />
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
          // As wide as its slot, which holds the width of the count it
          // stands for (the frame snapshot's): its final size.
          // Over the slot's sizer where it has one (`ProblemsSizer`).
          className="flex h-7 w-full min-w-0 max-w-full items-center gap-1.5 rounded-2xl px-2.5 outline-hidden [grid-area:1/1] hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30"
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
          // The kit's focus ring, as every control in the bar (review
          // round 9: the browser's own outline here, a halo beside it).
          // On whole pixels, as every control in the bar (L6).
          "flex h-7 w-whole min-w-0 max-w-full items-center gap-1.5 rounded-2xl px-2.5 text-sm outline-hidden transition-colors focus-visible:ring-3 focus-visible:ring-ring/30",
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
