import { cn } from "cn";
import { Bot, ChevronsUpDown, Info } from "lucide-react";
import { HOME_PATH, STAY_PARAM } from "~/core/routing";
import { useAccount } from "~/features/auth/account-store";
import {
  listedProducts,
  PRODUCTS,
  type ProductId,
  productLink,
} from "~/lib/products";
import {
  ActionMenu,
  ActionMenuLinkItem,
  ActionMenuSeparator,
  ActionMenuText,
} from "~/ui/action-menu";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { Mark } from "./brand/mark";
import { Wordmark } from "./brand/wordmark";
import { EARLY_ACCESS, EARLY_ACCESS_NOTE } from "./early-access";
import { LegalMenuItems } from "./legal-menu-items";

// The product menu, the brand's app switcher (docs/V2.md §1.1, DESIGN.md
// §7.6): where the bar is too narrow for the product tabs (app-bar.tsx),
// from `md` to 1100px, the umbrella and the product you're in open the
// products with their marks; below `md` the phone's tab bar takes its place
// (~/components/tab-bar), except on pages without one (sign-in, admin,
// `/privacy`), where it's the kit's action menu as a sheet. Home leads the
// list, as it leads the phone's tab bar: at these widths the wordmark opens
// this menu instead of going Home. The one you're in has its check and
// medium words, no tint (docs/decisions.md, "Selected has two looks").
// No paths, counts or badges: nothing here pulls you into another product. Then the marketing page at `/?stay`,
// which returning visitors would otherwise skip, and the "Early access"
// note (the bar's chip, which narrower bars don't show). Plain links: the
// shell also renders outside a router (tests), and `/`'s head script needs a
// full load to see ?stay.

/**
 * The trigger's names, the wordmark and the product's: words for a screen
 * reader alone where the scheduler's tabs need their room (level 6).
 */
// The scheduler's bar folds the wordmark's name first (level 6), then the
// product's (level 7), so the product you're in keeps its name the longest
// (~/features/schedule/bar-room; docs/RULES.md, R-A).
// Below 1024px a shared link's bar folds it too: the shared pill's
// "Save a copy" and ✕ need the room (review round 13: at 768px they drew
// under Share), and no level applies there.
const WORDMARK_NAME =
  "flex [:root[data-bar-crowd~='6']_&]:sr-only max-lg:[:root[data-boot-shared]_&]:sr-only";
const HERE_NAME = "flex [:root[data-bar-crowd~='7']_&]:sr-only";

/** What Home holds, as each product's line says what it's for. */
const HOME_HINT = "Today's classes and what's due";

export function ProductMenu({
  compact = false,
  current,
  home = false,
  page,
}: {
  compact?: boolean;
  /** The product you're in; null on Settings and the site's own pages. */
  current: ProductId | null;
  /** You're on Home. */
  home?: boolean;
  /**
   * Where you are off the products ("Home", "Settings"): named where a
   * product would be, so every bar reads "terpsicle / Here ⌄" (review
   * round 13: "terpsicle / Schedule ⌄" on Schedule, "terpsicle ⌄ | Home"
   * on Home).
   */
  page?: string;
}) {
  const flags = useAccount((s) => s.flags);
  const here = PRODUCTS.find((p) => p.id === current) ?? null;
  const hereName = here?.label ?? page;
  return (
    <ActionMenu
      title="Products"
      tooltip="Switch product"
      className="w-[288px]"
      trigger={
        <button
          type="button"
          // As wide as its words, on whole pixels (docs/RULES.md, L6).
          className="-mx-1 flex h-7 w-whole shrink-0 items-center gap-2 px-1 transition-colors hover:bg-hover data-popup-open:bg-hover"
        >
          <Mark id="umbrella" size={20} label="Terpsicle" />
          {/* The scheduler's phone bar keeps its width for the term and
              the plan's name: the umbrella alone opens the menu there. So
              does a scheduler's bar whose schedule tabs need the room
              (levels 6 and 7, ~/features/schedule/bar-room): the wordmark's
              name gives way first, then the product's. */}
          {compact ? null : (
            <span data-menu-name="wordmark" className={WORDMARK_NAME}>
              <Wordmark />
            </span>
          )}
          {hereName && !compact ? (
            <>
              <span aria-hidden="true" className="text-faint">
                /
              </span>
              {here ? <Mark id={here.id} size={20} /> : null}
              <span
                data-menu-name="here"
                className={cn("font-semibold text-sm", HERE_NAME)}
              >
                {hereName}
              </span>
            </>
          ) : null}
          <ChevronsUpDown size={12} aria-hidden="true" className="text-muted" />
        </button>
      }
    >
      <ActionMenuLinkItem
        href={HOME_PATH}
        current={home}
        hint={HOME_HINT}
        icon={<Mark id="umbrella" size={30} className="size-7.5" />}
      >
        <span className="font-semibold">Home</span>
      </ActionMenuLinkItem>
      {listedProducts(flags, current).map((product) => {
        const link = productLink(product, flags, current);
        return (
          <ActionMenuLinkItem
            key={product.id}
            href={link.outside ? undefined : link.href}
            // Reviews while our pages are off: PlanetTerp, in a new tab.
            render={
              link.outside ? <a href={link.href} {...OUTSIDE_TAB} /> : undefined
            }
            tooltip={link.outside ? link.tooltip : undefined}
            current={product.id === current}
            hint={link.outside ? link.hint : product.hint}
            // Sized: menu items shrink unsized icons to 14px. 30px is 3px units.
            icon={<Mark id={product.id} size={30} className="size-7.5" />}
          >
            <span className="inline-flex items-center gap-0.5 font-semibold">
              {product.label}
              {link.outside ? <OutsideArrow /> : null}
            </span>
          </ActionMenuLinkItem>
        );
      })}
      <ActionMenuSeparator />
      <AboutItems />
    </ActionMenu>
  );
}

/**
 * About Terpsicle, Privacy, Terms and the Early access note: the
 * product menu's foot, and the account menu's on a phone, where the tab bar
 * has taken the product menu's place.
 */
export function AboutItems({
  icons = false,
  earlyAccess = true,
}: {
  icons?: boolean;
  /** The early-access note; a desktop's account menu leaves it out (§2.5). */
  earlyAccess?: boolean;
}) {
  return (
    <>
      <ActionMenuLinkItem
        href={`/?${STAY_PARAM}`}
        tooltip="What Terpsicle is, for first visits"
        icon={
          icons ? <Info aria-hidden="true" className="text-muted" /> : undefined
        }
      >
        About Terpsicle
      </ActionMenuLinkItem>
      <ActionMenuLinkItem
        href="/agents"
        tooltip="Connect Claude or another AI agent to Terpsicle's course data"
        icon={
          icons ? <Bot aria-hidden="true" className="text-muted" /> : undefined
        }
      >
        Use with AI agents
      </ActionMenuLinkItem>
      <LegalMenuItems icons={icons} />
      {earlyAccess ? (
        <ActionMenuText className="pt-1 text-xs">
          <span className="font-medium text-fg">{EARLY_ACCESS}:</span>{" "}
          {EARLY_ACCESS_NOTE}
        </ActionMenuText>
      ) : null}
    </>
  );
}
