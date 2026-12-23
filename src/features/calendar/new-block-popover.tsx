import { cn } from "cn";
import { type CSSProperties, useRef, useState } from "react";
import { EasternMark } from "~/components/eastern-mark";
import { addBlock } from "~/features/schedule/actions";
import { Button } from "~/ui/button";
import { ChipRadioGroup } from "~/ui/chip-radio-group";
import { Input } from "~/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "~/ui/popover";
import { WithTooltip } from "~/ui/tooltip";
import { type BlockDraft, draftLabel } from "./new-block";

export const BLOCK_PRESETS = ["Lunch", "Work", "Gym", "Club"] as const;

/** The popup for a finished drag, anchored at the outline. */
export function NewBlockPopover({
  draft,
  anchorStyle,
  onDone,
}: {
  draft: BlockDraft;
  anchorStyle: CSSProperties;
  onDone: () => void;
}) {
  const [label, setLabel] = useState("");
  const field = useRef<HTMLInputElement>(null);
  const save = (text: string) => {
    const clean = text.trim().slice(0, 40);
    if (!clean) return;
    addBlock(
      {
        label: clean,
        days: [...draft.days],
        start: draft.start,
        end: draft.end,
      },
      "drag",
    );
    onDone();
  };
  return (
    <Popover open onOpenChange={(open) => !open && onDone()}>
      <PopoverAnchor
        render={
          <div
            aria-hidden="true"
            className="pointer-events-none absolute"
            style={anchorStyle}
          />
        }
      />
      <PopoverContent
        side="right"
        align="start"
        className="w-60"
        aria-label="New block"
        // Focus the name field rather than the first preset.
        initialFocus={field}
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save(label);
          }}
        >
          <div className="tnum text-muted text-xs">
            {draftLabel(draft)}
            <EasternMark />
          </div>
          {/* No tooltip: the field is focused on open, and a focus tooltip
              would cover the time above it. The placeholder says it. */}
          <Input
            ref={field}
            aria-label="Name"
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="What's this time for?"
            className="mt-1.5"
          />
          {/* A preset fills the name; Add saves it, as a typed one. */}
          <ChipRadioGroup
            label="Suggested names"
            options={BLOCK_PRESETS.map((preset) => ({
              value: preset,
              label: preset,
              hint: `Name it "${preset}"`,
            }))}
            value={label}
            onValueChange={setLabel}
            className="mt-2"
          />
          <div className="mt-3 flex justify-end gap-1">
            <WithTooltip label="Don't add a block" shortcut="Esc">
              <Button type="button" variant="ghost" size="sm" onClick={onDone}>
                Cancel
              </Button>
            </WithTooltip>
            <WithTooltip label="Add this block" shortcut="↵">
              <Button
                type="submit"
                size="sm"
                disabled={!label.trim()}
                className={cn(!label.trim() && "opacity-50")}
              >
                Add block
              </Button>
            </WithTooltip>
          </div>
        </form>
      </PopoverContent>
    </Popover>
  );
}
