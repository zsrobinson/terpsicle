import { cn } from "cn";
import { PanelNote } from "~/components/panel";
import {
  GEN_ED_REQUIREMENTS,
  type GenEdProgress,
  genEdProgressLabel,
} from "~/core/four-year/gen-ed";
import { Button } from "~/ui/button";
import { GroupHeader, ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";
import { PlanView } from "./views";

// The GenEd tab (V3 §2.7): one row per category, done and planned against
// what it needs, and "Find a course" for one that's short. Not an audit.

const GROUPS = [
  "Fundamental Studies",
  "Distributive Studies",
  "I-Series",
  "Diversity",
] as const;

/**
 * One square per course the category needs: filled done, half planned, open
 * still needed. As wide as the widest (two), so every row's name starts in
 * the same place.
 */
function Pips({ p }: { p: GenEdProgress }) {
  const planned = p.inProgress + p.planned;
  return (
    <span aria-hidden="true" className="flex w-[18px] gap-0.5">
      {Array.from({ length: p.requirement.needed }, (_, i) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: pips are positional
          key={i}
          className={cn(
            "size-2 border",
            i < p.done
              ? "border-product-plan bg-product-plan"
              : i < p.done + planned
                ? "border-product-plan bg-product-plan-soft"
                : "border-hairline-strong",
          )}
        />
      ))}
    </span>
  );
}

function Row({ p }: { p: GenEdProgress }) {
  const nav = usePlanNav();
  const readOnly = usePlanReadOnly();
  const met = p.short === 0;
  const code = p.searchCodes[0];
  return (
    <ListRow
      as="li"
      lead={<Pips p={p} />}
      secondary={<span className="tnum">{genEdProgressLabel(p)}</span>}
      trail={
        !met && code && !readOnly ? (
          <WithTooltip label={`Search for ${code} courses`}>
            <Button
              variant="ghost"
              size="row"
              onClick={() => {
                nav.go({
                  tab: "search",
                  gened: code,
                  credits: undefined,
                  level: undefined,
                  wildcard: undefined,
                  ...CLOSE_DRILL,
                  q: undefined,
                });
                focusSearch();
              }}
            >
              Find a course
            </Button>
          </WithTooltip>
        ) : undefined
      }
    >
      <span className="block truncate">
        {p.requirement.label}{" "}
        {/* The comma in the text face: a mono one is a whole cell wide,
            and read as "DSNL , DSNS". */}
        <span className="text-muted text-xs">
          {p.requirement.codes.map((c, i) => (
            <span key={c}>
              {i > 0 ? ", " : null}
              <span className="ident">{c}</span>
            </span>
          ))}
        </span>
      </span>
    </ListRow>
  );
}

/**
 * `columns`: a wide page (the shared plan) sets the four groups two by two,
 * Fundamental beside Distributive, rather than one long list whose rows
 * fill a fifth of their width.
 */
export function GenEdPanel({ columns = false }: { columns?: boolean }) {
  const { genEds } = useModel();
  return (
    <div className="pb-2">
      <div className={cn(columns && "md:grid md:grid-cols-2")}>
        {GROUPS.map((group, i) => (
          <section
            key={group}
            aria-label={group}
            className={cn(
              columns && i % 2 === 1 && "md:border-hairline md:border-l",
            )}
          >
            <GroupHeader title={group} headingLevel={3} />
            <ul>
              {genEds.progress
                .filter((p) => p.requirement.group === group)
                .map((p) => (
                  <Row key={p.requirement.id} p={p} />
                ))}
            </ul>
          </section>
        ))}
      </div>
      {/* The sidebar's foot already says the degree audit is the check. */}
      <PanelNote className="text-xs">
        Counted from the GenEd codes Testudo gives each course.
      </PanelNote>
    </div>
  );
}

/** "5 of 11 covered, with planned courses", for the view's header. */
export function GenEdStatus() {
  const { genEds } = useModel();
  const met = genEds.progress.filter((p) => p.short === 0).length;
  return (
    <span className="tnum">
      {met} of {GEN_ED_REQUIREMENTS.length} covered, with planned courses
    </span>
  );
}

/** The GenEd view, on its route (`/plan`). */
export function GenEdView() {
  return (
    <PlanView tab="gened" status={<GenEdStatus />}>
      <GenEdPanel />
    </PlanView>
  );
}
