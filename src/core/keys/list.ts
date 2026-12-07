// The keyboard shortcuts, as words and in groups: what the list `?` opens
// shows (docs/decisions.md, "Hold ⌘ to see the keys"). The entries
// themselves live with the app (~/features/keys/shortcut-list).

/** A key and its modifiers, as `useShortcut`'s `Chord` names them. */
export interface KeyChord {
  /**
   * The key as it's drawn ("Z", "/", "↵", "Esc"). Left out for the
   * modifier alone (hold ⌘).
   */
  readonly key?: string;
  /** ⌘ on Apple, Ctrl elsewhere. */
  readonly mod?: boolean;
  readonly shift?: boolean;
}

/**
 * How a chord reads: "⇧⌘Z" on a Mac (Apple's order, Shift before ⌘), and
 * "Ctrl+Shift+Z" elsewhere; the modifier alone is "⌘" or "Ctrl".
 */
export function chordWords(chord: KeyChord, apple: boolean): string {
  const key = chord.key ?? "";
  if (apple) return `${chord.shift ? "⇧" : ""}${chord.mod ? "⌘" : ""}${key}`;
  const parts = [
    ...(chord.mod ? ["Ctrl"] : []),
    ...(chord.shift ? ["Shift"] : []),
    ...(key ? [key] : []),
  ];
  return parts.join("+");
}

/** Where a shortcut works: everywhere, then the products in color order. */
export const SHORTCUT_AREAS = [
  "everywhere",
  "schedule",
  "reviews",
  "chat",
  "plan",
  "todo",
] as const;

export type ShortcutArea = (typeof SHORTCUT_AREAS)[number];

export const SHORTCUT_AREA_NAMES: Record<ShortcutArea, string> = {
  everywhere: "Everywhere",
  schedule: "Schedule",
  reviews: "Reviews",
  chat: "Chat",
  plan: "Plan",
  todo: "Todo",
};

export interface Shortcut {
  /** Unique across the list. */
  readonly id: string;
  /** What it does, in a few words ("Undo", "Back a week"). */
  readonly label: string;
  readonly area: ShortcutArea;
  /** Each way to press it ("⇧⌘Z" or "⌘Y"), the first the one tooltips show. */
  readonly keys: readonly KeyChord[];
  /** Held, not pressed (⌘ for the keys). */
  readonly hold?: boolean;
}

export interface ShortcutGroup {
  readonly area: ShortcutArea;
  readonly name: string;
  readonly shortcuts: readonly Shortcut[];
}

/**
 * The list by area, in `SHORTCUT_AREAS` order, each area's shortcuts in the
 * order given; areas with none are left out.
 */
export function groupShortcuts(
  shortcuts: readonly Shortcut[],
): ShortcutGroup[] {
  return SHORTCUT_AREAS.flatMap((area) => {
    const inArea = shortcuts.filter((s) => s.area === area);
    return inArea.length > 0
      ? [{ area, name: SHORTCUT_AREA_NAMES[area], shortcuts: inArea }]
      : [];
  });
}

/** A box, as the page measures one (`DOMRect`'s fields). */
export interface Box {
  readonly top: number;
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
}

/** How far a key badge's middle stays from the window's edges, in px. */
export const BADGE_MARGIN = 10;

/**
 * Where a control's key badge sits: its middle on the control's top-right
 * corner, kept inside the window. Null for a control that's off screen.
 */
export function badgeSpot(
  box: Box,
  viewport: { readonly width: number; readonly height: number },
): { readonly x: number; readonly y: number } | null {
  if (
    box.right <= box.left ||
    box.bottom <= box.top ||
    box.bottom <= 0 ||
    box.right <= 0 ||
    box.top >= viewport.height ||
    box.left >= viewport.width
  )
    return null;
  const clamp = (n: number, max: number) =>
    Math.min(Math.max(n, BADGE_MARGIN), max - BADGE_MARGIN);
  return {
    x: clamp(box.right - 2, viewport.width),
    y: clamp(box.top + 2, viewport.height),
  };
}
