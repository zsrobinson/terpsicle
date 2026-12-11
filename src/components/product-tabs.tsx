import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useSyncExternalStore } from "react";
import { useAccount } from "~/features/auth/account-store";
import { useMediaQuery } from "~/hooks/use-media-query";
import { BAR_CROWD_ATTR, crowdLevel } from "~/lib/boot-hints";
import {
  listedProducts,
  PRODUCTS,
  type ProductId,
  productLink,
} from "~/lib/products";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";
import { Mark } from "./brand/mark";

// The family bar's product tabs (docs/COHESION.md §4). Where every name fits
// beside the rest of the bar, every tab shows its mark and its name, all the
// time; narrower, every tab is its mark alone, named by its tooltip (the
// owner, review round 5). Nothing opens on hover or focus: a tab is the
// same size whatever the pointer does, so no target ever moves under it
// (docs/RULES.md, R-A). Which of the two is CSS, so the first paint is the
// final one at every width. The one hover fill glides between the tabs.
//
// While our Reviews pages are off (REVIEWS_PAGES_ENABLED), the purple tab
// keeps its place and opens PlanetTerp in a new tab, wearing the way-out
// arrow (docs/decisions.md, "Reviews link out to PlanetTerp").

/**
 * From here every tab's name fits beside the rest of the scheduler's bar, the
 * most crowded one: measured with "Copy of Plan A" open beside Plan A and
 * Plan B, the open plan's tab, its ⋯ and + stop running under the problem
 * count at 1300px (the term alone fits from 1132px); 1360px leaves 60px for
 * text that sets a little wider elsewhere (CI's ran 7px over at 1300). The chip and the
 * credits wait for 1680px so that holds above it (./app-bar). The class
 * names below spell it out, since Tailwind reads them whole.
 */
const TAB_NAMES_FROM_PX = 1360;
const NAMED_QUERY = `(min-width: ${TAB_NAMES_FROM_PX}px)`;

/** The product you're on wears its soft color, as in the product menu. */
const CURRENT: Record<ProductId, string> = {
  schedule: "aria-[current=page]:bg-product-schedule-soft",
  reviews: "aria-[current=page]:bg-product-reviews-soft",
  chat: "aria-[current=page]:bg-product-chat-soft",
  plan: "aria-[current=page]:bg-product-plan-soft",
  todo: "aria-[current=page]:bg-product-todo-soft",
};

/** The five products as tabs; each a link, the current one tinted. */
export function ProductTabs({ current }: { current: ProductId | null }) {
  const flags = useAccount((s) => s.flags);
  // Every product is drawn, and Plan's tab, until the account says it's on,
  // shows where the head script found it on (~/lib/boot-hints): the server's
  // bar (Reviews' pages) has no flags, and Todo's tab mustn't jump right
  // when they come.
  const listed = new Set(listedProducts(flags, current).map((p) => p.id));
  // Named, a tab's tooltip would only repeat its name: it's the keyboard's
  // alone then. Only the tooltip waits on this, never the layout.
  const wide = useMediaQuery(NAMED_QUERY);
  const collapsed = useNamesCollapsed();
  const named = wide && !collapsed;

  return (
    <nav
      aria-label="Products"
      // Its hover is the bar's start's one gliding fill (./app-bar), which
      // slides on to the term and the plans; the tabs draw none of their own.
      className="flex items-center gap-1"
    >
      {PRODUCTS.map((p) => {
        const link = productLink(p, flags, current);
        const props = {
          "aria-current": p.id === current ? ("page" as const) : undefined,
          "data-product-tab": p.id,
          className: cn(
            // Rhea's tabs trigger at the bar's one height, a 28px pill,
            // `px-1.5` (docs/RULES.md, R1 and L6), on whole pixels.
            "flex h-7 w-whole shrink-0 items-center px-1.5 font-medium text-sm text-muted transition-colors hover:text-fg aria-[current=page]:text-fg",
            RADIUS.control,
            CURRENT[p.id],
            listed.has(p.id) ? null : "hidden [:root[data-boot-plan]_&]:flex",
          ),
        };
        const body = (
          <>
            <Mark id={p.id} size={20} />
            {/* Unseen below the breakpoint, never gone: it's the link's
                name to a screen reader at every width. */}
            <span
              data-tab-name=""
              // Not while the scheduler's tabs need the room
              // (~/features/schedule/bar-room, `data-bar-crowd`).
              className="sr-only min-[1360px]:[:root:not([data-bar-crowd~='2'])_&]:not-sr-only"
            >
              {/* As wide as its words, shown or not: the bar measures it. */}
              <span className="block w-max whitespace-nowrap pr-0.5 pl-1.5">
                {p.label}
                {link.outside ? (
                  <span className="sr-only"> on PlanetTerp</span>
                ) : null}
              </span>
            </span>
            {/* A way out of Terpsicle: the arrow rides the mark's corner,
                or follows the name. */}
            {link.outside ? (
              <OutsideArrow className="-ml-0.5 mb-3 size-2.5 text-muted" />
            ) : null}
          </>
        );
        return (
          <WithTooltip
            key={p.id}
            label={link.outside ? link.tooltip : p.view}
            // PlanetTerp's says more than the name; the others only name it.
            hover={link.outside || !named}
            side="bottom"
          >
            {link.outside ? (
              <a {...props} {...OUTSIDE_TAB} href={link.href}>
                {body}
              </a>
            ) : (
              <Link {...props} to={link.href}>
                {body}
              </Link>
            )}
          </WithTooltip>
        );
      })}
    </nav>
  );
}

/** Calls `onChange` whenever the bar's level on <html> changes. */
function subscribeCrowd(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: [BAR_CROWD_ATTR],
  });
  return () => observer.disconnect();
}

/**
 * Whether the scheduler's tabs took the names' room (`data-bar-crowd` 2 up,
 * ~/features/schedule/bar-room): the tabs are marks then, with tooltips.
 */
function useNamesCollapsed(): boolean {
  return useSyncExternalStore(
    subscribeCrowd,
    () =>
      crowdLevel(document.documentElement.getAttribute(BAR_CROWD_ATTR)) >= 2,
    () => false,
  );
}
