import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { SCHEDULE_PATH } from "~/core/routing";
import type { CourseCode } from "~/core/schema";
import { SignedOutPage } from "~/features/auth/signed-out-page";
import { EmptyState } from "~/ui/empty-state";
import { ProductPage } from "~/ui/product-page";

// Chat while you're signed out (V2.md §4.1, §8.6): the shared signed-out
// template, with what we keep and what classmates see as its "Before you
// sign in" list. Sign-in comes back to the same room.

export const CHAT_SIGN_IN_POINTS = [
  "Your rooms come from the classes you add in Schedule: a room for each course, your professor's sections and your section.",
  "Classmates see your name from Google next to what you write. There are no profile pictures, and nobody sees your schedules or plans.",
  "We keep your messages until the term's rooms close, about ten weeks after classes end, then delete them.",
  "Reporting a message hides it for you, and nobody sees who reported it.",
] as const;

export function SignInMoment({
  returnTo,
  course,
}: {
  returnTo: string;
  /** The course you came to join ("Join CMSC351 chat"), if any. */
  course?: CourseCode;
}) {
  return (
    <SignedOutPage
      product="chat"
      title={course ? `${course} chat` : "Chat rooms for your classes"}
      line={
        course
          ? `Sign in to join ${course}'s room and talk with the people in your classes.`
          : "Sign in to talk with the people in your classes, in a room for each one."
      }
      returnTo={returnTo}
      from="chat"
      before={CHAT_SIGN_IN_POINTS}
      footnote="Schedule works without an account."
    />
  );
}

/** While CHAT_ENABLED is off (production, for now). */
export function ChatClosed() {
  return (
    <ProductPage width="note">
      <EmptyState
        headingLevel={1}
        mark={<Mark id="chat" size={40} />}
        title="Chat isn't open yet"
        line="When it is, you'll talk with the people in your classes here, in rooms for each course and section."
        primary={{
          label: <IntegrationLabel product="schedule" />,
          hint: "Plan your classes",
          to: SCHEDULE_PATH,
        }}
      />
    </ProductPage>
  );
}
