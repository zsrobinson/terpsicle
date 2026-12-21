import { cn } from "cn";
import { useEffect, useId, useState } from "react";
import { HintWords } from "~/components/workbench/canvas-hint";
import {
  chooseHint,
  dismissedHints,
  type HintFacts,
  type HintId,
  hintsDone,
  withHintsDismissed,
} from "~/core/hints";
import {
  saveSyncedPrefs,
  syncedPrefs,
  useAccountPrefsSettled,
  useSyncedPrefs,
} from "~/features/prefs/synced-prefs";
import { useInView } from "~/features/schedule/schedule-view";
import { tabById } from "~/features/schedule/tabs";
import { useIsMobile, usePressWord } from "~/hooks/use-media-query";
import { Button } from "~/ui/button";
import { Kbd } from "~/ui/kbd";
import { RADIUS } from "~/ui/radius";
import { WithTooltip } from "~/ui/tooltip";

// One hint at a time (21B, the owner's pick, 2026-12-07; docs/decisions.md,
// "One hint at a time"): the first time something worth knowing comes up,
// one line in the canvas hint's place with "Got it". Which one, if any, is
// ~/core/hints; this file reads the facts, draws it, and remembers what
// you're done with in the synced prefs, so it's gone on every device.

/** Marks hints done: closed with "Got it", or their advice taken. */
export function finishHints(ids: readonly HintId[]): void {
  // Checked first so a page that keeps reporting the same tab saves nothing.
  if (withHintsDismissed(syncedPrefs(), ids) === syncedPrefs()) return;
  void saveSyncedPrefs((prefs) => withHintsDismissed(prefs, ids));
}

const NONE_DISMISSED: ReadonlySet<string> = new Set();

const hintIds = (key: string): HintId[] =>
  key ? (key.split(" ") as HintId[]) : [];

/**
 * The hint to show over the week, or null. Taking a hint's advice (opening
 * Problems, a walk, Register) finishes it here, wherever the person did it.
 * Null until the account's prefs are read, so a new device doesn't flash a
 * hint closed elsewhere.
 */
export function useOneHint(facts: HintFacts | null): HintId | null {
  const prefs = useSyncedPrefs();
  const settled = useAccountPrefsSettled();
  const dismissed = prefs ? dismissedHints(prefs) : NONE_DISMISSED;
  // A shared plan's Registered marks are the sharer's, not yours.
  const plan = facts && !facts.readOnly ? facts.plan : null;
  // Only what's newly done, as one string, so a tool switch that finishes
  // nothing never renders the calendar.
  const doneKey = useInView(({ tab, drill }) =>
    hintsDone({ tab, drill: drill?.kind ?? null, plan })
      .filter((id) => !dismissed.has(id))
      .join(" "),
  );
  useEffect(() => {
    if (doneKey) finishHints(hintIds(doneKey));
  }, [doneKey]);
  if (!facts || prefs === null || !settled) return null;
  return chooseHint(facts, new Set([...dismissed, ...hintIds(doneKey)]));
}

/** A hint's words, and fewer for a 768px calendar, and fewer still for a 320px phone. */
interface HintText {
  words: string;
  short: string;
  shortest: string;
}

const NUMBER_WORDS = [
  "No",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
];

/**
 * The overlap hint's words, from the count Problems lists (review round 13:
 * "Two things on your week overlap" beside five overlaps in Problems). One
 * overlap is two things; more are counted as Problems counts them.
 */
export function overlapHintWords(overlaps: number): HintText {
  if (overlaps <= 1)
    return {
      words: "Two things on your week overlap. Problems says which.",
      short: "Two things overlap. See Problems.",
      shortest: "Two things overlap.",
    };
  return {
    words: `${NUMBER_WORDS[overlaps] ?? overlaps} overlaps on your week. Problems lists them.`,
    short: `${overlaps} overlaps. See Problems.`,
    shortest: `${overlaps} overlaps.`,
  };
}

/**
 * What a hint says, in plain words: on the card and to a screen reader;
 * and in fewer, for a calendar too narrow for them on one line (768px, a
 * phone; review round 12), where the card says `short`. `overlaps` is the
 * plan's overlaps, as Problems lists them.
 */
