import { cn } from "cn";
import { X } from "lucide-react";
import { ListRow, SectionHeader } from "~/components/panel";
import type { Block } from "~/core/schema";
import { formatDays } from "~/core/time";
import { compactTimeRange } from "~/features/course-details/words";
import { AddRow, RowMark } from "~/features/courses/course-rows";
import { buttonVariants } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ROW_COVER } from "~/ui/list-row";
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
    <section aria-label="Blocks" className={GLIDE_GROUP}>
      <GlideFill />
      <SectionHeader
        title="Blocks"
        count={blocks.length > 0 ? blocks.length : undefined}
        right={hours ? <span className="emph-meta">{hours}</span> : null}
      />
      {blocks.length > 0 ? (
        <ul aria-label="Blocks">
          {sorted.map((block) => (
            <BlockRow key={block.id} block={block} readOnly={readOnly} />
          ))}
        </ul>
      ) : null}
      {readOnly ? null : (
        <AddRow onAdd={() => openBlock(null)}>Add a block</AddRow>
      )}
    </section>
  );
}

/** "MWF 12–1pm" */
export function blockWhen(
  block: Pick<Block, "days" | "start" | "end">,
): string {
  return `${formatDays(block.days)} ${compactTimeRange(block.start, block.end)}`;
}

function BlockRow({ block, readOnly }: { block: Block; readOnly: boolean }) {
  const main = (
    <>
      {/* The person's own words (docs/ANALYTICS.md "Privacy"). */}
      <span data-private="" className="min-w-0 truncate text-sm">
        {block.label}
      </span>
      <span className="emph-meta shrink-0">{blockWhen(block)}</span>
    </>
  );
  return (
    <ListRow
      as="li"
      density="compact"
      lead={
        <RowMark>
          <span
            aria-hidden="true"
            className={cn(
              "stripes size-3 border border-hairline-strong bg-panel",
              RADIUS.mark,
            )}
          />
        </RowMark>
      }
      menu={
        readOnly ? undefined : (
          <WithTooltip label={`Remove "${block.label}". You can undo this.`}>
            <button
              type="button"
              aria-label={`Remove ${block.label}`}
              // Its label quotes the block's: autocapture skips it
              // (docs/ANALYTICS.md "Privacy").
              data-private=""
              onClick={() => removeBlock(block.id)}
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon-xs" }),
                // Above the row's edit button, which covers the whole row. Not
                // on touch: a tap opens the block, which has Remove.
                "relative z-10 text-muted pointer-coarse:hidden",
              )}
            >
              <X className="size-4" aria-hidden />
            </button>
          </WithTooltip>
        )
      }
    >
      {readOnly ? (
        <span className="flex items-baseline gap-2">{main}</span>
      ) : (
        <button
          type="button"
          aria-label={`Edit ${block.label}`}
          data-private=""
          onClick={() => openBlock(block.id)}
          className={cn(
            "flex w-full items-baseline gap-2 text-left",
            ROW_COVER,
          )}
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
