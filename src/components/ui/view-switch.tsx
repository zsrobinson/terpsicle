import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { useLayoutEffect, useRef } from "react";
import { GLIDE_GROUP, GlideFill } from "./glide";
import { HapticTap } from "./haptic";
import {
  GLIDING_SEGMENT,
  Hinted,
  SEGMENT_HOVER,
  SEGMENTS,
} from "./segmented-control";

// The one sub-navigation pattern (docs/COHESION.md §1.8): ways to look at the
// same thing, as a row of text labels. Every view is a URL, so each is a
// router `Link` (preloaded on intent), and Back and a copied link work. The
// route's `validateSearch` owns the search params; this only links to them.

export interface View {
  /** Matched against `current`. */
  id: string;
  label: string;
  /** The tooltip: what the view shows ("What's due each day"). */
  hint?: string;
  /** Its keyboard shortcut, shown in the tooltip. */
  shortcut?: string;
  /** The view's route; leave it out to stay on this one and change `search`. */
  to?: LinkProps["to"];
  search?: LinkProps["search"];
  params?: LinkProps["params"];
}

/**
 * Two to seven views of one thing, in the page header's right (or under a
 * panel header). The current one carries `aria-current="page"`. With
 * `haptic` (the default), a finger switching views ticks on iPhone. Where
 * they don't fit (admin's five on a phone), the row scrolls sideways to the
 * current one.
 */
export function ViewSwitch({
  views,
  current,
  label = "Views",
  haptic = true,
  className,
}: {
  views: readonly View[];
  current: string;
  /** The navigation's accessible name ("Todo views"). */
  label?: string;
  haptic?: boolean;
  className?: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: again when the current view changes
  useLayoutEffect(() => {
    const row = scroller.current;
    const here = row?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!row || !here || row.scrollWidth <= row.clientWidth) return;
    row.scrollLeft = here.offsetLeft - (row.clientWidth - here.offsetWidth) / 2;
  }, [current]);
  return (
    // 4px let out round the track, so a focus ring isn't clipped.
    <div
      ref={scroller}
      className="scroll-fade-x -m-1 min-w-0 max-w-[calc(100%+var(--spacing)*2)] p-1 md:shrink-0"
    >
      <nav
        aria-label={label}
        className={cn(SEGMENTS, "w-max max-w-none", GLIDE_GROUP, className)}
      >
        {/* The track's one hover, sliding (docs/RULES.md). */}
        <GlideFill className={SEGMENT_HOVER} />
        {views.map((view) => (
          <Hinted key={view.id} hint={view.hint} shortcut={view.shortcut}>
            <Link
              to={view.to}
              search={view.search}
              params={view.params}
              // The router marks a link active on its own, and a view with no
              // search ("By day") would match every other view's URL. `current`
              // decides instead, and exact matching keeps the router from
              // adding a second, wrong aria-current.
              activeOptions={{ exact: true, includeSearch: true }}
              aria-current={view.id === current ? "page" : undefined}
              className={GLIDING_SEGMENT}
            >
              {view.label}
              {/* Tapping the current view goes nowhere: no tick. */}
              {haptic && view.id !== current ? <HapticTap /> : null}
            </Link>
          </Hinted>
        ))}
      </nav>
    </div>
  );
}
