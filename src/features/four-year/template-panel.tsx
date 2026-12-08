import type { ErrorComponentProps } from "@tanstack/react-router";
import { cn } from "cn";
import { ExternalLink } from "lucide-react";
import { useId } from "react";
import {
  templateCredits,
  templateFit,
  templateFitSentence,
} from "~/core/four-year/templates";
import { fourYearTermLabel, semesterIds } from "~/core/four-year/terms";
import type {
  FourYearTemplate,
  FourYearTemplateEntry,
} from "~/core/schema/four-year";
import { RouteError } from "~/features/site/route-states";
import { Button } from "~/ui/button";
import { Card } from "~/ui/card";
import { WithTooltip } from "~/ui/tooltip";
import {
  applyTemplate,
  chooseEmptySemesters,
  newDocFromTemplate,
  setFirstTerm,
} from "./actions";
import { FirstTermSelect } from "./first-term-select";
import { useModel, usePlanNav } from "./model";
import { PlanView } from "./views";
import { showBoard } from "./workbench-store";

// The Samples tab (`?tab=templates`, docs/V3.md §2.11): a major's courses
// laid out semester by semester, credited to where they come from. Adding
// one fills the plan's empty semesters from its first, and never moves,
// replaces or removes anything already there; Undo takes it back whole.

/** A block in the preview: a course code, or a dashed placeholder like the board's. */
function Chip({ entry }: { entry: FourYearTemplateEntry }) {
  if (entry.kind === "course")
    return (
      <li className="ident rounded-md border border-hairline-strong bg-panel px-1 text-xs">
        {entry.code}
      </li>
    );
  // As the board writes it: a pattern's code, or "Any DSHU course" in
  // words with the GenEd's code in mono (a sentence never is).
  return (
    <li className="rounded-md border border-hairline-strong border-dashed px-1 text-muted text-xs">
      {entry.wildcard.kind === "pattern" ? (
        <span className="ident">{entry.wildcard.pattern}</span>
      ) : (
        <span>
          Any <span className="ident">{entry.wildcard.code}</span> course
        </span>
      )}
    </li>
  );
}

function StartsIn() {
  const { doc, today } = useModel();
  return (
    <FirstTermSelect
      label="Your four-year plan starts in"
      tooltip="Sample plans count semesters from here"
      value={doc.firstTermId}
      today={today}
      onChange={(term) => setFirstTerm(doc, term)}
    />
  );
}

