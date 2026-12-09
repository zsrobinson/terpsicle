import { cn } from "cn";
import { type ReactNode, Suspense, useLayoutEffect, useRef } from "react";
import type { CourseCode, CourseColor, IsoDate } from "~/core/schema";
import { weekStartOf } from "~/core/todo";
import { PushAskCard } from "~/features/notifications/push-ask-card";
import { useViewportFitsRem } from "~/hooks/use-viewport-rem";
import { RADIUS } from "~/ui/radius";
import { RowSkeleton } from "~/ui/skeleton";
import { WeekAgenda } from "./calendar";
import { Composer } from "./composer";
import { ItemSheet } from "./item-sheet";
import {
  type CourseRow,
  ReminderSection,
  type SidebarSchedule,
  UNDATED_ID,
  Undated,
  WeekSummary,
} from "./sidebar";
import { WEEK_NAV_REM, WeekNav } from "./todo-bar";
import type { ViewProps } from "./todo-lists";
import { openItemDetails } from "./workbench-store";

// Todo on a phone (docs/design/hybrid.md §2): no drawer. The page is the
// composer, held at the top while the week scrolls under it; then No date
// and the week's card (what the desktop's sidebar has: its bar, View
// schedule, and each course's bar, View chat and Hide); then the week as
// day cards; then where the deadlines come from and the evening reminder.
// A row's tap opens its details in a sheet (./item-sheet).

/** The composer's band, measured: what the week's days scroll in under. */
export const STICKY_ATTR = "data-todo-sticky";

/**
 * The composer, pinned under the bar while the week scrolls (not on a
 * short screen, a phone on its side or zoomed in, where it would leave the
 * week no room). Its height goes on the canvas as `--todo-sticky`, so a day
 * scrolled to lands under it, not behind it.
 */
function ComposerBand({
  courses,
  colors,
  weekFirst,
  canvasId,
}: {
  courses: readonly CourseCode[];
  colors: Readonly<Record<CourseCode, CourseColor>>;
  weekFirst: IsoDate;
  canvasId: string;
}) {
  const band = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = band.current;
    const canvas = document.getElementById(canvasId);
    if (!el || !canvas) return;
    const read = () => {
      const sticky = getComputedStyle(el).position === "sticky";
      canvas.style.setProperty(
        "--todo-sticky",
        `${sticky ? el.offsetHeight : 0}px`,
      );
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(el);
    return () => {
      observer.disconnect();
      canvas.style.removeProperty("--todo-sticky");
    };
  }, [canvasId]);
  return (
    <div
      ref={band}
      {...{ [STICKY_ATTR]: "" }}
      className="sticky top-0 z-20 border-hairline border-b bg-bg px-3 py-2 [@media(max-height:35rem)]:static"
    >
      <Composer
        courses={courses}
        colors={colors}
        weekFirst={weekFirst}
        compact
        onSaved={(date) => showAdded(date, weekFirst)}
      />
    </div>
  );
}

/**
 * Where a task just added went, brought into view once it's drawn: its day
 * on this week, or No date. One dated another week says so in a toast
 * (the composer's), and nothing here moves.
 */
function showAdded(date: IsoDate | null, weekFirst: IsoDate): void {
  if (date !== null && weekStartOf(date) !== weekFirst) return;
  const id = date === null ? UNDATED_ID : `day-${date}`;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // After the render that draws it.
  requestAnimationFrame(() =>
    requestAnimationFrame(() =>
      document.getElementById(id)?.scrollIntoView({
        block: "nearest",
        behavior: still ? "auto" : "smooth",
      }),
    ),
  );
}

/** The page's foot, with ELMS connected: where the deadlines come from. */
function Source() {
  return (
    <p className="emph-meta px-4 pt-2 text-center">
      Deadlines and due times as your ELMS calendar lists them.
    </p>
  );
}

export function PhoneWeek({
  anchor,
  canvasId,
  props,
  sidebar,
  hint,
  elms,
  ready,
}: {
  anchor: IsoDate;
  canvasId: string;
  props: ViewProps;
  sidebar: {
    rows: readonly CourseRow[];
    weekFirst: IsoDate;
    thisWeek: boolean;
    schedule: SidebarSchedule | null;
    onHide: (row: CourseRow, hide: boolean) => void;
    courses: readonly CourseCode[];
    colors: Readonly<Record<CourseCode, CourseColor>>;
  };
  /** Over the week: the first visit's, offline, or ELMS stopped sharing. */
  hint: ReactNode;
  /** ELMS is connected: the foot says the deadlines are its. */
  elms: boolean;
  /**
   * The week has come. Until then a placeholder stands where it goes and
   * nothing under it, so the days appear rather than move as they fill.
   */
  ready: boolean;
}) {
  const rows: ViewProps = {
    ...props,
    openDetails: (item) => openItemDetails(item.uid),
  };
  // At large text the bar has room for the week's dates alone: Back, Today
  // and Ahead lead the page instead (./todo-bar).
  const roomy = useViewportFitsRem(WEEK_NAV_REM);
  return (
    <>
      {roomy ? null : (
        <div className="flex px-3 pt-3">
          <WeekNav anchor={anchor} className="max-md:h-10" />
        </div>
      )}
      <ComposerBand
        courses={sidebar.courses}
        colors={sidebar.colors}
        weekFirst={sidebar.weekFirst}
        canvasId={canvasId}
      />
      {/* Connecting ELMS asks for reminders (V2 §6.7), over the week. */}
      <PushAskCard moment="todo-connected" className="mx-3 mt-3" />
      {hint ? <div className="px-3 pt-3">{hint}</div> : null}
      {ready ? (
        <>
          <div className="flex flex-col gap-4 px-3 pt-3 pb-4">
            <Undated props={rows} card />
            <WeekSummary
              rows={sidebar.rows}
              weekFirst={sidebar.weekFirst}
              thisWeek={sidebar.thisWeek}
              schedule={sidebar.schedule}
              onHide={sidebar.onHide}
              knowsDue={props.knowsDue}
            />
          </div>
          <WeekAgenda anchor={anchor} props={rows} />
          <footer className="flex flex-col gap-2 pb-6">
            {elms ? <Source /> : null}
            <Suspense fallback={null}>
              <div
                className={cn(
                  "mx-3 overflow-hidden bg-panel ring-1 ring-hairline",
                  RADIUS.denseContainer,
                )}
              >
                <ReminderSection />
              </div>
            </Suspense>
          </footer>
        </>
      ) : hint ? null : (
        <div className="px-3 pt-3">
          <RowSkeleton rows={3} inset={false} label="Loading your week" />
        </div>
      )}
      <ItemSheet props={rows} />
    </>
  );
}
