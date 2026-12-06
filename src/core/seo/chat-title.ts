// Chat's browser tab title. Here, not in ~/core/chat, and with no imports:
// the room route's head() uses it, route files are in the tree every page
// carries, and Chat's code loads only on demand (scripts/check-bundle.ts).

/**
 * "CMSC351 chat · Terpsicle" in a course's room, "Chat · Terpsicle" on the
 * list, with the unread count first when there is one: "(3) Chat · …".
 */
export function chatTabTitle(course: string | null, unread = 0): string {
  const title = `${course ? `${course} chat` : "Chat"} · Terpsicle`;
  return unread > 0 ? `(${unread}) ${title}` : title;
}
