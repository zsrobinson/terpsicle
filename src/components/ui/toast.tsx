import { cn } from "cn";
import { Undo2 } from "lucide-react";
import {
  type FocusEvent,
  isValidElement,
  type ReactNode,
  useLayoutEffect,
  useRef,
} from "react";
import { toast, useSonner } from "sonner";
import { buttonVariants } from "~/ui/button";
import { HapticTap } from "~/ui/haptic";
import { RELOAD_TOOLTIP, type ReloadTarget, reloadPage } from "~/ui/reload";
import { WithTooltip } from "~/ui/tooltip";
import { holdWaitingWrite } from "~/ui/waiting-writes";

// The one way every product says what just happened (docs/COHESION.md): a
// change with Undo, or a quiet note. Never red: a failure is information,
// not an alarm (DESIGN.md §5).

/**
 * How long an Undo stays on screen, everywhere: long enough to read and
 * reach it (WCAG 2.2.1). Hovering holds a toast (sonner does that).
 */
export const UNDO_MS = 10_000;

/** How long a note stays on screen: long enough to read (WCAG 2.2.1). */
export const NOTE_MS = 8_000;

/**
 * What each live undo toast still owes when it leaves without Undo, by id.
 * A toast that replaces another with the same id settles the old one first,
 * so a replaced delete is still sent.
 */
const pendingDone = new Map<string, () => void>();

function settlePrevious(id: string): void {
  const previous = pendingDone.get(id);
  pendingDone.delete(id);
  previous?.();
}

/**
 * The sonner id on screen for each of our ids. A toast that's still up, and in
 * front, is replaced in place. One that has left gets a fresh id: sonner's
 * Toaster merges an update into a toast that's still animating out, and it
 * leaves with it. So does one behind a newer toast, which is taken down: an
 * update would stay behind, its Undo out of sight.
 */
const onScreen = new Map<string, string>();
let shown = 0;

export function slotFor(id: string): string {
  const current = onScreen.get(id);
  // The newest is last.
  if (current !== undefined && toast.getToasts().at(-1)?.id === current)
    return current;
  const fresh = `${id}#${++shown}`;
  onScreen.set(id, fresh);
  if (current !== undefined && isUp(current)) toast.dismiss(current);
  return fresh;
}

/**
 * Sonner's own word on whether a toast is still up: one can also leave without
 * our callbacks (a dismiss-all, the Toaster going away).
 */
export function isUp(sonnerId: string): boolean {
  return toast.getToasts().some((t) => t.id === sonnerId);
}

/** Whether the toast of this id of ours is still up. */
export function toastIsUp(id: string): boolean {
  const current = onScreen.get(id);
  return current !== undefined && isUp(current);
}

/**
 * Takes down the toast shown under our `id` (an undo toast or a note), as
 * `toast.dismiss` would: callers name toasts by our ids, not sonner's.
 */
export function dismissToast(id: string): void {
  const sonnerId = onScreen.get(id);
  if (sonnerId === undefined) return;
  // Vacated now, so a toast shown straight after is a new one.
  onScreen.delete(id);
  toast.dismiss(sonnerId);
}

/** This toast has left (closed, dismissed or undone): the next is new. */
function vacate(id: string, sonnerId: string): void {
  if (onScreen.get(id) === sonnerId) onScreen.delete(id);
}

/**
 * Where a toast's button took focus from, given back when the button goes
 * with focus still on it: pressed, or its toast's time ran out. Sonner gives
 * it back on every blur instead, so Tab from Undo went back where it came
 * from and never got past the toast: it isn't told about this focus.
 */
function useCameFrom(button: { current: HTMLButtonElement | null }) {
  const from = useRef<EventTarget | null>(null);
  // Before the button leaves the page, while it still has focus.
  useLayoutEffect(() => {
    const el = button.current;
    return () => {
      if (el && document.activeElement === el && from.current)
        (from.current as HTMLElement).focus({ preventScroll: true });
    };
  }, [button]);
  return (event: FocusEvent) => {
    event.stopPropagation();
    from.current = event.relatedTarget;
  };
}

/**
 * A toast's button, with its tooltip and shortcut. A finger pressing it ticks
 * on iPhone (./haptic): the reversal gets the tick, never the destructive
 * change before it.
 */
