import { create } from "zustand";
import type { TodoItem } from "~/core/schema";
import { modKey } from "~/lib/shortcuts";
import { dismissToast, toastIsUp, type UndoToast, undoToast } from "~/ui/toast";

// Undo for what you change in Todo, from /todo or Home. Every change that
// offers Undo is a step here, so ⌘Z and the button on screen run the same
// one, once, whichever comes first.
//
// Where a check's Undo shows (owner's pick 10C, 2026-12-07): a to-do checked
// off (or back on) keeps its row, struck through or not, with Undo at the
// row's end, in place of a toast. Its Undo stays until the next check, and the
// row until you leave the page or the week. A check made where no row of it is on screen gets a
// toast, as a delete, a move and hiding a course do.

/** A change ⌘Z can take back. */
interface Step {
  undo: () => void;
  /** The change didn't go through: there's nothing to take back. */
  withdraw: () => void;
  /** Its toast is still up. */
  toast: boolean;
  /** Which of its toasts is the latest, as its words change. */
  showing?: symbol;
}

/**
 * By toast id, the latest change last. One per id, as toasts are. A step
 * outlives its toast, until you leave the page.
 */
const steps = new Map<string, Step>();

/** Pages that take ⌘Z for these, now on screen. */
let pages = 0;

export interface JustChecked {
  uid: string;
  /** Marked done (true) or not done (false). */
  done: boolean;
  undo: () => void;
}

interface JustCheckedState {
  current: JustChecked | null;
  /**
   * Checked off since the page (or its week) opened. A list that drops or
   * moves what's done keeps these where they are: a row that left on the next
   * check moved the others up under the finger, and it checked the wrong one.
   */
  held: ReadonlySet<string>;
}

const NONE_HELD: ReadonlySet<string> = new Set();

/** The check whose row says so, with Undo, and the rows that hold still. */
export const useJustChecked = create<JustCheckedState>()(() => ({
  current: null,
  held: NONE_HELD,
}));

/** Lets what was checked off go to its place: on leaving a page or a week. */
export function settleChecked(): void {
  if (useJustChecked.getState().held.size > 0)
    useJustChecked.setState({ held: NONE_HELD });
}

/** Rows of each item on screen now, so a check knows it has a place. */
const rowsOnScreen = new Map<string, number>();

/** A to-do row mounted (returns its cleanup). */
export function trackRow(uid: string): () => void {
  rowsOnScreen.set(uid, (rowsOnScreen.get(uid) ?? 0) + 1);
  return () => {
    const n = (rowsOnScreen.get(uid) ?? 1) - 1;
    if (n > 0) rowsOnScreen.set(uid, n);
    else rowsOnScreen.delete(uid);
  };
}

function clearRow(): void {
  if (useJustChecked.getState().current)
    useJustChecked.setState({ current: null });
}

/** Makes `undo` the latest step, run at most once, by ⌘Z or by its button. */
function addStep(id: string, undo: () => void, toast: boolean): Step {
  let live = true;
  const step: Step = {
    toast,
    undo: () => {
      if (!live) return;
      step.withdraw();
      dismissToast(id);
      undo();
    },
    withdraw: () => {
      live = false;
      if (steps.get(id) === step) steps.delete(id);
      if (useJustChecked.getState().current?.undo === step.undo) clearRow();
    },
  };
  steps.delete(id);
  steps.set(id, step);
  return step;
}

type Offer = Omit<UndoToast, "shortcut" | "onDone"> & { tooltip: string };

/** The step's toast, with Undo, or its new words in place. */
function showStep(step: Step, toast: Omit<Offer, "onUndo">): void {
  const { id } = toast;
  // New words settle the toast they replace, which isn't the step's end.
  const showing = Symbol(id);
  step.showing = showing;
  undoToast({
    ...toast,
    shortcut: modKey("Z"),
    onUndo: step.undo,
    onDone: () => {
      if (step.showing !== showing) return;
      step.toast = false;
      // It outlasted its page: nothing takes ⌘Z for it any more.
      if (pages === 0 && steps.get(id) === step) steps.delete(id);
    },
  });
}

