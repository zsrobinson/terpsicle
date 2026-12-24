import {
  createFileRoute,
  Outlet,
  useNavigate,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import { useCallback, useEffect, useMemo } from "react";
import { type ChatLocation, chatPath } from "~/core/chat/room-paths";
import { ChatRoomSearchSchema, CourseCodeSchema } from "~/core/schema";
import { chatTabTitle } from "~/core/seo/tab-title";
import { ChatPage } from "~/features/chat/chat-page";
import { type ChatGo, targetLocation } from "~/features/chat/nav";
import { useStillHere } from "~/hooks/use-still-here";
import { initAnalytics } from "~/lib/analytics";
import { FIRST_FRAME_LINK } from "~/lib/first-frame";

// Terpsicle Chat (V2.md §8.6). The list is `/chat` (chat.index.tsx) and a
// room is `/chat/<COURSE>/<room>` (chat.$course.$room.tsx), with a message
// to show in `?message=` (~/core/chat/room-paths; an older link's `?thread=`
// shows its first message). This layout holds the one page
// both show, so opening a room keeps the list, its scroll and its socket.
// Everything talks to the Worker from the browser (the socket, chat/*,
// sync/pull), so it renders only there; signed out, the Worker draws its
// front door (~/features/site/first-visit).
export const Route = createFileRoute("/_app/chat")({
  ssr: false,
  staticData: { pending: "chat" },
  head: () => ({
    meta: [{ title: chatTabTitle(null) }],
    links: [FIRST_FRAME_LINK],
  }),
  component: ChatRoute,
});

function ChatRoute() {
  const params = useParams({ strict: false });
  const search = useSearch({ strict: false });
  const navigate = useNavigate();
  useEffect(() => {
    void initAnalytics();
  }, []);
  const course = CourseCodeSchema.safeParse(params.course);
  const room = params.room;
  const query = ChatRoomSearchSchema.parse(search);
  const message = query.message ?? query.thread;
  const view = useMemo<ChatLocation>(
    () =>
      course.success
        ? {
            course: course.data,
            ...(room ? { room } : {}),
            ...(message ? { message } : {}),
            ...(query.join ? { join: query.join } : {}),
            ...(query.term ? { term: query.term } : {}),
          }
        : query.term
          ? { term: query.term }
          : {},
    [course.success, course.data, room, message, query.join, query.term],
  );
  const stillHere = useStillHere();
  const go: ChatGo = useCallback(
    (next, options) => {
      const replace = options?.replace ?? false;
      if (replace && !stillHere()) return;
      void navigate({ href: chatPath(targetLocation(next)), replace });
    },
    [navigate, stillHere],
  );
  return (
    <>
      <ChatPage view={view} go={go} />
      <Outlet />
    </>
  );
}
