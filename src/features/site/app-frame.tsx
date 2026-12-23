import { useRouterState } from "@tanstack/react-router";
import { type ReactNode, useMemo, useState } from "react";
import { AppBar } from "~/components/app-bar";
import {
  BarActions,
  type BarSlots,
  BarSlotsContext,
  type PageBarState,
} from "~/components/page-bar";
import { ProblemsSlot } from "~/components/workbench/problems-slot";
import { SavePlace, SyncPlace } from "~/components/workbench/sync-slot";
import { feedbackProduct } from "~/core/feedback/path";
import { courseFromSlug } from "~/core/reviews/slugs";
import { isAdminPath, NOT_FOUND_PATH, productAt } from "~/core/routing";
import {
  LazyBarSearch,
  LazyPhoneSearch,
} from "~/features/reviews/lazy-bar-search";
import {
  PlanTabsPlaceholder,
  TermPlaceholder,
  TermSlot,
} from "~/features/schedule/term-slot";
import {
  SHARED_FOLD,
  SharePlaceholder,
} from "~/features/share/share-placeholder";
import { useShownPath } from "./missing";

// The frame every page but `/` stands in: the one top bar, then the page.
// A layout route draws it (src/routes/_app.tsx), so it's the same frame, not
// a copy, from one page to the next: the products and the account don't
// mount again, and the tabs slide to where the next product has them.
//
// The bar says what the address says; a page with a context or actions of
// its own puts them in (~/components/page-bar). A page that scrolls keeps
// the bar at its top, so the bar can say the page's name once its title is
// out of sight (docs/RULES.md §2). A page that fits the screen
// (`data-app-shell`: the workbenches, Chat) scrolls inside, under it.

export function AppFrame({ children }: { children: ReactNode }) {
  const [context, setContext] = useState<HTMLElement | null>(null);
  const [end, setEnd] = useState<HTMLElement | null>(null);
  const [page, setPage] = useState<PageBarState | null>(null);
  const slots = useMemo<BarSlots>(
    () => ({ context, end, onPage: setPage }),
    [context, end],
  );
  return (
    <div
      data-app-frame=""
      className="flex min-h-dvh flex-col bg-bg text-fg has-[[data-app-shell]]:h-dvh md:bg-chrome"
    >
      <div
        // What's scrolled to, or focused, stops clear of it (styles.css).
        data-bar-stays=""
        className="sticky top-0 z-20 bg-bg frame-shell:static frame-shell:z-auto max-md:frame-room:hidden md:bg-chrome max-md:[:root[data-boot-account=in]_[data-app-frame]:has([data-room-pending])_&]:hidden"
      >
        <FrameBar page={page} contextSlot={setContext} endSlot={setEnd} />
      </div>
      {/* Round the page alone. The slots arrive just after the first render,
          and a context that changes above HTML still waiting for its code
          (the bar's Reviews search) makes React drop that HTML. */}
      <BarSlotsContext.Provider value={slots}>
        {children}
      </BarSlotsContext.Provider>
    </div>
  );
}

/** The bar, with what the address alone says of the page on screen. */
function FrameBar({
  page,
  contextSlot,
  endSlot,
}: {
  page: PageBarState | null;
  contextSlot: (el: HTMLElement | null) => void;
  endSlot: (el: HTMLElement | null) => void;
}) {
  // The page on screen, not the one on its way: the bar changes with it.
  // A 404 belongs to no product, whatever its address.
  const path = useShownPath();
  const current = productAt(path);
  const missing = path === NOT_FOUND_PATH;
  // But the tab just clicked answers at once.
  const going = useRouterState({
    select: (s) =>
      s.isLoading && !missing ? productAt(s.location.pathname) : current,
  });
  const waiting = page === null || page.loading;
  // A new page starts the search afresh. The same element until then: a new
  // one reaching the boundary before it hydrates makes React drop the
  // server's box for an empty place.
  const search = useMemo(
    () =>
      searchesReviews(path)
        ? {
            box: <LazyBarSearch key={path} />,
            button: <LazyPhoneSearch key={path} />,
          }
        : null,
    [path],
  );
  return (
    <AppBar
      current={current}
      going={going}
      page={page}
      contextSlot={contextSlot}
      endSlot={endSlot}
      // A 404 keeps Feedback, filed as the site's: a broken link is just
      // what people report (the sheet sends the address they asked for).
      feedback={missing ? "site" : feedbackProduct(path)}
      pathname={path}
      context={
        isAdminPath(path) ? (
          // The admin pages' titles are the queue's or the feedback's, and
          // never "Admin". Every other page off the products says its own
          // name (docs/RULES.md §2).
          <span className="emph-label text-sm">Admin</span>
        ) : null
      }
      heldContext={
        waiting && current === "schedule" ? (
          <ScheduleContextPlaceholder />
        ) : undefined
      }
      wideContext={search?.box}
      bootContext={waiting ? bootContextFor(path) : undefined}
      actions={search?.button}
      heldActions={waiting ? actionsPlaces(path) : undefined}
      heldInset={waiting ? heldInset(path) : undefined}
      stays={path === "/reviews"}
      phoneTitle={phoneTitle(path)}
    />
  );
}

