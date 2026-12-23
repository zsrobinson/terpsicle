// Where Chat keeps what names a person's courses in this browser's
// localStorage. Apart from Chat itself, so signing out can clear them
// (~/features/sync/sign-out) without loading it.

/** The course rooms followed from this browser, per term. */
export const CHAT_FOLLOWS_KEY = "terpsicle:chat-follows";

/** The room last open on this device, which `/chat` opens again. */
export const CHAT_LAST_ROOM_KEY = "terpsicle:chat-last-room";
