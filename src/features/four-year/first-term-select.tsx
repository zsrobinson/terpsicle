import { useId } from "react";
import { firstTermChoices, fourYearTermLabel } from "~/core/four-year/terms";
import type { IsoDate, TermId } from "~/core/schema";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "~/ui/select";
import { WithTooltip } from "~/ui/tooltip";

// Where a four-year plan starts, asked as a sentence: "I started at UMD in"
// and the term, the kit's small select, at the end of it.

export function FirstTermSelect({
  label,
  tooltip,
  value,
  today,
  onChange,
}: {
  label: string;
  tooltip: string;
  value: TermId;
  today: IsoDate;
  onChange: (term: TermId) => void;
}) {
  const id = useId();
  const choices = firstTermChoices(today);
  // A plan made elsewhere may start outside today's choices.
  const terms = choices.includes(value) ? choices : [value, ...choices];
  return (
    // Wraps, label over select, when large text leaves no room beside it.
    <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1">
      <label htmlFor={id} className="shrink-0 text-sm">
        {label}
      </label>
      <Select value={value} onValueChange={onChange}>
        <WithTooltip label={tooltip}>
          <SelectTrigger id={id} size="sm">
            <SelectValue />
          </SelectTrigger>
        </WithTooltip>
        <SelectContent>
          {terms.map((term) => (
            <SelectItem key={term} value={term}>
              {fourYearTermLabel(term)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
