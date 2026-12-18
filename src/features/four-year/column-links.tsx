import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { IntegrationLabel } from "~/components/brand/integration-label";
import { termLabel } from "~/core/catalog/terms";
import {
  fourYearColumnFor,
  placedInPlan,
  sectionsLine,
} from "~/core/four-year/handoff";
import type { TermId } from "~/core/schema";
import { useAccount } from "~/features/auth/account-store";
import { crossLinkClicked } from "~/lib/cross-link";
import { readMainPlan, useLiveQuery } from "~/state/four-year-link";
import { ActionMenuLinkItem } from "~/ui/action-menu";
import { Button } from "~/ui/button";
import { WithTooltip } from "~/ui/tooltip";
import { fourYearDb, useFourYearFacts } from "./data";
import { useModel } from "./model";

// A semester's ways into the other products: "View schedule" for a term
// Testudo lists (only they have sections), which makes or opens the term's
// main schedule (docs/V3.md §2.12), and "View todos" on the Now term while
// Todo is on. Both are in the semester's ⋯ menu; the one you most likely
// want now is also a button in its header.

export type TermLinks = {
  readonly schedule: boolean;
  readonly todos: boolean;
};

/**
 * Which links a semester has. Until the term list is in, the Now and Next
 * semesters stand in for what Testudo lists (they almost always are), so
 * the header's first paint is the one it keeps.
 */
export function useTermLinks(
  term: TermId,
  { now, next }: { readonly now: boolean; readonly next: boolean },
): TermLinks {
  const listed = useFourYearFacts((s) => s.listedTermIds);
  const known = useFourYearFacts((s) => s.latestTermId !== null);
  const todoOn = useAccount((s) => s.flags.todo);
  return {
    schedule: known ? listed.has(term) : now || next,
    todos: now && todoOn,
  };
}

/**
 * The term's main schedule, read live, so placing a section in another tab
 * updates it: what opening it does, and "2 of 4 have sections in Plan A"
 * while it's short.
 */
function useMainSchedule(termId: TermId) {
  const { doc } = useModel();
  const db = fourYearDb();
  const main = useLiveQuery(db ? termId : null, () =>
    db ? readMainPlan(db, termId) : Promise.resolve(null),
  );
  const linked = main?.plan ?? null;
  const { courses } = fourYearColumnFor(doc, termId);
  return {
    does: linked
      ? `Open ${linked.name}, your main schedule for ${termLabel(termId)}`
      : `Start a ${termLabel(termId)} schedule with this semester's courses`,
    short: linked
      ? sectionsLine(linked.name, placedInPlan(courses, linked))
      : null,
  };
}

function scheduleLink(termId: TermId) {
  return (
    <Link
      to="/schedule/courses"
      search={{ term: termId, from: "plan" }}
      onClick={() => crossLinkClicked("plan", "schedule")}
    />
  );
}

function todosLink() {
  return <Link to="/todo" onClick={() => crossLinkClicked("plan", "todo")} />;
}

function ScheduleItem({ termId }: { termId: TermId }) {
  const { does, short } = useMainSchedule(termId);
  return (
    <ActionMenuLinkItem
      tooltip={does}
      hint={
        short ? <span data-testid="linked-plan-count">{short}</span> : undefined
      }
      render={scheduleLink(termId)}
    >
      <IntegrationLabel product="schedule" />
    </ActionMenuLinkItem>
  );
}

/** The links, in the semester's menu. */
export function TermLinkItems({
  termId,
  links,
}: {
  termId: TermId;
  links: TermLinks;
}) {
  return (
    <>
      {links.schedule ? <ScheduleItem termId={termId} /> : null}
      {links.todos ? (
        <ActionMenuLinkItem
          tooltip="What's due, from ELMS"
          render={todosLink()}
        >
          <IntegrationLabel product="todo" />
        </ActionMenuLinkItem>
      ) : null}
    </>
  );
}

function ScheduleButton({ termId }: { termId: TermId }) {
  const { does, short } = useMainSchedule(termId);
  const shortId = useId();
  return (
    <>
      <WithTooltip label={short ? `${does}. ${short}` : does}>
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-6"
          aria-label={`View schedule for ${termLabel(termId)}`}
          aria-describedby={short ? shortId : undefined}
          render={scheduleLink(termId)}
        >
          <IntegrationLabel product="schedule" iconOnly />
        </Button>
      </WithTooltip>
      {short ? (
        <span id={shortId} hidden>
          {short}
        </span>
      ) : null}
    </>
  );
}

/**
 * The one link in a semester's header, a mark alone: what's due in the
 * semester you're in, the schedule of the one you're about to register for.
 */
export function TermLinkButton({
  termId,
  links,
}: {
  termId: TermId;
  links: TermLinks;
}) {
  if (links.todos)
    return (
      <WithTooltip label="View todos: what's due, from ELMS">
        <Button
          variant="ghost"
          size="icon-sm"
          className="size-6"
          aria-label={`View todos for ${termLabel(termId)}`}
          render={todosLink()}
        >
          <IntegrationLabel product="todo" iconOnly />
        </Button>
      </WithTooltip>
    );
  return links.schedule ? <ScheduleButton termId={termId} /> : null;
}
