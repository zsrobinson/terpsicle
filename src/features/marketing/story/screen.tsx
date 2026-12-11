import { cn } from "cn";
import { ChevronDown, Ellipsis, RotateCcw, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Mark } from "~/components/brand/mark";
import { Wordmark } from "~/components/brand/wordmark";
import { LazyTooltip } from "~/components/lazy-tooltip";
import { TABS } from "~/features/schedule/tabs";
import { TERM_TRIGGER } from "~/features/schedule/term-slot";
import { TONE_FILL } from "~/lib/emphasis";
import { Badge } from "~/ui/badge";
import { Button } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { SCREEN_CAPTION } from "../copy";
import { NAME, PRODUCT_ORDER } from "../products";
import { CREDITS, type DemoState, problemsOf, problemWords } from "./plan-a";
import { STEP_PRODUCT, type Stage } from "./stages";
import { Week } from "./week";

// The one product screen that stays while the page scrolls (story.tsx): the
// scheduler with Plan A, the family bar's context and the rail, then
// whatever the current step puts on it (pieces.tsx). Everything here is
// server-rendered at its final size, so nothing moves when the pieces'
// code arrives, and the pieces only ever move with transforms.
//
// It's drawn from the kit the scheduler is (the owner, review round 4: "as
// the scheduler shows it" has to be true): the frame is a container's
// corner, the term its trigger, the plans its tabs, the count its badge,
// the rail's tabs its rows and the classes its blocks. Only what does
// something here (the steps, the count) takes a hover; the rest is a
// picture. The kit's tooltip, select and menus never load up front on `/`
// (scripts/check-bundle.ts), so the picture takes their classes, not them.

/** A step that's current: the hover's fill and medium words (RULES C3). */
const STEP_CURRENT = "bg-hover-weak font-medium text-fg hover:bg-hover-weak";

/**
 * The step whose sample is showing. The hero's stage (0) is the plain week,
 * which is Schedule's sample, so Schedule is current from the first paint
 * (server render included) rather than no step at all.
 */
export function currentStep(stage: Stage): Exclude<Stage, 0> {
  return stage === 0 ? 1 : stage;
}

