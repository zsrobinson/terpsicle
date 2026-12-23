import { Radio } from "@base-ui/react/radio";
import { RadioGroup } from "@base-ui/react/radio-group";
import { cn } from "cn";
import type { ReactNode } from "react";
import { CHIP_COLUMN, CHIP_ROWS, Chip } from "./chip";
import { WithTooltip } from "./tooltip";

// Apart from the chip (./chip), so a page of toggles doesn't load Base UI's
// radio group.

/**
 * Chips of which one is picked (a block's preset): a radio group (Base UI's,
 * with arrow keys between them), each chip `role="radio"` and
 * `aria-checked`, drawn as `Chip`s. `value` that matches no option (a label
 * you typed) leaves every chip off. `columns` lays them out as equal
 * columns on one line, each chip filling its own (`CHIP_COLUMN`), so none is
 * left alone on a line of its own in a narrow sidebar.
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
