import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import { Check } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { WithTooltip } from "./tooltip";

// The one chip (docs/RULES.md §7): it toggles a filter, a preference, a preset
// or a day. On, a check opens at its start and the chip takes the hover surface
// with medium words; off, it has a hairline and muted words. The check is what
// says "on", never a darker fill, and its width never changes.

/** A selected chip: the hover surface, the text color, room for the check. */
export const CHIP_SELECTED =
  "border-transparent bg-hover-weak font-medium text-fg";

/**
 * A chip that isn't. An open menu's or popover's trigger says
 * `aria-expanded` (a menu's says `data-popup-open` too) and lights up.
 */
export const CHIP_UNSELECTED =
  "border-hairline font-normal text-muted hover:bg-hover hover:text-fg data-popup-open:bg-hover data-popup-open:text-fg aria-expanded:bg-hover aria-expanded:text-fg";

/**
 * A chip under a finger (a coarse pointer): 32px to see, 44px to hit. The rest
 * is an invisible margin above and below; rows of chips leave room for it
 * (`CHIP_ROWS`). A mouse keeps 28px.
 */
export const CHIP_TOUCH =
  "relative pointer-coarse:h-8 pointer-coarse:min-w-11 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5";

/**
 * The space between lines of a wrapping row of chips: under a finger, 12px,
 * which two chips' 6px margins (`CHIP_TOUCH`) fill without overlapping.
 */
export const CHIP_ROWS = "gap-y-1 pointer-coarse:gap-y-3";

/**
 * A chip in a row of equal columns (a block's days and presets): it fills its
 * column, so a toggle can't move one. Sides shrink to 2px, which only sets how
 * narrow a column may get: five days share one line from the 320px sidebar up.
 */
export const CHIP_COLUMN = "w-full min-w-0 px-0.5";

/**
 * A chip's look, selected or not: tighter beside its check and beside an end
 * icon.
 */
export const chipClass = (selected: boolean, reserve = false) =>
  cn(
    "inline-flex h-7 min-w-7 shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-sm outline-hidden has-data-[icon=inline-end]:pr-1.5 [&_svg:not([class*='size-'])]:size-4",
    "transition-[padding,color,background-color,border-color] duration-(--dur-quick) ease-out motion-reduce:transition-none",
    "focus-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
    CHIP_TOUCH,
    selected ? cn(CHIP_SELECTED, !reserve && "pl-1.5") : CHIP_UNSELECTED,
  );

/**
 * The check at a chip's start, opening from no width as the chip turns on.
 * Decorative: the chip's `aria-pressed` or `aria-checked` says it.
 */
export function ChipCheck({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-chip-check={on ? "on" : "off"}
      className={cn(
        // The column's width goes from nothing to the check's: a grid
        // track animates where `width: auto` can't.
        // Off, it takes back the chip's gap after it, so the words sit
        // where they would with no check at all.
        "-mr-1 grid transition-[grid-template-columns,opacity,margin] duration-(--dur-quick) ease-out motion-reduce:transition-none",
        on ? "mr-0 grid-cols-[1fr] opacity-100" : "grid-cols-[0fr] opacity-0",
      )}
    >
      <span className="flex min-w-0 overflow-hidden">
        <Check className="size-3 shrink-0" strokeWidth={2.5} />
      </span>
    </span>
  );
}

/**
 * A chip's own icon, which turns into the check when it's on: one 16px box
 * either way, so the chip doesn't change size as it toggles. Decorative, as the
 * check is.
 */
function ChipIcon({ on, icon }: { on: boolean; icon: ReactNode }) {
  const fade =
    "col-start-1 row-start-1 flex transition-opacity duration-(--dur-quick) ease-out motion-reduce:transition-none";
  return (
    <span
      aria-hidden="true"
      data-chip-check={on ? "on" : "off"}
      className="grid size-4 shrink-0 place-items-center"
    >
      <span className={cn(fade, on ? "opacity-0" : "opacity-100")}>{icon}</span>
      <span className={cn(fade, on ? "opacity-100" : "opacity-0")}>
        <Check className="size-3.5" strokeWidth={2.5} />
      </span>
    </span>
  );
}

