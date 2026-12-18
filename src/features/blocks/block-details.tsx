import { useEffect, useRef } from "react";
import { PanelBody } from "~/components/panel";
import { addBlock } from "~/features/schedule/actions";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { currentView, goBack, goTo } from "~/features/schedule/schedule-nav";
import { useCurrentPlan } from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { RowSkeleton } from "~/ui/skeleton";
import { removeBlock, updateBlock } from "./actions";
import { BlockForm } from "./block-form";

// A block's form (SPEC §3.8), drilled in over Courses, whose Blocks group
// lists them, or over wherever it was opened from. Saving, adding and
// removing go back there, where the change shows. Back is its Cancel.

/** The block drill-in (`/schedule/block/$blockId`, `new` to add one). */
export function BlockDetails() {
  const { blockId } = useDrillEntry("block");
  const block = useWorkspace((s) => s.blocks.find((b) => b.id === blockId));
  const readOnly = useCurrentPlan()?.readOnly ?? false;
  const restored = useUi((s) => s.restored);
  const leaving = useRef(false);

  // Nothing to edit (its adding undone, removed in another tab, an old link)
  // or a shared schedule, whose blocks aren't yours: the app corrects itself
  // to the tool under it, as a connection that's gone does.
  const gone = readOnly || (blockId !== null && !block && restored);
  useEffect(() => {
    if (gone && !leaving.current)
      goTo({ tab: currentView().tab, drill: null }, { replace: true });
  }, [gone]);

  const leave = () => {
    leaving.current = true;
    goBack();
  };

  if (gone) return null;
  if (blockId !== null && !block)
    return (
      <PanelBody>
        <RowSkeleton label="Loading this block" />
      </PanelBody>
    );
  return (
    <PanelBody className="pb-6">
      {block ? null : (
        <p className="px-4 pt-3 text-muted text-xs">
          Blocks count as busy time for Fits my schedule, Problems and Generate.
          You can also drag on an empty part of the calendar.
        </p>
      )}
      <div className="px-4 py-3">
        {block ? (
          <BlockForm
            initial={block}
            submitLabel="Save block"
            onSubmit={(fields) => {
              updateBlock(block.id, fields);
              leave();
            }}
            onRemove={() => {
              leave();
              removeBlock(block.id);
            }}
          />
        ) : (
          <BlockForm
            submitLabel="Add block"
            onSubmit={(fields) => {
              if (addBlock(fields, "form") !== null) leave();
            }}
          />
        )}
      </div>
    </PanelBody>
  );
}
