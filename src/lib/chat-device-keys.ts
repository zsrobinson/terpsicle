// What Chat keeps in this browser about whoever's signed in. On its own, so
// the account store can clear it from any page without loading Chat.

/** Course rooms followed from this browser, per term (the server keeps them too). */
export const CHAT_FOLLOWS_KEY = "terpsicle:chat-follows";

/** The room you were last in on this device, which `/chat` opens again. */
export const CHAT_LAST_ROOM_KEY = "terpsicle:chat-last-room";

/** The emoji you last reacted with, for the picker's "Frequently used". */
export const CHAT_FREQUENT_KEY = "terpsicle:chat-frequent-reactions";

/**
 * Forgets all of it once no one is signed in, however that came about: the
 * next account here may be someone else's, and would list these courses as
 * its own. The server still has the follows.
 */
export function forgetChatDevice(): void {
  try {
    localStorage.removeItem(CHAT_FOLLOWS_KEY);
    localStorage.removeItem(CHAT_LAST_ROOM_KEY);
    localStorage.removeItem(CHAT_FREQUENT_KEY);
  } catch {
    // Storage blocked: Chat kept nothing here.
  }
}
