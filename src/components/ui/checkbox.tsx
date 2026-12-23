import { cn } from "cn";
import type { ComponentProps } from "react";
import { HapticTap } from "./haptic";
import { WithTooltip } from "./tooltip";

// A native checkbox, drawn by `kit-check` in styles.css. The label is the
// target (44px on phones, sized by the caller) and the 16px box inside it is
// the control, with its tooltip. The iPhone tick's overlay covers the label and
// passes the tap on. The border at rest is the ring's gray, so on focus the
// ring's line goes just outside it (`--ring-line`), where it shows.

/**
 * - `tooltip`: what checking it does ("Mark done"). Left out where its words
 *   are on the page beside it, in a `<label>`.
 * - `haptic`: a tick on iPhone when a finger checks it. Turn it on for the
 *   check that finishes something.
 * - `className`: the label's, the target's size; the box is 16px.
 */
export function Checkbox({
  tooltip,
  haptic = false,
  className,
  disabled,
  ...input
}: Omit<ComponentProps<"input">, "type" | "className"> & {
  tooltip?: string;
  haptic?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        "flex shrink-0 items-center justify-center",
        !disabled && "cursor-pointer",
        haptic && !disabled && "relative",
        className,
      )}
    >
      <WithTooltip label={tooltip} disabled={tooltip === undefined}>
        <input
          type="checkbox"
          disabled={disabled}
          className="kit-check size-4 shrink-0 rounded-sm border border-control-line bg-transparent outline-hidden transition-shadow checked:border-primary checked:bg-primary focus-ring [--ring-line:0px] disabled:cursor-not-allowed disabled:opacity-50"
          {...input}
        />
      </WithTooltip>
      {haptic && !disabled ? <HapticTap /> : null}
    </label>
  );
}
