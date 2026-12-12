import type { ErrorComponentProps } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { PanelFooter, SectionHeader } from "~/components/panel";
import {
  templateCredits,
  templateFit,
  templateFitSentence,
} from "~/core/four-year/templates";
import { fourYearTermLabel } from "~/core/four-year/terms";
import type { FourYearTemplate } from "~/core/schema/four-year";
import { RouteError } from "~/features/site/route-states";
import { Button } from "~/ui/button";
import { ListRow } from "~/ui/list-row";
import { BackButton } from "~/ui/page-header";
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

// Samples (`/plan/samples`, docs/PRODUCT-MODEL.md §3; V3 §2.11): a panel
// view off the rail, opened from the first visit and the plan's menu, with
// one Back. A list of sample plans by major; picking one (`?sample=`)
// previews it on the semesters as ghosts (./board.tsx), and the pinned
// footer's "Use this sample" adds it. A sample fills the plan's empty
// semesters from its first, and never moves, replaces or removes anything
// already there; Undo takes it back whole.

/** "Empty semesters", the first in the list: no sample at all. */
export const EMPTY_SAMPLE = "empty";

/** The Samples header's line: what a sample plan is. */
const SAMPLES_STATUS = "A major's courses, semester by semester";

/** Samples' Back: to Progress, where the plan's tools start. */
function SamplesBack() {
  const nav = usePlanNav();
  return (
    <WithTooltip label="Back to Progress" shortcut="Esc">
      <BackButton onClick={() => nav.back({ tab: undefined })}>
        <span className="sr-only">Back to </span>Progress
      </BackButton>
    </WithTooltip>
  );
}

function StartsIn() {
  const { doc, today } = useModel();
  return (
    <div className="px-4 py-3">
      <FirstTermSelect
        label="Your four-year plan starts in"
        tooltip="Sample plans count semesters from here"
        value={doc.firstTermId}
        today={today}
        onChange={(term) => setFirstTerm(doc, term)}
      />
    </div>
  );
}

/** One sample in the list: the whole row picks it. */
function SampleRow({
  id,
  name,
  facts,
  tooltip,
  picked,
  onPick,
}: {
  id: string;
  name: string;
  facts: string;
  tooltip: string;
  picked: boolean;
  onPick: (id: string) => void;
}) {
  return (
    <ListRow
      as="li"
      state={picked ? "current" : undefined}
      // A choice: the picked one is medium with a check, the rest regular.
      choice
      secondary={facts}
      className="relative hover:bg-hover"
    >
      <WithTooltip label={tooltip}>
        <button
          type="button"
          aria-pressed={picked}
          data-sample={id}
          onClick={() => onPick(id)}
          // The whole row picks it.
          className="block w-full text-left text-sm after:absolute after:inset-0"
        >
          {name}
        </button>
      </WithTooltip>
    </ListRow>
  );
}

