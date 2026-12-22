import { SCHEDULE_PATH } from "~/core/routing";

/**
 * Whether the router puts scrolled things back where they were on arriving
 * at an entry, for its `scrollRestoration`. Yes, except between the
 * scheduler's own views: its week and its panels stay on screen and keep
 * their own place, and the week decides for itself what Back does to it
 * (~/features/calendar/calendar, `useScrollToGhosts`): the router would
 * put it back over a scroll someone made since.
 */
export function restoresScroll(): (opts: {
  location: { pathname: string };
}) => boolean {
  let wasSchedule = false;
  return ({ location: { pathname } }) => {
    const isSchedule =
      pathname === SCHEDULE_PATH || pathname.startsWith(`${SCHEDULE_PATH}/`);
    const within = wasSchedule && isSchedule;
    wasSchedule = isSchedule;
    return !within;
  };
}
