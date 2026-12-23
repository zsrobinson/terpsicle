import { useIsMutating } from "@tanstack/react-query";
import { saveState } from "~/core/sync/save-state";
import { SaveDot } from "~/features/sync/save-dot";
import { useOnline } from "./use-todo";

/**
 * Todo's save dot, the same as Schedule's and Four-year's (§6.1): your
 * checks, hides and tasks go to your account as you make them, so it pulses
 * while one is on its way, and offline it's the hollow ring. Those wait
 * in the page (the query's own paused mutations), so it says to keep it open.
 */
export function TodoSaveDot({ phone }: { phone: boolean }) {
  const online = useOnline();
  const pending = useIsMutating();
  const state = saveState({
    account: "signed-in",
    sync: pending > 0 ? "saving" : "saved",
    online,
    savedAt: null,
    now: 0,
    heldInPage: true,
  });
  return <SaveDot state={state} quietWhenSaved={phone} />;
}
