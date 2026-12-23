import { Link } from "@tanstack/react-router";
import { cn } from "cn";
import { courseSlug } from "~/core/reviews";
import type { CourseCode } from "~/core/schema";
import { INLINE_LINK } from "./frame";
import { useReviewsRoutes } from "./site";

/** Courses an instructor's status line names. */
const SHOWN = 3;

/** "Taught CMSC351, CMSC250 and 2 more": each code opens its course's page. */
export function TaughtCourses({ courses }: { courses: readonly CourseCode[] }) {
  const routes = useReviewsRoutes();
  // Never "and 1 more": it takes the room its code would.
  const shown = courses.length <= SHOWN + 1 ? courses : courses.slice(0, SHOWN);
  const more = courses.length - shown.length;
  return (
    <span>
      Taught{" "}
      {shown.map((c, i) => (
        <span key={c}>
          {i > 0 ? (i === shown.length - 1 && more === 0 ? " and " : ", ") : ""}
          <Link
            to={routes.page}
            params={{ slug: courseSlug(c) }}
            className={cn("ident", INLINE_LINK)}
          >
            {c}
          </Link>
        </span>
      ))}
      {more > 0 ? ` and ${more} more courses` : null}
    </span>
  );
}
