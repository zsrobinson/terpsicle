import { Redo2, Undo2 } from "lucide-react";
import { useEffect } from "react";
import { toast } from "sonner";
import { modKey } from "~/lib/shortcuts";
import { NOTE_MS, ToastAction, UNDO_MS } from "~/ui/toast";
import { useFourYear } from "./store";

// Every change says what it did, with Undo (SPEC §3.1): Plan's way of never
// asking "Are you sure?". One toast at a time; each change replaces the last.

const TOAST_ID = "four-year-change";

/** The app's Undo window; ⌘Z still works after. */
export const PLAN_TOAST_MS = UNDO_MS;

/** A quiet line in the same place, for something that didn't change anything. */
export function showPlanNote(label: string): void {
  toast(label, {
    id: TOAST_ID,
    duration: NOTE_MS,
    description: undefined,
    action: undefined,
  });
}

/** The last notice shown: the store keeps it, and coming back to Plan isn't news. */
let shown = 0;

/** Plan was left: its toast goes unless it's back by then. */
let leaving: ReturnType<typeof setTimeout> | undefined;

export function PlanToasts() {
  const notice = useFourYear((s) => s.notice);
  // Leaving Plan takes its Undo with it: on another page (View schedule),
  // it would change a plan you can't see.
  // Not at once: StrictMode leaves and comes straight back, and a notice
  // shown the first time is never shown again.
  useEffect(() => {
    clearTimeout(leaving);
    return () => {
      leaving = setTimeout(() => toast.dismiss(TOAST_ID));
    };
  }, []);
  useEffect(() => {
    if (!notice || notice.seq <= shown) return;
    shown = notice.seq;
    const { undo, redo } = useFourYear.getState();
    if (notice.kind === "undo")
      toast("Undone", {
        id: TOAST_ID,
        duration: PLAN_TOAST_MS,
        description: notice.label,
        action: (
          <ToastAction
            label="Redo"
            shortcut={modKey("Z", { shift: true })}
            icon={<Redo2 size={13} aria-hidden="true" />}
            onClick={redo}
          />
        ),
      });
    else
      toast(notice.label, {
        id: TOAST_ID,
        duration: PLAN_TOAST_MS,
        description: undefined,
        action: (
          <ToastAction
            label="Undo"
            shortcut={modKey("Z")}
            icon={<Undo2 size={13} aria-hidden="true" />}
            onClick={undo}
          />
        ),
      });
  }, [notice]);
  return null;
}
