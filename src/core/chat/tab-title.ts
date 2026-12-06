// Chat's browser tab title. On its own, with no imports, because the room
// route's head() uses it and route files stay in the tree every page carries.

/**
 * "CMSC351 chat · Terpsicle" in a course's room, "Chat · Terpsicle" on the
 * list, with the unread count first when there is one: "(3) Chat · …".
 */
export function chatTabTitle(course: string | null, unread = 0): string {
  const title = `${course ? `${course} chat` : "Chat"} · Terpsicle`;
  return unread > 0 ? `(${unread}) ${title}` : title;
}
