import {
  type ErrorComponentProps,
  rootRouteId,
  useMatch,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { PageBar } from "~/components/page-bar";
import { isChunkLoadError } from "~/components/panel-load-boundary";
import { DayAgendaSkeleton } from "~/components/workbench/day-agenda-skeleton";
import { PendingSheet } from "~/components/workbench/pending-sheet";
import { PlanPending } from "~/components/workbench/semesters-skeleton";
import { WeekSkeleton } from "~/components/workbench/week-skeleton";
import { tabTitle } from "~/core/seo/tab-title";
import { BACK_TO_LIST, ROOM_OPENING } from "~/features/chat/room-bar";
import { useLiveTitle } from "~/hooks/use-live-title";
import { useOnline } from "~/hooks/use-online";
import { logError } from "~/lib/activity-log";
import { FIRST_FRAME_END } from "~/lib/first-frame";
import { InlineError } from "~/ui/inline-error";
import { PageHeader } from "~/ui/page-header";
import { ProductPage } from "~/ui/product-page";
import { PageSkeleton } from "~/ui/skeleton";
import { TooltipProvider } from "~/ui/tooltip";
import { AppFrame } from "./app-frame";
import { FirstVisit } from "./first-visit";
import { FRAME_ROUTE } from "./missing";
import { NotFoundPage } from "./not-found-page";

// What every route shows while it loads and when it fails (docs/COHESION.md
// §3, Phase 2), set once as the router's defaults. A page in its own right
// stands under the top bar, which stays as it is (./app-frame); inside
// another route's page, the same states sit in place.
//
// A route says how it loads with `staticData.pending` (below), so the
// default can't disagree with the page. A route whose loader runs again as
// you use the page (typing a search, picking a view) sets `pendingMs:
// Infinity` instead: the page stays put, and what you're typing with it. The
// Worker renders this pending state for routes that render only in the
// browser (`ssr: false`), so those paint their shape under the bar at once
// instead of a blank page.

declare module "@tanstack/react-router" {
  interface StaticDataRouteOption {
    /**
     * What the page shows while it loads:
     * - `bar` (the default): an empty page. Every page lays out its own
     *   column, so nothing jumps sideways.
     * - `reading`: a skeleton in the page's own column (`column`), for pages
     *   whose loader can be slow on a client-side visit (Reviews).
     * - `schedule`: the week, or a phone's day, on its way.
     * - `plan`: Plan's sheet and its semesters, loading, where this browser
     *   has a four-year plan; an empty page where it doesn't.
     * - `chat`: an empty page. On a phone, a room's address has the room's
     *   own bar in the top bar's place, where this browser was last signed
     *   in: a room there has no other.
     *
     * Todo and Chat open on their signed-out page where this browser was
     * last signed out, whatever they ask for here (./first-visit).
     */
    pending?: "bar" | "reading" | "schedule" | "plan" | "chat";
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

/**
 * Where a route's state is drawn: in the frame, under the bar, as a whole
 * page (`page`); in place, inside another route's page (`inner`); or with no
 * frame round it (`bare`), as when the frame's own code is what's coming, so
 * the state brings one.
 */
function usePlaceIn(id: string): "page" | "inner" | "bare" {
  return useRouterState({
    select: (s) => {
      const index = s.matches.findIndex((m) => m.id === id);
      const parent = s.matches[index - 1]?.routeId;
      if (index < 1 || parent === rootRouteId) return "bare";
      return parent === FRAME_ROUTE ? "page" : "inner";
    },
  });
}

/** A whole page's state, in the frame that's there or one of its own. */
function Framed({ bare, children }: { bare: boolean; children: ReactNode }) {
  if (!bare) return children;
  return (
    // Its own tooltip provider: the root's pending state renders before the
    // root layout, whose provider every other page sits in.
    <TooltipProvider>
      <AppFrame>{children}</AppFrame>
    </TooltipProvider>
  );
}

/**
 * Chat before its code: an empty page, or on a phone in a room the room's
 * own bar (~/features/chat/room-bar) in the top bar's place, so the bar is
 * its final shape from the first frame. CSS picks, as the Worker knows
 * neither the width nor who's asking (`data-room-pending`,
 * ./app-frame). An older link names its room in search params, which only
 * the browser turns into the room's address: there the server's choice
 * stands until the page comes.
 */
function RoomBarPending() {
  const room = useRouterState({
    select: (s) => /^\/chat\/[^/]/.test(s.location.pathname),
  });
  return (
    <div
      inert
      aria-hidden="true"
      data-slot="bar-placeholder"
      data-room-pending={room ? "" : undefined}
      suppressHydrationWarning
      className="hidden pt-(--safe-top) max-md:[:root[data-boot-account=in]_&]:data-room-pending:block"
    >
      <PageHeader size="panel" back={BACK_TO_LIST} title={ROOM_OPENING} />
    </div>
  );
}

/** Loading: a page under the bar, as the route asks for it. */
export function RoutePending() {
  const { id, pending, column } = useRouteMatch();
  const place = usePlaceIn(id);
  if (place === "inner") return <PageSkeleton className="p-4" />;
  const loading = (
    <>
      <p role="status" className="sr-only">
        Loading
      </p>
      <PendingPage pending={pending} column={column} />
    </>
  );
  return (
    <Framed bare={place === "bare"}>
      <FirstVisit>{loading}</FirstVisit>
      {/* The frame's end: a route whose head waits for it (FIRST_FRAME_LINK)
          is drawn once this is parsed. */}
      <span id={FIRST_FRAME_END} hidden />
    </Framed>
  );
}

function PendingPage({
  pending,
  column,
}: Pick<ReturnType<typeof useRouteMatch>, "pending" | "column">) {
  if (pending === "chat")
    return (
      <>
        <RoomBarPending />
        <PendingSheet />
      </>
    );
  if (pending === "plan") return <PlanPending />;
  if (pending === "schedule")
    return (
      <>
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
      </>
    );
  if (pending === "reading")
    return (
      <ProductPage width={column ?? "text"}>
        {/* The page already says "Loading". */}
        <div aria-hidden="true">
          <PageSkeleton />
        </div>
      </ProductPage>
    );
  return <PendingSheet />;
}

/** Why a route didn't load, in one sentence, and what Try again will do. */
export function routeErrorLine(error: unknown, online: boolean): string {
  if (!online) return "You're offline. Try again once you're connected.";
  // A failed import() stays failed until the page reloads. load-recovery.ts
  // usually reloads first; this is when it already has, a moment ago.
  if (isChunkLoadError(error))
    return "Part of Terpsicle didn't arrive. Try again to get it.";
  return "Something went wrong on our side. Try again, and if it keeps happening, send us feedback.";
}

/** A route that threw: what happened and Try again, under the bar. Never red. */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const router = useRouter();
  const { id, column } = useRouteMatch();
  const place = usePlaceIn(id);
  const isPage = place !== "inner";
  const online = useOnline();
  const chunk = isChunkLoadError(error);
  useLiveTitle(isPage ? tabTitle("This page didn't load") : null);
  // So "Send feedback" can include what went wrong: the router catches it
  // before it reaches the window's error handler.
  useEffect(() => logError(error), [error]);
  const retry = () => {
    // Offline, a reload could lose the page, and what's waiting to save.
    if (chunk && navigator.onLine) window.location.reload();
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
    <Framed bare={place === "bare"}>
      {/* Nothing in the bar, nor the places held for the page's own part. */}
      <PageBar />
      <ProductPage width={column ?? "note"}>
        <PageHeader
          size={column ? "reading" : undefined}
          title="This page didn't load"
        />
        {note}
      </ProductPage>
    </Framed>
  );
}

/**
 * A 404 no page took as its own (`/courses/nonsense`): the missing page, in
 * a frame of its own, since it's drawn in place of the layout that has one.
 */
export function RouteNotFound({ data }: { data?: unknown }) {
  return (
    <Framed bare>
      <NotFoundPage data={data} />
    </Framed>
  );
}
