import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Mark } from "~/components/brand/mark";
import { PanelNote } from "~/components/panel";
import { instructorSlug } from "~/core/reviews";
import type { MyReview } from "~/core/schema";
import { EmptyState } from "~/ui/empty-state";
import { InlineError } from "~/ui/inline-error";
import { PageHeader } from "~/ui/page-header";
import { RowSkeleton } from "~/ui/skeleton";
import { Composer } from "./composer";
import { PAGE_NOTE, ReviewsFrame } from "./frame";
import { useReviewsLevel, useSignedIn } from "./level";
import { OwnReviewCard, ReviewRows } from "./review-card";
import { useReviews } from "./reviews-store";
import { SignInHere } from "./sign-in-prompt";
import { useReviewsRoutes } from "./site";

// /reviews/mine (V2 §1.1): everything you've written and where each stands:
// posted, waiting for a person, not posted (and why), or hidden after
// reports. Only you ever see this page's words.

export function MyReviewsPage() {
  const level = useReviewsLevel();
  const signedIn = useSignedIn();
  const mine = useReviews((s) => s.mine);
  const loadMine = useReviews((s) => s.loadMine);
  const deleting = useReviews((s) => s.deleting);
  const routes = useReviewsRoutes();
  const [editing, setEditing] = useState<MyReview | null>(null);

  useEffect(() => {
    if (signedIn === true && (level === "read" || level === "on"))
      void loadMine();
  }, [signedIn, level, loadMine]);

  const reviews =
    mine.status === "ready" ? mine.reviews.filter((r) => !deleting[r.id]) : [];

  return (
    <ReviewsFrame>
      <PageHeader
        size="reading"
        title="Your reviews"
        status="Readers never see who wrote a review. This page is only for you."
      />
      {signedIn === "loading" || level === "loading" ? (
        <RowSkeleton rows={2} inset={false} label="Loading your reviews" />
      ) : level === "off" ? (
        <PanelNote className={PAGE_NOTE}>Reviews isn't open yet.</PanelNote>
      ) : !signedIn ? (
        <SignInHere>
          Sign in with your UMD account to see the reviews you've written.
        </SignInHere>
      ) : mine.status === "error" ? (
        <InlineError
          message="Couldn't load your reviews. Check your connection."
          onRetry={() => void loadMine()}
        />
      ) : mine.status !== "ready" ? (
        <RowSkeleton rows={2} inset={false} label="Loading your reviews" />
      ) : reviews.length === 0 ? (
        <EmptyState
          mark={<Mark id="reviews" size={40} />}
          title="No reviews yet"
          line="Find the course you took, then pick your instructor to write one."
          primary={{
            label: "Find a course",
            to: routes.home,
            hint: "Find the course you took",
          }}
          className="pt-2"
        />
      ) : (
        <ReviewRows>
          {reviews.map((r) => (
            <OwnReviewCard
              key={r.id}
              review={r}
              level={level}
              showCourse={false}
              onEdit={setEditing}
              about={
                <Link
                  to={routes.page}
                  params={{ slug: instructorSlug(r.instructorId) }}
                  search={{ course: r.course }}
                  className="hit hover:underline"
                >
                  {r.instructorName} in{" "}
                  <span className="ident">{r.course}</span>
                </Link>
              }
            />
          ))}
        </ReviewRows>
      )}
      {editing ? (
        <Composer
          key={editing.id}
          subject={{
            instructors: [
              { id: editing.instructorId, name: editing.reviewedName },
            ],
            courses: [editing.course],
            instructor: editing.reviewedName,
            course: editing.course,
          }}
          editing={editing}
          draft={null}
          onDraft={() => {}}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </ReviewsFrame>
  );
}