export function Screen({
  stage,
  state,
  changed,
  pieces,
  onGo,
  onReset,
  onIntent,
}: {
  stage: Stage;
  state: DemoState;
  /** The sample differs from how it started: offer to start over. */
  changed: boolean;
  /** The pieces, once their code has loaded. */
  pieces: ReactNode;
  onGo: (stage: Stage) => void;
  onReset: () => void;
  /** A step button is about to be used: load the pieces now. */
  onIntent: () => void;
}) {
  const problems = problemsOf(state).length;
  return (
    <div className="mk-screen" data-stage={stage}>
      {/* The steps beside the screen, a click away: each one moves the
          page to its words, it doesn't leave it. */}
      <nav
        aria-label="Steps"
        className={cn("mk-stepper flex gap-1", GLIDE_GROUP)}
      >
        {/* One hover fill glides between the steps (4B). */}
        <GlideFill />
        {PRODUCT_ORDER.map((product, i) => {
          const step = (i + 1) as Exclude<Stage, 0>;
          const current = currentStep(stage) === step;
          return (
            <LazyTooltip
              key={product}
              label={`Step ${step} of 5: ${NAME[STEP_PRODUCT[step]]}`}
            >
              <Button
                type="button"
                // The kit's small ghost button, a pill (R1).
                variant="ghost"
                size="sm"
                aria-pressed={current}
                onClick={() => onGo(step)}
                onPointerEnter={onIntent}
                onFocus={onIntent}
                className={cn(
                  "mk-step-button min-w-0",
                  current ? STEP_CURRENT : "font-normal text-muted",
                )}
              >
                <Mark id={product} size={14} className="size-3.5" />
                <span className="truncate">{NAME[product]}</span>
              </Button>
            </LazyTooltip>
          );
        })}
      </nav>
      <div className="mk-stage relative">
        <div
          className={cn(
            // A container's corner (R3), clipping the rail and the week.
            "mk-app relative z-[2] overflow-hidden border border-keyline bg-bg text-fg",
            RADIUS.container,
          )}
        >
          <div className="mk-bar flex items-center gap-2 border-hairline border-b px-3 text-sm">
            <span className="flex shrink-0 items-center gap-2">
              <Mark id="umbrella" size={18} />
              <span className="mk-bar-wide">
                <Wordmark />
              </span>
            </span>
            {/* The term switcher's trigger, as a picture: no hover. */}
            <span
              className={cn(
                "mk-bar-wide mk-bar-term pointer-events-none ml-1 shrink-0 whitespace-nowrap",
                TERM_TRIGGER,
              )}
            >
              Spring 2027
              <ChevronDown data-icon="inline-end" aria-hidden="true" />
            </span>
            <span aria-hidden="true" className="mk-bar-wide text-faint">
              /
            </span>
            {/* The plan tabs (plan-tabs.tsx): the open one raised, with its
                … menu, the other plain. */}
            <span className="flex min-w-0 items-center gap-0.5">
              <span
                data-plan-tab="open"
                className={cn(
                  "flex h-8 shrink-0 items-center gap-1 pr-1 pl-2.5 font-medium",
                  RADIUS.control,
                  "bg-raised shadow-sm ring-1 ring-fg/5 dark:bg-input/30 dark:ring-input",
                )}
              >
                Schedule A
                <span
                  className={cn(
                    "flex size-6 items-center justify-center text-muted",
                    RADIUS.control,
                  )}
                >
                  <Ellipsis size={14} aria-hidden="true" />
                </span>
              </span>
              <span
                data-plan-tab=""
                className={cn(
                  "flex h-8 shrink-0 items-center px-2.5 text-muted",
                  RADIUS.control,
                )}
              >
                Schedule B
              </span>
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              {/* One line, always: where the bar is too narrow for it, it
                  goes whole (.mk-bar-credits), never "16" over "credits"
                  (review round 10). */}
              <span className="mk-bar-wide mk-bar-credits tnum whitespace-nowrap text-muted">
                <span className="font-medium text-fg">{CREDITS}</span> credits
              </span>
              <LazyTooltip label="See what needs attention">
                <button
                  type="button"
                  onClick={() => onGo(1)}
                  onPointerEnter={onIntent}
                  onFocus={onIntent}
                  aria-label={`Schedule A has ${problemWords(problems)}`}
                  // The count is the kit's badge; the button around it is
                  // its target, with the control's corner for its ring.
                  className={cn(
                    "flex h-7 items-center outline-hidden focus-visible:ring-3 focus-visible:ring-ring/30 max-md:hit",
                    RADIUS.control,
                  )}
                >
                  <Badge className={cn("tnum", TONE_FILL.warn)}>
                    <TriangleAlert aria-hidden="true" />
                    {problems}
                    <span className="mk-bar-wide mk-bar-problem-word">
                      {problems === 1 ? "problem" : "problems"}
                    </span>
                  </Badge>
                </button>
              </LazyTooltip>
            </span>
          </div>
          <div className="flex">
            <Rail problemsOpen={stage === 1} problems={problems} />
            <Week state={state} className="min-w-0 flex-1" />
          </div>
        </div>
        {pieces}
      </div>
      <div className="mk-caption flex items-start gap-3 text-muted text-xs">
        <p className="flex-1">{SCREEN_CAPTION}</p>
        {changed ? (
          <LazyTooltip label="Put Schedule A back the way it started">
            <Button variant="ghost" size="sm" onClick={onReset}>
              <RotateCcw aria-hidden="true" />
              Start over
            </Button>
          </LazyTooltip>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The scheduler's rail, as a picture: its tabs, with Problems selected on
 * Schedule's step. It isn't a control here, so it says nothing to a screen
 * reader; the steps above the screen are how to move.
 */
function Rail({
  problemsOpen,
  problems,
}: {
  problemsOpen: boolean;
  problems: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="mk-rail flex shrink-0 flex-col items-center border-hairline border-r bg-panel py-2"
    >
      {TABS.map((tab) => {
        const selected = tab.id === "problems" && problemsOpen;
        const Icon = tab.icon;
        return (
          // The rail's button (~/components/workbench/rail): a row's
          // corner, selected as the hover's fill, medium, with its edge bar.
          <span
            key={tab.id}
            data-rail-tab={tab.id}
            className={cn(
              "relative flex w-[54px] flex-col items-center gap-1 py-2 transition-colors",
              RADIUS.row,
              selected
                ? "bg-hover-weak text-fg before:-left-1 before:absolute before:inset-y-3 before:w-0.5 before:bg-fg"
                : "text-muted",
            )}
          >
            <Icon size={17} strokeWidth={1.75} />
            <span
              className={cn(
                "text-2xs",
                selected ? "font-medium" : "font-normal",
              )}
            >
              {tab.label}
            </span>
            {tab.id === "problems" && problems > 0 ? (
              <span
                className={cn(
                  "tnum absolute top-1 right-2 min-w-4 bg-warn px-1 text-center font-mono text-2xs text-bg leading-4",
                  RADIUS.control,
                )}
              >
                {problems}
              </span>
            ) : null}
          </span>
        );
      })}
    </div>
  );
}
