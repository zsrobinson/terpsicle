import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { settingsSectionAt } from "~/features/settings/sections";
import { useIsMobile } from "~/hooks/use-media-query";
import { useScrolled } from "~/hooks/use-scrolled";
import { PRODUCTS, type ProductId } from "~/lib/products";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { AccountCluster } from "./account-cluster";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import { EarlyAccessChip } from "./early-access";
import { ProductMenu } from "./product-menu";
import { ProductTabs } from "./product-tabs";

// The one bar on every page (docs/COHESION.md §4, the "family bar"; the
// owner, 2026-12-07: docs/decisions.md "One top bar on every page"): the
// umbrella and wordmark (a link to Home), the "Early access" chip and the
// five products in color order (./product-tabs): each its mark and name,
// where every name fits, the one you're on on the hover's own fill (the
// owner, review round 13; docs/RULES.md, C3); narrower, the product menu
// in their place, "terpsicle / Where you are ⌄", never five marks with no
// names (review round 14). Then, after a divider, the product's context
// (the term and plan, a course, the room), the same way on every page;
// off the products, Settings › Seat alerts.
// Then the page's own controls in one order (what arrives late, the
// scheduler's problem count, where it takes free room and moves nothing;
// a workbench's status, its tools, its save dot, then Share), and at the end the account cluster
// (./account-cluster): Feedback, the bell, Support and the account, whose
// menu holds the theme, Settings and About (docs/PRODUCT-MODEL.md §2.5). Below
// 1360px the tabs fold into the product menu, whose trigger names the
// product you're in, so the crumb starts at the context there. The chip
// shows from 1680px, on every bar alike, so the tabs never move between
// products; narrower, the product menu says it.
//
// Below `md`, on a page with the phone's tab bar (~/components/tab-bar), the
// tab bar is how you move between products, so the bar keeps only the
// product's context (docs/decisions.md, "One bar at the top"): the term and
// plan, the room, "Settings"; on Home the wordmark; a Reviews course's code;
// elsewhere the product's name. The left side is never empty, at rest or
// scrolled (`PhoneTitle`). The account menu takes the product menu's About
// Terpsicle and Early access note, Feedback, Support and the bell, so every
// phone bar is its title, its status and Share, the save dot's slot (shown
// only when something isn't saved) and the account (docs/decisions.md,
// "Crowded bars give their context the room"). The same bar, everywhere.
//
// Nothing in it moves from the first paint on (§2.2, "No shift, by
// construction"): every slot that fills in later has its final size from
// the start, and the account control paints from the frame snapshot.

/**
 * Where the product tabs show, each with its name: from 1360px, where every
 * name fits beside the scheduler's term and plans, unless its tabs need
 * the room (`data-bar-crowd` 3 up on its bar alone,
 * ~/features/schedule/bar-room): every other bar names its products
 * wherever they fit (the owner, review round 15).
 * Narrower, the product menu, "terpsicle / Schedule ⌄", in their place:
 * never five marks with no names, and every bar names where you are (the
 * owner, review round 14).
 */
const WIDE =
  "min-[1360px]:flex [:root[data-bar-crowd~='3']_[data-bar=schedule]_&]:hidden";
const NARROW =
  "min-[1360px]:hidden [:root[data-bar-crowd~='3']_[data-bar=schedule]_&]:flex";
/**
 * Hidden where the product menu shows (`NARROW`'s complement) and names
 * where you are: the crumb's first step, Home or Settings, says it already
 * (review round 13: one wording, "terpsicle / Home ⌄", on every page).
 */
const MENU_NAMES_IT =
  "max-[1359px]:hidden [:root[data-bar-crowd~='3']_[data-bar=schedule]_&]:hidden";

