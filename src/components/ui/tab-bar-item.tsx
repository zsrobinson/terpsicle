import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactNode } from "react";
import { HapticTap } from "./haptic";
import { OUTSIDE_TAB, OutsideArrow } from "./outside-link";
import { SlidingPill } from "./sliding-pill";
import { WithTooltip } from "./tooltip";

// One tab of the phone's tab bar (CONTEXT.md, "Tab bar"; the shell's
// ~/components/tab-bar puts six in a row; docs/decisions.md, "The tab bar's
// pill"): a real link the router preloads on intent, at least 44px square,
// pressing to the soft gray at once and ticking on an iPhone. The tab you're
// on is `aria-current`, drawn as the kit's `SlidingPill` (~/ui/sliding-pill)
// on the hover's own fill, its mark in color; the others are their marks
// alone, in gray at half strength. The workbench drawer's tool strip draws
// the same pill. Tapping the current tab again doesn't navigate, it
// calls `onReselect` (back to the top, as iOS does). A tab that leaves
// Terpsicle (`outside`) opens its site in a new tab, with the arrow after its
// label.

export function TabBarItem({
  to,
  // Afresh: Todo keeps the `course` of the page you're on through a link
  // that doesn't name it (src/routes/_app/todo.index.tsx).
  search = { course: undefined },
  state,
  label,
  icon,
  tooltip,
  current,
  onReselect,
  outside,
}: {
  to: string;
  /** Its search params: none, unless it returns to a place with some. */
  search?: Record<string, unknown>;
  /** The entry's state: the key a returned-to place's scroll was saved under. */
  state?: Record<string, string>;
  /** One word, beside the mark while current. */
  label: string;
  /** A 20px mark, drawn as decoration: the label names the tab. */
  icon: ReactNode;
  tooltip: string;
  current: boolean;
  /** A tap on the tab you're already on. */
  onReselect?: () => void;
  /** Another site's name: it opens in a new tab (`to` is its address). */
  outside?: string;
}) {
  const className = cn(
    "group relative flex min-h-11 min-w-11 select-none items-center justify-center rounded-full text-muted outline-offset-[-2px]",
    "[-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]",
    current && "text-fg",
    // Six tabs from 320 points (docs/decisions.md, "Phones get a tab bar"):
    // under 360, and sooner with large text, the pills' sides are 8px, the
    // tabs at rest 36px wide (still 44px tall), and the current one's name
    // stops at 64px (whole at normal text, cut short at 200%), so no two
    // overlap.
    "max-[22.5rem]:[&_[data-tab-pill]]:px-2",
    current
      ? "max-[22.5rem]:[&_[data-tab-label]]:max-w-16"
      : "max-[22.5rem]:min-w-9",
  );
  const body = (
    <>
      <SlidingPill
        current={current}
        icon={icon}
        label={label}
        after={
          outside ? (
            <>
              <span className="sr-only"> on {outside}</span>
              <OutsideArrow className="-mt-0.5 inline size-2.5 align-top" />
            </>
          ) : null
        }
      />
      <HapticTap />
    </>
  );
  if (outside)
    return (
      <WithTooltip label={tooltip} side="top">
        <a href={to} {...OUTSIDE_TAB} className={className}>
          {body}
        </a>
      </WithTooltip>
    );
  return (
    // The current tab says its name beside its mark: a tooltip there would
    // only repeat it (docs/RULES.md).
    <WithTooltip label={tooltip} side="top" disabled={current}>
      <Link
        to={to}
        // Its own, never this page's: Todo keeps the `course` of the page
        // you're on otherwise (src/routes/_app/todo.index.tsx).
        search={search as never}
        state={state ? (prev) => ({ ...prev, ...state }) : undefined}
        preload="intent"
        aria-current={current ? "page" : undefined}
        // The router marks a link current under its address too: a 404 at
        // `/schedule/nowhere` said Schedule was the page you're on.
        activeOptions={current ? undefined : { exact: true }}
        onClick={(event) => {
          if (!current) return;
          event.preventDefault();
          onReselect?.();
        }}
        className={className}
      >
        {body}
      </Link>
    </WithTooltip>
  );
}
