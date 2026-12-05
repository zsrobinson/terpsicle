import { IntegrationLabel } from "~/components/brand/integration-label";
import { Mark } from "~/components/brand/mark";
import { SCHEDULE_PATH } from "~/core/routing";
import type { CourseCode } from "~/core/schema";
import { useSignInAction } from "~/features/auth/sign-in-panel";
import { EmptyState } from "~/ui/empty-state";
import { PageSection } from "~/ui/page-section";
import { ProductPage } from "~/ui/product-page";

// Chat's front door while you're signed out (V2.md §4.1, §8.6): the kit's
// first visit, then what we keep and what classmates see, before you sign
// in. Sign-in comes back to the same room.

export const CHAT_SIGN_IN_POINTS = [
  "Your rooms come from the classes you add in Schedule: a room for each course, your professor's sections and your section.",
  "Classmates see your name from Google next to what you write, and in each room's people list. There are no profile pictures, and nobody sees your plans.",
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
  const signIn = useSignInAction(returnTo, "chat");
  return (
    <ProductPage width="note">
      <EmptyState
        headingLevel={1}
        mark={<Mark id="chat" size={40} />}
        title="A chat room for every class"
        line={
          course
            ? `Talk with the people in ${course} and your other classes. Sign in to join its room.`
            : "Talk with the people in your classes. Sign in to see your rooms."
        }
        primary={signIn}
      />
      <PageSection title="Before you sign in" className="mt-4">
        <ul className="flex list-disc flex-col gap-2 pl-4 text-muted">
          {CHAT_SIGN_IN_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p className="text-muted text-sm">
          Schedule works without an account, and always will.
        </p>
      </PageSection>
    </ProductPage>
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
