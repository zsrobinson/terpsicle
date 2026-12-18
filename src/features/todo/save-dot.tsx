import { useIsMutating } from "@tanstack/react-query";
import { saveState } from "~/core/sync/save-state";
import { SaveDot } from "~/features/sync/save-dot";
import { useOnline } from "./use-todo";

/**
 * Todo's save dot, the same as Schedule's and Four-year's (§6.1): your
 * checks, hides and tasks go to your account as you make them, so it pulses
 * while one is on its way, and offline it's the hollow ring (they're kept
 * and sent when you're back: the query's own paused mutations).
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
  });
  return <SaveDot state={state} quietWhenSaved={phone} />;
}

/**
 * The save dot's place while the account answers, where this browser was
 * last signed in (the head script's mark, ~/lib/boot-hints): the bar's end
 * doesn't move left when the dot arrives with the account. The dot's own 28px
 * (~/features/sync/save-dot).
 */
export function TodoSaveDotPlaceholder() {
  return (
    <span
      aria-hidden="true"
      data-testid="todo-save-placeholder"
      className="hidden size-7 shrink-0 [:root[data-boot-account=in]_&]:block"
    />
  );
}
