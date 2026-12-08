import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { useEffect } from "react";
import { Mark } from "~/components/brand/mark";
import { instructorSlug } from "~/core/reviews/slugs";
import { planetTerpUrl } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { listedProducts, productLink } from "~/lib/products";
import { Button } from "~/ui/button";
import { ListRow } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageHeader } from "~/ui/page-header";
import { WithTooltip } from "~/ui/tooltip";
import type { MissingPageData } from "./missing-page-data";
import { SitePage } from "./site-page";

// The missing page (docs/PRODUCT-MODEL.md §3, 25C): a dead address turned
// into the nearest live thing. The closest match first, when the address
// reads like a course or an instructor we have, then the products. The
// match comes from the splat route's loader (./missing-page-data), so it's
// there at first paint or not at all. Drawn without `data` where no loader
// ran (a page someone may not load, the root's fallback): the products alone.

/** A row's one link, answering for the whole row (it's `relative`). */
const ROW_LINK = "after:absolute after:inset-0";

/** The loader's answer, or nothing: the root's fallback gets whatever a 404 thrown elsewhere carried. */
function missingPageData(data: unknown): MissingPageData | null {
  return typeof data === "object" && data !== null && "address" in data
    ? (data as MissingPageData)
    : null;
}

export function NotFoundPage({ data: given }: { data?: unknown }) {
  const data = missingPageData(given);
  // A route's head doesn't apply to the root's not-found page, and the tab
  // should say what happened (WCAG 2.4.2), not just "Terpsicle".
  useEffect(() => {
    document.title = "Page not found · Terpsicle";
  }, []);
  return (
    <SitePage notFound>
      <PageHeader
        title="Nothing's at this address"
        status={
          data?.address ? (
            // A long address wraps here; it never widens the page.
            <span className="ident break-all">{data.address}</span>
          ) : undefined
        }
      />
      {data?.course ? <CourseMatchRow match={data.course} /> : null}
      {data?.instructor ? <InstructorMatchRow match={data.instructor} /> : null}
      <ProductRows />
    </SitePage>
  );
}

function CourseMatchRow({
  match,
}: {
  match: NonNullable<MissingPageData["course"]>;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p>
        Did you mean{" "}
        <strong className="ident font-semibold">{match.code}</strong>,{" "}
        {match.title}?
      </p>
      <WithTooltip label={`Sections and times for ${match.code}`}>
        <Button
          className="w-fit"
          render={
            <Link to="/schedule/course/$code" params={{ code: match.code }} />
          }
        >
          View {match.code}
        </Button>
      </WithTooltip>
    </div>
  );
}

function InstructorMatchRow({
  match,
}: {
  match: NonNullable<MissingPageData["instructor"]>;
}) {
  // While our Reviews pages are off, an instructor's reviews are PlanetTerp's.
  const pages = useAccount((s) => s.flags.reviewsPages);
  return (
    <div className="flex flex-col items-start gap-3">
      <p>
        Did you mean <strong className="font-semibold">{match.name}</strong>?
      </p>
      {pages ? (
        <WithTooltip label={`${match.name}'s reviews and grades`}>
          <Button
            className="w-fit"
            render={
              <Link
                to="/reviews/$slug"
                params={{ slug: instructorSlug(match.id) }}
              />
            }
          >
            View reviews
          </Button>
        </WithTooltip>
      ) : (
        <WithTooltip
          label={`${match.name}'s reviews on PlanetTerp. Opens in a new tab.`}
        >
          <Button
            className="w-fit"
            render={<a href={planetTerpUrl(match.id)} {...OUTSIDE_TAB} />}
          >
            View reviews
            <OutsideArrow />
          </Button>
        </WithTooltip>
      )}
    </div>
  );
}

/** Each product, with its mark and what you'd find there. */
function ProductRows() {
  const flags = useAccount((s) => s.flags);
  return (
    <nav aria-label="Where to go">
      <ul className="-mx-4">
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
              className="relative hover:bg-hover"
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
      </ul>
    </nav>
  );
}
