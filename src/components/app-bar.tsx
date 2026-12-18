import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { ChevronRight } from "lucide-react";
import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";
import { HOME_PATH, tabBarAt } from "~/core/routing";
import type { FeedbackProduct } from "~/core/schema/feedback";
import { settingsSectionAt } from "~/features/settings/sections";
import { useIsMobile } from "~/hooks/use-media-query";
import { useScrolled } from "~/hooks/use-scrolled";
import { comeOrder, settle, withFloor } from "~/lib/bar-folds";
import {
  BAR_PARTS,
  bandFloor,
  barPageHere,
  crowdFolds,
  floorThresholds,
  rememberBands,
  rememberBar,
  setCrowd,
  setTermFold,
  TERM_FOLDS,
} from "~/lib/boot-hints";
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
// menu holds the theme, Settings and About (docs/PRODUCT-MODEL.md §2.5).
// What doesn't fit gives way in one order, by the page's own bar's room
// (~/features/schedule/bar-room; the owner, review round 16): the chip, the
// product tabs into the product menu, whose trigger names the product
// you're in (so the crumb starts at the context there), Feedback's word,
// "Sign in"'s, and the wordmark's.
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
 * Where the product tabs show, each with its name: wherever this page's bar
 * has room for every name (`data-bar-crowd` under 3, decided from the bar's
 * own room: ~/features/schedule/bar-room; the owner, review round 16:
 * "never a fixed breakpoint"). Folded, the product menu, "terpsicle /
 * Schedule ⌄", in their place: never five marks with no names, and every
 * bar names where you are (the owner, review round 14). Below `md`, the
 * menu (or the phone's tab bar).
 */
const WIDE = "max-md:hidden [:root[data-bar-crowd~='3']_&]:hidden";
const NARROW = "md:hidden md:[:root[data-bar-crowd~='3']_&]:flex";
/**
 * Hidden where the product menu shows (`NARROW`'s complement) and names
 * where you are: the crumb's first step, Home or Settings, says it already
 * (review round 13: one wording, "terpsicle / Home ⌄", on every page).
 */
const MENU_NAMES_IT = "max-md:hidden [:root[data-bar-crowd~='3']_&]:hidden";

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
  levelHere = false,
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
  /**
   * The scheduler's bar decides its own level, with its tabs or its plans
   * control (~/features/schedule/bar-room); a shared plan's, with neither,
   * by its room as every other bar does.
   */
  levelHere?: boolean;
}) {
  // Below `md` the phone's tab bar moves between products, where the page
  // has one: the product menu gives way to the product's context.
  const tabbed = tabBarAt(pathname) !== null;
  const titled = tabbed && !context;
  const scrolled = useScrolled(borderOnScroll || titled);
  const mobile = useIsMobile();
  const crowded = compact || mobile;
  // Its level, from its own room; the scheduler's decides its own, with
  // its tabs (~/features/schedule/bar-room).
  const header = useRef<HTMLElement>(null);
  useBarLevel(header, current === "schedule" && !levelHere);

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
      ref={header}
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
        "flex h-[calc(--spacing(12)+var(--safe-top))] shrink-0 items-center overflow-x-clip border-hairline border-b pt-[calc(var(--safe-top)+1px)] md:border-b-transparent",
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
            className={cn("flex items-center gap-2", WIDE)}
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
            {/* Wherever the bar has room for it, after the scheduler's
            credits the first thing to give way (level 2,
            ~/features/schedule/bar-room). */}
            <EarlyAccessChip
              // On whole pixels, as the bar's controls (L6).
              className="w-whole [:root[data-bar-crowd~='2']_&]:hidden"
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
        folded, the product menu), so nothing here says it again. */}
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
                // "Settings ⌄" with nothing after it; round 16: still
                // there, as `md:block` won over the old breakpoint).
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
        className={cn(
          "flex shrink-0 items-center gap-2",
          GLIDE_GROUP,
          // Shown once its last part has arrived: the page streams, and a
          // first frame painted mid-stream drew the end short (Feedback, the
          // bell, no account yet) and then grew it leftward (CI's Screens,
          // now and then). Until its end marker is in, it keeps its place
          // unseen; nothing moves.
          "[&:not(:has(>[data-bar-end-done]))]:invisible",
        )}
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
        {/* The end marker the bar's end waits for (above). */}
        <span data-bar-end-done="" aria-hidden="true" className="hidden" />
      </div>
    </header>
  );
}

/**
 * How far `bar`'s parts overflow it at its level now: what they'd take
 * whole, every name and word in full, less the bar's own width. Below 0,
 * that much room is free.
 */