/** What the picked sample is and where it comes from, under the list. */
function SampleDetails({ template }: { template: FourYearTemplate }) {
  const { doc } = useModel();
  const nav = usePlanNav();
  return (
    <section aria-labelledby="plan-sample-details">
      <SectionHeader
        title={<span id="plan-sample-details">{template.name}</span>}
      />
      <div className="space-y-2 px-4 pb-3 text-xs">
        <p>{template.summary}</p>
        <p className="text-muted">
          {template.credit}{" "}
          <WithTooltip
            label={`The ${template.department}'s page, in a new tab`}
          >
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
        {doc.entries.length > 0 &&
        templateFit(doc, template).fills.length > 0 ? (
          <WithTooltip
            label={`A new four-year plan with just this sample, starting in ${fourYearTermLabel(doc.firstTermId)}`}
          >
            <Button
              variant="outline"
              size="sm"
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
    </section>
  );
}

/**
 * The pinned footer: what using the picked sample does, over the one
 * button that does it. With none picked, what to do first.
 */
function SamplesFooter({
  template,
  empty,
}: {
  template: FourYearTemplate | null;
  empty: boolean;
}) {
  const { doc } = useModel();
  const nav = usePlanNav();
  const done = () => {
    // The semesters are the result: show them, from the top on a phone.
    nav.go({ tab: undefined });
    showBoard();
  };
  if (empty)
    return (
      <PanelFooter className="flex-col items-stretch py-3">
        <p role="status" className="text-muted text-xs">
          Eight semesters to fill yourself, with placeholders like{" "}
          <span className="ident">CMSC4XX</span> until you know which course.
        </p>
        <WithTooltip label="Go to your semesters and add courses yourself">
          <Button
            onClick={() => {
              chooseEmptySemesters();
              done();
            }}
          >
            Use this sample
          </Button>
        </WithTooltip>
      </PanelFooter>
    );
  if (!template)
    return (
      <PanelFooter className="py-3">
        <p className="text-muted text-xs">
          Pick a sample to see it on your semesters.
        </p>
      </PanelFooter>
    );
  const fit = templateFit(doc, template);
  return (
    <PanelFooter className="flex-col items-stretch py-3">
      <p role="status" className="text-muted text-xs">
        {templateFitSentence(fit)}
      </p>
      {fit.fills.length > 0 ? (
        <WithTooltip label="Fill your empty semesters. Undo takes it back.">
          <Button
            onClick={() => {
              if (applyTemplate(doc, template)) done();
            }}
          >
            Use this sample
          </Button>
        </WithTooltip>
      ) : (
        // Nothing to fill here: the sample can still start a plan of its own.
        <WithTooltip
          label={`A new four-year plan with just this sample, starting in ${fourYearTermLabel(doc.firstTermId)}`}
        >
          <Button
            onClick={() => {
              newDocFromTemplate(template, doc.firstTermId);
              done();
            }}
          >
            Start a new four-year plan from it
          </Button>
        </WithTooltip>
      )}
    </PanelFooter>
  );
}

/** The Samples view, on its route (`/plan/samples`), whose loader brings the sample plans. */
export function SamplesView({
  templates,
  sample,
  onPick,
}: {
  templates: readonly FourYearTemplate[];
  /** The picked sample's id (`?sample=`). */
  sample: string | undefined;
  /** Picks one in place: the semesters preview it, and Back still leaves Samples. */
  onPick: (id: string) => void;
}) {
  const { doc } = useModel();
  // Empty semesters only while the plan is: a plan with courses has its
  // semesters already.
  const offerEmpty = doc.entries.length === 0;
  const empty = offerEmpty && sample === EMPTY_SAMPLE;
  const picked = templates.find((t) => t.id === sample) ?? null;
  return (
    <PlanView
      tab="templates"
      status={SAMPLES_STATUS}
      lead={<SamplesBack />}
      footer={<SamplesFooter template={picked} empty={empty} />}
    >
      <StartsIn />
      <section aria-labelledby="plan-samples-list">
        <SectionHeader title={<span id="plan-samples-list">By major</span>} />
        <ul aria-labelledby="plan-samples-list" className="pb-2">
          {offerEmpty ? (
            <SampleRow
              id={EMPTY_SAMPLE}
              name="Empty semesters"
              facts="No sample: fill them yourself"
              tooltip="No sample: your semesters, to fill yourself"
              picked={empty}
              onPick={onPick}
            />
          ) : null}
          {templates.map((t) => (
            <SampleRow
              key={t.id}
              id={t.id}
              name={t.name}
              facts={`${t.semesters.length} semesters · ${templateCredits(t)} credits · ${t.year} requirements`}
              tooltip={`See the ${t.name} sample on your semesters`}
              picked={picked?.id === t.id}
              onPick={onPick}
            />
          ))}
        </ul>
      </section>
      {picked ? <SampleDetails template={picked} /> : null}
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
    <PlanView tab="templates" status={SAMPLES_STATUS} lead={<SamplesBack />}>
      <RouteError {...props} />
    </PlanView>
  );
}
