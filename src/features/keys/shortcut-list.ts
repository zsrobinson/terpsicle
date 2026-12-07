import type { KeyChord, Shortcut, ShortcutArea } from "~/core/keys";
import { PLAN_VIEWS } from "~/features/four-year/views";
import { TABS } from "~/features/schedule/tabs";

// Every keyboard shortcut, in one list (docs/decisions.md, "Hold ⌘ to see
// the keys"): the list `?` opens reads it. The scheduler's tabs and Plan's
// views come from their own lists, so a new tab shows up here too. A
// control's own key, the one its tooltip and its key badge show, stays on
// its `WithTooltip` (`shortcut`), where the control is.

const UNDO: readonly KeyChord[] = [{ key: "Z", mod: true }];
const SEARCH_KEY: readonly KeyChord[] = [{ key: "K", mod: true }];

/**
 * ⌘K, in each product that binds it to its own search (~/lib/shortcuts,
 * `useSearchKey`; docs/PRODUCT-MODEL.md §2.4). Todo and the pages outside
 * the products have none.
 */
export const SEARCH_THIS_PRODUCT = "Search this product";
const searchThisProduct = (area: ShortcutArea): Shortcut => ({
  id: `${area}-search-key`,
  label: SEARCH_THIS_PRODUCT,
  area,
  keys: SEARCH_KEY,
});
const REDO: readonly KeyChord[] = [{ key: "Z", mod: true, shift: true }];

export const SHORTCUTS: readonly Shortcut[] = [
  {
    id: "keys",
    label: "Show the keys on the page",
    area: "everywhere",
    keys: [{ mod: true }],
    hold: true,
  },
  {
    id: "shortcuts",
    label: "Show every shortcut",
    area: "everywhere",
    keys: [{ key: "?" }],
  },
  {
    id: "back",
    label: "Go back or close",
    area: "everywhere",
    keys: [{ key: "Esc" }],
  },

  {
    id: "schedule-search",
    label: "Search for a course",
    area: "schedule",
    keys: [{ key: "/" }],
  },
  searchThisProduct("schedule"),
  ...TABS.map(
    (tab): Shortcut => ({
      id: `schedule-tab-${tab.id}`,
      label: `Open ${tab.label}`,
      area: "schedule",
      keys: [{ key: tab.shortcut }],
    }),
  ),
  { id: "schedule-undo", label: "Undo", area: "schedule", keys: UNDO },
  {
    id: "schedule-redo",
    label: "Redo",
    area: "schedule",
    keys: [...REDO, { key: "Y", mod: true }],
  },
  {
    id: "schedule-preview",
    label: "Preview the section before or after",
    area: "schedule",
    keys: [{ key: "↑" }, { key: "↓" }],
  },
  {
    id: "schedule-switch",
    label: "Switch to the section you're previewing",
    area: "schedule",
    keys: [{ key: "↵" }],
  },

  searchThisProduct("reviews"),

  searchThisProduct("chat"),
  { id: "chat-send", label: "Send", area: "chat", keys: [{ key: "↵" }] },
  {
    id: "chat-new-line",
    label: "Start a new line",
    area: "chat",
    keys: [{ key: "↵", shift: true }],
  },

  {
    id: "plan-search",
    label: "Search for a course",
    area: "plan",
    keys: [{ key: "/" }],
  },
  searchThisProduct("plan"),
  ...PLAN_VIEWS.map(
    (view): Shortcut => ({
      id: `plan-view-${view.tab}`,
      label: `Open ${view.label}`,
      area: "plan",
      keys: [{ key: view.shortcut }],
    }),
  ),
  { id: "plan-undo", label: "Undo", area: "plan", keys: UNDO },
  { id: "plan-redo", label: "Redo", area: "plan", keys: REDO },

  {
    id: "todo-add",
    label: "Type a task, with its date",
    area: "todo",
    keys: [{ key: "Q" }],
  },
  { id: "todo-back", label: "Back a week", area: "todo", keys: [{ key: "P" }] },
  {
    id: "todo-today",
    label: "Back to this week",
    area: "todo",
    keys: [{ key: "T" }],
  },
  {
    id: "todo-ahead",
    label: "Ahead a week",
    area: "todo",
    keys: [{ key: "N" }],
  },
  {
    id: "todo-undo",
    label: "Undo checking a task off",
    area: "todo",
    keys: UNDO,
  },
];