export function AppBar({
  current,
  context,
  wideContext,
  bootContext,
  save,
  status,
  arriving,
  share,
  feedback,
  pathname,
  compact = false,
  heading = false,
  borderOnScroll = false,
  phoneTitle,
}: {
  /** The product you're in; null on Settings and the site's own pages. */
  current: ProductId | null;
  /** After the divider: the term and plan, the course, the room. */
  context?: ReactNode;
  /**
   * Context from `md` only (Reviews' search box): drawn at every width and
   * hidden below `md` by CSS, with the phone's title in its place, so the
   * bar is one shape from the first frame. Deciding it in script (a media
   * query) drew the wide shape first, then changed it (review round 7).
   */
  wideContext?: ReactNode;
  /**
   * The context a browser signed in last time will get (Todo's week, Chat's
   * term), for a bar drawn before the page's code or the account answers
   * (a route's loading bar): shown by CSS where `<html>` says so
   * (~/lib/boot-hints), the page's title in its place otherwise, so the
   * bar is its final shape from the first frame (review round 7).
   */
  bootContext?: ReactNode;
  /**
   * A workbench's save dot (~/features/sync/save-dot), given where it sits:
   * after the status, just before Share, from `md`; on a phone (`phone`),
   * beside the account.
   */
  save?: (phone: boolean) => ReactNode;
  /**
   * Before Share: the page's status (credits; Todo's ELMS sync), then its
   * tools (Reviews' search). Each in a slot of its final size.
   */
  status?: ReactNode;
  /**
   * What can only arrive late (the scheduler's problem count, which waits
   * for the plan's seats and changes): a part of its own between the
   * bar's start and its end, so as it comes it takes the start's free room
   * and nothing beside it moves. In the end's group, it pushed the
   * credits, Share and the account aside as it came (review round 10).
   */
  arriving?: ReactNode;
  /** A workbench's Share, an icon before the account cluster (`ShareButton`). */
  share?: ReactNode;
  /** Where feedback is filed; null where there's no Feedback (`/privacy`). */
  feedback: FeedbackProduct | null;
  /** Where an admin's pinned notes are looked up. */
  pathname: string;
  /** The scheduler's phone layout, which measures instead of using CSS. */
  compact?: boolean;
  /** The bar holds the page's h1 (the scheduler has no page title). */
  heading?: boolean;
  /** Reviews' public pages: no rule under the bar until the page scrolls. */
  borderOnScroll?: boolean;
  /**
   * What a phone's bar leads with where it has no context: the thing you're
   * in (a Reviews course's code), as a Label. Without it, the product's name.
   */
  phoneTitle?: ReactNode;
}) {
  // Below `md` the phone's tab bar moves between products, where the page
  // has one: the product menu gives way to the product's context.
  const tabbed = tabBarAt(pathname) !== null;
  const titled = tabbed && !context;
  const scrolled = useScrolled(borderOnScroll || titled);
  const mobile = useIsMobile();
  const crowded = compact || mobile;

  const product = PRODUCTS.find((p) => p.id === current) ?? null;
  // Off the products, where you are comes from the address: Home, Settings
  // and its pages. Their context is then the phone's alone.
  const trail = product ? null : pageTrail(pathname);
  // The page's one h1, where the bar holds it: the product's name, unseen
  // because the tab bar or the named tab already shows where you are. The
  // wordmark and the product menu stay plain, or a page would have two h1s
  // ("Terpsicle" and "Schedule") at once (docs/QUALITY-GATE.md).
  const named = heading ? (
    <h1 className="sr-only">{product?.label ?? "Terpsicle"}</h1>
  ) : null;
  return (
    <header
      data-slot="app-bar"
      // The shell's view transitions name the bar by this (transitions.css).
      data-family-bar=""
      // Which product's bar this is ("site" off the products), for tests.
      data-bar={current ?? "site"}
      className={cn(
        // 48px under whatever the status bar or the notch covers. Clipped
        // across: the 44px touch targets around its 28px controls (styles.css)
        // reach past the screen's edge from the last one, which made the
        // page scroll sideways on a phone (round 8). Menus and tooltips
        // render outside it, so nothing of theirs is cut.
        // A pixel over the rule at its foot, so its 28px controls sit on
        // whole pixels, 10px from its top (review round 9: 9.5px, and
        // blurred edges).
        "flex h-[calc(--spacing(12)+var(--safe-top))] shrink-0 items-center overflow-x-clip border-hairline border-b pt-[calc(var(--safe-top)+1px)]",
        borderOnScroll && !scrolled && "border-b-transparent",
        // The bar's rule appears with the small title, as iOS's bars do.
        titled && !scrolled && "max-md:border-b-transparent",
        // The same right edge as every other bar, so the account cluster
        // sits where it does everywhere (the gate's `frame-same`).
        // 8px between its parts at every width, a phone's too: the plans
        // control, the problem count and the end (review round 10: the
        // chevron 4px from the count, beside 8px gaps).
        compact ? "gap-2 pr-3 pl-2" : "gap-2 px-3",
      )}
    >
      <div
        // The bar's start is one list for hover (docs/RULES.md, M1): the
        // wordmark, the product tabs, the term and the plans, so the fill
        // slides from one to the next across the dividers between them,
        // never fading. Its own boxes are its children's, laid out as the
        // bar lays them, so nothing in it moves for being grouped.
        data-bar-start=""
        className={cn(
          "flex min-w-0 flex-1 items-center",
          compact ? "gap-1" : "gap-2",
          GLIDE_GROUP,
        )}
      >
        <GlideFill deep />
        {compact ? null : (
          <div
            // The wordmark and product tabs, which the gate's `frame-same`
            // holds still from first paint and across products.
            data-frame-region="start"
            className={cn("hidden items-center gap-2", WIDE)}
          >
            <div className="flex">
              {/* The wordmark goes Home (docs/decisions.md, "Home is the first
              tab on phones and the wordmark on desktop"). */}
              <WithTooltip label="Home">
                <Link
                  to="/home"
                  // A control of the bar's one height (docs/RULES.md, L6),
                  // with its pill for the gliding fill, a whole number of
                  // pixels wide: the word's width in whichever font the
                  // page has put every control after it on .95 (CI, round
                  // 10: 109.95px in the fallback font).
                  className={cn(
                    "flex h-7 w-whole items-center gap-2 px-1.5",
                    RADIUS.control,
                  )}
                >
                  <Mark id="umbrella" size={20} label="Terpsicle" />
                  <Wordmark />
                </Link>
              </WithTooltip>
            </div>
            {/* From 1680px only, on every bar: below that the scheduler's bar,
            with every tab named, needs its room (measured with "Copy of
            Plan A" open, review round 5), and a chip on the other bars
            alone would move the marks as you switch products. */}
            <EarlyAccessChip
              // And not while the scheduler's tabs need its room
              // (~/features/schedule/bar-room).
              // On whole pixels, as the bar's controls (L6).
              className="w-whole max-[1680px]:hidden [:root[data-bar-crowd]_[data-bar=schedule]_&]:hidden"
              Tooltip={WithTooltip}
            />
            <ProductTabs current={current} />
          </div>
        )}
        <div
          // Measured by the scheduler's bar (~/features/schedule/bar-room).
          data-bar-menu=""
          className={cn(
            "flex shrink-0",
            compact ? null : NARROW,
            tabbed && "max-md:hidden",
          )}
        >
          <ProductMenu
            current={current}
            compact={compact}
            home={pathname === HOME_PATH}
            page={trail?.[0]}
          />
        </div>
        {named}
        {/* After a divider, from md: the product's context, or off the
        products the page's trail. The product names itself in its tab (or,
        below 1360px, the product menu), so nothing here says it again. */}
        {compact ? null : (
          <>
            <span
              aria-hidden="true"
              data-bar-divider=""
              className={cn(
                // The bar's 8px between parts each side of it (L6).
                "hidden h-5 w-px shrink-0 bg-hairline",
                context || trail ? (tabbed ? "md:block" : "block") : null,
                // Where the product menu names the trail's one step, there's
                // nothing after it to set apart (review round 13), Settings
                // too, whose context is a phone's (round 15: a divider after
                // "Settings ⌄" with nothing after it).
                trail?.length === 1 && MENU_NAMES_IT,
              )}
            />
            <Crumb trail={trail} />
          </>
        )}
        {context ? (
          <div
            className={cn(
              // As tall as the controls that arrive in it (the term and plan),
              // so its words don't jump 5px down as they come.
              "flex min-h-7 min-w-0 flex-1 items-center gap-2",
              // Leading the bar, it lines up with the page's text below.
              tabbed && "max-md:pl-1",
              // A page's trail says it from md; this is the phone's.
              trail && "md:hidden",
            )}
          >
            {context}
          </div>
        ) : null}
        {bootContext && !context ? (
          <div className="hidden min-h-7 min-w-0 flex-1 items-center gap-2 [:root[data-boot-account=in]_&]:flex">
            {bootContext}
          </div>
        ) : null}
        {wideContext ? (
          <div className="hidden min-h-7 min-w-0 flex-1 items-center gap-2 md:flex">
            {wideContext}
          </div>
        ) : null}
        {context && !trail ? null : (
          <div
            className={cn(
              "flex min-w-0 flex-1 items-center",
              // Beside a phone's context, the trail's room from md only.
              context && "max-md:hidden",
              // The phone's title, where a wide context stands from md.
              wideContext && "md:hidden",
              // Where a signed-in browser's context stands in its place.
              bootContext &&
                !context &&
                "[:root[data-boot-account=in]_&]:hidden",
            )}
          >
            {titled ? (
              <PhoneTitle
                current={current}
                home={pathname === HOME_PATH}
                title={phoneTitle}
              />
            ) : null}
          </div>
        )}
      </div>
      <div
        // The bar's end is one list for hover, as the product tabs are: the
        // fill glides from the late arrival (the problem count) over the
        // status and Share to the account cluster, which draw none of their
        // own (M1; review round 12: it faded out beside the count and back
        // in at the credits). As wide as what it holds, at the bar's right,
        // so the start's free room is left of it and a late count still
        // comes in at the start's free end, moving nothing (L6).
        data-bar-end=""
        className={cn("flex shrink-0 items-center gap-2", GLIDE_GROUP)}
      >
        <GlideFill deep />
        {arriving ? (
          // Its slot is the end's own part (`contents`), so a slot with
          // nothing to show takes no room and no gap.
          <div data-bar-arriving="" className="contents">
            {arriving}
          </div>
        ) : null}
        <div
          // Where the bar's status starts, which the context beside it never
          // runs under (e2e/shell.spec.ts).
          data-bar-status=""
          className={cn(
            "flex shrink-0 items-center",
            // 8px between its parts (each status, Share, the account
            // cluster), as at the bar's start (docs/RULES.md, L6).
            compact ? "gap-1" : "gap-2",
          )}
        >
          {status}
          {/* After the status, Share's neighbour: one group with it, 4px
            apart, 8px from the status before it. Between the problem count
            and the credits it read as a bullet between two words ("14
            problems ● 25 credits", review round 11), and 8px after the
            credits as their trailing mark ("25 credits ●", round 12). What
            the status holds can change width without moving it
            (docs/RULES.md, L6). A phone's group is its parts. */}
          {(save && !crowded) || share ? (
            <div
              data-share-group=""
              className="flex shrink-0 items-center gap-1 max-md:contents"
            >
              {save && !crowded ? save(false) : null}
              {share}
            </div>
          ) : null}
          {save && crowded ? save(true) : null}
          <AccountCluster
            feedback={feedback}
            pathname={pathname}
            compact={compact}
            crowded={crowded}
            tabbed={tabbed}
          />
        </div>
      </div>
    </header>
  );
}

