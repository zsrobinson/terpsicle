import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useAccount } from "~/features/auth/account-store";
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

// The family bar's product tabs (docs/COHESION.md §4): every tab its mark
// and its name, all the time, where every name fits beside the rest of the
// bar (./app-bar, from 1360px and while the scheduler's tabs don't need
// the room); narrower, the product menu takes their place, never five
// marks with no names (the owner, review round 14). Nothing opens on hover
// or focus: a tab is the same size whatever the pointer does, so no target
// ever moves under it (docs/RULES.md, R-A). Which of the two is CSS, so
// the first paint is the final one at every width. The one hover fill
// glides between the tabs.
//
// While our Reviews pages are off (REVIEWS_PAGES_ENABLED), the purple tab
// keeps its place and opens PlanetTerp in a new tab, wearing the way-out
// arrow (docs/decisions.md, "Reviews link out to PlanetTerp").

/**
 * The five products as tabs; each a link. The one you're on is navigation's
 * one current look, the hover's own fill and medium words, its mark keeping
 * its color: never its product's tint (docs/RULES.md, C3; the owner, review
 * round 13: two selected looks only). Wearing the fill's own class lets the
 * gliding fill stand in for it (~/ui/glide, M1).
 */
export function ProductTabs({ current }: { current: ProductId | null }) {
  const flags = useAccount((s) => s.flags);
  // Every product is drawn, and Plan's tab, until the account says it's on,
  // shows where the head script found it on (~/lib/boot-hints): the server's
  // bar (Reviews' pages) has no flags, and Todo's tab mustn't jump right
  // when they come.
  const listed = new Set(listedProducts(flags, current).map((p) => p.id));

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
            "flex h-7 w-whole shrink-0 items-center px-1.5 font-medium text-sm text-muted transition-colors hover:text-fg",
            RADIUS.control,
            p.id === current && "bg-hover-weak text-fg",
            listed.has(p.id) ? null : "hidden [:root[data-boot-plan]_&]:flex",
          ),
        };
        const body = (
          <>
            <Mark id={p.id} size={20} />
            <span data-tab-name="">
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
            // PlanetTerp's says more than the name; the others' would
            // only repeat it: the keyboard's alone.
            hover={link.outside}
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
