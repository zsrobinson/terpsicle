import { Link } from "@tanstack/react-router";
import { ProductList } from "~/components/product-list";
import { instructorSlug } from "~/core/reviews/slugs";
import { planetTerpUrl } from "~/core/schema";
import { tabTitle } from "~/core/seo/tab-title";
import { useAccount } from "~/features/auth/account-store";
import { useLiveTitle } from "~/hooks/use-live-title";
import { Button } from "~/ui/button";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageHeader } from "~/ui/page-header";
import { ProductPage } from "~/ui/product-page";
import { WithTooltip } from "~/ui/tooltip";
import { useMissingShown } from "./missing";
import type { MissingPageData } from "./missing-page-data";

// The missing page (docs/PRODUCT-MODEL.md §3, 25C): a dead address turned
// into the nearest live thing. The closest match first, when the address
// reads like a course or an instructor we have, then the products. The
// match comes from the splat route's loader (./missing-page-data), so it's
// there at first paint or not at all. Drawn without `data` where no loader
// ran (a page someone may not load, the root's fallback): the products alone.

/** The loader's answer, or nothing: the root's fallback gets whatever a 404 thrown elsewhere carried. */
function missingPageData(data: unknown): MissingPageData | null {
  return typeof data === "object" && data !== null && "address" in data
    ? (data as MissingPageData)
    : null;
}

export function NotFoundPage({ data: given }: { data?: unknown }) {
  const data = missingPageData(given);
  // A 404 thrown under another route, or the root's own, keeps that route's
  // head, and the tab should say what happened (WCAG 2.4.2).
  useLiveTitle(tabTitle("Page not found"));
  useMissingShown();
  return (
    <ProductPage width="text">
      <PageHeader
        size="reading"
        title="Nothing's at this address"
        status={
          <>
            {data?.address ? (
              // A long address wraps here; it never widens the page.
              <span className="ident block break-all">{data.address}</span>
            ) : null}
            We checked every floor of McKeldin.
          </>
        }
      />
      {data?.course ? <CourseMatchRow match={data.course} /> : null}
      {data?.instructor ? <InstructorMatchRow match={data.instructor} /> : null}
      <ProductList />
    </ProductPage>
  );
}

function CourseMatchRow({
  match,
}: {
  match: NonNullable<MissingPageData["course"]>;
}) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm">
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
      <p className="text-sm">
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