/**
 * Where you are off the products: Home, Settings and its section, and the
 * site's own pages, so the product menu names every page, "terpsicle /
 * Sign in ⌄" (the owner, review round 14: /signin read "terpsicle ⌄"). The
 * admin's pages say "Admin" after the divider (~/features/site/site-page),
 * and a page that isn't found names none: the Worker draws it at an
 * address of its own, and the page hydrates at the one asked for.
 */
function pageTrail(pathname: string): readonly string[] | null {
  if (pathname === HOME_PATH) return ["Home"];
  // Settings' sections, from the one list of them: Settings › Seat alerts.
  const section = settingsSectionAt(pathname);
  if (section) return ["Settings", section.title];
  if (pathname === "/settings" || pathname.startsWith("/settings/"))
    return ["Settings"];
  const page = SITE_PAGES[pathname.replace(/\/+$/, "")];
  return page ? [page] : null;
}

/** The site's own pages, by their titles. */
const SITE_PAGES: Readonly<Record<string, string>> = {
  "/signin": "Sign in",
  "/auth/test": "Test sign-in",
  "/privacy": "Privacy",
  "/terms": "Terms",
  "/agents": "AI agents",
  "/oauth/consent": "Connect an app",
};

/** The trail's step: a chevron, and nothing for a screen reader. */
function Step() {
  return (
    <ChevronRight
      size={14}
      aria-hidden="true"
      className="shrink-0 text-muted"
    />
  );
}

