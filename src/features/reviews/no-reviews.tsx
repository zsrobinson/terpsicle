import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { courseSlug } from "~/core/reviews";
import { INLINE_LINK } from "./frame";
import { useDemo, useReviewsRoutes } from "./site";

// A page nobody's reviewed. The demo has samples for a few courses only, so
// there it says the rest is real, and which course to look at instead.

export function NoReviews({
  about,
  children,
}: {
  /** "CMSC351", or an instructor's name. */
  about: string;
  /** What's known instead: why there's nothing else either. */
  children?: ReactNode;
}) {
  const demo = useDemo();
  const routes = useReviewsRoutes();
  if (!demo)
    return (
      <>
        No one's reviewed {about} yet. {children}
      </>
    );
  const [first, second] = demo.sampled.filter((c) => c !== about);
  return (
    <>
      The demo has no sample reviews of {about}. The ratings and grades here are
      real.
      {first && second ? (
        <>
          {" "}
          Try{" "}
          {[first, second].map((code, i) => (
            <span key={code}>
              {i > 0 ? " or " : null}
              <Link
                to={routes.page}
                params={{ slug: courseSlug(code) }}
                className={`ident ${INLINE_LINK}`}
              >
                {code}
              </Link>
            </span>
          ))}{" "}
          to read some.
        </>
      ) : null}
    </>
  );
}
