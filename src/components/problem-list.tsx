import { cn } from "cn";
import {
  CircleCheck,
  CircleX,
  Info,
  type LucideIcon,
  TriangleAlert,
} from "lucide-react";
import { type ReactNode, useId } from "react";
// The schema's own module, not the barrel: Plan reads this without the
// scheduler's problem detection.
import { SEVERITY_ORDER, type Severity } from "~/core/schema/problems";
import { Button } from "~/ui/button";
import { EmptyState } from "~/ui/empty-state";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { ListRow, ROW_COVER } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { SectionHeader } from "./panel";
import { opensDrill } from "./workbench/drill-focus";

// One problem list for Schedule's Problems tab and Plan's Problems view
// (docs/COHESION.md, "same job, same look, same place, same word"). Most
// serious first, under the same three labels. Each row has its mark (its
// kind's icon in Schedule, its severity's in Plan) in its severity's color,
// then its title, which opens what it's about. Under the title are the
// detail and anything the product adds (Plan's offering strip), and at its
// end the row's buttons: the fix first, then any other way to act. Calm on purpose:
// no banners and no red boxes (DESIGN §5). Errors and warnings are problems;
// info items are notes ("2 problems · 1 note", `problemCountWords`).

/** The labels' words, in both products: CONTEXT.md, "Problem". */
export const PROBLEM_GROUP_LABEL: Record<Severity, string> = {
  error: "Won't work as planned",
  warning: "Worth a look",
  info: "Good to know",
};

const ICON = { error: CircleX, warning: TriangleAlert, info: Info } as const;

const TONE = {
  error: "text-error",
  warning: "text-warn",
  info: "text-muted",
} as const satisfies Record<Severity, string>;

/** A row's mark, in the 16px column every row's mark has. */
function Mark({
  severity,
  icon: Icon = ICON[severity],
}: {
  severity: Severity;
  icon?: LucideIcon;
}) {
  return (
    <span className="flex h-5 items-center">
      <Icon aria-hidden="true" className={cn("size-4", TONE[severity])} />
    </span>
  );
}

/**
 * The problems by severity, the most serious first, a label over each group
 * where there's more than one. `row` draws one problem as a `ProblemRow`.
 */
export function ProblemList<P extends { id: string; severity: Severity }>({
  problems,
  row,
}: {
  problems: readonly P[];
  row: (problem: P) => ReactNode;
}) {
  const groups = SEVERITY_ORDER.map((severity) => ({
    severity,
    list: problems.filter((p) => p.severity === severity),
  })).filter((g) => g.list.length > 0);
  // The header counts problems and notes ("7 · 1 note"). A group's own count
  // adds to that only where the problems are two groups.
  const counted = groups.filter((g) => g.severity !== "info").length > 1;
  return (
    // One list, labels and all: hover glides from problem to problem
    // (~/ui/glide), waiting over a label.
    <div className={GLIDE_GROUP}>
      <GlideFill />
      {groups.map(({ severity, list }) => (
        <section key={severity} aria-label={PROBLEM_GROUP_LABEL[severity]}>
          {groups.length > 1 ? (
            <SectionHeader
              title={PROBLEM_GROUP_LABEL[severity]}
              count={counted ? list.length : undefined}
            />
          ) : null}
          <ul data-divided="">{list.map(row)}</ul>
        </section>
      ))}
    </div>
  );
}

/**
 * One problem. The whole row opens it (the title's button covers it); the detail's links and the actions sit above that.
 */
export function ProblemRow({
  severity,
  icon,
  title,
  onOpen,
  detail,
  extra,
  actions,
  testId,
}: {
  severity: Severity;
  /** Its kind's icon (./problem-icons), if not its severity's. */
  icon?: LucideIcon;
  /** Its title, as plain text (`MessageText`): it's inside a button. */
  title: ReactNode;
  onOpen: () => void;
  detail?: ReactNode;
  /** Anything a product adds under the detail (Plan's offering strip). */
  extra?: ReactNode;
  /** `ProblemFixButton` first, then `ProblemAction`s or another row button. */
  actions?: ReactNode;
  testId?: string;
}) {
  return (
    <ListRow
      as="li"
      align="start"
      data-testid={testId}
      lead={<Mark severity={severity} icon={icon} />}
    >
      {/* The words and the buttons side by side where there's room for
          both, else the buttons under them: every row of a list alike. */}
      <div className="@container">
        <div className="flex flex-col gap-2 @sm:flex-row @sm:items-center @sm:gap-3">
          <div className="min-w-0 flex-1">
            <button
              type="button"
              onClick={onOpen}
              className={cn("block text-left font-medium text-sm", ROW_COVER)}
            >
              {title}
            </button>
            {detail ? (
              <div className="emph-secondary mt-0.5 text-xs">{detail}</div>
            ) : null}
            {/* Each control sits above the row's cover, not the line it's
                on: the space beside them still opens the problem. */}
            {extra ? (
              <div className="mt-1.5 *:relative *:z-10">{extra}</div>
            ) : null}
          </div>
          {actions ? (
            <div className="flex shrink-0 flex-wrap gap-1.5 *:relative *:z-10 max-md:*:flex-1">
              {actions}
            </div>
          ) : null}
        </div>
      </div>
    </ListRow>
  );
}

/**
 * A problem's one-click fix: "Switch to 0205", or "Switch ENGL393 to 0205"
 * where it could be either course. Its words are all of it, so it has no
 * tooltip; the toast has Undo. `change` is what it does, in a line under it
 * ("TuTh 3:30pm · Open 12"), for a switch whose times aren't on screen.
 */
export function ProblemFixButton({
  label,
  change,
  onApply,
}: {
  label: string;
  change?: ReactNode;
  onApply: () => void;
}) {
  const changeId = useId();
  const button = (
    <Button
      variant="outline"
      size="sm"
      onClick={onApply}
      {...(change ? { "aria-describedby": changeId } : null)}
    >
      {label}
    </Button>
  );
  if (!change) return button;
  return (
    <div className="flex flex-col gap-1 @sm:max-w-48 @sm:items-end">
      {button}
      <p id={changeId} className="emph-secondary text-xs @sm:text-right">
        {change}
      </p>
    </div>
  );
}

/** Another way to act on a problem: "Add course info". */
export function ProblemAction({
  tooltip,
  opens,
  onClick,
  children,
}: {
  tooltip: string;
  /** The drill-in it opens, for focus to come back to it. */
  opens?: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    // Beside the button, inside its own row: over it, it would cover the
    // problem's title; under, the next problem.
    <WithTooltip label={tooltip} side="right">
      <Button
        variant="outline"
        size="sm"
        onClick={onClick}
        {...(opens ? opensDrill(opens) : null)}
      >
        {children}
      </Button>
    </WithTooltip>
  );
}

/** What the list says with nothing in it: what it checked, in a sentence. */
export function ProblemsClear({ children }: { children: ReactNode }) {
  return (
    <EmptyState
      headingLevel={3}
      className="px-4 py-8"
      mark={<CircleCheck aria-hidden="true" className="size-6 text-ok" />}
      title="No problems"
      line={children}
    />
  );
}
