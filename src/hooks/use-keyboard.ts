import { useSyncExternalStore } from "react";
import { hidesTabBar, keyboardState, subscribeKeyboard } from "~/lib/keyboard";

/** The on-screen keyboard is up (~/lib/keyboard). */
export function useKeyboardUp(): boolean {
  return useSyncExternalStore(
    subscribeKeyboard,
    () => keyboardState().up,
    () => false,
  );
}

/** The tab bar steps aside: a keyboard is up, or a tapped field's is coming. */
export function useKeyboardHidesTabBar(): boolean {
  return useSyncExternalStore(
    subscribeKeyboard,
    () => hidesTabBar(keyboardState()),
    () => false,
  );
}
