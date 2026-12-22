import {
  type ErrorComponentProps,
  rootRouteId,
  useMatch,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { AppBar } from "~/components/app-bar";
import { isChunkLoadError } from "~/components/panel-load-boundary";
import { DayAgendaSkeleton } from "~/components/workbench/day-agenda-skeleton";
import { PendingSheet } from "~/components/workbench/pending-sheet";
import { PlanPending } from "~/components/workbench/semesters-skeleton";
import { ProblemsSlot } from "~/components/workbench/status";
import { WeekSkeleton } from "~/components/workbench/week-skeleton";
import { SCHEDULE_PATH } from "~/core/routing";
import { tabTitle } from "~/core/seo/tab-title";
import { BACK_TO_LIST, ROOM_OPENING } from "~/features/chat/room-bar";
import {
  PlanTabsPlaceholder,
  TermPlaceholder,
  TermSlot,
} from "~/features/schedule/term-slot";
import { SharePlaceholder } from "~/features/share/share-button";
import { useLiveTitle } from "~/hooks/use-live-title";
import { logError } from "~/lib/activity-log";
import { SCHEDULE_FIRST_FRAME_END } from "~/lib/first-frame";
import { InlineError } from "~/ui/inline-error";
import { PageHeader } from "~/ui/page-header";
import { ProductPage } from "~/ui/product-page";
import { PageSkeleton } from "~/ui/skeleton";
import { TooltipProvider } from "~/ui/tooltip";
import { SiteHeader } from "./site-page";

// What every route shows while it loads and when it fails (docs/COHESION.md
// §3, Phase 2), set once as the router's defaults. A page in its own right
// keeps the family bar, so the frame never blinks out; inside another
// route's page, the same states sit in place, without a second bar.
//
// A route says how it loads with `staticData.pending` (below), so the
// default can't disagree with the page. A route whose loader runs again as
// you use the page (typing a search, picking a view) sets `pendingMs:
// Infinity` instead: the page stays put, and what you're typing with it. The Worker renders this pending
// state for routes that render only in the browser (`ssr: false`), so those
// paint the bar at once instead of a blank page.

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /**
     * What the page shows while it loads:
     * - `bar` (the default): the family bar over an empty page. Every page
     *   under it lays out its own column, so nothing jumps sideways.
     * - `reading`: the bar over a skeleton in the page's own column
     *   (`column`), for pages whose loader can be slow on a client-side
     *   visit (Reviews).
     * - `schedule`: the scheduler's own bar, its term and schedules on
     *   their way, so a straight load doesn't change the bar's shape.
     * - `plan`: the bar over Plan's sheet and its semesters, loading, where
     *   this browser has a four-year plan; an empty page where it doesn't.
     * - `chat`: the bar over an empty page. On a phone, a room's address has
     *   the room's own bar instead, where this browser was last signed in:
     *   a room there has no other.
     * - `none`: nothing, for a page with a frame of its own (none today:
     *   admin had one until it moved under the family bar).
     */
    pending?: "bar" | "reading" | "schedule" | "plan" | "chat" | "none";
    /**
     * A page of words' column (~/ui/product-page): its loading skeleton
     * and its error stand in that column, so nothing moves sideways or
     * down when the page arrives. Left out, a skeleton takes `text` and an
     * error the 560 `note`.
     */
    column?: "text" | "wide";
  }
}

/**
 * The nearest route's match id, and how the page loads: what the deepest
 * route on it says, so a child that's a page of its own (Plan's Import) can
 * say other than its layout.
 */
function useRouteMatch() {
  const id = useMatch({ strict: false, select: (m) => m.id });
  const pending = useRouterState({
    select: (s) =>
      s.matches.findLast((m) => m.staticData.pending)?.staticData.pending ??
      "bar",
  });
  const column = useRouterState({
    select: (s) =>
      s.matches.findLast((m) => m.staticData.column)?.staticData.column,
  });
  return { id, pending, column };
}