/**
 * A chip: a button with `chipClass`, its check first. Say what it is with ARIA:
 * `aria-pressed` for a toggle, `role="radio"` and `aria-checked` in a pick-one
 * group, `aria-expanded` for a menu's trigger.
 */
export function Chip({
  on,
  className,
  children,
  type = "button",
  icon,
  faces = [],
  ...props
}: ComponentProps<"button"> & {
  on: boolean;
  /**
   * A lucide icon at its start that the check takes the place of when it's
   * on (Search's filters): it hugs its words, with no room held for a check.
   */
  icon?: ReactNode;
  /**
   * The other words this chip can come to show: each is laid out unseen
   * too, so it keeps the widest of them.
   */
  faces?: readonly ReactNode[];
}) {
  // Every chip keeps the width it has when on, so toggling never moves the
  // chips after it (docs/RULES.md): an unseen copy of its "on" face sets the
  // width, and the face you see sits over it.
  const lead = (shown: boolean) =>
    icon ? <ChipIcon on={shown} icon={icon} /> : <ChipCheck on={shown} />;
  return (
    <button
      type={type}
      data-slot="chip"
      // Kept where a tooltip's trigger takes `data-slot` for its own
      // (e2e/interaction/chip-rows.spec.ts finds every chip by it).
      data-chip=""
      className={cn(
        chipClass(on, true),
        "grid",
        // Tighter beside a leading icon.
        icon !== undefined && "pl-2",
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className="invisible col-start-1 row-start-1 inline-flex items-center gap-1 font-medium"
      >
        {lead(true)}
        {children}
      </span>
      {faces.map((face, i) => (
        <span
          // The faces are a fixed list, never reordered.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={i}
          aria-hidden="true"
          className="invisible col-start-1 row-start-1 inline-flex items-center gap-1 font-medium"
        >
          {lead(true)}
          {face}
        </span>
      ))}
      <span className="col-start-1 row-start-1 inline-flex items-center justify-center gap-1">
        {lead(on)}
        {children}
      </span>
    </button>
  );
}

/**
 * Chips of which one is picked (a block's preset): Base UI's radio group, drawn
 * as `Chip`s. A `value` that matches no option (a label you typed) leaves every
 * chip off. `columns` lays them out as equal columns on one line
 * (`CHIP_COLUMN`), so none is left alone on a line in a narrow sidebar.
 */
export function ChipRadioGroup<T extends string>({
  label,
  options,
  value,
  onValueChange,
  columns = false,
  className,
}: {
  /** The group's accessible name ("Presets"). */
  label: string;
  options: readonly { value: T; label: ReactNode; hint?: string }[];
  value: string | null;
  onValueChange: (value: T) => void;
  columns?: boolean;
  className?: string;
}) {
  const picked = options.some((o) => o.value === value) ? value : null;
  return (
    <RadioGroup
      aria-label={label}
      value={picked}
      onValueChange={(next) => {
        const option = options.find((o) => o.value === next);
        if (option) onValueChange(option.value);
      }}
      className={cn(
        columns ? "grid gap-x-1" : "flex flex-wrap gap-x-1",
        CHIP_ROWS,
        className,
      )}
      style={
        columns
          ? {
              gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))`,
            }
          : undefined
      }
    >
      {options.map((option) => {
        const chip = (
          <Radio.Root
            key={option.value}
            value={option.value}
            nativeButton
            render={
              <Chip
                on={option.value === picked}
                className={columns ? CHIP_COLUMN : undefined}
              />
            }
          >
            {option.label}
          </Radio.Root>
        );
        return option.hint ? (
          <WithTooltip key={option.value} label={option.hint}>
            {chip}
          </WithTooltip>
        ) : (
          <span key={option.value} className="contents">
            {chip}
          </span>
        );
      })}
    </RadioGroup>
  );
}
