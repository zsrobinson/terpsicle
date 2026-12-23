import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import type { ReactNode } from "react";
import { GLIDE_GROUP, GlideFill } from "./glide";
import { HapticTap } from "./haptic";
import { GLIDING_SEGMENT, Hinted, SEGMENT_HOVER, SEGMENTS } from "./segments";

// Two to four views of one thing, or one choice of a few (docs/RULES.md §7):
// words on a soft track, the current one lifted onto paper with a hairline.
// `SegmentedControl` is for choices inside a page (travel pace);
// `ViewSwitch` is its link form, for views that are URLs.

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
  controls,
  className,
}: {
  /** The group's accessible name ("Your pace"). */
  label: string;
  /** The id of what it changes, when that's elsewhere on the page. */
  controls?: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onValueChange: (value: T) => void;
  haptic?: boolean;
  className?: string;
}) {
  return (
    <RadioGroup
      aria-label={label}
      aria-controls={controls}
      value={value}
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) onValueChange(option.value);
      }}
      className={cn(SEGMENTS, GLIDE_GROUP, className)}
    >
      <GlideFill className={SEGMENT_HOVER} />
      {options.map((option) => (
        <Hinted key={option.value} hint={option.hint}>
          <Radio.Root
            value={option.value}
            aria-label={option.ariaLabel}
            // A real button, as before: it presses like one.
            nativeButton
            render={<button type="button" />}
            className={GLIDING_SEGMENT}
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
