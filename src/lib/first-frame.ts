/**
 * The scheduler's loading frame's last element (~/features/site/
 * route-states), which its route's head waits for before the first paint
 * (src/routes/_app/schedule.tsx). Its own module: the route's head is in every
 * page's bundle, and the loading states load on first navigation.
 */
export const SCHEDULE_FIRST_FRAME_END = "schedule-first-frame";
