import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect } from "react";
import { ClassFacts, ClassName } from "~/components/class-row";
import {
  PLANETTERP_HOME,
  planetTerpCourseUrl,
  planetTerpUrl,
} from "~/core/schema/keys";
import { useClassTitles } from "~/features/home/class-titles";
import { SiteHeader, StayingBar } from "~/features/site/site-page";
import { initAnalytics, track } from "~/lib/analytics";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { OUTSIDE_TAB, OutsideArrow } from "~/ui/outside-link";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";
import { WithTooltip } from "~/ui/tooltip";
import type { ReviewsHomeData } from "./page-data";
import { ReviewsSearch } from "./search";
import { useYourClasses } from "./to-review";
import { useClassesTaken } from "./your-classes";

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

/**
 * A row's one action, a way out to PlanetTerp, is the whole row (RULES §8):
 * its words are the link, stretched over the row, and "On PlanetTerp ↗" at
 * its end says where it goes (review of the thin page: only the small
 * trailing words worked, 575px from the name).
 */
function OutRow({
  href,
  label,
  secondary,
  children,
}: {
  href: string;
  label: string;
  secondary: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListRow
      as="li"
      className="relative"
      secondary={secondary}
      trail={
        <span
          aria-hidden="true"
          className="inline-flex shrink-0 items-center gap-1 text-muted text-xs"
        >
          On PlanetTerp
          <OutsideArrow className="size-3" />
        </span>
      }
    >
      <WithTooltip label="Opens in a new tab">
        <a
          href={href}
          {...OUTSIDE_TAB}
          aria-label={`${label} on PlanetTerp`}
          className={ROW_COVER}
        >
          {children}
        </a>
      </WithTooltip>
    </ListRow>
  );
}

function YourClasses() {
  const rows = useYourClasses(useClassesTaken(), NONE);
  const titleOf = useClassTitles(rows);
  // Nothing to say until it's known, and nothing at all with none: the
  // section is for the classes you took, not a prompt.
  if (rows === null || rows.length === 0) return null;
  return (
    <PageSection size="reading" title="Your classes">
      <RowList as="ul" aria-label="Your classes" edge="column" divided>
        {rows.map((r) => {
          const who = r.instructor;
          const title = titleOf(r.course);
          const href =
            r.id !== null ? planetTerpUrl(r.id) : planetTerpCourseUrl(r.course);
          const label = who
            ? `Reviews of ${who} in ${r.course}`
            : `Reviews of ${r.course}`;
          return (
            <OutRow
              key={`${r.course}|${who ?? ""}|${r.termId}`}
              href={href}
              label={label}
              secondary={<ClassFacts {...r} title={title} />}
            >
              <ClassName {...r} title={title} />
            </OutRow>
          );
        })}
      </RowList>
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
    <div className="flex min-h-dvh flex-col bg-bg text-fg md:bg-chrome">
      <StayingBar>
        <SiteHeader />
      </StayingBar>
      <ProductPage width="text">
        <PageHeader
          size="reading"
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
              . Curious what they'd look like here?{" "}
              <Link
                to="/reviews/demo"
                className="text-fg underline underline-offset-2"
              >
                See a demo
              </Link>
            </span>
          }
        />
        <ReviewsSearch variant="page" outside />
        <YourClasses />
        {most.length > 0 ? (
          <PageSection size="reading" title="Most reviewed">
            <RowList as="ul" aria-label="Most reviewed" edge="column" divided>
              {most.map(([slug, name, count, rating]) => (
                <OutRow
                  key={slug}
                  href={planetTerpUrl(slug)}
                  label={`Reviews of ${name}`}
                  secondary={
                    rating === null
                      ? `${count} reviews`
                      : `${count} reviews · ${rating.toFixed(1)} rating`
                  }
                >
                  {name}
                </OutRow>
              ))}
            </RowList>
          </PageSection>
        ) : null}
      </ProductPage>
    </div>
  );
}
