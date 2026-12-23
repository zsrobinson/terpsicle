import { createFileRoute } from "@tanstack/react-router";
import { ChatRoomSearchSchema, CourseCodeSchema } from "~/core/schema";
import { chatTabTitle } from "~/core/seo/tab-title";

// A room: `/chat/CMSC351/everyone`, `/chat/CMSC351/0101`,
// `/chat/CMSC351/pedram-sadeghian` (~/core/chat/room-paths), with a
// message to show in `?message=`. The layout (chat.tsx) draws it beside
// the list.
export const Route = createFileRoute("/_app/chat/$course/$room")({
  validateSearch: ChatRoomSearchSchema,
  // "CMSC351 chat"; a path that isn't a course keeps the layout's "Chat".
  // The page adds the unread count (chat-page.tsx).
  head: ({ params }) => {
    const course = CourseCodeSchema.safeParse(params.course);
    return course.success
      ? { meta: [{ title: chatTabTitle(course.data) }] }
      : {};
  },
  component: () => null,
});