export function ToastAction({
  label,
  tooltip = label,
  shortcut,
  icon = <Undo2 size={13} aria-hidden="true" />,
  onClick,
  onFocus,
  onBlur,
}: {
  label: string;
  /** What the tooltip says, when the label alone isn't enough ("Put it back"). */
  tooltip?: string;
  shortcut?: string;
  icon?: ReactNode;
  onClick: () => void;
  onFocus?: () => void;
  onBlur?: () => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const cameFrom = useCameFrom(button);
  return (
    <WithTooltip label={tooltip} shortcut={shortcut}>
      <button
        ref={button}
        type="button"
        // What a resting drawer hides (styles.css): named, since a rule on
        // a toast's every `button` restyled all of the page's on each move.
        data-toast-action=""
        onClick={onClick}
        onFocus={(event) => {
          cameFrom(event);
          onFocus?.();
        }}
        onBlur={onBlur}
        // On a phone it's 36px to see and 44px to hit, as every small button
        // is, so a toast is no taller than the resting drawer it sits on.
        className={cn(
          buttonVariants({ variant: "outline", size: "sm" }),
          "relative ml-auto",
        )}
      >
        {icon}
        {label}
        <HapticTap />
      </button>
    </WithTooltip>
  );
}

/** Whether a toast is up: what else would speak over the page waits. */
export function useToastUp(): boolean {
  // For the render as one comes or goes. Its own list starts empty, and
  // misses a toast that was up before this mounted: sonner's store has it.
  useSonner();
  return toast.getToasts().length > 0;
}

/** What the front toast says, for a place that says it instead. */
export type ToastWords = {
  id: string | number;
  message: string;
  description: string | null;
  /** Its button: Undo, Try again. */
  action: ReactNode;
};

/**
 * The front toast, for a resting phone drawer, whose one row says it in place
 * of its own words (~/components/workbench/drawer): sonner still times it and
 * reads it out, unseen. Null when none is up.
 */
export function useFrontToast(): ToastWords | null {
  useSonner();
  // The newest is last. One that's leaving isn't in the list.
  const front = toast.getToasts().at(-1);
  if (!front || !("title" in front) || typeof front.title !== "string")
    return null;
  const { id, title, description, action } = front;
  return {
    id,
    message: title,
    description: typeof description === "string" ? description : null,
    // Every toast's button is a `ToastAction`, never sonner's own shape.
    action: isValidElement(action) ? action : null,
  };
}

export type UndoToast = {
  /** One toast per id: a new change replaces the last one's toast. */
  id: string;
  /** What happened, in the past tense: "Review deleted". */
  message: string;
  description?: string;
  onUndo: () => void;
  /** The tooltip on Undo when "Undo" alone is vague: "Put it back". */
  tooltip?: string;
  shortcut?: string;
  /**
   * Called when the toast leaves without Undo: its time ran out, it was
   * dismissed, or you're signing out, which waits for what this returns.
   */
  onDone?: () => unknown;
};

/**
 * Says what just changed, with Undo for {@link UNDO_MS}. Focus on Undo holds
 * the toast open, so a keyboard user never loses it mid-reach.
 */
export function undoToast({
  id,
  message,
  description,
  onUndo,
  tooltip,
  shortcut,
  onDone,
}: UndoToast): void {
  settlePrevious(id);
  const sonnerId = slotFor(id);
  // Settled once: Undo pressed, or the toast left without it.
  let settled = false;
  const settle = () => {
    settled = true;
    release();
    if (pendingDone.get(id) === done) pendingDone.delete(id);
  };
  const done = () => {
    if (settled) return;
    settle();
    return onDone?.();
  };
  // Signing out ends Undo's time, and what waited on it goes first.
  const release = onDone
    ? holdWaitingWrite(() => {
        vacate(id, sonnerId);
        toast.dismiss(sonnerId);
        return done();
      })
    : () => {};
  pendingDone.set(id, done);
  const show = (duration: number) =>
    toast(message, {
      id: sonnerId,
      description,
      duration,
      action: (
        <ToastAction
          label="Undo"
          tooltip={tooltip}
          shortcut={shortcut}
          onClick={() => {
            if (settled) return;
            settle();
            vacate(id, sonnerId);
            onUndo();
            toast.dismiss(sonnerId);
          }}
          // A settled toast is on its way out: never bring it back.
          onFocus={() => settled || show(Number.POSITIVE_INFINITY)}
          onBlur={() => settled || show(UNDO_MS)}
        />
      ),
      // It left: settle it, and the next toast with this id is a new one.
      onAutoClose: () => {
        vacate(id, sonnerId);
        done();
      },
      onDismiss: () => {
        vacate(id, sonnerId);
        done();
      },
    });
  show(UNDO_MS);
}

let notes = 0;

/**
 * A quiet line: something didn't go through, or needs no action. `retry` offers
 * "Try again" where that can help; `reload` offers "Reload" where only a newer
 * version of the page can; `action` offers its own.
 */
export function noteToast(
  message: string,
  options: {
    id?: string;
    description?: string;
    retry?: () => void;
    /** Reload this page, or `{href}` when the address has moved on since. */
    reload?: false | ReloadTarget;
    /** Somewhere to go from here: "Show", where a new task is. */
    action?: { label: string; onClick: () => void };
  } = {},
): void {
  const { description, reload } = options;
  const action = reload
    ? { label: "Reload", onClick: () => reloadPage(reload) }
    : options.retry
      ? { label: "Try again", onClick: options.retry }
      : options.action;
  // A note that takes an undo toast's place settles it, as a new undo would.
  if (options.id) settlePrevious(options.id);
  const slot = options.id;
  const id = slot ? slotFor(slot) : `note-${++notes}`;
  const leave = () => {
    if (slot) vacate(slot, id);
  };
  toast(message, {
    id,
    description,
    duration: action ? UNDO_MS : NOTE_MS,
    action: action ? (
      <ToastAction
        label={action.label}
        tooltip={reload ? RELOAD_TOOLTIP : undefined}
        icon={null}
        onClick={() => {
          leave();
          toast.dismiss(id);
          action.onClick();
        }}
      />
    ) : undefined,
    // Sonner merges an update into a live toast with the same id; a note
    // must not keep the undo toast's callbacks, only its own.
    onAutoClose: leave,
    onDismiss: leave,
  });
}