function TemplateCard({ template }: { template: FourYearTemplate }) {
  const { doc } = useModel();
  const nav = usePlanNav();
  const headingId = useId();
  const terms = semesterIds(doc.firstTermId);
  const fit = templateFit(doc, template);
  const kept = new Set<string>(fit.keeps);
  const credits = templateCredits(template);
  const add = () => {
    if (!applyTemplate(doc, template)) return;
    // The semesters are the result: show them, from the top on a phone.
    nav.go({ tab: undefined });
    showBoard();
  };
  return (
    <Card role="region" aria-labelledby={headingId} className="gap-3">
      <div className="space-y-0.5">
        <h3 id={headingId} className="emph-heading">
          {template.name}
        </h3>
        <p className="tnum text-muted text-xs">
          {template.semesters.length} semesters · {credits} credits ·{" "}
          {template.year} requirements
        </p>
      </div>
      <p className="text-xs">{template.summary}</p>
      {/* What it does and the button first: the semesters under them run
          past a laptop's screen. */}
      <p role="status" className="text-muted text-xs">
        {templateFitSentence(fit)}
      </p>
      <div className="space-y-2">
        <WithTooltip
          label={
            fit.fills.length === 0
              ? "Every semester it covers already has courses"
              : "Fill your empty semesters. Undo takes it back."
          }
        >
          <Button
            className="w-full"
            disabled={fit.fills.length === 0}
            onClick={add}
          >
            Add to {doc.name}
          </Button>
        </WithTooltip>
        {doc.entries.length > 0 ? (
          <WithTooltip
            label={`A new four-year plan with just this sample, starting in ${fourYearTermLabel(doc.firstTermId)}`}
          >
            <Button
              variant="outline"
              className="w-full"
              onClick={() => {
                newDocFromTemplate(template, doc.firstTermId);
                nav.go({ tab: undefined });
                showBoard();
              }}
            >
              Start a new four-year plan from it
            </Button>
          </WithTooltip>
        ) : null}
      </div>
      <ol
        aria-label={`${template.name} by semester`}
        className="space-y-2 border-hairline border-t pt-3"
      >
        {template.semesters.map((semester) => {
          const term = terms[semester.index];
          if (term === undefined) return null;
          const has = kept.has(term);
          return (
            <li key={semester.index} className={cn(has && "opacity-60")}>
              <p className="tnum flex justify-between gap-2 text-muted text-xs">
                <span className="font-medium text-fg">
                  {fourYearTermLabel(term)}
                </span>
                <span>
                  {has ? "Has courses, stays as is" : `${semester.credits} cr`}
                </span>
              </p>
              <ul className="mt-1 flex flex-wrap gap-1">
                {semester.entries.map((entry, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: a semester can list the same placeholder twice
                  <Chip key={i} entry={entry} />
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <p className="text-muted text-xs">
        {template.credit}{" "}
        <WithTooltip label={`The ${template.department}'s page, in a new tab`}>
          <a
            href={template.sourceUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-0.5 text-fg underline underline-offset-2"
          >
            See the source
            <ExternalLink aria-hidden="true" className="size-3" />
          </a>
        </WithTooltip>
      </p>
    </Card>
  );
}

/**
 * The first sample: none. For laying the plan out yourself, with
 * placeholders like CMSC4XX until you know which course. Only while the
 * plan is empty, since a plan with courses has its semesters already.
 */
function EmptySemestersCard() {
  const nav = usePlanNav();
  const headingId = useId();
  return (
    <Card role="region" aria-labelledby={headingId} className="gap-3">
      <div className="space-y-0.5">
        <h3 id={headingId} className="emph-heading">
          Empty semesters
        </h3>
        <p className="text-muted text-xs">
          Eight semesters to fill yourself, with placeholders like{" "}
          <span className="ident">CMSC4XX</span> until you know which course.
        </p>
      </div>
      <WithTooltip label="Go to your semesters and add courses yourself">
        <Button
          variant="outline"
          className="w-full"
          onClick={() => {
            chooseEmptySemesters();
            nav.go({ tab: undefined });
            showBoard();
          }}
        >
          Use empty semesters
        </Button>
      </WithTooltip>
    </Card>
  );
}

export function TemplatePanel({
  templates,
}: {
  templates: readonly FourYearTemplate[];
}) {
  const { doc } = useModel();
  return (
    <div className="space-y-3 px-4 py-3">
      {/* Each sample says what it fills and what it leaves, by its button. */}
      <StartsIn />
      {doc.entries.length === 0 ? <EmptySemestersCard /> : null}
      {templates.map((t) => (
        <TemplateCard key={t.id} template={t} />
      ))}
    </div>
  );
}

/** The Samples header's line: what a sample plan is. */
const SAMPLES_STATUS = "A major's courses, semester by semester";

/** The Samples view, on its route (`/plan/samples`), whose loader brings the sample plans. */
export function SamplesView({
  templates,
}: {
  templates: readonly FourYearTemplate[];
}) {
  return (
    <PlanView tab="templates" status={SAMPLES_STATUS}>
      <TemplatePanel templates={templates} />
    </PlanView>
  );
}

/**
 * The route's error state: the router's own (RouteError: Try again loads
 * them again, or reloads for a file that didn't arrive), under the view's
 * header, so the sidebar still says where you are.
 */
export function SamplesFailed(props: ErrorComponentProps) {
  return (
    <PlanView tab="templates" status={SAMPLES_STATUS}>
      <RouteError {...props} />
    </PlanView>
  );
}
