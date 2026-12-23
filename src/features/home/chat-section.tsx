import type { UseQueryResult } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { termLabel } from "~/core/catalog/terms";
import { roomSlug } from "~/core/chat/room-paths";
import { unreadWords } from "~/core/chat/talk-words";
import { unreadByCourse } from "~/core/home";
import type {
  ChatUnreadRoom,
  CourseCode,
  CourseColor,
  TermId,
} from "~/core/schema";
import type { HomeSnapshot } from "~/core/schema/home-snapshot";
import { campusTimeWords } from "~/core/words/relative";
import { useOnline } from "~/hooks/use-online";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import {
  CourseDot,
  HOME_LINE,
  HOME_ROW_TARGET,
  HomeError,
  HomeList,
  HomeSection,
  HomeSkeleton,
  homeLinkClicked,
} from "./section";
import { reservedRows, useRememberRows } from "./snapshot";

// "Unread chat" (docs/PRODUCT-MODEL.md §3, "/home"): your rooms with unread
// messages, a course to a row, from `chat/unread` (one D1 query that wakes
// no room). Muted rooms don't count. Each row opens the course's room with
// the newest message. The page asks (`chatUnreadQuery`, the same copy
// Chat's list reads and its sockets keep current). Offline, the counts are
// the last ones fetched, and the header says when that was. With nothing
// unread the part isn't there.

/** At most this many courses. */
const SHOWN = 4;

export function ChatSection({
  termId,
  rooms,
  colors,
  now,
  snapshot,
}: {
  termId: TermId;
  rooms: UseQueryResult<ChatUnreadRoom[]>;
  colors: Readonly<Record<CourseCode, CourseColor>>;
  now: number;
  snapshot: HomeSnapshot;
}) {
  const online = useOnline();
  const courses = useMemo(
    () => (rooms.data ? unreadByCourse(rooms.data).slice(0, SHOWN) : []),
    [rooms.data],
  );
  const ready = rooms.isSuccess;
  // Nothing unread: the next visit leaves the part out from its first paint.
  useRememberRows("chat", ready ? courses.length : null);
  const asOf =
    !online && rooms.dataUpdatedAt > 0
      ? `as of ${campusTimeWords(rooms.dataUpdatedAt, now)}`
      : undefined;

  // Nothing unread is nothing to show: the part isn't there (review round 2).
  if (ready && courses.length === 0) return null;
  return (
    <HomeSection
      product="chat"
      title="Unread chat"
      meta={asOf}
      to="/chat"
      search={{ term: termId }}
      tooltip={`Your rooms for ${termLabel(termId)}`}
    >
      {rooms.isError && !rooms.data ? (
        <HomeError
          rows={reservedRows(snapshot, "chat")}
          message="Couldn't check your rooms."
          onRetry={() => void rooms.refetch()}
        />
      ) : !rooms.data ? (
        <HomeSkeleton
          rows={reservedRows(snapshot, "chat")}
          line
          label="Loading your rooms"
        />
      ) : (
        // One line each, so nothing divides them.
        <HomeList label="Unread chat" divided={false}>
          {courses.map((c) => (
            <ListRow
              key={c.courseCode}
              as="li"
              className={`${HOME_LINE} relative`}
              {...HOME_ROW_TARGET}
              trail={
                <span className="tnum font-medium text-fg">
                  {unreadWords(c.unread)}
                </span>
              }
            >
              <WithTooltip label={`Open ${c.courseCode} chat`}>
                <Link
                  to="/chat/$course/$room"
                  params={{ course: c.courseCode, room: roomSlug(c.room) }}
                  onClick={() => homeLinkClicked("chat")}
                  className={`${ROW_COVER} flex items-center gap-2`}
                >
                  <CourseDot color={colors[c.courseCode] ?? null} />
                  <span className="ident font-semibold text-fg">
                    {c.courseCode}
                  </span>
                </Link>
              </WithTooltip>
            </ListRow>
          ))}
        </HomeList>
      )}
    </HomeSection>
  );
}
