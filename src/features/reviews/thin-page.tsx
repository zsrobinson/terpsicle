import { useEffect } from "react";
import { termLabel } from "~/core/catalog/terms";
import {
  PLANETTERP_HOME,
  planetTerpCourseUrl,
  planetTerpUrl,
} from "~/core/schema/keys";
import { SiteHeader } from "~/features/site/site-page";
import { initAnalytics, track } from "~/lib/analytics";
import { ListRow } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";
import { WithTooltip } from "~/ui/tooltip";
import type { ReviewsHomeData } from "./page-data";
import { ReviewsSearch } from "./search";
import { useYourClasses } from "./to-review";

// Reviews while our own pages are off (docs/PRODUCT-MODEL.md §3, "/reviews";
// the owner, Dec 9: "Make Reviews a thin page inside Terpsicle"): one
// reading page in the frame, so the purple tab no longer leaves the app. It
// hosts no review text and writes nothing (the owner's 10/5 point: no pages
// of our own that just redisplay PlanetTerp). A search over instructors and
// courses, the classes you took, and the most reviewed instructors, each a
// way out to read or write on PlanetTerp.

/** How many of the most reviewed show. */
const MOST_SHOWN = 8;

/** The no-reviews-written set: on PlanetTerp, nothing here knows yours. */
const NONE: ReadonlySet<string> = new Set();

/** A way out to PlanetTerp, as a row's one control. */
function OnPlanetTerp({ href, label }: { href: string; label: string }) {
  return (
    <WithTooltip label={`${label}. Opens PlanetTerp in a new tab.`}>
      <a
        href={href}
        {...OUTSIDE_TAB}
        aria-label={`${label} on PlanetTerp`}
        className="inline-flex shrink-0 items-center gap-1 font-medium text-muted text-xs transition-colors hover:text-fg max-md:min-h-11"
      >
        On PlanetTerp
        <OutsideArrow className="size-3" />
      </a>
    </WithTooltip>
  );
}

function YourClasses() {
  const rows = useYourClasses(NONE);
  // Nothing to say until it's known, and nothing at all with none: the
  // section is for the classes you took, not a prompt.
  if (rows === null || rows.length === 0) return null;
  return (
    <PageSection title="Your classes">
      <ul aria-label="Your classes">
        {rows.map((r) => {
          const who = r.instructor;
          const href =
            r.id !== null ? planetTerpUrl(r.id) : planetTerpCourseUrl(r.course);
          const label = who
            ? `Reviews of ${who} in ${r.course}`
            : `Reviews of ${r.course}`;
          return (
            <ListRow
              key={`${r.course}|${who ?? ""}|${r.termId}`}
              as="li"
              className="px-0"
              secondary={termLabel(r.termId)}
              trail={<OnPlanetTerp href={href} label={label} />}
            >
              {who ? (
                <>
                  {who} <span className="text-muted">in</span>{" "}
                  <span className="ident">{r.course}</span>
                </>
              ) : (
                <span className="ident">{r.course}</span>
              )}
            </ListRow>
          );
        })}
      </ul>
    </PageSection>
  );
}

export function ReviewsThinPage({ data }: { data: ReviewsHomeData }) {
  useEffect(() => {
    void initAnalytics();
    track("reviews_page_viewed", { page: "home" });
  }, []);
  const most = data.mostReviewed.slice(0, MOST_SHOWN);
  return (
    <div className="flex min-h-dvh flex-col bg-bg text-fg">
      <div className="sticky top-0 z-20 bg-bg">
        <SiteHeader />
      </div>
      <ProductPage width="reading" className="gap-6">
        <PageHeader
          title="Reviews"
          status={
            <span>
              Ratings, reviews and grades are{" "}
              <WithTooltip label="PlanetTerp, in a new tab">
                <a
                  href={PLANETTERP_HOME}
                  {...OUTSIDE_TAB}
                  className="text-fg underline underline-offset-2"
                >
                  PlanetTerp's
                  <OutsideArrow className="ml-0.5 inline size-3 align-[-1px]" />
                </a>
              </WithTooltip>
            </span>
          }
        />
        <ReviewsSearch variant="page" outside />
        <YourClasses />
        {most.length > 0 ? (
          <PageSection title="Most reviewed">
            <ul aria-label="Most reviewed">
              {most.map(([slug, name, count, rating]) => (
                <ListRow
                  key={slug}
                  as="li"
                  className="px-0"
                  secondary={
                    rating === null
                      ? `${count} reviews`
                      : `${count} reviews · ${rating.toFixed(1)} average`
                  }
                  trail={
                    <OnPlanetTerp
                      href={planetTerpUrl(slug)}
                      label={`Reviews of ${name}`}
                    />
                  }
                >
                  {name}
                </ListRow>
              ))}
            </ul>
          </PageSection>
        ) : null}
      </ProductPage>
    </div>
  );
}
