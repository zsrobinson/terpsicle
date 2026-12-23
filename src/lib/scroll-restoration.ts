import { SCHEDULE_PATH } from "~/core/routing";

/**
 * Whether the router puts scrolled things back where they were on arriving at
 * an entry, for its `scrollRestoration`. Yes, except:
 *
 * - The page the browser opened on, where the server drew it (`opened`): the
 *   router's script in the page has placed it already (its top, a reload's
 *   place, a `#` link's part), and placing it again once the code is in undid
 *   any scroll made meanwhile.
 * - Between the scheduler's own views: its week and its panels stay on
 *   screen, and the week decides for itself what Back does to it
 *   (~/features/calendar/calendar, `ScrollToGhosts`).
 */
export function restoresScroll(
  opened: (pathname: string) => boolean = () => false,
): (opts: { location: { pathname: string } }) => boolean {
  let first = true;
  let wasSchedule = false;
  return ({ location: { pathname } }) => {
    const placed = first && opened(pathname);
    first = false;
    const isSchedule =
      pathname === SCHEDULE_PATH || pathname.startsWith(`${SCHEDULE_PATH}/`);
    const within = wasSchedule && isSchedule;
    wasSchedule = isSchedule;
    // The router notes what's scrolled as it scrolls, for Back, and has just
    // forgotten what was before now: it hears of it again.
    if (placed && window.scrollY > 0)
      document.dispatchEvent(new Event("scroll"));
    return !placed && !within;
  };
}
