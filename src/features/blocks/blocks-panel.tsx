import { cn } from "cn";
import { Plus, X } from "lucide-react";
import { useState } from "react";
import {
  ListRow,
  PanelBody,
  PanelHeader,
  PanelNote,
  SectionHeader,
} from "~/components/panel";
import type { Block, LocalId } from "~/core/schema";
import { DAY_SHORT_NAMES, formatTimeRange, sortDays } from "~/core/time";
import { addBlock } from "~/features/schedule/actions";
import { useCurrentPlan } from "~/state/hooks";
import { Button, buttonVariants } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { removeBlock, updateBlock } from "./actions";
import { BlockForm } from "./block-form";

// The Blocks tab (SPEC §3.8, docs/UX-REVIEW.md §4.7): what blocks are for in
// one line, the blocks themselves, then "Add a block". Blocks are per term,
// so every plan sees the same ones.

export function BlocksPanel() {
  const current = useCurrentPlan();
  const [editing, setEditing] = useState<LocalId | null>(null);
  const [adding, setAdding] = useState(false);
  const blocks = [...(current?.blocks ?? [])].sort(
    (a, b) => a.start - b.start || a.label.localeCompare(b.label),
  );
  const readOnly = current?.readOnly ?? false;
  // With nothing to list, the form is the whole point of the tab.
  const formOpen = !readOnly && (adding || blocks.length === 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Facts, not a definition: the line under it says what blocks do. */}
      <PanelHeader title="Blocks" sub={blocksSummary(blocks)} />
      <PanelBody className="pb-6">
        <p className="px-4 py-3 text-muted text-xs">
          {readOnly
            ? "The shared plan's blocks. Yours stay as they are."
            : "Blocks count as busy time for Fits my plan, Problems and Generate. You can also drag on an empty part of the calendar."}
        </p>
        {blocks.length > 0 ? (
          <section
            aria-label={readOnly ? "Blocks in this plan" : "Your blocks"}
          >
            <SectionHeader
              title={readOnly ? "Blocks in this plan" : "Your blocks"}
              count={blocks.length}
            />
            <ul aria-label="Blocks">
              {blocks.map((block) =>
                editing === block.id && !readOnly ? (
                  <li
                    key={block.id}
                    className="border-hairline border-b bg-panel px-4 py-3"
                  >
                    <BlockForm
                      initial={block}
                      submitLabel="Save block"
                      onSubmit={(fields) => {
                        updateBlock(block.id, fields);
                        setEditing(null);
                        return true;
                      }}
                      onCancel={() => setEditing(null)}
                    />
                  </li>
                ) : (
                  <BlockRow
                    key={block.id}
                    block={block}
                    readOnly={readOnly}
                    onEdit={() => setEditing(block.id)}
                  />
                ),
              )}
            </ul>
          </section>
        ) : readOnly ? (
          <PanelNote>No blocks in this plan.</PanelNote>
        ) : null}
        {readOnly ? null : formOpen ? (
          <section aria-label="Add a block">
            <SectionHeader title="Add a block" />
            <div className="px-4 py-3">
              <BlockForm
                submitLabel="Add block"
                onSubmit={(fields) => {
                  const added = addBlock(fields, "form") !== null;
                  // Stay open for the next one; Cancel closes it.
                  if (added) setAdding(true);
                  return added;
                }}
                onCancel={
                  blocks.length > 0 ? () => setAdding(false) : undefined
                }
              />
            </div>
          </section>
        ) : (
          <div className="px-4 pt-3">
            <WithTooltip label="Add time you want to keep free">
              <Button
                variant="outline"
                className="h-7 px-2.5 text-xs"
                onClick={() => setAdding(true)}
              >
                <Plus size={13} aria-hidden="true" />
                Add a block
              </Button>
            </WithTooltip>
          </div>
        )}
      </PanelBody>
    </div>
  );
}

/** "Mon, Wed · 12pm–1pm" */
export function blockWhen(
  block: Pick<Block, "days" | "start" | "end">,
): string {
  const days = sortDays(block.days)
    .map((d) => DAY_SHORT_NAMES[d])
    .join(", ");
  return `${days} · ${formatTimeRange(block.start, block.end)}`;
}

function BlockRow({
  block,
  readOnly,
  onEdit,
}: {
  block: Block;
  readOnly: boolean;
  onEdit: () => void;
}) {
  const main = (
    <>
      {/* The person's own words (docs/ANALYTICS.md "Privacy"). */}
      <span data-private="" className="block truncate font-medium text-sm">
        {block.label}
      </span>
      <span className="tnum block text-muted text-xs">{blockWhen(block)}</span>
    </>
  );
  return (
    <ListRow
      as="li"
      className="relative hover:bg-hover"
      lead={
        <span
          aria-hidden="true"
          className={cn(
            "stripes block size-4 border border-hairline-strong bg-panel",
            RADIUS.mark,
          )}
        />
      }
      action={
        readOnly ? undefined : (
          <WithTooltip label={`Remove "${block.label}". You can undo this.`}>
            <button
              type="button"
              aria-label={`Remove ${block.label}`}
              // Its label quotes the block's: autocapture skips it
              // (docs/ANALYTICS.md "Privacy").
              data-private=""
              onClick={() => removeBlock(block.id)}
              // Above the row's edit button, which covers the whole row.
              // The row's ⋯: the kit's ghost icon button at Rhea's xs.
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon-xs" }),
                "relative z-10 text-muted",
              )}
            >
              <X size={14} aria-hidden />
            </button>
          </WithTooltip>
        )
      }
    >
      {readOnly ? (
        main
      ) : (
        <WithTooltip label={`Edit "${block.label}"`}>
          <button
            type="button"
            aria-label={`Edit ${block.label}`}
            data-private=""
            onClick={onEdit}
            className="block w-full text-left after:absolute after:inset-0"
          >
            {main}
          </button>
        </WithTooltip>
      )}
    </ListRow>
  );
}

/** "2 blocks · 9 hours a week", or "None yet". */
export function blocksSummary(blocks: readonly Block[]): string {
  if (blocks.length === 0) return "None yet";
  const minutes = blocks.reduce(
    (sum, b) => sum + (b.end - b.start) * b.days.length,
    0,
  );
  const hours = Math.round((minutes / 60) * 2) / 2;
  const count = `${blocks.length} ${blocks.length === 1 ? "block" : "blocks"}`;
  return hours > 0
    ? `${count} · ${hours} ${hours === 1 ? "hour" : "hours"} a week`
    : count;
}
