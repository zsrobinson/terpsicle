import { cn } from "cn";
import type { ReactNode, Ref } from "react";
import { problemCountWords } from "~/core/problems/count-words";
import type { Severity } from "~/core/schema/problems";
import { Badge } from "~/ui/badge";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";
import { WithTooltip } from "~/ui/tooltip";
import {
  PROBLEMS_CHIP_CLASS,
  PROBLEMS_TONE_CLASS,
  problemsLook,
} from "./problems-face";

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
 * §2.2), and never wider than what it holds (docs/RULES.md, L6), save the
 * room the scheduler's keeps as you switch schedules (its count at
 * the room's end: ~/features/schedule/top-bar).
 *
 * The scheduler's (`fill`) is decided before the first paint: where the
 * frame snapshot kept what it last showed (~/lib/boot-hints,
 * `data-boot-problems`), it paints at that width while the count loads,
 * then fits the count; on a first visit, its sizer's room, which the new,
 * empty plan's quiet "No problems" check takes at once: the slot is never
 * blank (the owner, review round 14). Without `fill` (Plan's), it fits
 * what it holds.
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
      // Read by the scheduler's bar, which decides its level once the
      // slot has its own room (~/features/schedule/bar-room).
      data-fill={fill}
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
      "hidden [:root[data-boot-problems=w]_&]:flex [:root[data-boot-problems=w]_&]:w-(--boot-w-problems) [:root[data-boot-problems=first]_&]:grid [:root[data-boot-problems=empty]_&]:grid",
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
 * Where a quiet count ("No problems") says its words in a slot sized for
 * it alone (`quiet`: a term with nothing to count, as a first visit's new
 * schedule): from 1024px wherever the bar has room for them, folding with
 * a count's words (2, ~/lib/bar-folds; the owner, review round 15: a bare
 * check beside 165px free at 1440). By 1280px alone, the bar lost their
 * room there and folded something a narrower window showed (review round
 * 20). The bar's folds are decided before the first paint, so the slot's
 * room holds for the load. A slot sized for a count keeps the count's
 * shapes: its words where the bar leaves them room (`COUNT_WORDS`), its
 * glyph elsewhere, "No problems" too.
 */
const QUIET_WORDS = "max-lg:hidden [:root[data-bar-crowd~='2']_&]:hidden";

/**
 * Where a count says its words ("⚠ 7 problems · 1 note"): wherever the
 * bar has room, folding with the Early access chip at the bar's level 2
 * (`data-bar-crowd`, ~/lib/bar-folds), its glyph and number then, and on a
 * phone's bar. From 1536px by the window's width alone, it was "7" beside
 * 239px of empty bar at 1280 and "1 note" a bare icon beside 291px at 1440
 * (review round 18). The level is decided from the bar's room before the
 * first paint, the slot's room with it, so a count arriving still moves
 * nothing.
 */
const COUNT_WORDS = "max-md:hidden [:root[data-bar-crowd~='2']_&]:hidden";
/** The count's number alone where its words fold (`COUNT_WORDS`). */
const COUNT_NUMBER = "md:hidden md:[:root[data-bar-crowd~='2']_&]:inline";

/**
 * The least room the scheduler's problem count keeps: unseen, the longest
 * count up to 99 in `ProblemsStatus`'s own shape at each width, its glyph
 * and two digits ("⚠ 99"), or where it has its words the longest they run
 * to with a one-digit count of notes ("⚠ 99 problems · 9 notes",
 * `problemCountWords`), in the same type, so any count up to 99, and the
 * quiet check of none, lands in the same room, first draw and reload
 * alike (the owner, review round 13). Kept as you switch schedules (`always`), so
 * switching never moves the tabs (the owner, review round 13: the count
 * vanished for a schedule with none and the tabs grew 150 → 172px). While
 * it loads on a visit that brings a plan with no width kept for it yet
 * (`data-boot-problems="first"`, ~/lib/boot-hints), the same, from the
 * first paint; elsewhere then, nothing.
 */
