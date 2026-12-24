import { SignedOutPage } from "~/features/auth/signed-out-page";
import { SampleWeek } from "./sample";
import { TODO_PATH } from "./todo-bar";

/** The first visit's headline, signed in or out. */
export const FIRST_TITLE = "See what's due";

/**
 * Todo signed out: the shared template (V3 §3.9), with an example week below
 * it. The Worker draws it too, before the page's code
 * (~/features/site/first-visit).
 */
export function TodoFrontDoor() {
  return (
    <SignedOutPage
      product="todo"
      title={FIRST_TITLE}
      line="Your assignments from ELMS and your own tasks, on the days they're due."
      returnTo={TODO_PATH}
      from="todo"
      example={<SampleWeek />}
    />
  );
}
