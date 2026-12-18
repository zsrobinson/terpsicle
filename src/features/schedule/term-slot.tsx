import { cn } from "cn";
import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { BAR_PICKER } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { Skeleton } from "~/ui/skeleton";

// The scheduler's term in its bar before and after the terms arrive, in a
// module of its own so the router's loading bar (~/features/site/
// route-states) draws the same slot without the scheduler's stores.

/**
 * The term switcher's place, its size from the first paint, so the
 * schedules beside it never move as the terms arrive: the width the frame
 * snapshot kept (~/lib/boot-hints, `data-boot-term-w`), or on a first visit
 * the default term's as the picker draws it (`TermSizer`), then the
 * picker's own once it's in (`filled`). It truncates when the bar runs out
 * of room, rather than run under the status.
 */
export function TermSlot({
  className,
  filled = false,
  children,
  ...data
}: {
  className?: string;
  /** The term list is in, for tests. */
  "data-terms"?: string;
  /** The picker is in: its own width. */
  filled?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      data-term-slot=""
      data-filled={filled ? "" : undefined}
      {...data}
      className={cn(
        "grid h-7 w-whole min-w-0 shrink grid-cols-[minmax(0,auto)] items-center",
        filled
          ? "[:root[data-boot-term-w]_&]:w-auto"
          : "[:root[data-boot-term-w]_&]:w-(--boot-w-term)",
        className,
      )}
    >
      <TermSizer />
      {/* The slot's own height, whatever it holds: a skeleton's 16px box
          growing to the picker's 28px moved it (round 12, Screens). */}
      <div className="flex h-7 min-w-0 items-center [grid-area:1/1]">
        {children}
      </div>
    </div>
  );
}

/**
 * A first visit's: the default term as the picker draws it, unseen, so its
 * slot is at least that wide in this page's font. A shared link's term is
 * read-only, with no chevron, and sizes the slot only until it's in.
 */
function TermSizer() {
  return (
    <span
      aria-hidden="true"
      data-testid="term-sizer"
      className={cn(
        TERM_TRIGGER,
        "invisible hidden [grid-area:1/1] [:root:not([data-boot-term-w]):not([data-boot-shared])_&]:flex",
        "[:root:not([data-boot-term-w])_[data-term-slot]:not([data-filled])_&]:flex [:root[data-boot-shared]_&]:pr-2",
      )}
    >
      {/* Its words drawn by CSS, as the snapshot's term is: no text in
          the page to find or read twice. */}
      <span
        data-words={DEFAULT_TERM.short}
        className="whitespace-nowrap min-[1360px]:hidden before:content-[attr(data-words)]"
      />
      <span
        data-words={DEFAULT_TERM.name}
        className="whitespace-nowrap max-[1360px]:hidden before:content-[attr(data-words)]"
      />
      <span
        data-words={DEFAULT_TERM.tag}
        className={cn(
          "inline-flex h-[18px] shrink-0 items-center border px-1.5 font-normal text-xs leading-none max-[1360px]:hidden before:content-[attr(data-words)]",
          RADIUS.tag,
        )}
      />
      <ChevronDown
        data-icon="inline-end"
        aria-hidden="true"
        className="[:root[data-boot-shared]_&]:hidden"
      />
    </span>
  );
}

/** The term picker, which fills its slot on a first visit. */
export const TERM_TRIGGER = cn(
  BAR_PICKER,
  "[:root:not([data-boot-term-w])_[data-term-slot]_&]:w-full",
);

/**
 * The term a first visit's picker draws, for its slot's size before the
 * terms arrive: the term students are registering for. Kept beside the
 * slot it sizes; when the registering term moves on, so does this.
 */
const DEFAULT_TERM = {
  name: "Spring 2027",
  short: "Spring ’27",
  tag: "Next",
} as const;

/**
 * The term before the terms arrive: the frame snapshot's, drawn by CSS from
 * what the head script read before the first paint (~/lib/boot-hints), as
 * the switcher draws it: its name, its Now or Next tag and the chevron
 * (at every width), each where the switcher has them, so it's the picker's own size; or a
 * skeleton on a first visit. Nothing to press yet, so not a button.
 */
export function TermPlaceholder({ failed = false }: { failed?: boolean }) {
  // The catalog didn't load (the canvas says so, with Try again): the slot
  // keeps its place, empty (its sizer, TermSlot), rather than shimmer as if
  // it were coming.
  if (failed) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="term-placeholder"
        className={cn(
          TERM_TRIGGER,
          // Not on a shared link's visit: the snapshot's term is this
          // browser's own, not the link's.
          "pointer-events-none hidden [:root[data-boot-term]:not([data-boot-shared])_&]:flex",
        )}
      >
        <span className="min-w-0 truncate whitespace-nowrap before:content-(--boot-term) max-[1360px]:before:content-(--boot-term-short)" />
        {/* TermTag's look, its word from the snapshot. */}
        <span
          className={cn(
            "hidden h-[18px] shrink-0 items-center border border-hairline-strong px-1.5 font-normal text-muted text-xs leading-none",
            RADIUS.tag,
            "min-[1360px]:[:root[data-boot-term-tag]_&]:inline-flex",
            "[:root[data-boot-term-tag=now]_&]:text-fg",
            "[:root[data-boot-term-tag=now]_&]:before:content-['Now'] [:root[data-boot-term-tag=next]_&]:before:content-['Next']",
          )}
        />
        {/* Its chevron at every width, as the switcher's. */}
        <ChevronDown data-icon="inline-end" aria-hidden="true" />
      </span>
      {/* A first visit's: a skeleton where the picker's words will be. On a shared link's, it takes no room of its own: the slot is its
          sizer's, the read-only term's, which can be narrower. */}
      <span className="flex items-center overflow-hidden px-2 [:root[data-boot-shared]_&]:w-0 [:root[data-boot-shared]_&]:min-w-full [:root[data-boot-term]:not([data-boot-shared])_&]:hidden">
        <Skeleton className="h-4 w-20 shrink" />
      </span>
    </>
  );
}

/**
 * The schedule tabs before this browser's schedules are read: one tab's
 * box, 28px tall and as wide as the tabs last were (the frame snapshot's
 * `--boot-w-plans`), or on a first visit as wide as its one new "Schedule
 * A" tab, so what replaces it is its own size (review round 9: a 64×16
 * bar, then a 117×28 tab). The scheduler's bar's (./plan-tabs) and the
 * router's loading bar's.
 */
export function PlanTabsPlaceholder() {
  return (
    <Skeleton
      data-testid="plan-tabs-placeholder"
      className="h-7 w-[var(--boot-w-plans,117px)] max-w-full shrink-0"
    />
  );
}
