import { cn } from "cn";
import { type FormEvent, type ReactNode, useId, useState } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { PanelBody, PanelFooter } from "~/components/panel";
import { BlockLabelSchema, DAYS, type Day } from "~/core/schema";
import { DAY_LONG_NAMES, formatTime, sortDays } from "~/core/time";
import { Button } from "~/ui/button";
import { CHIP_COLUMN, Chip } from "~/ui/chip";
import { ChipRadioGroup } from "~/ui/chip-radio-group";
import { Input } from "~/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { WithTooltip } from "~/ui/tooltip";
import type { BlockFields } from "./actions";

// Name (with suggestions), days, start and end. No place, ever: blocks never
// affect travel time (SPEC §3.7–3.8).

export const BLOCK_PRESETS = ["Lunch", "Work", "Gym", "Club"] as const;
// Every half hour from 7am to 10pm.
const HALF_HOURS = Array.from({ length: 31 }, (_, i) => 7 * 60 + i * 30);

export const NEW_BLOCK: BlockFields = {
  label: "",
  days: ["M", "W"],
  start: 12 * 60,
  end: 13 * 60,
};

/** What's still missing, in words, or null when the block can be saved. */
export function blockProblem(fields: BlockFields): string | null {
  if (!BlockLabelSchema.safeParse(fields.label).success)
    return fields.label.trim() === ""
      ? "Add a name."
      : "Keep the name under 40 characters.";
  if (fields.days.length === 0) return "Pick at least one day.";
  if (fields.end <= fields.start) return "End after it starts.";
  return null;
}

export function BlockForm({
  initial = NEW_BLOCK,
  submitLabel,
  onSubmit,
  onRemove,
  note,
}: {
  initial?: BlockFields;
  submitLabel: string;
  onSubmit: (fields: BlockFields) => void;
  /** For a block that's already there. */
  onRemove?: () => void;
  /** A line over the fields: what a block does. */
  note?: ReactNode;
}) {
  const id = useId();
  const [label, setLabel] = useState(initial.label);
  const [days, setDays] = useState<readonly Day[]>(initial.days);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const fields: BlockFields = {
    label: label.trim(),
    days: sortDays(days),
    start,
    end,
  };
  const problem = blockProblem({ ...fields, label });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    onSubmit(fields);
  };

  return (
    <form
      onSubmit={submit}
      className="flex min-h-0 flex-1 flex-col"
      aria-label={submitLabel}
    >
      <PanelBody className="flex flex-col gap-4 px-4 py-4">
        {note ? <p className="text-muted text-xs">{note}</p> : null}
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-name`} className={LABEL}>
            Name
          </label>
          <Input
            id={`${id}-name`}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={40}
            autoComplete="off"
            data-private
          />
          <ChipRadioGroup
            label="Suggested names"
            options={BLOCK_PRESETS.map((preset) => ({
              value: preset,
              label: preset,
              hint: `Name it "${preset}"`,
            }))}
            value={label}
            onValueChange={setLabel}
            columns
          />
        </div>
        <fieldset className="flex flex-col gap-1.5">
          <legend className="emph-label mb-1.5 text-sm">Days</legend>
          {/* Seven equal columns, one line from the 320px sidebar up: each
              day fills its own, so a toggle moves nothing. */}
          <div className="grid grid-cols-7 gap-1">
            {DAYS.map((day) => {
              const on = days.includes(day);
              return (
                <WithTooltip key={day} label={DAY_LONG_NAMES[day]}>
                  <Chip
                    on={on}
                    className={CHIP_COLUMN}
                    aria-pressed={on}
                    aria-label={DAY_LONG_NAMES[day]}
                    onClick={() =>
                      setDays(
                        on ? days.filter((d) => d !== day) : [...days, day],
                      )
                    }
                  >
                    {day}
                  </Chip>
                </WithTooltip>
              );
            })}
          </div>
        </fieldset>
        <div className="grid grid-cols-2 gap-2">
          <TimeSelect label="From" value={start} onChange={setStart} />
          <TimeSelect label="To" value={end} onChange={setEnd} />
        </div>
        {problem && label.trim() !== "" ? (
          <p className="text-muted text-xs">{problem}</p>
        ) : null}
      </PanelBody>
      <PanelFooter>
        {onRemove ? (
          <Button
            type="button"
            variant="ghost"
            className="-ml-3"
            onClick={onRemove}
          >
            Remove
          </Button>
        ) : null}
        <WithTooltip label={problem ?? ""} disabled={!problem}>
          {/* A disabled button gets no hover, so the tooltip sits on a wrapper. */}
          <span
            className={cn("flex", onRemove ? "ml-auto" : "flex-1")}
            tabIndex={problem ? 0 : -1}
          >
            <Button
              type="submit"
              disabled={problem !== null}
              className={onRemove ? undefined : "w-full"}
            >
              {submitLabel}
            </Button>
          </span>
        </WithTooltip>
      </PanelFooter>
    </form>
  );
}

/** A field's label, over it. */
const LABEL = "emph-label text-sm";

function TimeSelect({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (minutes: number) => void;
}) {
  // A block dragged on the calendar can start off the half hour; keep it.
  const options = HALF_HOURS.includes(value)
    ? HALF_HOURS
    : [...HALF_HOURS, value].sort((a, b) => a - b);
  const id = useId();
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span id={id} className={LABEL}>
        {label}
      </span>
      <Select value={String(value)} onValueChange={(v) => onChange(Number(v))}>
        <SelectTrigger aria-labelledby={id} className="tnum w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent className="max-h-72">
          {options.map((m) => (
            <SelectItem key={m} value={String(m)} className="tnum">
              {formatTime(m)}
              <EasternMark />
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
