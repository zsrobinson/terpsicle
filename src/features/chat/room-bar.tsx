import type { ComponentProps } from "react";
import { type BackTo, PageHeader } from "~/ui/page-header";
import { Skeleton } from "~/ui/skeleton";

// A room's header (V2.md §8.6), apart from the room so the page can draw it
// before Chat's code arrives (~/features/site/route-states).

/** On a phone, the way from a room to the list. */
export const BACK_TO_LIST: BackTo = { label: "Your classes", to: "/chat" };

/**
 * A room's header. On a phone (`back`) it's the page's only bar, under the
 * status bar's space: wherever one is on screen the frame's bar isn't
 * (`data-room-bar`, ~/features/site/app-frame), nor the tab bar, whose edge the composer
 * takes (`data-hides-tab-bar`, styles.css). A desktop has it over the
 * room's pane.
 */
export function RoomBar(
  props: Omit<ComponentProps<typeof PageHeader>, "size">,
) {
  const header = <PageHeader size="panel" {...props} />;
  if (!props.back) return header;
  return (
    <div
      data-room-bar=""
      data-hides-tab-bar=""
      className="shrink-0 pt-(--safe-top)"
    >
      {header}
    </div>
  );
}

/** The title of a room that isn't known yet. */
export const ROOM_OPENING = (
  <>
    <span className="sr-only">Opening the room</span>
    <Skeleton className="my-0.5 h-4 w-40" />
  </>
);
