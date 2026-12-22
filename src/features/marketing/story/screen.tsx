import { cn } from "cn";
import { ChevronDown, Ellipsis, Plus, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { Mark } from "~/components/brand/mark";
import { Wordmark } from "~/components/brand/wordmark";
import { LazyTooltip } from "~/components/lazy-tooltip";
import {
  PROBLEMS_CHIP_CLASS,
  PROBLEMS_TONE_CLASS,
  problemsLook,
} from "~/components/workbench/problems-face";
import {
  CountBadge,
  RailFace,
  railButtonClass,
} from "~/components/workbench/rail-face";
import { PROBLEM_SEVERITY, type Severity } from "~/core/schema/problems";
import { PLAN_TAB_OPEN, planTabWords } from "~/features/schedule/plan-tab-face";
import { TABS } from "~/features/schedule/tabs";
import { TERM_TRIGGER } from "~/features/schedule/term-slot";
import { Button, buttonVariants } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { RADIUS } from "~/ui/radius";
import { SCREEN_CAPTION } from "../copy";
import { NAME, PRODUCT_ORDER } from "../products";
import { type DemoState, problemsOf, problemWords } from "./plan-a";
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

/** A step that's current: the hover's fill and medium words (RULES §8). */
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
  const found = problemsOf(state);
  const problems = found.length;
  // The chip's tone and glyph as the app's bar works them out: each
  // problem's kind has the app's severity (~/core/schema/problems).
  const severities: readonly Severity[] = found.map(
    (p) => PROBLEM_SEVERITY[p.id],
  );
  const chip = problemsLook({
    error: severities.filter((v) => v === "error").length,
    warning: severities.filter((v) => v === "warning").length,
    info: severities.filter((v) => v === "info").length,
  });
  return (
    <div className="mk-screen" data-stage={stage}>
      <div className="mk-stepper flex items-center gap-2">
        {/* The steps beside the screen, a click away: each one moves the
            page to its words, it doesn't leave it. */}
        <nav
          aria-label="Steps"
          className={cn("flex min-w-0 flex-1 gap-1", GLIDE_GROUP)}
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
                  // The kit's small ghost button.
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
        {/* Up here, not under the screen: a toast's Undo comes to the
            window's foot, and covered it on a short laptop. */}
        {changed ? (
          <LazyTooltip label="Put Schedule A back the way it started">
            <Button
              variant="ghost"
              size="sm"
              onClick={onReset}
              className="mk-start-over shrink-0 text-muted"
            >
              <RotateCcw aria-hidden="true" />
              Start over
            </Button>
          </LazyTooltip>
        ) : null}
      </div>
      <div className="mk-stage relative">
        <div
          // What a link into the app grows from (~/lib/view-transition).
          data-vt-sample=""
          className={cn(
            // A container's corner (RULES §3), clipping the rail and the week.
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
            {/* The bar's one rule (~/components/app-bar), before the term. */}
            <span
              aria-hidden="true"
              className="mk-bar-wide ml-1 h-5 w-px shrink-0 bg-hairline"
            />
            {/* The term switcher's trigger, as a picture: no hover. */}
            <span
              className={cn(
                "mk-bar-wide mk-bar-term pointer-events-none shrink-0 whitespace-nowrap",
                TERM_TRIGGER,
              )}
            >
              Spring 2027
              <ChevronDown data-icon="inline-end" aria-hidden="true" />
            </span>
            {/* The plan tabs (plan-tabs.tsx): 28px pills, the open one
                raised, the other plain, then the bar's one ⋯ (the open
                schedule's options) and + (a new one), as the app has them
                since review round 13. */}
            <span className="flex min-w-0 items-center gap-1">
              <span
                data-plan-tab="open"
                className={cn(
                  "flex h-7 shrink-0 items-center px-2.5",
                  RADIUS.control,
                  PLAN_TAB_OPEN,
                  planTabWords(true),
                )}
              >
                Schedule A
              </span>
              <span
                data-plan-tab=""
                className={cn(
                  "flex h-7 shrink-0 items-center px-2.5",
                  RADIUS.control,
                  planTabWords(false),
                )}
              >
                Schedule B
              </span>
              <span
                data-plan-more=""
                className={cn(
                  buttonVariants({ variant: "ghost", size: "icon-sm" }),
                  "pointer-events-none shrink-0 text-muted",
                )}
              >
                <Ellipsis size={16} aria-hidden="true" />
              </span>
              <span
                className={cn(
                  buttonVariants({ variant: "ghost", size: "icon-sm" }),
                  "pointer-events-none shrink-0 text-muted",
                )}
              >
                <Plus size={16} aria-hidden="true" />
              </span>
            </span>
            <span className="ml-auto flex shrink-0 items-center gap-2">
              {/* The bar's problems chip (~/components/workbench/status):
                  its glyph and count in the tone of the worst problem,
                  amber for warnings, a 28px pill; no credits beside it,
                  which the app's bar no longer shows (review round 14). */}
              <LazyTooltip label="See what needs attention">
                <button
                  type="button"
                  onClick={() => onGo(1)}
                  onPointerEnter={onIntent}
                  onFocus={onIntent}
                  aria-label={`Schedule A has ${problemWords(problems)}`}
                  data-problems-chip=""
                  className={cn(
                    "tnum finger:hit",
                    PROBLEMS_CHIP_CLASS,
                    PROBLEMS_TONE_CLASS[chip.tone],
                  )}
                >
                  <chip.Icon
                    size={14}
                    aria-hidden="true"
                    className="shrink-0"
                  />
                  {problems}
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
      <p className="mk-caption text-muted text-xs">{SCREEN_CAPTION}</p>
    </div>
  );
}

/**
 * The scheduler's rail, as a picture: its tabs, with Problems selected on
 * Schedule's step, drawn with the rail's own face (~/components/workbench/
 * rail-face), so it can't drift from the app's (review round 14). It isn't
 * a control here, so it says nothing to a screen reader and takes no
 * hover; the steps above the screen are how to move.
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
      className="mk-rail pointer-events-none flex shrink-0 flex-col items-center gap-1 border-hairline border-r bg-panel py-2"
    >
      {TABS.map((tab) => {
        const selected = tab.id === "problems" && problemsOpen;
        return (
          <span
            key={tab.id}
            data-rail-tab={tab.id}
            className={railButtonClass({ selected, current: selected })}
          >
            <RailFace
              icon={tab.icon}
              label={tab.label}
              selected={selected}
              badge={
                tab.id === "problems" ? (
                  <CountBadge count={problems} tone="warn" />
                ) : null
              }
            />
          </span>
        );
      })}
    </div>
  );
}
