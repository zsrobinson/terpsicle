import { Redo2, Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { termLabel } from "~/core/catalog/terms";
import { modKey } from "~/lib/shortcuts";
import { readActiveTermId } from "~/state/hooks";
import { useWorkspace } from "~/state/workspace-store";
import { dismissToast, isUp, slotFor, ToastAction, UNDO_MS } from "~/ui/toast";
import { redo, undo } from "./actions";

// Every destructive or structural change pops a message with an Undo button
// (SPEC §3.1), which is how the app avoids confirmation dialogs. One toast at
// a time: each change replaces the last.

const TOAST_ID = "workspace-change";

/**
 * Undo's button becomes Redo where it was, and Redo's Undo: a second press this
 * soon after the first (ms) is the first one's double click or tap, which
 * would put back what it just undid.
 */
const DOUBLE_PRESS_MS = 400;

/** The last change that had a toast, and that toast. */
let lastShown: { seq: number; id: string } | null = null;

export function UndoToasts() {
  const notice = useWorkspace((s) => s.notice);
  // Held for one notice: a toast that closes with focus on it fires no blur.
  const [heldFor, setHeldFor] = useState<typeof notice>(null);
  const held = heldFor !== null && heldFor === notice;
  const pressedAt = useRef(Number.NEGATIVE_INFINITY);
  // The toast whose button was just pressed: its answer goes in its place, so
  // focus stays on the button, though a newer note is in front.
  const pressedIn = useRef<string | null>(null);
  // Leaving the scheduler (View four-year plan, a product link) takes its toast along:
  // Undo on another page would change plans nobody's saving.
  useEffect(() => () => dismissToast(TOAST_ID), []);
  useEffect(() => {
    // A change without a toast of its own takes the last one's down: Undo
    // undoes the newest change, not the one that toast names. So does one the
    // account replaced, which there's no undoing any more.
    if (!notice?.toast) return dismissToast(TOAST_ID);
    // It had its toast. Focus coming or going holds that one where it is; once
    // it has left, neither that nor coming back to the scheduler says it again.
    const shown = lastShown?.seq === notice.seq ? lastShown.id : null;
    if (shown !== null && !isUp(shown)) return;
    const pressed = pressedIn.current;
    pressedIn.current = null;
    const id =
      shown ??
      (pressed !== null && isUp(pressed) ? pressed : slotFor(TOAST_ID));
    lastShown = { seq: notice.seq, id };
    const press = (run: () => void) => () => {
      const now = performance.now();
      if (now - pressedAt.current < DOUBLE_PRESS_MS) return;
      pressedAt.current = now;
      pressedIn.current = id;
      run();
    };
    const hold = {
      onFocus: () => setHeldFor(notice),
      onBlur: () => setHeldFor(null),
    };
    // Undone or redone in a term that isn't on screen: the week shows nothing
    // of it, so the toast says where.
    const here = readActiveTermId();
    const elsewhere =
      here && notice.terms?.length && !notice.terms.includes(here)
        ? ` in ${notice.terms.map(termLabel).join(" and ")}`
        : "";
    const duration = held ? Number.POSITIVE_INFINITY : UNDO_MS;
    if (notice.kind === "undo") {
      toast(`Undone${elsewhere}`, {
        id,
        duration,
        description: notice.label,
        action: (
          <ToastAction
            label="Redo"
            shortcut={modKey("Z", { shift: true })}
            icon={<Redo2 size={13} aria-hidden="true" />}
            onClick={press(() => {
              redo();
            })}
            {...hold}
          />
        ),
      });
    } else {
      toast(elsewhere ? `Redone${elsewhere}` : notice.label, {
        id,
        duration,
        description: elsewhere ? notice.label : notice.description,
        action: (
          <ToastAction
            label="Undo"
            shortcut={modKey("Z")}
            icon={<Undo2 size={13} aria-hidden="true" />}
            onClick={press(() => {
              undo("toast");
            })}
            {...hold}
          />
        ),
      });
    }
  }, [notice, held]);
  return null;
}