/**
 * Says what changed in a toast with Undo, which ⌘Z runs too. Returns what to
 * call if the change doesn't go through.
 */
export function offerUndo(toast: Offer): () => void {
  const step = addStep(toast.id, toast.onUndo, true);
  showStep(step, toast);
  return step.withdraw;
}

interface Deleted {
  title: string;
  undo: () => void;
}

/** What the last delete's Undo puts back. */
let deleted: { step: Step; tasks: Deleted[] } | null = null;

function showDeleted(
  id: string,
  { step, tasks }: { step: Step; tasks: readonly Deleted[] },
): void {
  const [only, ...more] = tasks;
  if (!only) return;
  showStep(step, {
    id,
    message:
      more.length === 0
        ? `Deleted ${only.title}`
        : `Deleted ${tasks.length} tasks`,
    tooltip: `Put ${more.length === 0 ? "it" : "them"} back on the list`,
  });
}

/**
 * Undo for a deleted task. One deleted while the last one's toast is up joins
 * it: "Deleted 2 tasks", and one Undo puts both back. Returns what to call if
 * the delete doesn't go through: the toast goes, or is about the others.
 */
export function offerDeleteUndo(
  id: string,
  title: string,
  undo: () => void,
): () => void {
  const task: Deleted = { title, undo };
  const last = deleted;
  const joins =
    last !== null && steps.get(id) === last.step && toastIsUp(id)
      ? last.tasks
      : [];
  const tasks = [...joins, task];
  const step = addStep(
    id,
    () => {
      for (const each of tasks) each.undo();
    },
    true,
  );
  deleted = { step, tasks };
  showDeleted(id, deleted);
  return () => {
    const now = deleted;
    const at = now?.tasks.indexOf(task) ?? -1;
    if (!now || at === -1 || steps.get(id) !== now.step) return;
    // Its step keeps its place among the changes ⌘Z takes back.
    now.tasks.splice(at, 1);
    const up = toastIsUp(id);
    if (now.tasks.length > 0) {
      if (up) showDeleted(id, now);
      return;
    }
    now.step.withdraw();
    dismissToast(id);
  };
}

/**
 * Undo for a check (or uncheck): at the end of the item's row where it has
 * one on screen, else a toast. `id` is the page's one toast for checks.
 * Returns what `offerUndo` does.
 */
export function offerCheckUndo(
  id: string,
  item: Pick<TodoItem, "uid" | "title">,
  done: boolean,
  undo: () => void,
): () => void {
  if (done)
    useJustChecked.setState(({ held }) => ({
      held: new Set(held).add(item.uid),
    }));
  if (rowsOnScreen.has(item.uid)) {
    dismissToast(id);
    const step = addStep(id, undo, false);
    useJustChecked.setState({
      current: { uid: item.uid, done, undo: step.undo },
    });
    return step.withdraw;
  }
  clearRow();
  return offerUndo({
    id,
    message: `Marked ${item.title} ${done ? "done" : "not done"}`,
    tooltip: done ? "Put it back on the list" : "Mark it done again",
    onUndo: undo,
  });
}

/** Takes back the latest change, as ⌘Z does. False with none. */
export function undoLatest(): boolean {
  const step = [...steps.values()].at(-1);
  if (!step) return false;
  step.undo();
  return true;
}

/**
 * A page that takes ⌘Z is on screen (returns its cleanup). Leaving moves on:
 * a row's Undo goes, and every step but one whose toast is still up.
 */
export function openUndoPage(): () => void {
  pages += 1;
  return () => {
    pages -= 1;
    clearRow();
    settleChecked();
    for (const [id, step] of steps) if (!step.toast) steps.delete(id);
  };
}
