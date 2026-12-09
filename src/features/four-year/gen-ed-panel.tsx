import { cn } from "cn";
import { PanelNote } from "~/components/panel";
import {
  type GenEdProgress,
  genEdProgressLabel,
} from "~/core/four-year/gen-ed";
import { Button } from "~/ui/button";
import { GLIDE_GROUP, GlideFill } from "~/ui/glide";
import { GroupHeader, ListRow } from "~/ui/list-row";
import { WithTooltip } from "~/ui/tooltip";
import { CLOSE_DRILL, useModel, usePlanNav, usePlanReadOnly } from "./model";
import { focusSearch } from "./search-panel";

// The GenEd categories (V3 §2.7), in Progress and on a shared plan's page:
// one row per category, done and planned against what it needs, and "Find
// a course" for one that's short. Not an audit.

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
    <span aria-hidden="true" className="flex w-[18px] justify-end gap-0.5">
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

function Row({ p, findColumn }: { p: GenEdProgress; findColumn: boolean }) {
  const nav = usePlanNav();
  const met = p.short === 0;
  const code = p.searchCodes[0];
  return (
    <ListRow
      as="li"
      secondary={<span className="tnum">{genEdProgressLabel(p)}</span>}
      // The pips sit in the right-hand column, where Credits' figures sit,
      // so every row's name starts at the panel's gutter.
      trail={<Pips p={p} />}
      action={
        findColumn ? (
          !met && code ? (
            <WithTooltip label={`Search for ${code} courses`}>
              <Button
                variant="ghost"
                size="row"
                aria-label={`Find ${/^[AEFHILMNORSX]/.test(code) ? "an" : "a"} ${code} course`}
                onClick={() => {
                  nav.go({
                    tab: "search",
                    gened: code,
                    credits: undefined,
                    level: undefined,
                    wildcard: undefined,
                    semester: undefined,
                    ...CLOSE_DRILL,
                    q: undefined,
                  });
                  focusSearch();
                }}
              >
                Find
              </Button>
            </WithTooltip>
          ) : (
            <span />
          )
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
 * fill a fifth of their width. `nested`: under a section's label
 * (Progress's "GenEds"), each group a step under it.
 */
export function GenEdPanel({
  columns = false,
  nested = false,
}: {
  columns?: boolean;
  nested?: boolean;
}) {
  const { genEds } = useModel();
  const readOnly = usePlanReadOnly();
  // One "Find" column for the whole list once any category is short, so
  // the pips line up on every row.
  const findColumn =
    !readOnly && genEds.progress.some((p) => p.short > 0 && p.searchCodes[0]);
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
            <GroupHeader
              title={group}
              headingLevel={nested ? 4 : 3}
              nested={nested}
              // The section's own band sits right above the first group.
              className={cn(
                nested && (i === 0 || (columns && i === 1)) && "border-t-0",
              )}
            />
            <div className={GLIDE_GROUP}>
              {/* Hover glides from row to row (~/ui/glide). */}
              <GlideFill />
              <ul>
                {genEds.progress
                  .filter((p) => p.requirement.group === group)
                  .map((p) => (
                    <Row key={p.requirement.id} p={p} findColumn={findColumn} />
                  ))}
              </ul>
            </div>
          </section>
        ))}
      </div>
      {/* Not an audit: Progress names the degree audit at its foot. */}
      <PanelNote className="text-xs">
        Counted from the GenEd codes Testudo gives each course.
      </PanelNote>
    </div>
  );
}
