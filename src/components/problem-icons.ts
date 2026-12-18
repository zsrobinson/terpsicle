import {
  Armchair,
  BellRing,
  Blend,
  CalendarOff,
  CalendarSync,
  CalendarX,
  LockKeyhole,
  type LucideIcon,
  Timer,
  TimerOff,
  UserRound,
} from "lucide-react";
import type { ProblemKind } from "~/core/schema/problems";

/**
 * What a problem is about, in one icon, the same wherever that kind shows:
 * Problems, a course's row, a walk on the week and in the phone's day, and
 * the landing page's demo. Its color is the severity's. Full and few seats
 * are one subject, so they share the seat.
 */
export const PROBLEM_ICON = {
  "not-enough-time": TimerOff,
  cancelled: CalendarX,
  changed: CalendarSync,
  overlap: Blend,
  "tight-connection": Timer,
  full: Armchair,
  "few-seats": Armchair,
  restricted: LockKeyhole,
  "no-set-times": CalendarOff,
  "instructor-tba": UserRound,
  watching: BellRing,
} as const satisfies Record<ProblemKind, LucideIcon>;
