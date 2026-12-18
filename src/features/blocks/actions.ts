import type { Block, LocalId } from "~/core/schema";
import { openTab } from "~/features/schedule/actions";
import { openDrill } from "~/features/schedule/schedule-nav";
import { useShare } from "~/state/share-store";
import { useWorkspace } from "~/state/workspace-store";

// Opening, editing and removing blocks (SPEC §3.8). Adding one is `addBlock`
// in ~/features/schedule/actions, shared with dragging on the calendar. Each
// change is undoable.

/**
 * Opens a block's form over whatever tab is open, as a course's details do;
 * `null` for the form that adds one. A shared schedule's blocks aren't
 * yours to edit, so they open the group that lists them.
 */
export function openBlock(blockId: LocalId | null): void {
  if (useShare.getState().shared) openTab("courses", "click");
  else openDrill({ kind: "block", blockId });
}

export type BlockFields = Pick<Block, "label" | "days" | "start" | "end">;

export function updateBlock(blockId: LocalId, patch: BlockFields): boolean {
  if (useShare.getState().shared) return false;
  const block = useWorkspace.getState().blocks.find((b) => b.id === blockId);
  if (!block) return false;
  const before = useWorkspace.getState().blocks;
  useWorkspace
    .getState()
    .dispatch(
      { type: "block/update", blockId, patch },
      `Changed "${patch.label}"`,
    );
  return useWorkspace.getState().blocks !== before;
}

export function removeBlock(blockId: LocalId): boolean {
  if (useShare.getState().shared) return false;
  const block = useWorkspace.getState().blocks.find((b) => b.id === blockId);
  if (!block) return false;
  useWorkspace
    .getState()
    .dispatch({ type: "block/remove", blockId }, `Removed "${block.label}"`);
  return true;
}
