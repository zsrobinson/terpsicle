import { SCHEDULE_PATH } from "~/core/routing";

/**
 * Whether the router puts scrolled things back where they were on arriving at
 * an entry, for its `scrollRestoration`. Yes, except:
 *
 * - The page the browser opened on, where the server drew it (`opened`) and
 *   it's already scrolled: by whoever's reading it, or to a `#` link's part
 *   or a reload's place. Placing it again once the code is in undid that.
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
    const placed = first && opened(pathname) && window.scrollY > 0;
    first = false;
    const isSchedule =
      pathname === SCHEDULE_PATH || pathname.startsWith(`${SCHEDULE_PATH}/`);
    const within = wasSchedule && isSchedule;
    wasSchedule = isSchedule;
    // The router notes what's scrolled as it scrolls, for Back, and has just
    // forgotten what was before now: it hears of it again.
    if (placed) document.dispatchEvent(new Event("scroll"));
    return !placed && !within;
  };
}

/**
 * Leaving the page notes how far it's scrolled, for Back. The router saves
 * only what it has heard scroll since it last drew a page, so a scroll from
 * before the first one was lost when a link was tapped before then.
 *
 * Call it before making the router, which saves on `pagehide` too: listeners
 * there run in the order they were added, capturing or not.
 */
export function notePlaceOnLeaving(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("pagehide", () => {
    if (window.scrollY > 0) document.dispatchEvent(new Event("scroll"));
  });
}