/** A route rendered straight under the root is a whole page. */
function useIsPage(id: string): boolean {
  return useRouterState({
    select: (s) => {
      const index = s.matches.findIndex((m) => m.id === id);
      return index < 1 || s.matches[index - 1]?.routeId === rootRouteId;
    },
  });
}

// Its own tooltip provider: the root route's pending state renders before
// the root layout, whose provider every other page sits in.
function Frame({
  placeholder = false,
  bar = <SiteHeader />,
  children,
}: {
  /** The bar to draw: the family bar, or a page's own shape of it. */
  bar?: ReactNode;
  /**
   * The bar while the page loads: the page brings its own bar, which
   * replaces this one, so this one takes no taps or focus (a menu opened
   * here would vanish) and says only "Loading".
   */
  placeholder?: boolean;
  children?: ReactNode;
}) {
  return (
    <TooltipProvider>
      <div className="flex min-h-dvh flex-col bg-bg text-fg md:bg-chrome">
        {placeholder ? (
          <>
            <div inert aria-hidden="true" data-slot="bar-placeholder">
              {bar}
            </div>
            <p role="status" className="sr-only">
              Loading
            </p>
          </>
        ) : (
          bar
        )}
        {children}
      </div>
    </TooltipProvider>
  );
}

/**
 * The scheduler's bar (~/features/schedule/top-bar) before its code arrives:
 * the same family bar, slot for slot, at the widths its slots keep once
 * they fill, so nothing in the bar moves as the scheduler takes its place
 * (docs/PRODUCT-MODEL.md §2.2). The Worker draws this for a page that
 * renders only in the browser, before anyone knows the screen's width, so
 * it's the wide shape at every width and CSS alone fits it to a phone's:
 * no hydration switches its shape, which would move the bar under the
 * reader. Only ever one bar: two, even with one hidden, are two bars to
 * anything looking for the bar.
 */
/** Where the scheduler's bar has its own term: from 1024px, or shared. */
const TERM_HERE =
  "max-md:hidden md:max-lg:[:root:not([data-boot-shared])_&]:hidden";

function ScheduleBarPlaceholder() {
  return (
    <AppBar
      current="schedule"
      feedback="schedule"
      pathname={SCHEDULE_PATH}
      context={
        <>
          {/* A phone's bar has no term of its own: its plans menu says it,
              and so does a tablet's, but for a shared plan's (review
              round 17: the term switcher at 768px, then the plans control
              in its place). */}
          <TermSlot className={TERM_HERE}>
            <TermPlaceholder />
          </TermSlot>
          <div className="flex h-7 min-w-0 flex-1 items-center overflow-hidden">
            <PlanTabsPlaceholder />
          </div>
        </>
      }
      status={<ProblemsSlot />}
      share={
        <>
          {/* The save dot's slot, Share's neighbour from md, as AppBar
              places the real one; a phone's is after Share (below). */}
          <span
            aria-hidden="true"
            data-save-dot=""
            className="size-7 shrink-0 max-md:hidden"
          />
          <SharePlaceholder />
          {/* A phone's save dot, beside the account where AppBar puts it:
              drawn where this browser was signed in last, as the real one
              is (~/features/sync/save-dot). */}
          <span
            aria-hidden="true"
            data-save-dot=""
            className="hidden size-7 shrink-0 max-md:[:root[data-boot-account=in]_&]:block"
          />
        </>
      }
    />
  );
}

/**
 * Chat's bar before its code: the list's, or on a phone in a room the room's
 * (~/features/chat/room-bar), so the bar is its final shape from the first
 * frame. Both are drawn, and CSS picks, as the Worker knows neither the
 * width nor who's asking. An older link names its room in search params,
 * which only the browser turns into the room's address: there the server's
 * choice stands until the page comes.
 */
