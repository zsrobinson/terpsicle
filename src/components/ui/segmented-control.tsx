import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import type { ReactElement, ReactNode } from "react";
import { GLIDE_GROUP, GlideFill } from "./glide";
import { HapticTap } from "./haptic";
import { WithTooltip } from "./tooltip";

// One selected look for every row of choices (docs/COHESION.md §3, Phase 2):
// text labels on a soft gray track, the current one lifted onto paper with a
// no shadow, as Rhea's tabs are. `SegmentedControl` is for choices inside a page (travel
// pace); `ViewSwitch` is its link form, for views that are URLs.

/**
 * The track, Rhea's tabs list (32px, `rounded-2xl`, 3px of padding, the muted
 * surface): 32px on a desktop, 40px on phones, where each segment's hit
 * area is 44px (`hit`). Its padding is `--segments-pad`, so a segment's
 * corner is the track's less it and the two stay concentric (docs/RULES.md,
 * R3) at any height a caller gives the track.
 */
export const SEGMENTS =
  // Equal columns: every segment as wide as the widest, as Rhea's
  // `flex-1` triggers are in a list with a width (docs/RULES.md, C4).
  "inline-grid h-10 w-fit max-w-full shrink-0 auto-cols-fr grid-flow-col items-center rounded-2xl bg-hover p-(--segments-pad) text-muted [--segments-pad:calc(var(--spacing)*0.75)] md:h-8";

/**
 * One segment. The current one is `aria-current` (a view) or
 * `aria-checked` (a choice); both draw the same.
 */
const SEGMENT_BASE = cn(
  // The last of its type, not the last child: Base UI keeps a hidden input
  // after each radio. `relative` holds an iPhone's haptic overlay (./haptic).
  // Rhea's tabs trigger, its corner the track's less the track's padding
  // (concentric: 18 - 3 = 15px). The track's full inner height, not
  // Rhea's 1px short of it: centred, 1px short put every segment on a
  // half pixel (y = 161.5 in Travel, review r10; L6's whole pixels). `px-3`, not
  // Rhea's `px-1.5`, so the widest word ("System") still has room at its
  // sides in columns of equal width (C4). One size of words, `text-sm`, in
  // every segmented control.
  "relative inline-flex h-full min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[calc(var(--radius-2xl)-var(--segments-pad,0px))] border border-transparent px-3 py-0.5 font-normal text-muted text-sm outline-hidden transition-[color,background-color,box-shadow,border-color] max-md:hit [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  "hover:text-fg focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30",
  // The current one is Rhea's active trigger, raised off the track: paper
  // with a small shadow in light; in dark, a step lighter than the track
  // with the field's edge. Its words go medium and ink (C3, C4). Columns
  // are equal, so the weight never moves a neighbour.
  "aria-[current=page]:bg-raised aria-[current=page]:font-medium aria-[current=page]:text-fg aria-[current=page]:shadow-sm dark:aria-[current=page]:border-input dark:aria-[current=page]:bg-[color-mix(in_oklab,var(--hover),var(--fg)_14%)]",
  "aria-checked:bg-raised aria-checked:font-medium aria-checked:text-fg aria-checked:shadow-sm dark:aria-checked:border-input dark:aria-checked:bg-[color-mix(in_oklab,var(--hover),var(--fg)_14%)]",
  // Neighbors paint over an outline drawn outside the box.
  "focus-visible:z-10",
);

/**
 * The hover, a step darker than the track, in both themes. The current one
 * stays raised over it (C3: never darker than hovered). In dark both are
 * lighter than the track, so the hover stays nearer it (4% toward ink,
 * L +0.03 on the 0.27 track) and the current one goes further (14%,
 * L +0.10): at 6% and 10% the hover (0.316) read as the current one (0.345)
 * (review r10).
 */
export const SEGMENT_HOVER =
  "bg-[color-mix(in_oklab,var(--hover),var(--fg)_6%)] dark:bg-[color-mix(in_oklab,var(--hover),var(--fg)_4%)]";

/**
 * A segment that draws its own hover: a menu's Theme row, whose row takes
 * the menu's gliding fill (docs/RULES.md, M1).
 */
export const SEGMENT = cn(
  SEGMENT_BASE,
  "hover:not-aria-checked:not-aria-[current=page]:bg-[color-mix(in_oklab,var(--hover),var(--fg)_6%)] dark:hover:not-aria-checked:not-aria-[current=page]:bg-[color-mix(in_oklab,var(--hover),var(--fg)_4%)]",
);

/**
 * A segment of a track with a gliding fill (`SegmentedControl`,
 * `ViewSwitch`): the track's one fill is its hover (C4, M1), sliding from
 * segment to segment under the pointer, as every other list's does (review
 * r11: Travel's pace had a fill per segment that blinked from one to the
 * next). The current one is raised over it.
 */
export const GLIDING_SEGMENT = SEGMENT_BASE;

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
