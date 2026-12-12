import { Link, type LinkProps } from "@tanstack/react-router";
import { cn } from "cn";
import { X } from "lucide-react";
import { type ReactNode, useCallback, useId } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { termLabel } from "~/core/catalog/terms";
import {
  type CalloutId,
  dismissedCallouts,
  inRegistrationSeason,
  withCalloutDismissed,
} from "~/core/home";
import { HOME_PATH } from "~/core/routing";
import type { IsoDate, TermId } from "~/core/schema";
import { GoogleSignIn } from "~/features/auth/sign-in-panel";
import {
  saveSyncedPrefs,
  useAccountPrefsSettled,
  useSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import { track } from "~/lib/analytics";
import type { MarkId } from "~/lib/brand/marks";
import { Button } from "~/ui/button";
import { RADIUS } from "~/ui/radius";
import { undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";

// Home's callouts (docs/PRODUCT-MODEL.md §3, "/home"): at most one setup
// callout, for a product you haven't set up, saying what you'd see and
// linking to the one step that sets it up, its button the page's one
// filled button; or, signed out, the one that says what signing in adds.
// Which setup callout is the page's, decided before it paints (~/core/home
// `calloutThisVisit`). Closing one keeps it closed (a synced pref, so every
// device agrees once you're signed in), with Undo.

/** The callouts you've closed; null until they can be read (the account's, signed in). */
export function useDismissedCallouts(): ReadonlySet<string> | null {
  const prefs = useSyncedPrefs();
  const settled = useAccountPrefsSettled();
  if (prefs === null || !settled) return null;
  return dismissedCallouts(prefs);
}

/** One toast for callouts: closing another replaces the last one's Undo. */
const CALLOUT_TOAST_ID = "home-callout";

function useDismiss(id: CalloutId): () => void {
  return useCallback(() => {
    track("home_callout_dismissed", { callout: id });
    void saveSyncedPrefs((p) => withCalloutDismissed(p, id, true));
    undoToast({
      id: CALLOUT_TOAST_ID,
      message: "You won't see that on Home again",
      tooltip: "Show it again",
      onUndo: () =>
        void saveSyncedPrefs((p) => withCalloutDismissed(p, id, false)),
    });
  }, [id]);
}

/** What each callout says, and its one step. */
type Words = {
  mark: MarkId;
  title: string;
  line: string;
  action: ReactNode;
};

/** The one step, as the kit's filled button: a link into the product. */
function StepLink({
  id,
  label,
  hint,
  to,
  search,
}: {
  id: CalloutId;
  /** A way into another product says it with the product's mark. */
  label: ReactNode;
  /** Its tooltip: where it goes. */
  hint: string;
  to: LinkProps["to"];
  search?: LinkProps["search"];
}) {
  return (
    <WithTooltip label={hint}>
      <Button
        className="w-fit"
        render={
          <Link
            to={to}
            search={search}
            onClick={() => track("home_callout_followed", { callout: id })}
          />
        }
      >
        {label}
      </Button>
    </WithTooltip>
  );
}

function wordsFor(
  id: CalloutId,
  context: { today: IsoDate; next: TermId | null; now: TermId | null },
): Words | null {
  switch (id) {
    case "todo":
      return {
        mark: "todo",
        title: "See this week's assignments here",
        line: "Connect your ELMS calendar, and Home shows what's due in each class and how much of it you've done.",
        action: (
          <StepLink
            id={id}
            label="Connect ELMS"
            hint="Paste your ELMS calendar link in Todo"
            to="/todo/connect"
          />
        ),
      };
    case "chat":
      return {
        mark: "chat",
        title: "Every class has a chat room",
        line: "Ask about the homework, find a study group or compare notes with the people in your sections.",
        action: (
          <StepLink
            id={id}
            label={<IntegrationLabel product="chat" />}
            hint="Your class chats"
            to="/chat"
            search={context.now ? { term: context.now } : undefined}
          />
        ),
      };
    case "next-term": {
      const next = context.next;
      if (next === null) return null;
      const term = termLabel(next);
      return {
        mark: "schedule",
        title: `Build your ${term} schedule`,
        line: inRegistrationSeason(context.today, next)
          ? "Registration's coming up. Pick your sections, see what fits your week and watch full ones for an open seat."
          : "Pick your sections, see what fits your week, and walk into registration with a schedule.",
        action: (
          <StepLink
            id={id}
            label={<IntegrationLabel product="schedule" />}
            hint={`Open Schedule for ${term}`}
            to="/schedule"
            search={{ term: next }}
          />
        ),
      };
    }
    case "plan":
      return {
        mark: "plan",
        title: "Map out your four years",
        line: "Lay out every semester and see your credits and GenEds add up. Start from your transcript or a sample plan.",
        action: (
          <StepLink
            id={id}
            label="Start a four-year plan"
            hint="Open Plan"
            to="/plan"
          />
        ),
      };
    case "sign-in":
      return {
        mark: "umbrella",
        title: "Sign in for more",
        line: "Sign in and Home also shows what's due in each class, your class chats and instructors to review, and your schedules follow you to every device.",
        action: (
          <GoogleSignIn
            returnTo={HOME_PATH}
            from="home"
            onStart={() => track("home_callout_followed", { callout: id })}
          />
        ),
      };
  }
}

/** One callout: the product's mark, what you'd get, its step, and Close. */
export function HomeCallout({
  id,
  today,
  next,
  now,
}: {
  id: CalloutId;
  today: IsoDate;
  next: TermId | null;
  now: TermId | null;
}) {
  const dismiss = useDismiss(id);
  const titleId = useId();
  const words = wordsFor(id, { today, next, now });
  if (!words) return null;
  return (
    // A hairline, not a Card's keyline and offset: the box isn't what you
    // press, its one button is, and a suggestion stays quieter than what
    // Home shows of what you've set up (UX-PRINCIPLES §2, the weakest
    // grouping that works).
    // biome-ignore lint/a11y/useSemanticElements: a <section> would take SplitLayout's first-section rule, made for PageSections.
    <div
      role="region"
      aria-labelledby={titleId}
      data-home-callout={id}
      // Narrow in rem (a phone at large text), the mark goes (the title says
      // it), so the words aren't a word a line beside it and Close.
      className={cn(
        "@container flex items-start gap-3 bg-raised p-4 shadow-offset ring-1 ring-keyline",
        RADIUS.container,
      )}
    >
      <IntegrationLabel
        product={words.mark}
        iconOnly
        className="mt-px @max-[18rem]:hidden"
      />
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex flex-col gap-0.5">
          <h2 id={titleId} className="emph-heading text-sm">
            {words.title}
          </h2>
          {/* A readable line in Now's wide column. */}
          <p className="emph-secondary max-w-[62ch] text-pretty text-xs">
            {words.line}
          </p>
        </div>
        {words.action}
      </div>
      <WithTooltip label="Don't show this again">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Close "${words.title}"`}
          onClick={dismiss}
          className="-mt-1.5 -mr-1.5"
        >
          <X aria-hidden="true" />
        </Button>
      </WithTooltip>
    </div>
  );
}
