import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useAccount } from "~/features/auth/account-store";
import { listedProducts, productLink } from "~/lib/products";
import { ListRow, RowList } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { WithTooltip } from "~/ui/tooltip";
import { Mark } from "./brand/mark";

// The products as a page's list: the product menu (./product-menu) laid
// out on a page, for a page that has nowhere else to send you (the missing
// page). The shell's, not a feature's, like the menu: each product's 30px
// mark beside its name and what it's for, never a pull into one product.

/** A row's one link, answering for the whole row (it's `relative`). */
const ROW_LINK = "after:absolute after:inset-0";

/** Each product, with its mark and what you'd find there. */
export function ProductList() {
  const flags = useAccount((s) => s.flags);
  // Which products are listed waits for the account's flags (or what this
  // browser last saw of them): drawn before, the list grew a row as they
  // came and moved 58px (review round 18, the missing page). Nothing is
  // under it, so drawing it then moves nothing.
  const known = useAccount(
    (s) => s.status !== "loading" || s.lastKnown !== null,
  );
  if (!known) return null;
  return (
    <nav aria-label="Where to go">
      <RowList as="ul" className="-mx-4">
        {listedProducts(flags, null).map((product) => {
          const link = productLink(product, flags, null);
          const words = (
            <span className="inline-flex items-center gap-0.5">
              {product.label}
              {link.outside ? <OutsideArrow /> : null}
            </span>
          );
          return (
            <ListRow
              key={product.id}
              as="li"
              className="hover:bg-hover"
              lead={<Mark id={product.id} size={30} className="size-7.5" />}
              secondary={link.outside ? link.hint : product.hint}
            >
              <WithTooltip label={link.outside ? link.tooltip : product.hint}>
                {link.outside ? (
                  <a
                    href={link.href}
                    {...OUTSIDE_TAB}
                    className={cn(ROW_LINK, "emph-label")}
                  >
                    {words}
                  </a>
                ) : (
                  <Link to={link.href} className={cn(ROW_LINK, "emph-label")}>
                    {words}
                  </Link>
                )}
              </WithTooltip>
            </ListRow>
          );
        })}
      </RowList>
    </nav>
  );
}
