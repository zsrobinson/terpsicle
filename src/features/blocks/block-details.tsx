import { useEffect, useRef } from "react";
import { PanelBody } from "~/components/panel";
import { addBlock } from "~/features/schedule/actions";
import { useDrillEntry } from "~/features/schedule/drill-entry";
import { currentView, goBack, goTo } from "~/features/schedule/schedule-nav";
import { COARSE_POINTER, useMediaQuery } from "~/hooks/use-media-query";
import { useCurrentPlan } from "~/state/hooks";
import { useUi } from "~/state/ui-store";
import { useWorkspace } from "~/state/workspace-store";
import { RowSkeleton } from "~/ui/skeleton";
import { removeBlock, updateBlock } from "./actions";
import { BlockForm } from "./block-form";

const COUNTS =
  "Blocks count as busy time for Fits my schedule, Problems and Generate.";

// A block's form (SPEC §3.8), drilled in over Courses, whose Blocks group
// lists them, or over wherever it was opened from. Saving, adding and
// removing go back there, where the change shows. Back is its Cancel.

/** Longer than a double click takes, by any system's default. */
const DOUBLE_CLICK_MS = 600;

/**
 * Drops the second click of a double one on the form's buttons. Once the
 * first has gone back to Courses, it's on whatever row is there now, and
 * opened a block, or the form again, empty.
 */
function dropSecondClick(): void {
  const stop = () => {
    window.removeEventListener("click", onClick, true);
    clearTimeout(timer);
  };
  const onClick = (event: MouseEvent) => {
    stop();
    // The browser counts clicks by time and place, whatever they're on.
    if (event.detail < 2) return;
    event.preventDefault();
    event.stopPropagation();
  };
  const timer = setTimeout(stop, DOUBLE_CLICK_MS);
  window.addEventListener("click", onClick, true);
}

/** The block drill-in (`/schedule/block/$blockId`, `new` to add one). */
export function BlockDetails() {
  const { blockId } = useDrillEntry("block");
  const block = useWorkspace((s) => s.blocks.find((b) => b.id === blockId));
  const readOnly = useCurrentPlan()?.readOnly ?? false;
  const restored = useUi((s) => s.restored);
  const leaving = useRef(false);
  const touch = useMediaQuery(COARSE_POINTER);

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
    dropSecondClick();
    goBack();
  };

  if (gone) return null;
  if (blockId !== null && !block)
    return (
      <PanelBody>
        <RowSkeleton label="Loading this block" />
      </PanelBody>
    );
  return block ? (
    <BlockForm
      initial={block}
      submitLabel="Save"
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
      note={
        // A finger on the calendar scrolls it.
        touch
          ? COUNTS
          : `${COUNTS} You can also drag on an empty part of the calendar.`
      }
      onSubmit={(fields) => {
        // Going back takes a moment: a second click would add another.
        if (leaving.current) return;
        if (addBlock(fields, "form") !== null) leave();
      }}
    />
  );
}
