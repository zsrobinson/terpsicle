import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { courseSlug, instructorSlug, type Suggestion } from "~/core/reviews";
import { Button } from "~/ui/button";
import { ListRow, ROW_COVER, RowList } from "~/ui/list-row";
import { PageHeader } from "~/ui/page-header";
import { PageSection } from "~/ui/page-section";
import { WithTooltip } from "~/ui/tooltip";
import { ReviewsFrame } from "./frame";
import { useDemo, useReviewsRoutes } from "./site";

// An instructor or course page nobody publishes (a mistyped link, or an old
// one): a real 404 from the server, with what they may have meant.

/** What the route's loader put in `notFound({ data })`. */
export interface ReviewsNotFoundData {
  what: "instructor" | "course";
  suggestions: Suggestion[];
}

function isNotFoundData(data: unknown): data is ReviewsNotFoundData {
  return (
    typeof data === "object" &&
    data !== null &&
    Array.isArray((data as { suggestions?: unknown }).suggestions)
  );
}

export function ReviewsNotFound({ data }: { data: unknown }) {
  const found = isNotFoundData(data) ? data : null;
  const suggestions = found?.suggestions ?? [];
  const what = found?.what ?? "instructor";
  const demo = useDemo() !== null;
  const routes = useReviewsRoutes();
  return (
    <ReviewsFrame>
      <PageHeader
        size="reading"
        title={
          what === "instructor" ? "Instructor not found" : "Course not found"
        }
        status={
          demo
            ? "The demo has CHEM, CMSC, ECON and MATH courses, and who's taught them."
            : what === "instructor"
              ? "We don't know an instructor at this address."
              : "No UMD course we know has this code."
        }
      />
      {/* The same shape as every page we don't have: say so, then the way on. */}
      <WithTooltip label="Search every UMD instructor and course">
        <Button size="lg" className="w-fit" render={<Link to={routes.home} />}>
          Search reviews
        </Button>
      </WithTooltip>
      {suggestions.length > 0 ? (
        <PageSection size="reading" title="Did you mean">
          <RowList as="ul" edge="column">
            {suggestions.map((s) => (
              <ListRow
                key={s.kind === "course" ? s.code : s.id}
                as="li"
                className="hover:bg-hover"
              >
                <Link
                  to={routes.page}
                  params={{
                    slug:
                      s.kind === "course"
                        ? courseSlug(s.code)
                        : instructorSlug(s.id),
                  }}
                  className={cn(ROW_COVER, "block truncate font-medium")}
                >
                  {s.label}
                </Link>
              </ListRow>
            ))}
          </RowList>
        </PageSection>
      ) : null}
    </ReviewsFrame>
  );
}