export function ProblemsSizer({
  compact,
  wordsFrom,
  always = false,
}: {
  compact: boolean;
  wordsFrom?: "fold";
  always?: boolean;
}) {
  const SIZER =
    "invisible h-7 items-center gap-1.5 px-2.5 text-sm [grid-area:1/1] max-[400px]:gap-1 max-[400px]:px-2";
  return (
    <>
      <span
        aria-hidden="true"
        data-problems-sizer=""
        className={cn(
          SIZER,
          always ? "flex" : "hidden [:root[data-boot-problems=first]_&]:flex",
        )}
      >
        <span className="size-3.5 shrink-0" />
        {compact ? (
          <span className="tnum">99</span>
        ) : (
          <>
            <span className={cn("tnum", wordsFrom && COUNT_NUMBER)}>99</span>
            <span className={cn("tnum", wordsFrom ? COUNT_WORDS : "hidden")}>
              {problemCountWords({ error: 99, warning: 0, info: 9 })}
            </span>
          </>
        )}
      </span>
      {/* A new browser's first visit, its plan new and empty: the room of
          its quiet "No problems" check, in that check's shape at each
          width (`ProblemsStatus`), so it lands in its own room. */}
      {always ? null : (
        <span
          aria-hidden="true"
          data-problems-sizer=""
          className={cn(
            SIZER,
            "hidden [:root[data-boot-problems=empty]_&]:flex",
          )}
        >
          <span className="size-3.5 shrink-0" />
          {compact ? null : (
            <span className={cn("tnum", wordsFrom ? QUIET_WORDS : null)}>
              No problems
            </span>
          )}
        </span>
      )}
    </>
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
      {/* A visit whose address brings a plan (the demo, a shared link):
          a two-digit count's room, as its credits most often are, so they
          land in it (review round 15: 55 → 64px at 1920). */}
      <span className="font-medium [:root[data-boot-problems=first]_&]:hidden">
        0
      </span>
      <span className="hidden font-medium [:root[data-boot-problems=first]_&]:inline">
        00
      </span>{" "}
      credits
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
      className="flex h-7 w-full min-w-0 items-center gap-1.5 px-2.5 [grid-area:1/1] max-[400px]:gap-1 max-[400px]:px-2"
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
  held = false,
  quiet = false,
  shortcut,
  onOpen,
}: {
  counts: Record<Severity, number>;
  checking?: boolean;
  compact: boolean;
  /**
   * Whether a sizer under it holds its room (`ProblemsSizer`, the
   * scheduler's bar): then it takes no box while it checks. Elsewhere its
   * own box is the room (Plan's bar).
   */
  held?: boolean;
  /**
   * Its slot holds "No problems" alone (no count is coming): its words
   * from 1024px where the bar has room (`QUIET_WORDS`).
   */
  quiet?: boolean;
  /**
   * Its words only where the bar's level leaves them room (`COUNT_WORDS`),
   * its glyph and number elsewhere: by CSS, so the first paint already has
   * the count it keeps (ProblemsSlot).
   */
  wordsFrom?: "fold";
  /** The Problems view's shortcut, for the tooltip. */
  shortcut?: string;
  onOpen: () => void;
}) {
  if (checking)
    return (
      <WithTooltip label="Open Problems" shortcut={shortcut}>
        {held ? (
          <button
            type="button"
            onClick={onOpen}
            aria-label="Checking for problems"
            data-testid="problems-checking"
            // Nothing to reach by Tab till there's a count to open.
            tabIndex={-1}
            // No box while it checks, where the sizer under it holds the
            // room from the first paint: the count comes in one frame,
            // drawn with its fill (review round 13: its fill faded in 150ms
            // after its words, ~0.9s after the bar), at the slot's end. A
            // box the slot's width here, then the count's own (L6: never
            // wider than what it holds), moved its left edge 8px as "⚠ 5"
            // replaced the room for "⚠ 99" (the gate's frame-shift, review
            // round 13); one of no width only appears. Over the bar's 28px
            // least width for a finger (~/styles.css), which made it a box
            // on a phone.
            className="h-7 w-0 min-w-0! overflow-hidden outline-hidden [grid-area:1/1]"
          />
        ) : (
          <button
            type="button"
            onClick={onOpen}
            aria-label="Checking for problems"
            // The count's own box, its glyph's place: as wide as its slot,
            // which holds the width of the count it stands for (the frame
            // snapshot's), so the count lands where this was.
            className="flex h-7 w-full min-w-0 max-w-full items-center gap-1.5 rounded-2xl px-2.5 outline-hidden [grid-area:1/1] hover:bg-hover focus-visible:ring-3 focus-visible:ring-ring/30 max-[400px]:gap-1 max-[400px]:px-2"
          >
            {/* Its room held empty, no shimmer: the count arrives in one
                frame, drawn with its fill (review round 13). */}
            <span
              data-testid="problems-checking"
              className="size-3.5 shrink-0"
            />
          </button>
        )}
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
          // No transition: the checking button above becomes this one (the
          // same element), and its fill must come in one frame, with its
          // words, never fade in (review round 13).
          // The landing page's demo draws the same chip (./problems-face).
          PROBLEMS_CHIP_CLASS,
          PROBLEMS_TONE_CLASS[tone],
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
              <span className={cn("tnum", COUNT_NUMBER)}>{n}</span>
            ) : null}
            <span
              className={cn(
                "tnum min-w-0 truncate",
                // A count's words wherever the bar has room; none's
                // wherever they fit.
                wordsFrom && (n === 0 && quiet ? QUIET_WORDS : COUNT_WORDS),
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
    <Badge
      className={cn(PROBLEMS_TONE_CLASS[tone], tone === "none" && "text-muted")}
    >
      <Icon aria-hidden="true" />
      <span className="tnum">{problemCountWords(counts)}</span>
    </Badge>
  );
}
