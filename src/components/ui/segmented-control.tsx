import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { HapticTap } from "./haptic";
import { WithTooltip } from "./tooltip";

// One selected look for every row of choices (docs/COHESION.md §3, Phase 2):
// text labels on a soft gray track, the current one lifted onto paper with a
// small shadow, as Rhea's tabs are. `SegmentedControl` is for choices inside a page (travel
// pace); `ViewSwitch` is its link form, for views that are URLs.

/**
 * The track: 28px on a desktop, 40px on phones, where each segment's hit
 * area is 44px (`hit`).
 */
export const SEGMENTS =
  "inline-flex h-10 max-w-full shrink-0 gap-0.5 rounded-full bg-hover p-0.5 md:h-7";

/**
 * One segment. The current one is `aria-current` (a view) or
 * `aria-checked` (a choice); both draw the same.
 */
export const SEGMENT = cn(
  // The last of its type, not the last child: Base UI keeps a hidden input
  // after each radio. `relative` holds an iPhone's haptic overlay (./haptic).
  "relative inline-flex h-full min-w-0 items-center justify-center whitespace-nowrap rounded-full px-3 font-medium text-muted text-sm transition-colors max-md:hit",
  "hover:text-fg",
  "aria-[current=page]:bg-raised aria-[current=page]:text-fg aria-[current=page]:shadow-offset",
  "aria-checked:bg-raised aria-checked:text-fg aria-checked:shadow-offset",
  // Neighbors paint over an outline drawn outside the box.
  "focus-visible:z-10",
);

export interface SegmentOption<T extends string> {
  value: T;
  label: ReactNode;
  /** The tooltip; give one when the label alone doesn't say enough. */
  hint?: string;
  /** The accessible name, when the label is more than words ("Slower, 2.5 mph"). */
  ariaLabel?: string;
}

/**
 * A choice of one among two to seven, inside a page (Base UI's RadioGroup:
 * a radio group, with arrow keys between segments). Choosing the current
 * one again keeps it: there's always one chosen. With `haptic` (the
 * default), a finger choosing another segment ticks on iPhone.
 */
export function SegmentedControl<T extends string>({
  label,
  options,
  value,
  onValueChange,
  haptic = true,
  className,
}: {
  /** The group's accessible name ("Your pace"). */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  haptic?: boolean;
  className?: string;
}) {
  return (
    <RadioGroup
      aria-label={label}
      value={value}
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) onValueChange(option.value);
      }}
      className={cn(SEGMENTS, className)}
    >
      {options.map((option) => (
        <Hinted key={option.value} hint={option.hint}>
          <Radio.Root
            value={option.value}
            aria-label={option.ariaLabel}
            // A real button, as before: it presses like one.
            nativeButton
            render={<button type="button" />}
            className={SEGMENT}
          >
            {option.label}
            {/* Tapping the current segment changes nothing: no tick. */}
            {haptic && option.value !== value ? <HapticTap /> : null}
          </Radio.Root>
        </Hinted>
      ))}
    </RadioGroup>
  );
}

/** A segment's tooltip, when it has one; its label is always visible. */
export function Hinted({
  hint,
  shortcut,
  children,
}: {
  hint: string | undefined;
  shortcut?: string;
  children: ReactElement;
}) {
  return hint ? (
    <WithTooltip label={hint} shortcut={shortcut}>
      {children}
    </WithTooltip>
  ) : (
    children
  );
}