/**
 * Past Reviews' front door, or its demo's (which have the big search box), the
 * bar carries the search: the small box from `md`, and a phone's magnifier,
 * which opens it in a sheet. A phone's bar leads with its title (the course's
 * code), and CSS decides which, not a media query in script.
 */
function searchesReviews(path: string): boolean {
  return (
    productAt(path) === "reviews" &&
    path !== "/reviews" &&
    path !== "/reviews/demo"
  );
}

/**
 * What a phone's bar says on a Reviews course's page once its title has
 * scrolled away: its code (the page's own title is the code and name, too
 * long for the bar). Before, and elsewhere, the bar names the product.
 */
function phoneTitle(path: string): ReactNode | undefined {
  const slug = /^\/reviews\/(?:demo\/)?([^/]+)$/.exec(path)?.[1];
  const code = slug ? courseFromSlug(slug) : null;
  return code ? <span className="ident">{code}</span> : undefined;
}

/**
 * The bar's context a signed-in browser's page will draw, as empty room of
 * its size, until the page puts its own in: Todo's week and Chat's term, a
 * control's 28px. `AppBar`'s `bootContext`.
 */
function bootContextFor(path: string): ReactNode {
  const product = productAt(path);
  return product === "todo" || product === "chat" ? (
    <span aria-hidden="true" />
  ) : undefined;
}

/** Where the scheduler's bar has its own term: from 1024px, or shared. */
const TERM_HERE =
  "max-md:hidden md:max-lg:[:root:not([data-boot-shared])_&]:hidden";

/**
 * The scheduler's part of the bar (~/features/schedule/top-bar) before its
 * code arrives: slot for slot, at the widths its slots keep once they fill,
 * so nothing in the bar moves as the scheduler puts its own in
 * (docs/PRODUCT-MODEL.md §2.2). The Worker draws this for a page that
 * renders only in the browser, before anyone knows the screen's width, so
 * it's the wide shape at every width and CSS alone fits it to a phone's.
 * Seen, never pressed or read.
 */
function ScheduleContextPlaceholder() {
  return (
    <Places>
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
    </Places>
  );
}

/**
 * What a workbench puts before the account, as empty places at its final
 * size, so the bar's end is as wide from its first frame as it stays:
 * Schedule's problem count, save dot and Share; the same for Plan where this
 * browser has a four-year plan (its first visit has none of them); and
 * Todo's sync and save dot where it was signed in last.
 */
function actionsPlaces(path: string): ReactNode {
  if (productAt(path) === "schedule") return <WorkbenchPlaces />;
  if (onPlanBoard(path))
    return (
      <div className="hidden [:root[data-boot-four-year]_&]:contents">
        <WorkbenchPlaces />
      </div>
    );
  if (path === "/todo")
    return (
      <Places className="hidden [:root[data-boot-account=in]_&]:contents">
        <BarActions status={<SyncPlace />} save={<SavePlace />} />
      </Places>
    );
  return undefined;
}

/** Seen, never pressed or read. */
function Places({
  className = "contents",
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      inert
      aria-hidden="true"
      data-slot="bar-placeholder"
      className={className}
    >
      {children}
    </div>
  );
}

/** Plan's workbench: not a shared plan nor Import, which are pages you read. */
function onPlanBoard(path: string): boolean {
  return (
    productAt(path) === "plan" &&
    path !== "/plan/shared" &&
    path !== "/plan/import"
  );
}

/** A phone's Schedule and Plan bars start 4px nearer the edge (`compact`). */
function heldInset(path: string): string | undefined {
  if (productAt(path) === "schedule") return "max-md:pl-2";
  if (onPlanBoard(path)) return "max-md:[:root[data-boot-four-year]_&]:pl-2";
  return undefined;
}

function WorkbenchPlaces() {
  return (
    <Places>
      <BarActions
        status={
          <span className={SHARED_FOLD}>
            <ProblemsSlot />
          </span>
        }
        save={
          <span className={SHARED_FOLD}>
            <span data-save-dot="" className="size-7 shrink-0 max-md:hidden" />
          </span>
        }
        share={<SharePlaceholder />}
        // Drawn where this browser was signed in last, as the real one is
        // (~/features/sync/save-dot).
        phoneSave={
          <span className={SHARED_FOLD}>
            <span
              data-save-dot=""
              className="hidden size-7 shrink-0 max-md:[:root[data-boot-account=in]_&]:block"
            />
          </span>
        }
      />
    </Places>
  );
}
