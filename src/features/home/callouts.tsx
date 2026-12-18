import { Link, type LinkProps } from "@tanstack/react-router";
import { ChevronRight, X } from "lucide-react";
import { useCallback, useId } from "react";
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
import {
  saveSyncedPrefs,
  useAccountPrefsSettled,
  useSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import { track } from "~/lib/analytics";
import type { MarkId } from "~/lib/brand/marks";
import { Button } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow } from "~/ui/list-row";
import { PageSection } from "~/ui/page-section";
import { undoToast } from "~/ui/toast";
import { WithTooltip } from "~/ui/tooltip";
import { HOME_ROW_TARGET, ROW_LINK } from "./section";

// Home's "Set up" group (docs/PRODUCT-MODEL.md §3, "/home"): every product
// you haven't set up, a single-line row each, its mark, what you'd get in a
// few words, and a chevron; the whole row is the one step that sets it up.
// Signed out, signing in leads it. A product that isn't set up has no part
// of its own on Home: it's here instead. Closing a row keeps it closed (a
// synced pref, so every device agrees once you're signed in), with Undo.
// The group is the page's last part, so a row that arrives late (Todo's
// and Chat's need an answer) moves nothing.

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

/** What each row says, where its step goes, and the longer why. */
type Words = {
  mark: MarkId;
  title: string;
  line: string;
  to: LinkProps["to"];
  search?: LinkProps["search"];
};

function wordsFor(
  id: CalloutId,
  context: { today: IsoDate; next: TermId | null; now: TermId | null },
): Words | null {
  switch (id) {
    case "todo":
      return {
        mark: "todo",
        title: "Connect ELMS to see what's due",
        line: "Home shows what's due in each class and how much of it you've done.",
        to: "/todo/connect",
      };
    case "chat":
      return {
        mark: "chat",
        title: "Join your class chat rooms",
        line: "Ask about the homework, find a study group or compare notes with the people in your sections.",
        to: "/chat",
        search: context.now ? { term: context.now } : undefined,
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
        to: "/schedule",
        search: { term: next },
      };
    }
    case "plan":
      return {
        mark: "plan",
        title: "Map out your four years",
        line: "Lay out every semester and see your credits and GenEds add up.",
        to: "/plan",
      };
    case "sign-in":
      return {
        mark: "umbrella",
        title: "Sign in for deadlines, chats and sync",
        line: "Home also shows what's due in each class, your class chats and instructors to review, and your schedules follow you to every device.",
        to: "/signin",
        search: { return: HOME_PATH },
      };
  }
}

/** The "Set up" group: a row for each thing not set up yet. */
export function SetupGroup({
  ids,
  today,
  next,
  now,
}: {
  ids: readonly CalloutId[];
  today: IsoDate;
  next: TermId | null;
  now: TermId | null;
}) {
  const labelId = useId();
  if (ids.length === 0) return null;
  return (
    <PageSection
      size="reading"
      aria-labelledby={labelId}
      title={<span id={labelId}>Set up</span>}
    >
      <div className={`${GLIDE_GROUP} -mx-2`}>
        <GlideFill items="[data-glide-item][data-row-target]" />
        <ul aria-labelledby={labelId}>
          {ids.map((id) => (
            <SetupRow key={id} id={id} today={today} next={next} now={now} />
          ))}
        </ul>
      </div>
    </PageSection>
  );
}

/** One thing to set up: its mark, a few words, and the row is the step. */
function SetupRow({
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
  const words = wordsFor(id, { today, next, now });
  if (!words) return null;
  return (
    <ListRow
      size="reading"
      as="li"
      data-home-callout={id}
      {...HOME_ROW_TARGET}
      className="group/setup relative mx-0 min-h-10"
      lead={<IntegrationLabel product={words.mark} iconOnly />}
      trail={
        <span className="flex items-center gap-1">
          <WithTooltip label="Don't show this again">
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Close "${words.title}"`}
              onClick={dismiss}
              // Over the row's link; shown on hover and focus, always on touch.
              className="relative z-10 text-muted opacity-0 group-hover/setup:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
            >
              <X aria-hidden="true" />
            </Button>
          </WithTooltip>
          <ChevronRight size={16} aria-hidden="true" className="text-muted" />
        </span>
      }
    >
      <WithTooltip label={words.line}>
        <Link
          to={words.to}
          search={words.search}
          onClick={() => track("home_callout_followed", { callout: id })}
          // Wrapped, not cut short, where a phone has no room.
          className={`${ROW_LINK} block text-pretty text-fg`}
        >
          {words.title}
        </Link>
      </WithTooltip>
    </ListRow>
  );
}