function ChatBarPlaceholder() {
  const room = useRouterState({
    select: (s) => /^\/chat\/[^/]/.test(s.location.pathname),
  });
  return (
    <div data-room={room ? "" : undefined} suppressHydrationWarning>
      <div className="max-md:[:root[data-boot-account=in]_[data-room]_&]:hidden">
        <SiteHeader />
      </div>
      <div className="hidden pt-(--safe-top) max-md:[:root[data-boot-account=in]_[data-room]_&]:block">
        <PageHeader size="panel" back={BACK_TO_LIST} title={ROOM_OPENING} />
      </div>
    </div>
  );
}

/** Loading: the bar, and a skeleton where the route asks for one. */
export function RoutePending() {
  const { id, pending, column } = useRouteMatch();
  const isPage = useIsPage(id);
  if (!isPage) return <PageSkeleton className="p-4" />;
  if (pending === "none") return null;
  if (pending === "bar")
    return (
      <Frame placeholder>
        <PendingSheet />
      </Frame>
    );
  if (pending === "chat")
    return (
      <Frame placeholder bar={<ChatBarPlaceholder />}>
        <PendingSheet />
      </Frame>
    );
  if (pending === "plan")
    return (
      <Frame placeholder>
        <PlanPending />
      </Frame>
    );
  if (pending === "schedule")
    return (
      <Frame placeholder bar={<ScheduleBarPlaceholder />}>
        {/* A phone's week or its day, whichever it last showed, from the
            first frame, where the calendar will draw it, never a blank page
            under the bar (review round 6). */}
        <div
          aria-hidden="true"
          className="flex min-h-0 flex-1 flex-col md:hidden"
        >
          <div className="hidden min-h-0 flex-1 flex-col [:root[data-boot-phone-view=day]_&]:flex">
            <DayAgendaSkeleton />
          </div>
          <div className="flex min-h-0 flex-1 flex-col [:root[data-boot-phone-view=day]_&]:hidden">
            <WeekSkeleton />
          </div>
        </div>
        <PendingSheet rail />
        {/* The frame's end: the page is drawn once this is parsed. */}
        <span id={SCHEDULE_FIRST_FRAME_END} hidden />
      </Frame>
    );
  return (
    <Frame placeholder>
      <ProductPage width={column ?? "text"}>
        {/* The frame already says "Loading". */}
        <div aria-hidden="true">
          <PageSkeleton />
        </div>
      </ProductPage>
    </Frame>
  );
}

/** Why a route didn't load, in one sentence, and what Try again will do. */
export function routeErrorLine(error: unknown, online: boolean): string {
  if (!online) return "You're offline. Try again once you're connected.";
  // A failed import() stays failed until the page reloads. load-recovery.ts
  // usually reloads first; this is when it already has, a moment ago.
  if (isChunkLoadError(error))
    return "Part of Terpsicle didn't arrive, likely because a new version just went out. Try again to get it.";
  return "Something went wrong on our side. Try again, and if it keeps happening, send us feedback.";
}

/** A route that threw: the bar, what happened and Try again. Never red. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const { id, column } = useRouteMatch();
  const isPage = useIsPage(id);
  const online = typeof navigator === "undefined" || navigator.onLine;
  const chunk = isChunkLoadError(error);
  useLiveTitle(isPage ? tabTitle("This page didn't load") : null);
  // So "Send feedback" can include what went wrong: the router catches it
  // before it reaches the window's error handler.
  useEffect(() => logError(error), [error]);
  const retry = () => {
    if (chunk) window.location.reload();
    // Run the loaders again, then show the route in place of this.
    else void router.invalidate().then(reset);
  };
  const note = (
    <InlineError
      message={routeErrorLine(error, online)}
      onRetry={retry}
      retryTooltip={chunk ? "Reload the page" : "Load this again"}
      className={isPage ? undefined : "px-4"}
    />
  );
  if (!isPage) return note;
  return (
    <Frame>
      <ProductPage width={column ?? "note"}>
        <PageHeader
          size={column ? "reading" : undefined}
          title="This page didn't load"
        />
        {note}
      </ProductPage>
    </Frame>
  );
}
