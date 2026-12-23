// What Chat keeps in this browser about whoever's signed in. On its own, so
// signing out (~/features/sync/sign-out) can clear it from any page without
// loading Chat.

/** Course rooms followed from this browser, per term (the server keeps them too). */
export const CHAT_FOLLOWS_KEY = "terpsicle:chat-follows";

/** The room you were last in on this device, which `/chat` opens again. */
export const CHAT_LAST_ROOM_KEY = "terpsicle:chat-last-room";
