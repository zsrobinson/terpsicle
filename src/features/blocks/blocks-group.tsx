import { cn } from "cn";
import { Plus, X } from "lucide-react";
import { ListRow, PanelNote, SectionHeader } from "~/components/panel";
import type { Block } from "~/core/schema";
import { DAY_SHORT_NAMES, formatTimeRange, sortDays } from "~/core/time";
import { Button, buttonVariants } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { openBlock, removeBlock } from "./actions";

// Courses' last group (SPEC §3.8; docs/PRODUCT-MODEL.md §2.1): the term's
// blocks, then "Add a block". Adding or editing one is a drill-in
// (block-details.tsx). Blocks are per term, so every schedule sees the same
// ones.

export function BlocksGroup({
  blocks,
  readOnly,
}: {
  blocks: readonly Block[];
  readOnly: boolean;
}) {
  if (readOnly && blocks.length === 0) return null;
  const sorted = [...blocks].sort(
    (a, b) => a.start - b.start || a.label.localeCompare(b.label),
  );
  const hours = weeklyHours(blocks);
  return (
    <section aria-label="Blocks" className="pb-6">
      <SectionHeader
        title="Blocks"
        count={blocks.length > 0 ? blocks.length : undefined}
        right={
          hours ? <span className="text-muted text-xs">{hours}</span> : null
        }
      />
      {blocks.length > 0 ? (
        <div className={GLIDE_GROUP}>
          <GlideFill />
          <ul aria-label="Blocks">
            {sorted.map((block) => (
              <BlockRow key={block.id} block={block} readOnly={readOnly} />
            ))}
          </ul>
        </div>
      ) : (
        <PanelNote className="pt-0 pb-2 text-faint">
          Time you want to keep free, like work or practice.
        </PanelNote>
      )}
      {readOnly ? null : (
        <div className="px-4 pt-1">
          <Button
            variant="outline"
            className="h-7 px-2.5 text-xs"
            onClick={() => openBlock(null)}
          >
            <Plus size={13} aria-hidden="true" />
            Add a block
          </Button>
        </div>
      )}
    </section>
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

function BlockRow({ block, readOnly }: { block: Block; readOnly: boolean }) {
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
        // No tooltip: the row already shows the block's name, and a row
        // that opens what it names needs no hint.
        <button
          type="button"
          aria-label={`Edit ${block.label}`}
          data-private=""
          onClick={() => openBlock(block.id)}
          className="block w-full text-left after:absolute after:inset-0"
        >
          {main}
        </button>
      )}
    </ListRow>
  );
}

/** "9 hours a week", or null for none. */
export function weeklyHours(blocks: readonly Block[]): string | null {
  const minutes = blocks.reduce(
    (sum, b) => sum + (b.end - b.start) * b.days.length,
    0,
  );
  const hours = Math.round((minutes / 60) * 2) / 2;
  return hours > 0 ? `${hours} ${hours === 1 ? "hour" : "hours"} a week` : null;
}
