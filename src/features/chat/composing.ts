import type { KeyboardEvent } from "react";

/** The keyCode of a key an input method is handling. */
const IME_KEY = 229;

/**
 * Whether a key belongs to an input method (Japanese, Chinese, Korean): its
 * Enter picks a word rather than sends. Safari ends the composition before
 * that Enter's keydown, so there only the keyCode says so.
 */
export function isComposing(e: KeyboardEvent): boolean {
  return e.nativeEvent.isComposing || e.keyCode === IME_KEY;
}