function barOverflow(bar: HTMLElement): number {
  const room = bar.getBoundingClientRect().width;
  // A size container's own content gives it no width of its own (the
  // scheduler's plans area, a shared plan's pill in it): measured as any
  // other box for this.
  const containers = [
    ...bar.querySelectorAll<HTMLElement>("[class*='@container']"),
  ];
  for (const el of containers) el.style.containerType = "normal";
  const was = bar.style.width;
  bar.style.width = "max-content";
  const need = bar.getBoundingClientRect().width;
  bar.style.width = was;
  for (const el of containers) el.style.containerType = "";
  return need - room;
}

/**
 * What a bar that has no schedule tabs folds: its parts come back in one
 * order as its room grows, the cheapest first, as many as leave 8px to
 * spare (~/lib/bar-folds; review round 20: Plan's "1 note" icon-only
 * beside 312px of empty bar), measured with each part shown within one
 * layout pass, so words and names show wherever the page's own bar has
 * room for them (the owner, review round 16: "Fold level must come from
 * the room the current page's bar actually has, never a fixed
 * breakpoint"). Decided again as the fonts or what the bar holds change;
 * as the window alone changes, the widths each part shows from stand.
 * Kept per page and band for the next first paint. Below 1024px, at least
 * what the next band folds where it starts (`bandFloor`), so a wider
 * window never shows less; a phone's bar has nothing else of its own to
 * fold. The scheduler's decides its own (`skip`).
 */
function useBarLevel(bar: RefObject<HTMLElement | null>, skip: boolean) {
  useLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    let busy = false;
    // The last decision, and the bar's overflow with each set of folds it
    // measured, at the width it was decided at.
    let last: {
      width: number;
      over: Map<string, number>;
      order: string[];
      from: number[];
      idle: string[];
    } | null = null;
    const ids = Array.from({ length: BAR_PARTS }, (_, i) => `p${i + 1}`);
    const partsOff = (on: readonly string[]) =>
      ids.filter((id) => !on.includes(id)).map((id) => Number(id.slice(1)));
    const decide = () => {
      // While the page's face is coming, what the first paint drew stands:
      // folds decided in the fallback face moved as the face came.
      if (
        skip ||
        busy ||
        !el.isConnected ||
        document.fonts?.status === "loading"
      )
        return;
      busy = true;
      const width = window.innerWidth;
      const page = barPageHere();
      const floor = bandFloor(page, width);
      setTermFold(0);
      if (width < 768) {
        // A phone's bar: what a tablet's folds at 768px.
        setCrowd(floor.parts);
        rememberBar(
          page,
          width,
          floorThresholds(
            Array.from({ length: BAR_PARTS + TERM_FOLDS }, () => 0),
            floor,
          ),
        );
        busy = false;
        watcher.takeRecords();
        return;
      }
      // The decision stands as the window alone changes: with the folds
      // on <html> now, the bar overflows by what it did, less the
      // window's change. Anything else decides it again.
      const then = last?.over.get(crowdFolds().join(" "));
      const stands =
        last !== null &&
        then !== undefined &&
        Math.abs(then - (width - last.width) - barOverflow(el)) < 0.5;
      if (!stands) {
        const over = new Map<string, number>();
        const { order, short, idle } = comeOrder(
          ids.map((id, i) => ({ id, rank: BAR_PARTS - i })),
          (on) => {
            const folds = partsOff(on);
            setCrowd(folds);
            const value = barOverflow(el);
            over.set(folds.join(" "), value);
            return value;
          },
        );
        const { from } = settle(width, short);
        last = { width, over, order, from, idle };
        rememberBands(
          page,
          width,
          floorThresholds(
            [
              ...ids.map((id) => {
                const i = order.indexOf(id);
                return idle.includes(id) || i < 0 ? 0 : (from[i] ?? 0);
              }),
              ...Array.from({ length: TERM_FOLDS }, () => 0),
            ],
            floor,
          ),
        );
      }
      const decided = last;
      if (decided) {
        const on = decided.order.filter(
          (id, i) =>
            width >= (decided.from[i] ?? 0) || decided.idle.includes(id),
        );
        const folds = withFloor(partsOff(on), floor.parts);
        setCrowd(folds);
        // A floor's folds, measured once for the next change.
        const key = folds.join(" ");
        if (!decided.over.has(key))
          decided.over.set(key, barOverflow(el) + (width - decided.width));
      }
      busy = false;
      watcher.takeRecords();
    };
    // What the bar holds arriving or changing (a page's context, the
    // account) decides it again, before the paint.
    const watcher = new MutationObserver(() => {
      last = null;
      decide();
    });
    watcher.observe(el, {
      childList: true,
      subtree: true,
      characterData: true,
    });
    decide();
    const anew = () => {
      last = null;
      decide();
    };
    window.addEventListener("resize", decide);
    document.fonts?.addEventListener("loadingdone", anew);
    return () => {
      watcher.disconnect();
      window.removeEventListener("resize", decide);
      document.fonts?.removeEventListener("loadingdone", anew);
    };
  }, [bar, skip]);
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
