import { cn } from "cn";
import { Check } from "lucide-react";
import { type ReactNode, useRef } from "react";

// A state you set, confirmed in place (docs/PRODUCT-MODEL.md §5, row 4):
// Watch to Watching, Copy link to Copied. The new word or icon arrives
// through a soft blur on `--dur-quick` where the old one was; nothing moves
// around it. The first one drawn is simply there: only a change plays.
// Reduce Motion swaps at once (styles.css). It's how a thing looks: the
// control that holds it still names its state to a screen reader.

function Swap({
  swapKey,
  className,
  children,
}: {
  swapKey: string;
  className?: string;
  children: ReactNode;
}) {
  // Whether it has ever changed: once it has, every new key plays, even a
  // swap back to the first one (Watching to Watch).
  const first = useRef(swapKey);
  const moved = useRef(false);
  if (first.current !== swapKey) moved.current = true;
  const changed = moved.current;
  return (
    <span
      key={swapKey}
      data-swap={changed ? "changed" : undefined}
      className={cn("inline-flex", changed && "animate-swap-in", className)}
    >
      {children}
    </span>
  );
}

/** A label that changes with a state: it swaps whenever the words do. */
export function SwapText({
  children,
  className,
}: {
  children: string;
  className?: string;
}) {
  return (
    <Swap swapKey={children} className={className}>
      {children}
    </Swap>
  );
}

/** An icon that changes with a state: name each state's icon in `state`. */
export function SwapIcon({
  state,
  children,
  className,
}: {
  state: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Swap swapKey={state} className={className}>
      {children}
    </Swap>
  );
}

/**
 * A copy control's icon: its own, then for a moment a check that draws
 * itself left to right, the kit checkbox's stroke (`kit-check`).
 */
export function CopiedIcon({
  copied,
  children,
}: {
  copied: boolean;
  /** The icon at rest. */
  children: ReactNode;
}) {
  return (
    <SwapIcon state={copied ? "copied" : "copy"}>
      {copied ? (
        <Check aria-hidden="true" className="animate-draw-in" />
      ) : (
        children
      )}
    </SwapIcon>
  );
}
