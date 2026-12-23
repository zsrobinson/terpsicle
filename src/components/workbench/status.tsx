import { cn } from "cn";
import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { problemCountWords } from "~/core/problems/count-words";
import type { Severity } from "~/core/schema/problems";
import { Badge } from "~/ui/badge";
import { WithTooltip } from "~/ui/tooltip";
import {
  PROBLEMS_CHIP_CLASS,
  PROBLEMS_TONE_CLASS,
  problemsLook,
} from "./problems-face";

// A workbench's status in the bar, the same in every product: its problems,
// which open the Problems view, then where its changes are (the save dot,
// ~/features/sync/save-dot). Each holds its place from the first paint.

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

/**
 * The problem count's place in the bar: as wide as the widest it says at
 * this width ("99 problems", or "99" below 1280px), so nothing beside it
 * moves as the count arrives, changes, or differs from schedule to
 * schedule. A set width, not its words' own, which the web font arriving
 * late would change. The count stands at its end.
 */
export function ProblemsSlot({ children }: { children?: ReactNode }) {
  return (
    <div
      data-problems-slot=""
      className="flex h-7 w-14 shrink-0 items-center justify-end max-[400px]:w-12 xl:w-30"
    >
      {children}
    </div>
  );
}

/**
 * A phone's bar makes every control 44px across (styles.css, "Touch targets
 * in the family bar"): a lone icon in the middle of it.
 */
const PHONE_TARGET = "max-md:justify-center";

/** The bar's words show from 1280px; below it, a count is its number. */
const WORDS = "max-xl:hidden";
const NUMBER = "xl:hidden";

/**
 * The problem count, which opens the Problems view. Calm by default: red
 * only when there's an error, amber for warnings alone, and muted words with
 * a check when there's nothing to fix. While the problems are still being
 * worked out it says nothing: "No problems" would be a guess. Where some of
 * the plan didn't load it says "Not checked", and the Problems view has Try
 * again. The notes are
 * the Problems view's; the bar counts what needs fixing.
 */
export function ProblemsStatus({
  counts,
  checking = false,
  missing = false,
  shortcut,
  onOpen,
}: {
  counts: Record<Severity, number>;
  checking?: boolean;
  /** Some of what's checked didn't load: a count would be short. */
  missing?: boolean;
  /** The Problems view's shortcut, for the tooltip. */
  shortcut?: string;
  onOpen: () => void;
}) {
  if (checking)
    return (
      <span data-testid="problems-checking" className="sr-only">
        Checking for problems
      </span>
    );
  if (missing)
    return (
      <WithTooltip
        label="Some of your courses didn't load. See Problems"
        shortcut={shortcut}
      >
        <button
          type="button"
          onClick={onOpen}
          aria-label="Problems not checked"
          className={cn(
            PROBLEMS_CHIP_CLASS,
            PHONE_TARGET,
            "text-muted hover:bg-hover hover:text-fg",
          )}
        >
          <CircleAlert size={14} aria-hidden="true" className="shrink-0" />
          <span className={cn("min-w-0 truncate", WORDS)}>Not checked</span>
        </button>
      </WithTooltip>
    );
  const n = counts.error + counts.warning;
  const { tone, Icon } = problemsLook(counts);
  return (
    <WithTooltip
      label={n === 0 ? "Open Problems" : "See what needs attention"}
      shortcut={shortcut}
    >
      <button
        type="button"
        onClick={onOpen}
        // Its notes too, as the Problems view counts them.
        aria-label={problemCountWords(counts)}
        className={cn(
          PROBLEMS_CHIP_CLASS,
          PHONE_TARGET,
          PROBLEMS_TONE_CLASS[tone],
          tone === "none" && "text-muted hover:bg-hover hover:text-fg",
        )}
      >
        <Icon size={14} aria-hidden="true" className="shrink-0" />
        <span className={cn("tnum min-w-0 truncate", WORDS)}>
          {problemCountWords({ ...counts, info: n > 0 ? 0 : counts.info })}
        </span>
        {n > 0 ? <span className={cn("tnum", NUMBER)}>{n}</span> : null}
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