/**
 * Where you are off the products, from md: Home, or Settings › Seat alerts.
 * On a product the named tab says it (docs/decisions.md, "One top bar on
 * every page").
 */
function Crumb({ trail }: { trail: readonly string[] | null }) {
  if (!trail) return null;
  return (
    <span
      data-crumb=""
      className="hidden min-w-0 items-center gap-1.5 text-sm md:flex"
    >
      {trail.map((step, i) => (
        <span
          key={step}
          className={cn(
            "flex min-w-0 items-center gap-1.5",
            // The first step is the product menu's name where it shows.
            i === 0 && MENU_NAMES_IT,
          )}
        >
          {i > 1 ? <Step /> : null}
          {i === 1 ? (
            <span className={cn("flex", MENU_NAMES_IT)}>
              <Step />
            </span>
          ) : null}
          <span
            className={cn(
              "truncate",
              i === trail.length - 1 ? "emph-heading" : "text-muted",
            )}
          >
            {step}
          </span>
        </span>
      ))}
    </span>
  );
}

/**
 * A phone's bar with no context of its own leads with where you are, at rest
 * and scrolled, so its left side is never empty: the wordmark on Home; the
 * thing you're in where the page names one (a Reviews course's code), as a
 * Label; otherwise the product's mark and name, as a Heading
 * (docs/DESIGN.md §7.8). The page's own title says it to a screen reader.
 */
function PhoneTitle({
  current,
  home,
  title,
}: {
  current: ProductId | null;
  home: boolean;
  title?: ReactNode;
}) {
  const product = PRODUCTS.find((p) => p.id === current);
  if (!home && !product && title === undefined) return null;
  return (
    <span
      aria-hidden="true"
      data-phone-title=""
      className="flex min-w-0 items-center gap-1.5 pl-1 text-sm md:hidden"
    >
      {home ? (
        <Wordmark />
      ) : (
        <>
          {product ? <Mark id={product.id} size={20} /> : null}
          {title !== undefined ? (
            <span className="emph-label truncate">{title}</span>
          ) : product ? (
            <span className="emph-heading truncate">{product.label}</span>
          ) : null}
        </>
      )}
    </span>
  );
}
