import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import type { ReactNode } from "react";
import { HapticTap } from "./haptic";
import { OUTSIDE_TAB, OutsideArrow } from "./outside-link";
import { WithTooltip } from "./tooltip";

// One tab of the phone's tab bar (CONTEXT.md, "Tab bar"; the shell's
// ~/components/tab-bar puts five in a row; docs/decisions.md, "The tab bar's
// pill"): a real link the router preloads on intent, at least 44px square,
// pressing to the soft gray at once and ticking on an iPhone. The tab you're
// on is `aria-current`: a 40px pill in its product's soft tint holding its
// mark in color and its name in semibold ink, the name opening from nothing
// to its width (280ms, none with reduced motion). The others are their marks
// alone, in gray at half strength; their names are still there for screen
// readers and the tooltip. Tapping the current tab again doesn't navigate, it
// calls `onReselect` (back to the top, as iOS does). A tab that leaves
// Terpsicle (`outside`) opens its site in a new tab, with the arrow after its
// label.

export function TabBarItem({
  to,
  label,
  icon,
  tooltip,
  current,
  tint,
  onReselect,
  outside,
}: {
  to: string;
  /** One word, beside the mark while current. */
  label: string;
  /** A 20px mark, drawn as decoration: the label names the tab. */
  icon: ReactNode;
  tooltip: string;
  current: boolean;
  /** The pill's fill while current: the product's soft tint class. */
  tint: string;
  /** A tap on the tab you're already on. */
  onReselect?: () => void;
  /** Another site's name: it opens in a new tab (`to` is its address). */
  outside?: string;
}) {
  const className = cn(
    "group relative flex min-h-11 min-w-11 select-none items-center justify-center rounded-full text-muted outline-offset-[-2px]",
    "[-webkit-touch-callout:none] [-webkit-tap-highlight-color:transparent]",
    current && "text-fg",
  );
  const body = (
    <>
      <span
        data-tab-pill=""
        className={cn(
          "flex h-10 items-center rounded-full px-3",
          // A finger's press shows at once; lifting it eases back.
          "transition-colors duration-(--dur-control) group-active:bg-hover group-active:duration-0",
          current && tint,
        )}
      >
        <span
          className={cn(
            "flex shrink-0 transition-[filter,opacity] duration-(--dur-control)",
            !current && "opacity-50 grayscale",
          )}
        >
          {icon}
        </span>
        <span
          data-tab-label=""
          className={cn(
            "overflow-hidden whitespace-nowrap font-semibold text-sm leading-none",
            "transition-[max-width,margin,opacity] duration-280 ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none",
            current ? "ml-1.5 max-w-24 opacity-100" : "ml-0 max-w-0 opacity-0",
          )}
        >
          {label}
          {outside ? (
            <>
              <span className="sr-only"> on {outside}</span>
              <OutsideArrow className="-mt-0.5 inline size-2.5 align-top" />
            </>
          ) : null}
        </span>
      </span>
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
    <WithTooltip label={tooltip} side="top">
      <Link
        to={to}
        preload="intent"
        aria-current={current ? "page" : undefined}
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