function useHintWords(
  id: HintId,
  overlaps: number,
): HintText & { tab?: string } {
  const press = usePressWord();
  const phone = useIsMobile();
  switch (id) {
    case "overlap":
      return {
        ...overlapHintWords(overlaps),
        tab: tabById("problems").shortcut,
      };
    case "walk":
      // Only a tight or not-enough walk is drawn: a pill where it fits its
      // gap, else a warning badge on the class it goes to. Shown only
      // while one is.
      return {
        words: `The pills and warnings on your week are walks with little time. ${press} one for the route.`,
        short: "Pills and warnings are walks with little time.",
        shortest: "Pills and warnings are tight walks.",
      };
    case "class":
      // A phone's tap opens the course; elsewhere a click pops its tools.
      return phone
        ? {
            words: "Tap a class to see its other sections.",
            short: "Tap a class for its sections.",
            shortest: "Tap a class for more.",
          }
        : {
            words: `${press} a class for its sections, color and more.`,
            short: `${press} a class for its sections.`,
            shortest: `${press} a class for more.`,
          };
    case "register":
      return {
        words: "Registered for a class? Check it off in Register.",
        short: "Registered? Check it off in Register.",
        shortest: "Check off classes in Register.",
        tab: tabById("register").shortcut,
      };
  }
}

/**
 * The hint's card content, for `CanvasHint`. "Got it" closes it for good;
 * focus then goes back to the week, not to the page's top.
 */
export function OneHint({ id, overlaps }: { id: HintId; overlaps: number }) {
  const { words, short, shortest, tab } = useHintWords(id, overlaps);
  const wordsId = useId();
  return (
    <div
      data-one-hint={id}
      // Drawn with its words, in one frame: no fade (owner, review round 13).
      className="flex min-w-0 flex-1 items-center gap-2 text-xs"
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-2 shrink-0 border border-hairline-strong",
          RADIUS.dot,
        )}
      />
      <HintWords
        id={wordsId}
        words={
          <>
            {words}
            {tab ? (
              // The rail's shortcut, said as one (a bare "3" beside the
              // words read as a count), only where there's a keyboard to
              // press it: never on a touch screen or a phone, which get the
              // words alone.
              <span
                aria-hidden="true"
                data-hint-shortcut=""
                className="ml-1.5 text-muted max-md:hidden pointer-coarse:hidden"
              >
                Press <Kbd>{tab}</Kbd>
              </span>
            ) : null}
          </>
        }
        short={short}
        shortest={shortest}
      />
      <WithTooltip label="Don't show this hint again">
        <Button
          size="xs"
          variant="outline"
          // Its small size on a phone too, its 44px hit area kept (`hit`):
          // the phone's 32px button made the one-line hint 42px, 8px past
          // the room the week holds for it (review round 12).
          className="max-md:min-h-6"
          aria-describedby={wordsId}
          onClick={(event) => {
            const week = event.currentTarget.closest("section");
            finishHints([id]);
            // The button goes with the hint: hand focus to the week's own
            // stop rather than lose it (WCAG 2.4.3).
            week
              ?.querySelector<HTMLElement>(
                '[data-calendar-scroll][tabindex="0"], [data-calendar-scroll] [tabindex="0"]',
              )
              ?.focus({ preventScroll: true });
          }}
        >
          Got it
        </Button>
      </WithTooltip>
    </div>
  );
}

/** Hints read out on this page already: each is said once, not each time it comes back. */
const announced = new Set<HintId>();

/**
 * Says a new hint to a screen reader, politely. Always on the page while the
 * week is, since a live region that appears with its words often isn't read.
 * A hint that comes back (a course closed again) isn't read out again.
 */
export function OneHintAnnouncer({
  id,
  overlaps,
}: {
  id: HintId | null;
  overlaps: number;
}) {
  const [said, setSaid] = useState<HintId | null>(null);
  useEffect(() => {
    if (id !== null && !announced.has(id)) {
      announced.add(id);
      setSaid(id);
    } else if (id !== said) setSaid(null);
  }, [id, said]);
  return (
    <p className="sr-only" aria-live="polite" aria-atomic="true">
      {said ? <HintSentence id={said} overlaps={overlaps} /> : null}
    </p>
  );
}

function HintSentence({ id, overlaps }: { id: HintId; overlaps: number }) {
  return <>Hint: {useHintWords(id, overlaps).words}</>;
}
